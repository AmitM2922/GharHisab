import {useState} from 'react';
import {ChevronDown,History,LockKeyhole,Search} from 'lucide-react';
import {useWorkspace} from '../app/Workspace';
import './workspaces.css';

const dateTime=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const actionNames:Record<string,string>={INSERT:'Added',UPDATE:'Updated',DELETE:'Deleted'};
const recordNames:Record<string,string>={
 expenses:'Expenses',
 payments:'Payments',
 materials:'Materials',
 material_consumption:'Material usage',
 vendors:'Vendors',
 contributions:'Contributions',
 project_settings:'Project settings',
};
const recordName=(name:string)=>recordNames[name]??name.replaceAll('_',' ');

export default function ActivityPage(){
 const {data}=useWorkspace();
 const activity=data!.activity;
 const [search,setSearch]=useState('');
 const [action,setAction]=useState('');
 const query=search.trim().toLocaleLowerCase();
 const actions=[...new Set(activity.map(entry=>entry.action.toUpperCase()))];
 const visible=[...activity].sort((a,b)=>b.created_at.localeCompare(a.created_at)).filter(entry=>{
  const verb=entry.action.toUpperCase();
  return (!action||action===verb)&&[recordName(entry.table_name),actionNames[verb]??verb,entry.record_id]
   .join(' ').toLocaleLowerCase().includes(query);
 });

 return <section className="card workspace-log audit-log" aria-labelledby="audit-log-heading">
  <div className="workspace-log-header">
   <span className="workspace-record-icon"><LockKeyhole size={20} aria-hidden="true"/></span>
   <div className="workspace-heading">
    <h2 id="audit-log-heading">Private audit log</h2>
    <p>Latest 100 changes · India Standard Time</p>
   </div>
  </div>
  {activity.length>0&&<div className="workspace-toolbar audit-log-toolbar">
   <p role="status">{visible.length} of {activity.length} changes</p>
   <div className="workspace-actions">
    <label className="workspace-search"><Search size={17} aria-hidden="true"/><input aria-label="Search changes" type="search" placeholder="Search changes" value={search} onChange={event=>setSearch(event.target.value)}/></label>
    <select aria-label="Change action" className="workspace-select" value={action} onChange={event=>setAction(event.target.value)}>
     <option value="">All actions</option>
     {actions.map(verb=><option key={verb} value={verb}>{actionNames[verb]??verb}</option>)}
    </select>
   </div>
  </div>}
  {visible.length>0?<ul className="audit-events">
   {visible.map(entry=>{
    const verb=entry.action.toUpperCase();
    const tone=verb==='INSERT'?'success':verb==='DELETE'?'danger':'muted';
    return <li key={entry.id}><details className="audit-event">
     <summary>
      <span className="workspace-status" data-tone={tone}>{actionNames[verb]??verb}</span>
      <strong>{recordName(entry.table_name)}</strong>
      <time dateTime={entry.created_at}>{dateTime.format(new Date(entry.created_at))}</time>
      <ChevronDown size={16} aria-hidden="true"/>
     </summary>
     <div className="audit-event-content">
      <p>Record <code>{entry.record_id}</code></p>
      <div className="audit-event-data">
       {entry.before_data&&<div><h3>Before</h3><pre>{JSON.stringify(entry.before_data,null,2)}</pre></div>}
       {entry.after_data&&<div><h3>After</h3><pre>{JSON.stringify(entry.after_data,null,2)}</pre></div>}
       {!entry.before_data&&!entry.after_data&&<p>No field details were saved for this change.</p>}
      </div>
     </div>
    </details></li>;
   })}
  </ul>:<div className="workspace-empty">
   <History size={24} aria-hidden="true"/>
   <h3>{activity.length?'No matching changes':'No changes recorded yet'}</h3>
   <p>{activity.length?'Try searching for a different record or action.':'New records and edits will appear here.'}</p>
   {activity.length>0&&<button type="button" className="btn" onClick={()=>{setSearch('');setAction('')}}>Clear filters</button>}
  </div>}
 </section>;
}
