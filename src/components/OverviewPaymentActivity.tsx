import {useId,useState} from 'react';
import {ArrowUpRight,Search} from 'lucide-react';
import {NavLink} from 'react-router-dom';
import type {DateBounds} from '../lib/accounting';
import {paymentHistoryLink} from '../lib/history-filters';
import type {PaymentEntry} from '../lib/payment-ledger';
import PaidToday from './PaidToday';
import PaymentPreview from './PaymentPreview';
import './overview-payment-activity.css';

const categories=['All','Materials','Contractor costs','Other'] as const;
type Category=(typeof categories)[number];

type Props={
 recentEntries:PaymentEntry[];
 todayEntries:PaymentEntry[];
 arrivals:PaymentEntry[];
 openPayment:(entry:PaymentEntry)=>void;
 day:string;
 bounds?:DateBounds;
 rangeCaption?:string;
};

export default function OverviewPaymentActivity({recentEntries,todayEntries,arrivals,openPayment,day,bounds,rangeCaption}:Props){
 const activityHeading=useId();
 const recentHeading=useId();
 const [query,setQuery]=useState('');
 const [category,setCategory]=useState<Category>('All');
 const search=query.trim().toLocaleLowerCase('en-IN');
 const filtered=category!=='All'||search!=='';
 const recent=recentEntries.filter(({expense,payment})=>{
  if(category!=='All'&&expense.category!==category)return false;
  const fields=[expense.title,expense.vendor,expense.material,expense.category,payment.method,
   ...(expense.items?.map(item=>item.material)??[])];
  return !search||fields.some(value=>value.toLocaleLowerCase('en-IN').includes(search));
 }).slice(0,5);

 return <section className="card overview-payment-feed dashboard-payment-activity" aria-labelledby={activityHeading}>
  <div className="dashboard-payment-heading">
   <h2 id={activityHeading}>Payment activity</h2>
   <NavLink className="dashboard-payment-history" to={paymentHistoryLink(bounds)}>View expense history<ArrowUpRight size={15} aria-hidden="true"/></NavLink>
  </div>
  <PaidToday entries={todayEntries} arrivals={arrivals} openPayment={openPayment} day={day}/>
  <section className="recent-payments overview-recent" aria-labelledby={recentHeading}>
   <div className="dashboard-recent-heading">
    <h3 id={recentHeading}>Recent payments</h3>
    {rangeCaption&&<p>{rangeCaption}</p>}
   </div>
   {recentEntries.length>0&&<div className="dashboard-payment-controls">
    <label className="dashboard-payment-search">
     <Search size={15} aria-hidden="true"/>
     <input type="search" aria-label="Search recent payments" placeholder="Search payments" value={query} onChange={event=>setQuery(event.target.value)}/>
    </label>
    <div className="dashboard-payment-categories" role="group" aria-label="Recent payment category">
     {categories.map(item=><button key={item} type="button" aria-pressed={item===category} onClick={()=>setCategory(item)}>{item}</button>)}
    </div>
   </div>}
   {recent.length>0?<ul className="recent-payment-list dashboard-recent-list">
    {recent.map(entry=><li key={entry.payment.id}><PaymentPreview entry={entry} open={openPayment} showDate showCategoryPhoto/></li>)}
   </ul>:<div className="dashboard-recent-empty">
    <p>{filtered?'No matching payments.':'No earlier payments in this range.'}</p>
    {filtered&&<button type="button" onClick={()=>{setQuery('');setCategory('All')}}>Clear filters</button>}
   </div>}
  </section>
 </section>;
}
