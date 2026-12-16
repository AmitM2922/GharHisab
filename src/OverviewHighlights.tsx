import {useMemo,type ReactNode} from 'react';
import {ArrowUpRight,CalendarDays,ChartPie,ChevronDown,Clock3,History,ReceiptText,Wallet} from 'lucide-react';
import {NavLink} from 'react-router-dom';
import {money} from './data';
import {dateRanges,periodBounds,sumMoney,totals} from './lib/accounting';
import type {ContributionSummary} from './lib/contributors';
import {displayBounds,paymentHistoryLink} from './lib/history-filters';
import {latestPayment,type PaymentEntry} from './lib/payment-ledger';
import type {Snapshot} from './types';
import PaidToday from './components/PaidToday';
import CategoryPhoto from './components/CategoryPhoto';
import PaymentPreview from './components/PaymentPreview';

const categoryColors:Record<string,string>={
 Materials:'var(--chart-materials)',
 'Contractor costs':'var(--chart-contractors)',
 Other:'var(--chart-other)',
};

type Props={
 data:Snapshot;
 projectFunding:ContributionSummary;
 day:string;
 range:string;
 setRange:(range:string)=>void;
 onPending:()=>void;
 entries:PaymentEntry[];
 todayEntries:PaymentEntry[];
 arrivals:PaymentEntry[];
 openPayment:(entry:PaymentEntry)=>void;
 children:ReactNode;
};

export default function OverviewHighlights({data,projectFunding,day,range,setRange,onPending,entries,todayEntries,arrivals,openPayment,children}:Props){
 const {balance,spent}=projectFunding;
 const {pending}=totals(data.expenses);
 const pendingCount=data.expenses.filter(expense=>expense.amount>expense.paid).length;
 const selected=periodBounds(range,day);
 const previous=periodBounds(range,day,true);
 const ordered=useMemo(()=>[...entries].sort(latestPayment),[entries]);
 const periodPayments=selected?ordered.filter(({payment})=>payment.date>=selected.from&&payment.date<=selected.to):ordered;
 const {date:lastDate} = ordered[0]?.payment??{};
 const {date:firstDate} = ordered.at(-1)?.payment??{};
 const bounds=selected??(firstDate&&lastDate?{from:firstDate,to:lastDate}:undefined);
 const rangePaid=sumMoney(periodPayments.map(({payment})=>payment.amount));
 const previousPaid=previous&&sumMoney(entries.filter(({payment})=>payment.date>=previous.from&&payment.date<=previous.to).map(({payment})=>payment.amount));
 const grouped=new Map<string,number[]>();
 for(const {payment,expense} of periodPayments){
  const values=grouped.get(expense.category)??[];
  values.push(payment.amount);
  grouped.set(expense.category,values);
 }
 const categories=[...grouped].map(([name,amounts])=>({name,amount:sumMoney(amounts)}))
  .sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name));
 let start=0;
 const allocation=categories.map(({name,amount})=>{
  const share=rangePaid>0?amount/rangePaid*100:0;
  const end=start+share;
  const color=categoryColors[name]??'var(--chart-neutral)';
  const stop=`${color} ${start}% ${end}%`;
  start=end;
  return {name,amount,color,share,stop};
 });
 const ring=rangePaid>0?`conic-gradient(from -90deg, ${allocation.map(item=>item.stop).join(', ')})`:undefined;
 const recent=periodPayments.filter(({payment})=>payment.date!==day).slice(0,4);
 const rangeCaption=bounds?displayBounds(bounds):range;
 const comparison=previousPaid?Math.round((rangePaid-previousPaid)/previousPaid*100):undefined;
 const comparisonCopy=comparison===undefined?null:comparison===0?'About the same':
  `${Math.abs(comparison).toLocaleString('en-IN')}% ${comparison>0?'higher':'lower'}`;

 function viewContributions(){
  const section=document.getElementById('people-contributions');
  section?.focus({preventScroll:true});
  section?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }

 return <div className="overview-layout">
  <section className="overview-summary" aria-label="Project finances">
   <div className="overview-total" data-shortfall={balance<0}>
    <div className="overview-total-heading"><span className="overview-metric-icon"><Wallet size={18} aria-hidden="true"/></span><h2>Balance</h2></div>
    <strong key={balance} className="overview-amount overview-balance-value">{money(balance)}</strong>
    <div className="overview-total-actions">
     <button type="button" className="overview-balance-action" onClick={viewContributions}>View contributions<ArrowUpRight size={15} aria-hidden="true"/></button>
     {!data.admin&&<small>Visible records</small>}
    </div>
   </div>
   <div className="overview-summary-metrics">
    <NavLink className="overview-metric" to={paymentHistoryLink()} aria-description="View all completed payments">
     <span className="overview-metric-heading"><span className="overview-metric-icon"><ReceiptText size={18} aria-hidden="true"/></span>Total spent</span>
     <strong key={spent} className="overview-amount spent-value">{money(spent)}</strong>
     <small>{entries.length} recorded {entries.length===1?'payment':'payments'}</small>
     <ArrowUpRight className="metric-arrow" size={17} aria-hidden="true"/>
    </NavLink>
    <button type="button" className="overview-metric" onClick={onPending} aria-label="View pending dues records" aria-describedby="overview-pending-total">
     <span className="overview-metric-heading"><span className="overview-metric-icon overview-due-icon"><Clock3 size={18} aria-hidden="true"/></span>Pending dues</span>
     <strong key={pending} id="overview-pending-total" className="overview-amount">{money(pending)}</strong>
     <small>{pendingCount} open {pendingCount===1?'expense':'expenses'}</small>
     <ArrowUpRight className="metric-arrow" size={17} aria-hidden="true"/>
    </button>
   </div>
  </section>

  <div className="overview-insights">
  <section className="card overview-payment-feed" aria-labelledby="payment-activity-heading">
   <div className="overview-section-head activity-heading">
    <h2 id="payment-activity-heading">Payment activity</h2>
    <NavLink className="overview-history-link" to={paymentHistoryLink(bounds)}>View expense history<ArrowUpRight size={15} aria-hidden="true"/></NavLink>
   </div>
   <PaidToday entries={todayEntries} arrivals={arrivals} openPayment={openPayment} day={day}/>
   <section className="recent-payments overview-recent" aria-labelledby="recent-heading">
    <div className="recent-payment-head">
     <History size={17} aria-hidden="true"/>
     <div><h3 id="recent-heading">Recent payments</h3>{selected&&<p>{rangeCaption}</p>}</div>
    </div>
    {recent.length?<ul className="recent-payment-list">
     {recent.map(entry=><li key={entry.payment.id}><PaymentPreview entry={entry} open={openPayment} showDate/></li>)}
    </ul>:<p className="overview-empty">No earlier payments in this range.</p>}
   </section>
  </section>

  <div className="overview-analysis">
   <section className="card spending-card overview-categories" aria-labelledby="categories-heading">
    <div className="overview-section-head">
     <div><h2 id="categories-heading">Where the money went</h2><p>{rangeCaption}</p></div>
     <label className="overview-range">
      <CalendarDays aria-hidden="true" size={16}/>
      <select aria-label="Date range" value={range} onChange={event=>setRange(event.target.value)}>
       {dateRanges.map(option=><option key={option}>{option}</option>)}
      </select>
      <ChevronDown aria-hidden="true" size={15}/>
     </label>
    </div>
    <div className="overview-allocation">
     <div className="overview-ring" style={{backgroundImage:ring}}>
      <div className="overview-range-total"><small>Paid in this range</small><strong key={rangePaid} className="overview-amount">{money(rangePaid)}</strong></div>
     </div>
     {selected&&<button className="overview-text-button" type="button" onClick={()=>setRange('All time')}>Clear period</button>}
    </div>
    {allocation.length>0?<ul className="spending-bars">
     {allocation.map(({name,amount,share,color})=>{
      const percent=`${Math.round(share)}%`;
      return <li key={name}>
       <NavLink to={paymentHistoryLink(bounds,name)} className="category-drill"
        aria-label={`${name} ${money(amount)}`} aria-description={`${percent} of spending`}>
        <CategoryPhoto category={name}/>
        <span className="category-data"><span>{name}</span><small><i aria-hidden="true" style={{background:color}}/>{percent} of spending</small></span>
        <strong className="category-amount">{money(amount)}</strong>
        <ArrowUpRight className="category-action" size={16} aria-hidden="true"/>
       </NavLink>
      </li>})}
    </ul>:<p className="overview-empty"><ChartPie size={18} aria-hidden="true"/>No payments in this range.</p>}
   </section>

   {previous&&selected&&<section className="card overview-comparison" aria-labelledby="comparison-heading">
    <div className="overview-section-head"><div><h2 id="comparison-heading">Compare periods</h2></div></div>
    <div className="comparison-data">
     <NavLink to={paymentHistoryLink(selected)}><small>Selected range · {displayBounds(selected)}</small><strong>{money(rangePaid)}</strong></NavLink>
     <NavLink to={paymentHistoryLink(previous)}><small>Previous range · {displayBounds(previous)}</small><strong>{money(previousPaid??0)}</strong></NavLink>
     {comparisonCopy&&<span>{comparisonCopy}</span>}
    </div>
   </section>}
  </div>
  </div>
  {children}
 </div>;
}
