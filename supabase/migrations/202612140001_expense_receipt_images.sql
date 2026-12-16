begin;

-- Keep the primary receipt in receipt_metadata for existing clients.
create table public.additional_expense_receipts (
 id uuid primary key default gen_random_uuid(),
 expense_id uuid not null references public.expenses(id) on delete cascade,
 path text not null unique,
 name text not null,
 mime_type text not null check (mime_type in ('image/png','image/jpeg','image/webp')),
 position integer not null check (position between 2 and 5)
);
create index additional_expense_receipts_expense_idx on public.additional_expense_receipts(expense_id,position);
alter table public.additional_expense_receipts enable row level security;
revoke all on public.additional_expense_receipts from public,anon,authenticated;
create trigger audit_change after insert or update or delete on public.additional_expense_receipts
 for each row execute function private.audit_change();

create or replace function private.is_public_expense_receipt(receipt_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.receipt_metadata r join public.expenses e on e.id=r.expense_id
  where r.path=receipt_path and e.is_public
  union all
  select 1 from public.additional_expense_receipts r join public.expenses e on e.id=r.expense_id
  where r.path=receipt_path and e.is_public
 );
$$;

-- Older invoice and payment RPCs can still save attachments. Keep their
-- receipt paths distinct from additional invoice images.
create function private.check_additional_expense_receipt_path() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.path,1));
 if exists(select 1 from public.additional_expense_receipts r where r.path=new.path) then
  raise exception 'This image is already attached to an expense';
 end if;
 return new;
end $$;
revoke all on function private.check_additional_expense_receipt_path() from public,anon,authenticated;
create trigger check_additional_expense_receipt_path before insert or update of path on public.receipt_metadata
 for each row execute function private.check_additional_expense_receipt_path();
create trigger check_additional_expense_receipt_path before insert or update of path on public.payment_receipts
 for each row execute function private.check_additional_expense_receipt_path();

create function public.save_expense_with_receipts(p jsonb, request_id uuid, payment_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 invoice_id uuid;
 invoice_payload jsonb := p - 'proofs' - 'proof';
 images jsonb := p->'proofs';
 image jsonb;
 image_path text;
 saved_paths text[];
 previous_paths text[];
 primary_before text;
 primary_after text;
 removed_payments jsonb := '[]'::jsonb;
 removed_images jsonb;
 result jsonb;
begin
 perform private.require_admin();
 if jsonb_typeof(images) is distinct from 'array' or jsonb_typeof(payment_changes) is distinct from 'array' then
  raise exception 'Expense images and payment changes must be lists';
 end if;
 if jsonb_array_length(images)>5 then raise exception 'At most 5 images are allowed per expense'; end if;
 if nullif(p->>'id','') is null then
  -- Serialize retries of the same new expense before inspecting its receipts.
  perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
  select e.id into invoice_id from public.expenses e where e.request_key=request_id;
  if found then return jsonb_build_object('id',invoice_id,'removed_receipts','[]'::jsonb); end if;
 else
  select e.id into invoice_id from public.expenses e where e.id=(p->>'id')::uuid for update;
  if not found then raise exception 'Expense not found'; end if;
 end if;

 select r.path into primary_before from public.receipt_metadata r where r.expense_id=invoice_id;
 previous_paths := array(
  select r.path from public.receipt_metadata r where r.expense_id=invoice_id
  union all select r.path from public.additional_expense_receipts r where r.expense_id=invoice_id
 );
 saved_paths := array(select value->>'path' from jsonb_array_elements(images));
 if (select count(distinct path) from unnest(saved_paths) paths(path))<>jsonb_array_length(images) then
  raise exception 'Missing or duplicate expense receipt path';
 end if;
 for image in select value from jsonb_array_elements(images) order by value->>'path' loop
  image_path := image->>'path';
  perform pg_advisory_xact_lock(hashtextextended(image_path,1));
  if not (image_path=any(previous_paths)) and (
   split_part(image_path,'/',1)<>auth.uid()::text
   or not exists(select 1 from storage.objects where bucket_id='receipts' and name=image_path)
   or exists(select 1 from public.receipt_metadata r where r.path=image_path)
   or exists(select 1 from public.additional_expense_receipts r where r.path=image_path)
   or exists(select 1 from public.payment_receipts r where r.path=image_path)
  ) then raise exception 'Invalid expense receipt'; end if;
 end loop;

 primary_after := saved_paths[1];
 if primary_after is distinct from primary_before then
  -- Moving the next image into the primary slot preserves its storage object.
  delete from public.additional_expense_receipts r where r.expense_id=invoice_id and r.path=primary_after;
  invoice_payload := invoice_payload || jsonb_build_object('proof',images->0);
 end if;
 if jsonb_array_length(payment_changes)>0 then
  result := public.save_expense_with_payments(invoice_payload,request_id,payment_changes);
  invoice_id := (result->>'id')::uuid;
  removed_payments := result->'removed_receipts';
 else
  invoice_id := public.save_expense(invoice_payload,request_id);
 end if;

 delete from public.additional_expense_receipts r
  where r.expense_id=invoice_id and not (r.path=any(saved_paths));
 insert into public.additional_expense_receipts(expense_id,path,name,mime_type,position)
 select invoice_id,img.value->>'path',img.value->>'name',img.value->>'type',img.ordinality::integer
 from jsonb_array_elements(images) with ordinality img(value,ordinality)
 where img.ordinality>1
 on conflict(path) do update set name=excluded.name,mime_type=excluded.mime_type,position=excluded.position
 where (additional_expense_receipts.name,additional_expense_receipts.mime_type,additional_expense_receipts.position)
 is distinct from (excluded.name,excluded.mime_type,excluded.position);

 select coalesce(jsonb_agg(path),'[]'::jsonb) into removed_images
 from unnest(previous_paths) paths(path) where not (path=any(saved_paths));
 return jsonb_build_object('id',invoice_id,'removed_receipts',removed_payments||removed_images);
end $$;
revoke all on function public.save_expense_with_receipts(jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_expense_with_receipts(jsonb,uuid,jsonb) to authenticated;

alter function public.app_snapshot() rename to app_snapshot_before_expense_receipt_images;
alter function public.app_snapshot_before_expense_receipt_images() set schema private;
revoke all on function private.app_snapshot_before_expense_receipt_images() from public,anon,authenticated;

create function public.app_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 base jsonb := private.app_snapshot_before_expense_receipt_images();
 expense_rows jsonb;
begin
 select coalesce(jsonb_agg(
  entry.value || jsonb_build_object('proofs',
   (case when jsonb_typeof(entry.value->'proof')='object' then jsonb_build_array(entry.value->'proof') else '[]'::jsonb end)
   || images.proofs
  ) order by entry.ordinality
 ),'[]'::jsonb) into expense_rows
 from jsonb_array_elements(base->'expenses') with ordinality entry(value,ordinality)
 cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'type',r.mime_type,'path',r.path,'url','')
   order by r.position,r.id),'[]'::jsonb) as proofs
  from public.additional_expense_receipts r where r.expense_id=(entry.value->>'id')::uuid
 ) images;
 return jsonb_set(base,'{expenses}',expense_rows) || jsonb_build_object('expenseReceiptImages',true);
end $$;
revoke all on function public.app_snapshot() from public,anon,authenticated;
grant execute on function public.app_snapshot() to anon,authenticated;
notify pgrst,'reload schema';
commit;
