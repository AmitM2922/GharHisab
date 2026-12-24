import {useId} from 'react';
import {useReducedMotion} from 'framer-motion';
import {AreaChart,Area,BarChart,Bar,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid} from 'recharts';
import {ChartNoAxesCombined,Wallet} from 'lucide-react';
import {format} from 'date-fns';
import {money,type Expense} from './data';
import {sumMoney} from './lib/accounting';
import './pages/workspaces.css';

const categories=[
 {name:'Materials',color:'var(--chart-materials)'},
 {name:'Contractor costs',color:'var(--chart-contractors)'},
 {name:'Other',color:'var(--chart-other)'},
];
const compactCurrency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',notation:'compact',maximumFractionDigits:1});
const axisTick={fill:'var(--muted)',fontSize:11};

export default function Charts({expenses,trend=false,basis='paid'}:{expenses:Expense[];trend?:boolean;basis?:'paid'|'incurred'}){
 const reduced=useReducedMotion();
 const gradientId=useId();
 const value=(expense:Expense)=>basis==='paid'?expense.paid:expense.amount;
 const amountLabel=basis==='paid'?'Amount paid':'Invoice value';
 const heading=trend?(basis==='paid'?'Cumulative payments':'Cumulative invoice costs'):'Monthly spending';
 const amounts=categories.map(category=>({...category,value:sumMoney(expenses.filter(expense=>expense.category===category.name).map(value))}));
 const total=sumMoney(expenses.map(value));
 const periods=new Map<string,Expense[]>();
 for(const expense of expenses){
  const date=trend?expense.date:expense.date.slice(0,7);
  const period=periods.get(date)??[];
  period.push(expense);
  periods.set(date,period);
 }
 let cumulative=0;
 const series=[...periods].sort(([a],[b])=>a.localeCompare(b)).map(([date,period])=>{
  if(trend){
   cumulative=sumMoney([cumulative,...period.map(value)]);
   return {label:format(new Date(date+'T12:00:00'),'d MMM yy'),amount:cumulative};
  }
  return {label:format(new Date(date+'-01T12:00:00'),'MMM yy'),...Object.fromEntries(categories.map(category=>[category.name,sumMoney(period.filter(expense=>expense.category===category.name).map(value))]))};
 });
 const chartAxes=<>
  <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="var(--control-border)"/>
  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} minTickGap={26} dy={8}/>
  <YAxis width={53} axisLine={false} tickLine={false} tick={axisTick} tickFormatter={(amount:number)=>compactCurrency.format(amount)}/>
  <Tooltip formatter={(amount)=>money(Number(amount))} contentStyle={{borderRadius:8,border:'1px solid var(--control-border)',background:'var(--surface)',color:'var(--ink)',boxShadow:'var(--panel-shadow)',fontSize:12}}/>
 </>;

 return <div className="report-visuals">
  <section className="card report-trend" aria-labelledby="report-trend-heading">
   <div className="report-visual-head">
    <span className="workspace-record-icon"><ChartNoAxesCombined size={21} aria-hidden="true"/></span>
    <div className="workspace-heading"><h2 id="report-trend-heading">{heading}</h2><p>{basis==='paid'?'Recorded payments by invoice date':'Invoice values including pending dues'}</p></div>
   </div>
   {expenses.length>0?<div className="report-trend-plot">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
     {trend?<AreaChart data={series} margin={{left:0,right:15,top:12,bottom:8}} accessibilityLayer>
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={.24}/><stop offset="100%" stopColor="var(--accent)" stopOpacity={.04}/></linearGradient></defs>
      {chartAxes}
      <Area dataKey="amount" name={amountLabel} stroke="var(--accent)" strokeWidth={2.5} fill={'url(#'+gradientId+')'} isAnimationActive={!reduced} animationDuration={360} type="monotone" dot={series.length===1} activeDot={{r:5}}/>
     </AreaChart>:<BarChart data={series} maxBarSize={42} margin={{left:0,right:15,top:12,bottom:8}} accessibilityLayer>
      {chartAxes}
      {categories.map(category=><Bar key={category.name} dataKey={category.name} stackId="category" fill={category.color} isAnimationActive={!reduced} animationDuration={360}/>)}
     </BarChart>}
    </ResponsiveContainer>
   </div>:<div className="workspace-empty"><ChartNoAxesCombined size={24} aria-hidden="true"/><h3>No expenses in this period</h3><p>Select another date range to see invoice activity.</p></div>}
  </section>

  <section className="card report-breakdown" aria-labelledby="report-breakdown-heading">
   <div className="report-visual-head">
    <span className="workspace-record-icon"><Wallet size={20} aria-hidden="true"/></span>
    <div className="workspace-heading"><h2 id="report-breakdown-heading">{basis==='paid'?'Expense breakdown':'Invoice breakdown'}</h2><p>{basis==='paid'?'Paid amounts by category':'Incurred amounts by category'}</p></div>
   </div>
   <div className="report-breakdown-total"><span>{basis==='paid'?'Total paid':'Total invoice value'}</span><strong>{money(total)}</strong></div>
   <ul className="report-share-list">
    {amounts.map(category=>{
     const share=total?category.value/total*100:0;
     return <li key={category.name}>
      <div><strong>{category.name}</strong><span>{money(category.value)}</span></div>
      <div><span className="report-share-track" aria-hidden="true"><span style={{width:share+'%',backgroundColor:category.color}}/></span><small>{Math.round(share)}%</small></div>
     </li>;
    })}
   </ul>
  </section>
 </div>;
}
