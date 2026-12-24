import {lazy,Suspense,useMemo,useState,type PointerEvent,type ReactNode} from 'react';
import {ArrowUpRight,CalendarDays,ChartPie,ChevronDown,Clock3,FileChartColumn,Pause,Play,RefreshCw,Users} from 'lucide-react';
import {NavLink} from 'react-router-dom';
import {money} from './data';
import {dateRanges,periodBounds,sumMoney,totals} from './lib/accounting';
import type {ContributionSummary} from './lib/contributors';
import {displayBounds,displayDate,paymentHistoryLink} from './lib/history-filters';
import {latestPayment,type PaymentEntry} from './lib/payment-ledger';
import type {Snapshot} from './types';
import CategoryPhoto from './components/CategoryPhoto';
import OverviewPaymentActivity from './components/OverviewPaymentActivity';
import projectIllustration from './assets/project-bungalow.webp';

const OverviewMonthlyChart=lazy(()=>import('./components/OverviewMonthlyChart'));

function ProjectIllustration(){
 const [paused,setPaused]=useState(false);
 const action=paused?'Play house animation':'Pause house animation';

 function tilt(event:PointerEvent<HTMLDivElement>){
  if(paused||event.pointerType==='touch')return;
  const art=event.currentTarget;
  const bounds=art.getBoundingClientRect();
  const x=(event.clientX-bounds.left)/bounds.width-.5;
  const y=(event.clientY-bounds.top)/bounds.height-.5;
  art.style.setProperty('--house-pitch',(-y*12)+'deg');
  art.style.setProperty('--house-yaw',(x*18)+'deg');
 }

 function resetTilt(event:PointerEvent<HTMLDivElement>){
  event.currentTarget.style.removeProperty('--house-pitch');
  event.currentTarget.style.removeProperty('--house-yaw');
 }

 return <div className="overview-hero-art" data-paused={paused}
  onPointerMove={tilt} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
  <div className="overview-house-tilt">
   <img className="overview-project-illustration" src={projectIllustration}
    width={1536} height={1024} alt="" fetchPriority="high" decoding="async" draggable={false}/>
  </div>
  <button type="button" className="house-motion-control" aria-label={action} title={action}
   onClick={()=>setPaused(value=>!value)}>
   {paused?<Play size={15} aria-hidden="true"/>:<Pause size={15} aria-hidden="true"/>}
  </button>
 </div>;
}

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
 onRefresh:()=>void;
 refreshing:boolean;
 entries:PaymentEntry[];
 todayEntries:PaymentEntry[];
 arrivals:PaymentEntry[];
 openPayment:(entry:PaymentEntry)=>void;
 children:ReactNode;
};

export default function OverviewHighlights({data,projectFunding,day,range,setRange,onPending,onRefresh,refreshing,entries,todayEntries,arrivals,openPayment,children}:Props){
 const {balance,spent,projectWide}=projectFunding;
 const showingPublicPayments=!data.admin&&projectWide;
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
 const recent=periodPayments.filter(({payment})=>payment.date!==day);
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
  <section className="card overview-hero" aria-labelledby="overview-project-title">
   <div className="overview-hero-content">
    <p className="overview-project-meta"><NavLink to="/project">{data.project.stage}</NavLink><span aria-hidden="true">·</span><time dateTime={day}>{displayDate(day)}</time></p>
    <h1 id="overview-project-title">{data.project.name}</h1>
    <section className="overview-summary" aria-label="Project finances">
     <div className="overview-total" data-shortfall={balance<0}>
      <div className="overview-total-heading"><h2>Balance</h2><strong key={balance} className="overview-amount overview-balance-value">{money(balance)}</strong></div>
      <div className="overview-total-actions">
       <button type="button" className="overview-balance-action" onClick={viewContributions}>View contributions<ArrowUpRight size={15} aria-hidden="true"/></button>
       {!projectWide&&<small>Visible records</small>}
      </div>
     </div>
     <div className="overview-summary-metrics">
      <NavLink className="overview-metric" to={paymentHistoryLink()} aria-description={showingPublicPayments?'View completed payments in public records':'View all completed payments'}>
       <span className="overview-metric-heading">Total spent</span>
       <strong key={spent} className="overview-amount spent-value">{money(spent)}</strong>
       <small>{entries.length} {showingPublicPayments?'visible':'recorded'} {entries.length===1?'payment':'payments'}</small>
       <ArrowUpRight className="metric-arrow" size={17} aria-hidden="true"/>
      </NavLink>
      <button type="button" className="overview-metric" onClick={onPending} aria-label="View pending dues records" aria-describedby="overview-pending-total">
       <span className="overview-metric-heading">Pending dues</span>
       <strong key={pending} id="overview-pending-total" className="overview-amount">{money(pending)}</strong>
       <small><Clock3 size={13} aria-hidden="true"/>{pendingCount} open {pendingCount===1?'expense':'expenses'}</small>
       <ArrowUpRight className="metric-arrow" size={17} aria-hidden="true"/>
      </button>
     </div>
    </section>
    <div className="overview-hero-actions">
     <NavLink className="btn" to="/reports"><FileChartColumn size={16} aria-hidden="true"/>View reports</NavLink>
     <NavLink className="btn" to="/vendors"><Users size={16} aria-hidden="true"/>Vendor payments</NavLink>
     <button className={refreshing?'icon-btn refresh spinning':'icon-btn refresh'} type="button" aria-label="Refresh records" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} aria-hidden="true"/></button>
    </div>
   </div>
   <ProjectIllustration/>
  </section>

  <div className="overview-insights">
   <OverviewPaymentActivity recentEntries={recent} todayEntries={todayEntries} arrivals={arrivals} openPayment={openPayment} day={day} bounds={bounds} rangeCaption={selected?rangeCaption:undefined}/>

   <div className="overview-analysis">
    <section className="card spending-card overview-categories" aria-labelledby="categories-heading">
     <Suspense fallback={<p className="overview-chart-loading" role="status">Loading monthly spending…</p>}>
      <OverviewMonthlyChart entries={entries} day={day}/>
     </Suspense>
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
      <div className="overview-range-total"><small>{showingPublicPayments?'Visible payments in this range':'Paid in this range'}</small><strong key={rangePaid} className="overview-amount">{money(rangePaid)}</strong></div>
      {selected&&<button className="overview-text-button" type="button" onClick={()=>setRange('All time')}>Clear period</button>}
     </div>
     {categories.length>0?<ul className="spending-bars">
      {categories.map(({name,amount})=>{
       const percent=`${Math.round(amount/rangePaid*100)}%`;
       const color=categoryColors[name]??'var(--chart-neutral)';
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
