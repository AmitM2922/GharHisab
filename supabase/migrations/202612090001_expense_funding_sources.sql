begin;

alter table public.expenses add column funding_source text
 check (funding_source in ('Amit Mulmule','Sumit Mulmule','Government','Loan'));

-- Persist the source in the same transaction as the invoice and its payments.
-- Older clients may omit the field when they edit an expense.
create or replace function public.save_expense(p jsonb,request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare eid uuid;vid uuid;mid uuid;old public.expenses;amt numeric;qty numeric;rt numeric;paid numeric;
 lines jsonb;line jsonb;resolved jsonb='[]';pos integer=0;rid text;
begin
 perform private.require_admin();
 if nullif(p->>'id','') is null then
 select id into eid from public.expenses where request_key=request_id;
 if eid is not null then return eid;end if;
 else
 eid=(p->>'id')::uuid;select * into old from public.expenses where id=eid for update;
 if old.id is null then raise exception 'Expense not found';end if;
 if old.version<>coalesce((p->>'version')::integer,0) then raise exception 'This expense changed in another session. Refresh and try again.';end if;
 end if;
 select id into vid from public.vendors where lower(trim(name))=lower(trim(p->>'vendor'));
 if vid is null then insert into public.vendors(name) values(trim(p->>'vendor')) returning id into vid;end if;
 if p->>'category'='Materials' then
 -- Old application versions remain compatible with single-line invoices.
 lines=case when p ? 'items' then p->'items' else jsonb_build_array(jsonb_build_object('material',p->>'material','unit',p->>'unit','quantity',p->'quantity','rate',p->'rate')) end;
 if jsonb_typeof(lines)<>'array' then raise exception 'Materials must be a list';end if;
 if jsonb_array_length(lines)<1 or jsonb_array_length(lines)>50 then raise exception 'Select between 1 and 50 materials';end if;
 amt=0;
 for line in select value from jsonb_array_elements(lines) loop
 qty=(line->>'quantity')::numeric;rt=(line->>'rate')::numeric;
 if qty is null or rt is null or qty<=0 or rt<=0 or qty<>round(qty,3) or rt<>round(rt,2) then raise exception 'Each material needs a positive quantity (up to 3 decimals) and rate (up to 2 decimals)';end if;
 mid=null;
 select id into mid from public.materials where lower(trim(name))=lower(trim(line->>'material')) and unit=line->>'unit';
 if mid is null then insert into public.materials(name,unit,category) values(trim(line->>'material'),line->>'unit',trim(line->>'material')) returning id into mid;end if;
 pos=pos+1;amt=amt+round(qty*rt,case when coalesce((line->>'roundToRupee')::boolean,false) then 0 else 2 end);
 resolved=resolved||jsonb_build_array(jsonb_build_object('material_id',mid,'quantity',qty,'rate',rt,'position',pos,'round_to_rupee',coalesce((line->>'roundToRupee')::boolean,false)));
 end loop;
 if pos=1 then mid=(resolved->0->>'material_id')::uuid;qty=(resolved->0->>'quantity')::numeric;rt=(resolved->0->>'rate')::numeric;
 else mid=null;qty=1;rt=amt;end if;
 else amt=round((p->>'rate')::numeric,2);mid=null;qty=1;rt=amt;end if;
 if eid is null then
 insert into public.expenses(request_key,title,date,category,material_id,vendor_id,quantity,rate,amount,method,description,notes,is_public,funding_source)
 values(request_id,trim(p->>'title'),(p->>'date')::date,p->>'category',mid,vid,qty,rt,amt,p->>'method',coalesce(p->>'description',''),coalesce(p->>'notes',''),coalesce((p->>'is_public')::boolean,true),p->>'funding_source') returning id into eid;
 paid=coalesce((p->>'paid')::numeric,0);
 if paid<0 or paid>amt then raise exception 'Invalid initial payment';end if;
 if paid>0 then insert into public.payments(request_key,expense_id,date,amount,method) values(request_id,eid,(p->>'date')::date,paid,p->>'method');end if;
 else
 update public.expenses set title=trim(p->>'title'),date=(p->>'date')::date,category=p->>'category',material_id=mid,vendor_id=vid,quantity=qty,rate=rt,amount=amt,method=p->>'method',description=coalesce(p->>'description',''),notes=coalesce(p->>'notes',''),is_public=coalesce((p->>'is_public')::boolean,true),funding_source=coalesce(p->>'funding_source',funding_source),version=version+1 where id=eid;
 end if;
 delete from public.expense_items where expense_id=eid;
 for line in select value from jsonb_array_elements(resolved) loop
 insert into public.expense_items(expense_id,material_id,position,quantity,rate,round_to_rupee)
 values(eid,(line->>'material_id')::uuid,(line->>'position')::integer,(line->>'quantity')::numeric,(line->>'rate')::numeric,(line->>'round_to_rupee')::boolean);
 end loop;
 if p->>'category'='Contractor costs' then
 insert into public.labour_entries(expense_id,work_type,workers,days,daily_rate,period_end)
 values(eid,coalesce(p->>'work_type',''),nullif(p->>'workers','')::integer,nullif(p->>'days','')::numeric,nullif(p->>'daily_rate','')::numeric,nullif(p->>'period_end','')::date)
 on conflict(expense_id) do update set work_type=excluded.work_type,workers=excluded.workers,days=excluded.days,daily_rate=excluded.daily_rate,period_end=excluded.period_end;
 else delete from public.labour_entries where expense_id=eid;end if;
 if p ? 'proof' then
 if p->'proof'='null'::jsonb then delete from public.receipt_metadata where expense_id=eid;
 else
 rid=p->'proof'->>'path';
 if split_part(rid,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='receipts' and name=rid) then raise exception 'Invalid private receipt';end if;
 insert into public.receipt_metadata(expense_id,path,name,mime_type) values(eid,rid,p->'proof'->>'name',p->'proof'->>'type')
 on conflict(expense_id) do update set path=excluded.path,name=excluded.name,mime_type=excluded.mime_type;
 end if;end if;
 return eid;
end $$;

alter function public.app_snapshot() rename to app_snapshot_before_expense_funding;
alter function public.app_snapshot_before_expense_funding() set schema private;
revoke all on function private.app_snapshot_before_expense_funding() from public,anon,authenticated;

create function public.app_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 base jsonb;
 expense_rows jsonb;
begin
 base := private.app_snapshot_before_expense_funding();
 if (base->>'admin')::boolean then
  select coalesce(jsonb_agg(
   case when e.funding_source is null then entry.value
    else entry.value || jsonb_build_object('funding_source',e.funding_source) end
   order by entry.ordinality
  ),'[]'::jsonb) into expense_rows
  from jsonb_array_elements(base->'expenses') with ordinality entry(value,ordinality)
  join public.expenses e on e.id=(entry.value->>'id')::uuid;
  base := jsonb_set(base,'{expenses}',expense_rows);
 end if;
 return base || jsonb_build_object('expenseFundingSources',true);
end $$;

revoke all on function public.app_snapshot() from public,anon,authenticated;
grant execute on function public.app_snapshot() to anon,authenticated;
notify pgrst,'reload schema';
commit;
