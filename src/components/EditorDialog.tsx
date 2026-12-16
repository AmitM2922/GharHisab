import type {ReactNode} from 'react';
import {motion,useReducedMotion} from 'framer-motion';
import {X,type LucideIcon} from 'lucide-react';
import {useDialog} from '../useDialog';
import ModalPortal from './ModalPortal';
import '../editor.css';

type Props={
 title:string;
 context?:string;
 label?:string;
 icon:LucideIcon;
 closeLabel:string;
 onClose:()=>void;
 busy?:boolean;
 sheet?:boolean;
 variant?:string;
 children:ReactNode;
};

export default function EditorDialog({title,context,label,icon:Icon,closeLabel,onClose,busy,sheet,variant,children}:Props){
 const reduced=useReducedMotion();
 useDialog(true,onClose);
 const offset=sheet?{x:36}:{y:12,scale:.99};
 const rest=sheet?{x:0}:{y:0,scale:1};
 const transition={duration:reduced?0:.2,ease:'easeOut' as const};
 return <ModalPortal>
  <motion.div className={`overlay editor-overlay${sheet?' editor-overlay-sheet':''}`}
   initial={reduced?false:{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={transition} onClick={onClose}>
   <motion.section className={`drawer editor-dialog${sheet?' editor-sheet':''}${variant?' '+variant:''}`}
    role="dialog" aria-modal="true" aria-label={label||title} aria-busy={busy||undefined}
    initial={reduced?false:offset} animate={rest} exit={reduced?rest:offset} transition={transition}
    onClick={event=>event.stopPropagation()}>
    <div className="drawer-header editor-header">
     <span className="editor-heading-icon" aria-hidden="true"><Icon size={23}/></span>
     <div className="editor-heading-text"><h2>{title}</h2>{context&&<p>{context}</p>}</div>
     <button type="button" className="icon-btn editor-close" aria-label={closeLabel} disabled={busy} onClick={onClose}><X size={20}/></button>
    </div>
    {children}
   </motion.section>
  </motion.div>
 </ModalPortal>;
}
