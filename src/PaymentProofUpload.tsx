import {useRef,useState} from 'react';
import {UploadCloud,ImagePlus,Trash2,LockKeyhole,Eye,LoaderCircle} from 'lucide-react';
import {useWorkspace} from './app/Workspace';
import {FormMessage} from './components/FormMessage';
import type {PaymentProof} from './data';

type Props={
 proof?:PaymentProof;
 onChange:(proof:PaymentProof|undefined)=>void;
 onBusy:(busy:boolean)=>void;
 isPublic:boolean;
};

export default function PaymentProofUpload({proof,onChange,onBusy,isPublic}:Props){
 const w=useWorkspace();
 const canShare=isPublic&&(w.demo||w.data?.publicExpenseReceipts===true);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [dragging,setDragging]=useState(false);
 const input=useRef<HTMLInputElement>(null);

 function upload(file?:File){
  if(!file||busy)return;
  setError('');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
   setError('Choose a JPG, PNG or WebP image.');
   return;
  }
  if(file.size>5*1024*1024){
   setError('Choose an image smaller than 5 MB.');
   return;
  }
  setBusy(true);
  onBusy(true);
  const reader=new FileReader();
  reader.onload=()=>onChange({name:file.name,type:file.type,url:String(reader.result)});
  reader.onerror=()=>setError('Could not read this image. Please try again.');
  reader.onloadend=()=>{setBusy(false);onBusy(false)};
  reader.readAsDataURL(file);
 }

 return <section className="proof-upload">
  <div className="upload-heading">
   <div><strong>Expense receipt <span>Optional</span></strong><p>Multiple images require the expense receipts update in Supabase.</p></div>
   <span className="private-tag">{canShare?<Eye size={12} aria-hidden="true"/>:<LockKeyhole size={12} aria-hidden="true"/>} {canShare?'Public':'Admin only'}</span>
  </div>
  <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload expense receipt" className="sr-only" disabled={busy}
   onChange={event=>{upload(event.target.files?.[0]);event.target.value=''}}/>
  {proof?<div className="uploaded-proof">
   <img src={proof.url} alt="Selected expense receipt"/>
   <div><strong>{proof.name}</strong><small>Image attached</small>
    <button type="button" onClick={()=>input.current?.click()} disabled={busy}><ImagePlus size={14} aria-hidden="true"/>Replace image</button>
   </div>
   <button type="button" className="icon-btn" disabled={busy} aria-label="Remove expense receipt" onClick={()=>onChange(undefined)}><Trash2 size={15}/></button>
  </div>:<button type="button" className="upload-dropzone" disabled={busy} data-dragging={dragging||undefined}
   onClick={()=>input.current?.click()} onDragOver={event=>{event.preventDefault();setDragging(true)}}
   onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false)}}
   onDrop={event=>{event.preventDefault();setDragging(false);upload(event.dataTransfer.files[0])}}>
   {busy?<LoaderCircle className="spinning" size={23} aria-hidden="true"/>:<UploadCloud size={23} aria-hidden="true"/>}
   <strong>{busy?'Preparing image…':dragging?'Drop image here':'Choose an image or drag it here'}</strong>
   <span>JPG, PNG or WebP · Up to 5 MB</span>
  </button>}
  {error&&<FormMessage>{error}</FormMessage>}
  <p className="proof-privacy"><ImagePlus size={12} aria-hidden="true"/>
   {canShare?'Anyone who can view this expense can see the image.':isPublic?'Public receipt viewing requires the Supabase public expense receipts migration.':'Only admins can see this image.'}
   {w.demo?' Demo images reset on reload.':''}
  </p>
 </section>;
}
