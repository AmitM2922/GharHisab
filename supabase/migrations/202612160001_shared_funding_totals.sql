begin;

alter function public.app_snapshot() rename to app_snapshot_before_shared_funding;
alter function public.app_snapshot_before_shared_funding() set schema private;
revoke all on function private.app_snapshot_before_shared_funding() from public,anon,authenticated;

create function public.app_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 snapshot jsonb := private.app_snapshot_before_shared_funding();
 month_start date := date_trunc('month',now() at time zone 'Asia/Kolkata')::date;
 project_funding jsonb;
begin
 if (snapshot->>'admin')::boolean then
  return snapshot;
 end if;

 -- The dashboard exposes project funding aggregates for its four date ranges.
 with periods(name,starts_on,ends_before) as (
  values
   ('All time',null::date,null::date),
   ('This month',month_start,(month_start+interval '1 month')::date),
   ('Last month',(month_start-interval '1 month')::date,month_start),
   ('Last 2 months',(month_start-interval '1 month')::date,(month_start+interval '1 month')::date)
 ), contributed_by_name as (
  select period.name as period_name, contribution.name, sum(contribution.amount) as amount
  from periods period
  join public.contributions contribution on period.starts_on is null
   or (contribution.date>=period.starts_on and contribution.date<period.ends_before)
  group by period.name, contribution.name
 ), contributed_by_period as (
  select period_name, jsonb_agg(jsonb_build_object('name',name,'amount',amount) order by name) as contributions
  from contributed_by_name
  group by period_name
 ), paid_by_period as (
  select period.name as period_name, sum(payment.amount) as spent,
   sum(payment.amount) filter (where expense.funding_source='Loan') as loan_used
  from periods period
  join public.payments payment on payment.amount>0 and (period.starts_on is null
   or (payment.date>=period.starts_on and payment.date<period.ends_before))
  join public.expenses expense on expense.id=payment.expense_id
  group by period.name
 )
 select jsonb_object_agg(period.name,jsonb_build_object(
  'contributions',coalesce(contributed.contributions,'[]'::jsonb),
  'spent',coalesce(paid.spent,0),
  'loanUsed',coalesce(paid.loan_used,0)
 )) into project_funding
 from periods period
 left join contributed_by_period contributed on contributed.period_name=period.name
 left join paid_by_period paid on paid.period_name=period.name;

 return snapshot || jsonb_build_object('projectFunding',project_funding);
end $$;

revoke all on function public.app_snapshot() from public,anon,authenticated;
grant execute on function public.app_snapshot() to anon,authenticated;
notify pgrst,'reload schema';
commit;
