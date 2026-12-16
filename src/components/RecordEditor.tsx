import {useRef,useState,type FormEvent} from 'react';
import {Check,ClipboardList,LoaderCircle,Trash2} from 'lucide-react';
import EditorDialog from './EditorDialog';
import {DialogConfirmation,FormMessage} from './FormMessage';

export type Field={
 key:string;
 label:string;
 type?:'text'|'number'|'date'|'textarea'|'select'|'checkbox'|'multi';
 required?:boolean;
 options?:string[];
 min?:number;
 max?:number;
 step?:string;
 hint?:string;
};

type Props={
 title:string;
 fields:Field[];
 initial?:Record<string,unknown>;
 save:(values:Record<string,unknown>,key:string)=>Promise<unknown>;
 remove?:()=>Promise<void>;
 close:()=>void;
};

export default function RecordEditor({title,fields,initial={},save,remove,close}:Props){
 const [values,setValues]=useState(initial);
 const [operation,setOperation]=useState<'saving'|'deleting'>();
 const [confirmAction,setConfirmAction]=useState<'discard'|'delete'>();
 const [error,setError]=useState('');
 const request=useRef(crypto.randomUUID());
 const dirty=useRef(false);
 const pending=useRef(false);
 const busy=Boolean(operation);

 function exit(){
  if(pending.current)return;
  if(confirmAction)setConfirmAction(undefined);
  else if(dirty.current)setConfirmAction('discard');
  else close();
 }

 function change(key:string,value:unknown){
  dirty.current=true;
  setValues(current=>({...current,[key]:value}));
 }

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(pending.current||confirmAction)return;
  pending.current=true;
  setOperation('saving');
  setError('');
  try{
   for(const field of fields){
    const value=values[field.key];
    if(field.required&&(value===undefined||String(value).trim()===''))throw new Error(`${field.label} is required`);
    if(field.type==='number'&&value!==undefined&&value!==''&&!Number.isFinite(Number(value)))throw new Error(`${field.label} must be a valid number`);
   }
   await save(values,request.current);
   close();
  }catch(error){setError(error instanceof Error?error.message:'Could not save. Try again.')}
  finally{pending.current=false;setOperation(undefined)}
 }

 async function deleteRecord(){
  if(!remove||pending.current)return;
  pending.current=true;
  setOperation('deleting');
  setError('');
  try{await remove();close()}
  catch(error){setError(error instanceof Error?error.message:'Delete failed');setConfirmAction(undefined)}
  finally{pending.current=false;setOperation(undefined)}
 }

 function renderField(field:Field){
  const {key,label,type,options,required,min,max,step,hint}=field;
  const value=String(values[key]??'');
  if(type==='multi'){
   const chosen=(values[key] as string[]|undefined)??[];
   return <fieldset className="editor-stage-field" key={key}>
    <legend>{label}</legend>
    <div className="stage-options">
     {options?.map(option=><label className="checkbox-label" key={option}>
      <input type="checkbox" aria-label={`${option} completed`} checked={chosen.includes(option)}
       onChange={event=>change(key,event.target.checked?[...chosen,option]:chosen.filter(value=>value!==option))}/>
      {option}
     </label>)}
    </div>
    {hint&&<small>{hint}</small>}
   </fieldset>;
  }
  if(type==='checkbox')return <label className="checkbox-label editor-check-card" key={key}>
   <input type="checkbox" checked={Boolean(values[key])} onChange={event=>change(key,event.target.checked)}/>
   <span>{label}{hint&&<small>{hint}</small>}</span>
  </label>;
  return <label key={key}>{label}
   {type==='textarea'?<textarea rows={3} maxLength={4000} required={required} value={value} onChange={event=>change(key,event.target.value)}/>
    :type==='select'?<select required={required} value={value} onChange={event=>change(key,event.target.value)}>
     <option value="">Select…</option>{options?.map(option=><option key={option}>{option}</option>)}
    </select>
    :<input type={type||'text'} required={required} maxLength={type==='text'||!type?180:undefined} min={min} max={max} step={step}
     inputMode={type==='number'?'decimal':undefined} value={value}
     onChange={event=>change(key,type==='number'&&event.target.value!==''?Number(event.target.value):event.target.value)}/>}
   {hint&&<small>{hint}</small>}
  </label>;
 }

 return <EditorDialog title={title} icon={ClipboardList} closeLabel="Close form" busy={busy} onClose={exit}>
  <form onSubmit={submit} aria-busy={busy||undefined}>
   <div className="form-body"><fieldset className="editor-record-fields" disabled={busy||Boolean(confirmAction)}>{fields.map(renderField)}</fieldset></div>
   <div className="form-footer">
    {error&&<FormMessage>{error}</FormMessage>}
    {confirmAction?<DialogConfirmation title={confirmAction==='delete'?'Delete this record?':'Discard unsaved changes?'}
     body={confirmAction==='delete'?'This record will be removed from the project.':'Your edits to this record will be lost.'}
     cancelLabel={confirmAction==='delete'?'Cancel':'Keep editing'}
     confirmLabel={confirmAction==='delete'?(busy?'Deleting…':'Delete record'):'Discard changes'}
     busy={busy} onCancel={()=>setConfirmAction(undefined)} onConfirm={confirmAction==='delete'?deleteRecord:close}/>
    :<div className="editor-footer-actions">
     {remove?<button type="button" className="btn editor-danger" disabled={busy} onClick={()=>setConfirmAction('delete')}><Trash2 size={15} aria-hidden="true"/>Delete</button>
      :<button type="button" className="btn" disabled={busy} onClick={exit}>Cancel</button>}
     <button type="submit" className="btn primary" disabled={busy}>
      {busy?<LoaderCircle size={16} className="spinning" aria-hidden="true"/>:<Check size={16} aria-hidden="true"/>}
      {busy?'Saving…':'Save record'}
     </button>
    </div>}
   </div>
  </form>
 </EditorDialog>;
}
