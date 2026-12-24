import {useId,useMemo,useState} from 'react';
import {useReducedMotion} from 'framer-motion';
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {money} from '../data';
import {monthStart,sumMoney} from '../lib/accounting';
import type {PaymentEntry} from '../lib/payment-ledger';
import './overview-monthly-chart.css';

const periodOptions=[6,12] as const;
const monthLabel=new Intl.DateTimeFormat('en-IN',{month:'short',timeZone:'UTC'});
const fullMonthLabel=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'});
const compactCurrency=new Intl.NumberFormat('en-IN',{
 style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:1,
});
const axisTick={fill:'var(--muted)',fontSize:11};

function buildSeries(entries:readonly PaymentEntry[],day:string,monthCount:number,category:string){
 const buckets=new Map<string,{amounts:number[];otherAmounts:number[]}>();
 for(let offset=1-monthCount;offset<=0;offset++){
  buckets.set(monthStart(day,offset).slice(0,7),{amounts:[],otherAmounts:[]});
 }
 for(const {payment,expense} of entries){
  if(category&&expense.category!==category)continue;
  const bucket=buckets.get(payment.date.slice(0,7));
  if(!bucket)continue;
  const amounts=category||expense.category==='Materials'?bucket.amounts:bucket.otherAmounts;
  amounts.push(payment.amount);
 }
 return Array.from(buckets,([month,{amounts,otherAmounts}])=>({
  month,amount:sumMoney(amounts),other:sumMoney(otherAmounts),
 }));
}

export default function OverviewMonthlyChart({entries,day}:{entries:readonly PaymentEntry[];day:string}){
 const headingId=useId();
 const gradientId=useId();
 const reduced=useReducedMotion();
 const [monthCount,setMonthCount]=useState<(typeof periodOptions)[number]>(6);
 const [category,setCategory]=useState('');
 const categories=useMemo(()=>Array.from(new Set(entries.map(({expense})=>expense.category))).sort(),[entries]);
 const activeCategory=categories.includes(category)?category:'';
 const series=useMemo(()=>buildSeries(entries,day,monthCount,activeCategory),[entries,day,monthCount,activeCategory]);
 const primaryLabel=activeCategory||'Materials';
 const primaryTotal=sumMoney(series.map(month=>month.amount));
 const otherTotal=sumMoney(series.map(month=>month.other));

 return <section className="monthly-spending" aria-labelledby={headingId}>
  <div className="monthly-spending-heading">
   <h2 id={headingId}>Monthly spending</h2>
   <div className="monthly-spending-controls">
    <div className="monthly-spending-periods" role="group" aria-label="Monthly spending period">
     {periodOptions.map(months=><button type="button" key={months} aria-pressed={monthCount===months}
      onClick={()=>setMonthCount(months)}>Last {months} months</button>)}
    </div>
    <select aria-label="Spending category" value={activeCategory} onChange={event=>setCategory(event.target.value)}>
     <option value="">All categories</option>
     {categories.map(name=><option key={name}>{name}</option>)}
    </select>
   </div>
  </div>
  {primaryTotal+otherTotal>0?<div className="monthly-spending-plot">
   <ResponsiveContainer width="100%" height="100%" minWidth={0}>
    <BarChart data={series} margin={{left:0,right:6,top:10,bottom:4}} barGap={4} maxBarSize={25} accessibilityLayer>
     <defs>
      <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
       <stop offset="0%" stopColor="#4588f2"/><stop offset="100%" stopColor="#1658d9"/>
      </linearGradient>
     </defs>
     <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#d3e2f0"/>
     <XAxis dataKey="month" axisLine={{stroke:'#ccdeee'}} tickLine={false} tick={axisTick}
      tickFormatter={month=>monthLabel.format(new Date(month+'-01T00:00:00Z'))} minTickGap={14} tickMargin={9}/>
     <YAxis width={48} axisLine={false} tickLine={false} tick={axisTick}
      tickFormatter={amount=>compactCurrency.format(amount)} tickCount={5}/>
     <Tooltip formatter={amount=>money(Number(amount))}
      labelFormatter={month=>fullMonthLabel.format(new Date(month+'-01T00:00:00Z'))}
      cursor={{fill:'#dcecf9',opacity:.55}} contentStyle={{borderRadius:8,border:'1px solid #d3e2f0',fontSize:12}}/>
     <Bar dataKey="amount" name={primaryLabel} fill={'url(#'+gradientId+')'} radius={[5,5,0,0]}
      isAnimationActive={!reduced} animationDuration={320}/>
     {!activeCategory&&<Bar dataKey="other" name="Other categories" fill="#bfd9f3" stroke="#75a4d1"
      radius={[5,5,0,0]} isAnimationActive={!reduced} animationDuration={320}/>}
    </BarChart>
   </ResponsiveContainer>
  </div>:<p className="monthly-spending-empty">No payments for this period and category.</p>}
  {primaryTotal+otherTotal>0&&<ul className="monthly-spending-legend" aria-label="Monthly spending totals">
   <li><span className="monthly-spending-key" aria-hidden="true"/>{primaryLabel} <strong>{money(primaryTotal)}</strong></li>
   {!activeCategory&&<li><span className="monthly-spending-key other" aria-hidden="true"/>Other categories <strong>{money(otherTotal)}</strong></li>}
  </ul>}
 </section>;
}
