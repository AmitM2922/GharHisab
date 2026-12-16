import {useEffect,useRef,type ReactNode} from 'react';
import {CircleAlert,TriangleAlert} from 'lucide-react';

export function FormMessage({children,warning=false}:{children:ReactNode;warning?:boolean}){
 const Icon=warning?TriangleAlert:CircleAlert;
 return <div className={warning?'editor-message editor-warning':'editor-message'} role="alert">
  <Icon size={17} aria-hidden="true"/><p>{children}</p>
 </div>;
}

export function DialogConfirmation({title,body,confirmLabel,cancelLabel='Keep editing',onCancel,onConfirm,busy=false}:{
 title:string;
 body:string;
 confirmLabel:string;
 cancelLabel?:string;
 onCancel:()=>void;
 onConfirm:()=>void;
 busy?:boolean;
}){
 const cancel=useRef<HTMLButtonElement>(null);
 useEffect(()=>{cancel.current?.focus()},[]);
 return <div className="editor-confirmation" role="group" aria-label={title}>
  <div className="editor-confirmation-copy"><TriangleAlert size={18} aria-hidden="true"/>
   <div><strong>{title}</strong><p>{body}</p></div>
  </div>
  <div className="editor-confirmation-actions">
   <button className="btn" type="button" ref={cancel} disabled={busy} onClick={onCancel}>{cancelLabel}</button>
   <button className="btn editor-destructive" type="button" disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
  </div>
 </div>;
}
