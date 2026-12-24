import {contributorNames,contributorName,type ContributionSummary} from './lib/contributors';
import {useState} from 'react';
import {Plus,Wallet,Pencil,ChevronDown} from 'lucide-react';
import {money} from './data';
import {useWorkspace} from './app/Workspace';
import {today} from './lib/accounting';
import {displayDate} from './lib/history-filters';
import {Contribution} from './types';
import RecordEditor from './components/RecordEditor';
import {TableEmpty,TableFilters,TablePagination,TableSortHeader} from './components/TableControls';
import {useTableView} from './lib/table-view';

export default function FundingAnalytics({funding,admin}:{funding:ContributionSummary;admin:boolean}){
 const w=useWorkspace();
 const [editing,setEditing]=useState<Contribution|null|undefined>();
 const {funded,spent,balance,people,history,projectWide}=funding;
 const table=useTableView(people,person=>[person.name,person.share],0);
 const options:string[]=contributorNames.slice(1);
 if(editing&&!options.includes(editing.name))options.push(editing.name);

 return <>
 <section className="card contributions" id="people-contributions" tabIndex={-1} aria-labelledby="contributions-heading">
  <div className="section-heading"><h3 id="contributions-heading">People’s contributions</h3>{admin&&<button className="btn contribution-add" onClick={()=>setEditing(null)} aria-label="Add contribution"><Plus size={14}/>Add</button>}</div>
  <div className="contribution-overview">
   <div className="contribution-total">
    <span className="kpi-icon green"><Wallet size={19} aria-hidden="true"/></span>
    <div><small>{projectWide?'Balance':'Visible balance'}</small><strong data-shortfall={balance<0||undefined}>{money(balance)}</strong></div>
   </div>
   <dl className="contribution-summary">
    <div><dt>{projectWide?'Total funding':'Total contributed'}</dt><dd>{money(funded)}</dd></div>
    <div><dt>Total spent</dt><dd>{money(spent)}</dd></div>
   </dl>
  </div>
  <div className="contribution-people funding-workspace">
   <TableFilters {...table} searchLabel="Search sources" filterLabel="Source"/>
   <div className="table-viewport">
    <table className="workspace-data-table" aria-label="Funding by source">
     <thead><tr>
      <TableSortHeader label="Source" column={0} sort={table.sort} changeSort={table.changeSort}/>
      <TableSortHeader label={projectWide?'Contribution share':'Contributed'} column={1} sort={table.sort} changeSort={table.changeSort} numeric/>
     </tr></thead>
     <tbody>{table.rows.map(person=><tr key={person.name}>
      <th scope="row">{person.name}</th>
      <td className="table-numeric">{money(person.share)}{projectWide&&person.name==='Loan'&&person.contributed>0&&<small>{money(person.contributed)} received</small>}</td>
     </tr>)}</tbody>
    </table>
   </div>
   {!table.rows.length&&<TableEmpty title="No matching sources" description="Try another search or clear the filters." clear={table.clear}/>}
   <TablePagination {...table} count={table.filteredRows.length}/>
  </div>
  {history.length>0&&<details className="contribution-history"><summary>Contribution history<ChevronDown size={15}/></summary>
   <div className="contribution-history-list">{[...history].sort((a,b)=>b.date.localeCompare(a.date)).map(c=><div className="contribution-history-row" key={c.id}><span>{contributorName(c.name)}<small>{displayDate(c.date)}</small></span><strong>{money(c.amount)}</strong>{admin&&<button className="icon-btn" aria-label={"Edit "+c.name+"'s contribution on "+c.date} onClick={()=>setEditing(c)}><Pencil size={12}/></button>}</div>)}</div>
  </details>}
 </section>
 {editing!==undefined&&admin&&<RecordEditor title={editing?'Edit contribution':'Add contribution'} initial={editing?{...editing}:{date:today(),is_public:true}} fields={[{key:'name',label:'Contributor name',type:'select',options,required:true},{key:'date',label:'Contribution date',type:'date',required:true},{key:'amount',label:'Amount contributed (₹)',type:'number',min:.01,max:999999999,step:'.01',required:true},{key:'is_public',label:'Allow public viewers to see this contribution',type:'checkbox'}]} save={(p,key)=>w.saveRecord('contributions',p,key)} remove={editing?()=>w.remove('contributions',editing.id):undefined} close={()=>setEditing(undefined)}/>}</>
}
