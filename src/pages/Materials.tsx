import {useMemo,useState} from 'react';
import {ArrowUpRight,Boxes,ClipboardList,PackageCheck,Pencil,Plus,Search,Warehouse} from 'lucide-react';
import {useWorkspace} from '../app/Workspace';
import RecordEditor from '../components/RecordEditor';
import {money} from '../data';
import {sumMoney,today} from '../lib/accounting';
import {displayDate} from '../lib/history-filters';
import {isAmountOnly,materialPurchases} from '../lib/materials';
import type {Material,Usage} from '../types';
import './workspaces.css';

export default function MaterialsPage({view}:{view:(name:string)=>void}){
 const w=useWorkspace();
 const {materials,expenses,consumption}=w.data!;
 const [editing,setEditing]=useState<Material|null|undefined>();
 const [usage,setUsage]=useState<Partial<Usage>>();
 const [search,setSearch]=useState('');
 const [category,setCategory]=useState('');
 const purchases=useMemo(()=>materialPurchases(expenses),[expenses]);
 const categories=[...new Set(materials.map(material=>material.category).filter(Boolean))].sort();
 const query=search.trim().toLocaleLowerCase();
 const visibleMaterials=materials.filter(material=>(!category||material.category===category)&&
  (material.name+' '+material.category).toLocaleLowerCase().includes(query));
 const latestUsage=[...consumption].sort((a,b)=>b.date.localeCompare(a.date));
 const materialById=new Map(materials.map(material=>[material.id,material]));

 return <div className="workspace-flow">
  <section className="workspace-band" aria-labelledby="inventory-summary">
   <div className="workspace-band-intro">
    <span className="workspace-band-icon"><Warehouse size={24} aria-hidden="true"/></span>
    <div><h2 id="inventory-summary">Site inventory</h2><p>Purchases and quantities used on site</p></div>
   </div>
   <dl className="workspace-metrics">
    <div><dt>Materials</dt><dd>{materials.length.toLocaleString('en-IN')}</dd></div>
    <div><dt>Purchase cost</dt><dd>{money(sumMoney(purchases.map(purchase=>purchase.amount)))}</dd></div>
    <div><dt>Usage entries</dt><dd>{consumption.length.toLocaleString('en-IN')}</dd></div>
   </dl>
  </section>

  <section className="workspace-flow workspace-directory" aria-labelledby="materials-heading">
   <div className="workspace-toolbar">
    <div className="workspace-heading"><h2 id="materials-heading">Materials inventory</h2><p role="status">{visibleMaterials.length} of {materials.length} materials</p></div>
    <div className="workspace-actions">
     {materials.length>0&&<>
      <label className="workspace-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Search materials" placeholder="Search materials" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <select className="workspace-select" aria-label="Material category" value={category} onChange={event=>setCategory(event.target.value)}>
       <option value="">All categories</option>
       {categories.map(name=><option key={name}>{name}</option>)}
      </select>
     </>}
     {w.admin&&<button type="button" className="btn primary" onClick={()=>setEditing(null)}><Plus size={17} aria-hidden="true"/>Add material</button>}
    </div>
   </div>
   {visibleMaterials.length>0?<div className="workspace-card-grid">
    {visibleMaterials.map(material=>{
     const lines=purchases.filter(purchase=>purchase.materialId===material.id);
     const bought=lines.reduce((total,purchase)=>total+purchase.quantity,0);
     const used=consumption.filter(entry=>entry.material_id===material.id).reduce((total,entry)=>total+entry.quantity,0);
     const cost=sumMoney(lines.map(purchase=>purchase.amount));
     const available=Math.round((bought-used)*1000)/1000;
     const amountOnly=isAmountOnly(material);
     const caption=[material.category===material.name?'':material.category,amountOnly?'':material.unit].filter(Boolean).join(' · ');
     const usedShare=bought?Math.min(used/bought*100,100):0;
     const status=amountOnly?'Amount only':material.partial?'Partial visibility':available>0?'In stock':'Out of stock';
     const tone=amountOnly||material.partial?'muted':available>0?'success':'warning';

     return <article className="card inventory workspace-record" key={material.id}>
      <header className="workspace-record-header">
       <span className="workspace-record-icon"><Boxes size={20} aria-hidden="true"/></span>
       <div><h3>{material.name}</h3>{caption&&<p>{caption}</p>}</div>
       {w.admin&&<button type="button" className="icon-btn" aria-label={'Edit '+material.name} onClick={()=>setEditing(material)}><Pencil size={15} aria-hidden="true"/></button>}
      </header>
      <div className="material-reading">
       <span className="workspace-status" data-tone={tone}>{status}</span>
       {amountOnly?<div className="amount-only-cost"><small>Total purchase cost</small><strong>{money(cost)}</strong></div>:<>
        <div className="stock-number"><small>Available on site</small><strong>{material.partial?'—':available.toLocaleString('en-IN')} <span>{material.unit}</span></strong></div>
        {!material.partial&&bought>0&&<div className="stock-track" role="meter" aria-label="Purchased quantity consumed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedShare}><span style={{width:usedShare+'%'}}/></div>}
       </>}
      </div>
      {amountOnly?<p className="workspace-record-note">Purchase amounts are recorded without stock quantities.</p>:
       <dl className="workspace-record-facts">
        <div><dt>Purchased</dt><dd>{bought.toLocaleString('en-IN')} {material.unit}</dd></div>
        <div><dt>Consumed</dt><dd>{material.partial?'Private':used.toLocaleString('en-IN')+' '+material.unit}</dd></div>
        <div><dt>Purchase cost</dt><dd>{money(cost)}</dd></div>
        <div><dt>Average rate</dt><dd>{money(bought?cost/bought:0)} / {material.unit}</dd></div>
       </dl>}
      <div className="workspace-record-footer">
       <button type="button" className="btn workspace-link" onClick={()=>view(material.name)}>Purchase history<ArrowUpRight size={15} aria-hidden="true"/></button>
       {w.admin&&!amountOnly&&<button type="button" className="btn" onClick={()=>setUsage({material_id:material.id,date:today()})}><Plus size={15} aria-hidden="true"/>Record usage</button>}
      </div>
     </article>;
    })}
   </div>:<div className="card workspace-empty">
    <PackageCheck size={23} aria-hidden="true"/>
    <h3>{materials.length?'No matching materials':'No materials yet'}</h3>
    <p>{materials.length?'Try a different name or category.':'Record a material purchase to start tracking stock.'}</p>
    {materials.length>0&&<button type="button" className="btn" onClick={()=>{setSearch('');setCategory('')}}>Clear filters</button>}
   </div>}
  </section>

  <section className="card workspace-log" aria-labelledby="usage-heading">
   <div className="workspace-log-header">
    <span className="workspace-record-icon"><ClipboardList size={20} aria-hidden="true"/></span>
    <div className="workspace-heading"><h2 id="usage-heading">Material usage history</h2><p>Quantities used on site</p></div>
   </div>
   {latestUsage.length?<ul className="workspace-log-list">
    {latestUsage.map(entry=>{
     const material=materialById.get(entry.material_id);
     return <li key={entry.id}>
      <time dateTime={entry.date}>{displayDate(entry.date)}</time>
      <div><strong>{material?.name||'Material'}</strong><p>{entry.location}</p>{w.admin&&entry.notes&&<p>{entry.notes}</p>}</div>
      <strong className="workspace-log-value">{entry.quantity.toLocaleString('en-IN')} {material?.unit}</strong>
      {w.admin&&<button type="button" className="icon-btn" aria-label="Correct material usage" onClick={()=>setUsage(entry)}><Pencil size={14} aria-hidden="true"/></button>}
     </li>;
    })}
   </ul>:<div className="workspace-empty"><ClipboardList size={23} aria-hidden="true"/><h3>No material usage recorded</h3><p>{w.admin?'Use Record usage on a material to log where it was used.':'Usage appears here after it is logged on site.'}</p></div>}
  </section>

  {editing!==undefined&&<RecordEditor title={editing?'Edit material':'Add material'} initial={editing?{...editing}:{unit:'bags'}} fields={[
   {key:'name',label:'Material name',required:true},
   ...(!editing?[{key:'unit',label:'Unit',required:true}]:[]),
   {key:'category',label:'Category',required:true},
  ]} save={(values,key)=>w.saveRecord('materials',values,key)} remove={editing?()=>w.remove('materials',editing.id):undefined} close={()=>setEditing(undefined)}/>}
  {usage&&<RecordEditor title={usage.id?'Correct material usage':'Record material usage'} initial={{...usage}} fields={[
   {key:'date',label:'Date',type:'date',required:true},
   {key:'quantity',label:'Quantity consumed',type:'number',min:.001,step:'.001',required:true},
   {key:'location',label:'Construction activity / location',required:true},
   {key:'notes',label:'Private usage notes',type:'textarea'},
  ]} save={(values,key)=>w.saveRecord('material_consumption',values,key)} remove={usage.id?()=>w.remove('material_consumption',usage.id!):undefined} close={()=>setUsage(undefined)}/>}
 </div>;
}
