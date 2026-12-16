import {useMemo,useState} from 'react';
import {ArrowUpRight,Building2,ChevronDown,Contact,LockKeyhole,Pencil,Plus,Search,UsersRound} from 'lucide-react';
import {useWorkspace} from '../app/Workspace';
import RecordEditor from '../components/RecordEditor';
import {money} from '../data';
import {sumMoney,totals} from '../lib/accounting';
import {displayDate} from '../lib/history-filters';
import type {Vendor} from '../types';
import './workspaces.css';

export default function VendorsPage({view}:{view:(name:string)=>void}){
 const w=useWorkspace();
 const {vendors,expenses}=w.data!;
 const [editing,setEditing]=useState<Vendor|null|undefined>();
 const [search,setSearch]=useState('');
 const [openOnly,setOpenOnly]=useState(false);
 const query=search.trim().toLocaleLowerCase();

 const directory=useMemo(()=>vendors.map(vendor=>{
  const records=expenses.filter(expense=>expense.vendorId===vendor.id);
  return {vendor,records,...totals(records),last:records.map(expense=>expense.date).sort().at(-1)};
 }),[expenses,vendors]);
 const visible=directory.filter(({vendor,pending})=>(!openOnly||pending>0)&&
  [vendor.name,vendor.business,vendor.categories].join(' ').toLocaleLowerCase().includes(query));

 return <div className="workspace-flow">
  <section className="workspace-band" aria-labelledby="supplier-summary-heading">
   <div className="workspace-band-intro">
    <span className="workspace-band-icon"><UsersRound size={24} aria-hidden="true"/></span>
    <div><h2 id="supplier-summary-heading">Supplier accounts</h2><p>Purchase and payment totals by vendor</p></div>
   </div>
   <dl className="workspace-metrics">
    <div><dt>Vendors</dt><dd>{vendors.length.toLocaleString('en-IN')}</dd></div>
    <div><dt>Amount paid</dt><dd>{money(sumMoney(directory.map(vendor=>vendor.paid)))}</dd></div>
    <div><dt>Pending dues</dt><dd>{money(sumMoney(directory.map(vendor=>vendor.pending)))}</dd></div>
   </dl>
  </section>

  <section className="workspace-flow workspace-directory" aria-labelledby="vendor-directory-heading">
   <div className="workspace-toolbar">
    <div className="workspace-heading"><h2 id="vendor-directory-heading">Vendor directory</h2><p role="status">{visible.length} of {vendors.length} vendors</p></div>
    <div className="workspace-actions">
     {vendors.length>0&&<>
      <label className="workspace-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Search vendors" placeholder="Search vendors" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <select className="workspace-select" aria-label="Vendor payment status" value={openOnly?'open':'all'} onChange={event=>setOpenOnly(event.target.value==='open')}>
       <option value="all">All accounts</option><option value="open">With pending dues</option>
      </select>
     </>}
     {w.admin&&<button type="button" className="btn primary" onClick={()=>setEditing(null)}><Plus size={17} aria-hidden="true"/>Add vendor</button>}
    </div>
   </div>
   {visible.length>0?<div className="workspace-card-grid">
    {visible.map(({vendor,records,incurred,paid,pending,last})=><article className="card workspace-record vendor-record" key={vendor.id}>
     <header className="workspace-record-header">
      <span className="workspace-record-icon"><Building2 size={20} aria-hidden="true"/></span>
      <div><h3>{vendor.name}</h3><p>{vendor.business||vendor.categories||records.length+(records.length===1?' transaction':' transactions')}</p></div>
      {w.admin&&<button type="button" className="icon-btn" aria-label={'Edit '+vendor.name} onClick={()=>setEditing(vendor)}><Pencil size={15} aria-hidden="true"/></button>}
     </header>
     <div className="vendor-reading">
      <dl><dt>Total purchases</dt><dd>{money(incurred)}</dd></dl>
      <span className="workspace-status" data-tone={pending>0?'warning':records.length?'success':'muted'}>{pending>0?'Balance due':records.length?'Settled':'No purchases'}</span>
     </div>
     <dl className="workspace-record-facts">
      <div><dt>Amount paid</dt><dd>{money(paid)}</dd></div>
      <div><dt>Pending dues</dt><dd>{money(pending)}</dd></div>
      <div><dt>Last purchase</dt><dd>{last?<time dateTime={last}>{displayDate(last)}</time>:'No purchases'}</dd></div>
     </dl>
     {w.admin&&Boolean(vendor.phone||vendor.address||vendor.notes)&&<details className="vendor-contacts">
      <summary><LockKeyhole size={14} aria-hidden="true"/>Private contact details<ChevronDown size={14} aria-hidden="true"/></summary>
      {vendor.phone&&<p>Contact {vendor.phone}</p>}
      {vendor.address&&<p>{vendor.address}</p>}
      {vendor.notes&&<p>{vendor.notes}</p>}
     </details>}
     <div className="workspace-record-footer"><button type="button" className="btn workspace-link" onClick={()=>view(vendor.name)}>View transactions<ArrowUpRight size={16} aria-hidden="true"/></button></div>
    </article>)}
   </div>:<div className="card workspace-empty">
    <Contact size={24} aria-hidden="true"/>
    <h3>{vendors.length?'No matching vendors':'No vendors yet'}</h3>
    <p>{vendors.length?'Try another name or payment status.':'Vendors appear here when a supplier is added or an expense is recorded.'}</p>
    {vendors.length>0&&<button type="button" className="btn" onClick={()=>{setSearch('');setOpenOnly(false)}}>Clear filters</button>}
   </div>}
  </section>
  {editing!==undefined&&<RecordEditor title={editing?'Edit vendor':'Add vendor'} initial={editing?{...editing}:{}} fields={[
   {key:'name',label:'Vendor / contractor name',required:true},
   {key:'business',label:'Business / shop name'},
   {key:'categories',label:'Material categories'},
   {key:'phone',label:'Phone number · private'},
   {key:'address',label:'Address · private',type:'textarea'},
   {key:'notes',label:'Private notes',type:'textarea'},
  ]} save={(values,key)=>w.saveRecord('vendors',values,key)} remove={editing?()=>w.remove('vendors',editing.id):undefined} close={()=>setEditing(undefined)}/>}
 </div>;
}
