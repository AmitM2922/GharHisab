begin;

create or replace function public.save_expense_with_payments(p jsonb, request_id uuid, payment_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 invoice_id uuid;
 change jsonb;
 saved_payment public.payments;
 target_payment_id uuid;
 paid_amount numeric;
 removed_receipts jsonb := '[]'::jsonb;
begin
 perform private.require_admin();
 if nullif(p->>'id','') is null or jsonb_typeof(payment_changes) is distinct from 'array' then
  raise exception 'Payment changes require an existing expense and a list of payments';
 end if;

 invoice_id := public.save_expense(p, request_id);
 for change in select value from jsonb_array_elements(payment_changes) loop
  target_payment_id := nullif(change->>'id','')::uuid;
  paid_amount := (change->>'amount')::numeric;
  if paid_amount is null or paid_amount<0 or paid_amount>999999999 or paid_amount<>round(paid_amount,2) then
   raise exception 'Enter a valid payment amount';
  end if;

  if target_payment_id is null then
   if paid_amount=0 then raise exception 'New payments must be positive'; end if;
   perform public.save_payment(jsonb_build_object(
    'expense_id',invoice_id,'date',change->'date','amount',paid_amount,'method',change->'method'
   ), gen_random_uuid());
  else
   select * into saved_payment from public.payments pmt where pmt.id=target_payment_id and pmt.expense_id=invoice_id;
   if not found or saved_payment.version is distinct from (change->>'version')::integer then
    raise exception 'This payment changed in another session. Refresh before editing.';
   end if;
   if paid_amount=0 then
    removed_receipts := removed_receipts || coalesce((
     select jsonb_agg(r.path) from public.payment_receipts r where r.payment_id=saved_payment.id
    ),'[]'::jsonb);
    perform public.delete_record('payments',saved_payment.id);
   else
    perform public.save_payment(jsonb_build_object(
     'id',saved_payment.id,'version',saved_payment.version,'expense_id',invoice_id,
     'date',change->'date','amount',paid_amount,'method',change->'method',
     'reference',saved_payment.reference,'notes',saved_payment.notes
    ), gen_random_uuid());
   end if;
  end if;
 end loop;
 return jsonb_build_object('id',invoice_id,'removed_receipts',removed_receipts);
end $$;

revoke all on function public.save_expense_with_payments(jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_expense_with_payments(jsonb,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
