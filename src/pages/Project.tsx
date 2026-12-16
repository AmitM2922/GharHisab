import {useState} from 'react';
import {CalendarDays,Check,Flag,House,LockKeyhole,Pencil} from 'lucide-react';
import {useWorkspace} from '../app/Workspace';
import RecordEditor from '../components/RecordEditor';
import {displayDate} from '../lib/history-filters';
import {stages} from '../types';
import './workspaces.css';

export default function ProjectPage(){
 const w=useWorkspace();
 const project=w.data!.project;
 const [editing,setEditing]=useState(false);
 const completed=stages.filter(stage=>project.completed_stages.includes(stage)).length;

 return <div className="workspace-flow">
  <section className="card project-profile" aria-labelledby="project-profile-heading">
   <div className="project-profile-banner">
    <span className="workspace-band-icon"><House size={25} aria-hidden="true"/></span>
    <div><h2 id="project-profile-heading">{project.name}</h2>{project.description&&<p>{project.description}</p>}</div>
    {w.admin&&<button type="button" className="btn project-edit" onClick={()=>setEditing(true)}><Pencil size={16} aria-hidden="true"/>Edit project</button>}
   </div>
   <dl className="project-date-grid">
    <div><CalendarDays size={18} aria-hidden="true"/><div><dt>Construction started</dt><dd>{project.start_date?<time dateTime={project.start_date}>{displayDate(project.start_date)}</time>:'Not recorded'}</dd></div></div>
    <div><CalendarDays size={18} aria-hidden="true"/><div><dt>Estimated completion</dt><dd>{project.completion_date?<time dateTime={project.completion_date}>{displayDate(project.completion_date)}</time>:'Not recorded'}</dd></div></div>
    <div><Flag size={18} aria-hidden="true"/><div><dt>Current stage</dt><dd>{project.stage}</dd></div></div>
   </dl>
  </section>

  <section className="card project-stages" aria-labelledby="project-stages-heading">
   <div className="project-stages-head">
    <div className="workspace-heading"><h2 id="project-stages-heading">Construction stages</h2><p>Progress reflects the work marked complete on site.</p></div>
    <p className="project-progress-label"><strong>{completed} / {stages.length}</strong> complete</p>
   </div>
   <ol className="project-stage-track" aria-label="Construction stage timeline">
    {stages.map((stage,index)=>{
     const done=project.completed_stages.includes(stage);
     const current=stage===project.stage;
     const state=done?'done':current?'current':'upcoming';
     return <li key={stage} data-state={state} aria-current={current?'step':undefined}>
      <span className="project-stage-number" aria-hidden="true">{done?<Check size={16}/>:index+1}</span>
      <div><strong>{stage}</strong><small>{done?'Completed':current?'In progress':'Upcoming'}</small></div>
     </li>;
    })}
   </ol>
  </section>

  {w.admin&&project.notes&&<aside className="card project-private-notes" aria-label="Private project notes">
   <LockKeyhole size={17} aria-hidden="true"/><p>Private project notes: {project.notes}</p>
  </aside>}
  {editing&&<RecordEditor title="Edit project" initial={{...project}} fields={[
   {key:'name',label:'Project name',required:true},
   {key:'description',label:'Project description',type:'textarea'},
   {key:'start_date',label:'Construction start date',type:'date'},
   {key:'completion_date',label:'Estimated completion',type:'date'},
   {key:'stage',label:'Current stage',type:'select',options:stages,required:true},
   {key:'completed_stages',label:'Completed stages',type:'multi',options:stages,hint:'Select only stages actually completed on site.'},
   {key:'notes',label:'Private project notes',type:'textarea'},
  ]} save={(values,key)=>w.saveRecord('project_settings',values,key)} close={()=>setEditing(false)}/>}
 </div>;
}
