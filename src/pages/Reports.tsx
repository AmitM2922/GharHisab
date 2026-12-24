import type {ContributionSummary} from '../lib/contributors';
import {materialTotals} from '../lib/materials';
import {useEffect,useState} from 'react';
import {flushSync} from 'react-dom';
import {Download,FileChartColumn,Printer} from 'lucide-react';
import {useWorkspace} from '../app/Workspace';
import {Expense,money} from '../data';
import {downloadCsv,inPeriod,sumMoney} from '../lib/accounting';
import {useTableView,type TableValue} from '../lib/table-view';
import {TableEmpty,TableFilters,TablePagination,TableSortHeader,useTableScroll} from '../components/TableControls';
import type {Snapshot} from '../types';

const reportTypes=['Daily expenses','Weekly expenses','Monthly expenses','Category expenses','Material purchases','Material consumption','Contractor costs','Vendor spending','Payment history','Pending dues','Contributions','Contribution history'] as const;
type ReportType=typeof reportTypes[number];
type ReportData={headings:string[];rows:TableValue[][]};

const filterLabels:Record<ReportType,string>={
 'Daily expenses':'Date',
 'Weekly expenses':'Week',
 'Monthly expenses':'Month',
 'Category expenses':'Category',
 'Material purchases':'Unit',
 'Material consumption':'Material',
 'Contractor costs':'Vendor',
 'Vendor spending':'Vendor',
 'Payment history':'Method',
 'Pending dues':'Vendor',
 'Contributions':'Source',
 'Contribution history':'Contributor',
};
const filterColumns:Partial<Record<ReportType,number>>={
 'Material purchases':1,'Material consumption':1,'Contractor costs':2,'Payment history':2,
 'Pending dues':2,'Contribution history':1,
};

function reportData(report:ReportType,expenses:Expense[],range:string,funding:ContributionSummary,data:Snapshot,admin:boolean):ReportData{
 const current=inPeriod(range);
 switch(report){
  case 'Material purchases':
   return {
    headings:['Material','Unit','Purchased quantity','Purchase cost (INR)'],
    rows:materialTotals(expenses).map(m=>[m.name,m.amountOnly?'—':m.unit,m.amountOnly?'—':m.quantity,m.cost]),
   };
  case 'Material consumption':{
   const materials=new Map(data.materials.map(item=>[item.id,item]));
   return {
    headings:['Date','Material','Quantity','Unit','Activity / location'],
    rows:data.consumption.filter(c=>current(c.date)).map(c=>{
     const material=materials.get(c.material_id);
     return [c.date,material?.name??'',c.quantity,material?.unit??'',c.location];
    }),
   };
  }
  case 'Payment history':{
   const invoices=new Map(data.expenses.map(item=>[item.id,item.title]));
   return {
    headings:['Date','Expense','Method','Paid (INR)'],
    rows:data.payments.filter(p=>current(p.date)).map(p=>[p.date,invoices.get(p.expense_id)??'',p.method,p.amount]),
   };
  }
  case 'Contributions':
   return {
    headings:['Source',funding.projectWide?'Contribution share (INR)':'Contributed (INR)',...(admin?['Spent (INR)']:[])],
    rows:funding.people.map(person=>[person.name,person.share,...(admin?[person.spent]:[])]),
   };
  case 'Contribution history':
   return {headings:['Date','Contributor','Recorded amount (INR)'],rows:funding.history.map(c=>[c.date,c.name,c.amount])};
  case 'Contractor costs':
  case 'Pending dues':
   return {
    headings:['Date','Expense','Vendor','Incurred (INR)','Paid (INR)','Pending (INR)'],
    rows:expenses.filter(e=>report==='Contractor costs'?e.category==='Contractor costs':e.paid<e.amount)
     .map(e=>[e.date,e.title,e.vendor,e.amount,e.paid,sumMoney([e.amount,-e.paid])]),
   };
  default:{
   const aggregates=new Map<string,{amount:number[];paid:number[]}>();
   for(const expense of expenses){
    let key=expense.date;
    if(report==='Weekly expenses'){
     const monday=new Date(expense.date+'T12:00:00Z');
     monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()+6)%7));
     key=monday.toISOString().slice(0,10)+' (week)';
    }
    if(report==='Monthly expenses')key=expense.date.slice(0,7);
    if(report==='Category expenses')key=expense.category;
    if(report==='Vendor spending')key=expense.vendor;
    const row=aggregates.get(key)??{amount:[],paid:[]};
    row.amount.push(expense.amount);
    row.paid.push(expense.paid);
    aggregates.set(key,row);
   }
   return {
    headings:['Group','Incurred (INR)','Paid (INR)','Pending (INR)'],
    rows:[...aggregates].sort(([a],[b])=>a.localeCompare(b)).map(([key,row])=>[
     key,sumMoney(row.amount),sumMoney(row.paid),sumMoney([...row.amount,...row.paid.map(value=>-value)]),
    ]),
   };
  }
 }
}

export default function Reports({expenses,range,funding}:{expenses:Expense[];range:string;funding:ContributionSummary}){
 const {data,admin}=useWorkspace();
 const [report,setReport]=useState<ReportType>(reportTypes[0]);
 if(!data)return null;
 return <ReportWorkspace key={report} report={report} setReport={setReport} range={range} funding={funding} admin={admin}
  {...reportData(report,expenses,range,funding,data,admin)}/>;
}

function ReportWorkspace({report,setReport,range,headings,rows,funding,admin}:ReportData&{
 report:ReportType;setReport:(report:ReportType)=>void;range:string;funding:ContributionSummary;admin:boolean;
}){
 const table=useTableView(rows,row=>row,filterColumns[report]??0);
 const [printing,setPrinting]=useState(false);
 const viewport=useTableScroll(JSON.stringify([table.page,table.size,table.sort,table.query,table.filter]));
 useEffect(()=>{
  const beforePrint=()=>flushSync(()=>setPrinting(true));
  const afterPrint=()=>setPrinting(false);
  window.addEventListener('beforeprint',beforePrint);
  window.addEventListener('afterprint',afterPrint);
  return ()=>{
   window.removeEventListener('beforeprint',beforePrint);
   window.removeEventListener('afterprint',afterPrint);
  };
 },[]);
 const contributionReport=report==='Contributions';
 const totalColumns=headings.map((heading,index)=>heading.includes('(INR)')?
  sumMoney(table.filteredRows.map(row=>Number(row[index]))):null);
 const wideTable=headings.length>4;
 const filtered=Boolean(table.query.trim()||table.filter);
 const totalLabel=filtered?'Filtered totals':'Totals';
 const exportReport=()=>{
  const csvRows=[headings,...table.filteredRows,[totalLabel,...totalColumns.slice(1).map(value=>value??'')]];
  if(contributionReport){
   csvRows.push(funding.projectWide?['Total funding (INR)',funding.funded]:['Total spent (INR)',funding.spent]);
   csvRows.push(['Balance (INR)',funding.balance]);
  }
  downloadCsv('gharhisab-'+report.toLowerCase().replaceAll(' ','-'),csvRows);
 };

 return <section className="card report-panel report-workspace">
  <div className="report-workspace-head">
   <div className="ledger-heading">
    <span className="ledger-heading-icon" aria-hidden="true"><FileChartColumn size={20}/></span>
    <div><h2>{report}</h2><p>{range} · INR</p></div>
   </div>
   <div className="report-workspace-actions">
    <label className="report-type-field">Report type<select value={report} onChange={event=>setReport(event.target.value as ReportType)}>
     {reportTypes.map(type=><option key={type}>{type}</option>)}
    </select></label>
    <button className="btn" onClick={exportReport}><Download size={16}/>Download report</button>
    <button className="btn" onClick={()=>window.print()}><Printer size={16}/>Print</button>
   </div>
  </div>
  {contributionReport&&<p className="report-allocation-note report-workspace-balance">{funding.projectWide?'Balance':'Visible balance'} <strong>{money(funding.balance)}</strong>
   {funding.projectWide?<> · Total funding {money(funding.funded)}</>:<> · Total spent {money(funding.spent)}</>}
   {admin&&funding.hasUnassignedPayments&&<><br/>Payments on expenses without a source are counted under Amit.</>}
  </p>}
  <TableFilters {...table} searchLabel="Search report" filterLabel={filterLabels[report]}/>
  <div ref={viewport} className={wideTable?'report-scroll report-scroll-wide table-viewport':'report-scroll table-viewport'} role="region" aria-label={report+' table'} tabIndex={0}>
   <table className="workspace-data-table" aria-label={report}>
    <thead><tr>{headings.map((heading,index)=><TableSortHeader key={heading} label={heading} column={index}
     sort={table.sort} changeSort={table.changeSort} numeric={heading.includes('(INR)')}/>)}</tr></thead>
    <tbody>{(printing?table.filteredRows:table.rows).map((row,index)=><tr key={index}>{row.map((value,column)=>{
     const currency=headings[column].includes('(INR)');
     return <td key={column} className={currency?'table-numeric':undefined}>
      {currency?money(Number(value)):typeof value==='number'?value.toLocaleString('en-IN'):value}
     </td>;
    })}</tr>)}</tbody>
    {table.rows.length>0&&<tfoot><tr>{headings.map((heading,index)=><td key={heading} className={index?'table-numeric':undefined}>
     <strong>{index===0?totalLabel:totalColumns[index]!==null?money(totalColumns[index]!):''}</strong>
    </td>)}</tr></tfoot>}
   </table>
  </div>
  {!table.rows.length&&<TableEmpty title={filtered?'No matching report records':'No records in this period'}
   description={filtered?'Try another search or clear the filters.':'Choose another date range or report.'} clear={filtered?table.clear:undefined}/>}
  <TablePagination {...table} count={table.filteredRows.length}/>
 </section>;
}
