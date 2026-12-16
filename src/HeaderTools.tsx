import {useEffect,useMemo,useRef,useState} from 'react';
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion';
import {ArrowUpRight,Bell,CheckCircle2,ChevronDown,Clock3,Eye,House,LockKeyhole,LogOut,ShieldCheck,X} from 'lucide-react';
import {NavLink} from 'react-router-dom';
import {type Expense,money} from './data';
import {sumMoney} from './lib/accounting';
import {useWorkspace} from './app/Workspace';

type Props={expenses:Expense[];admin:boolean;toggleAdmin:()=>void;openExpense:(expense:Expense)=>void};
type Panel='alerts'|'profile';

export default function HeaderTools({expenses,admin,toggleAdmin,openExpense}:Props){
  const {demo}=useWorkspace();
  const reduced=useReducedMotion();
  const [open,setOpen]=useState<Panel|null>(null);
  const [readSignature,setReadSignature]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  const panel=useRef<HTMLElement>(null);
  const pending=useMemo(()=>expenses.filter(expense=>expense.amount>expense.paid)
    .sort((a,b)=>b.date.localeCompare(a.date))
    .map(expense=>({expense,due:sumMoney([expense.amount,-expense.paid])})),[expenses]);
  const signature=pending.map(({expense,due})=>expense.id+':'+due).join('|');
  const unread=signature!==readSignature&&pending.length>0;
  const dueTotal=sumMoney(pending.map(({due})=>due));

  const close=()=>{
    setOpen(null);
    trigger.current?.focus({preventScroll:true});
  };
  useEffect(()=>{
    if(!open)return;
    panel.current?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(null)};
    const keydown=(event:KeyboardEvent)=>{if(event.key==='Escape')close()};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',keydown);
    return()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',keydown);
    };
  },[open]);

  const toggle=(next:Panel,button:HTMLButtonElement)=>{
    trigger.current=button;
    setOpen(current=>current===next?null:next);
  };

  return <div className="header-tools" ref={root}>
    <button className="notification-trigger" aria-label={'Alerts'+(unread?', '+pending.length+' pending invoices':'')} aria-expanded={open==='alerts'} aria-controls="alerts-panel" onClick={event=>toggle('alerts',event.currentTarget)}>
      <Bell size={19} aria-hidden="true"/>{unread&&<span className="notification-dot" aria-hidden="true"/>}
    </button>
    <button className="avatar-trigger" aria-label="Open profile" aria-expanded={open==='profile'} aria-controls="profile-panel" onClick={event=>toggle('profile',event.currentTarget)}>
      <span className="profile-avatar" aria-hidden="true">{admin?'AM':<Eye size={17}/>}</span>
      <span className="avatar-name">{admin?'Administrator':'Public viewer'}</span><ChevronDown size={13} aria-hidden="true"/>
    </button>
    <AnimatePresence>
      {open&&<motion.section key={open} ref={panel} tabIndex={-1}
        id={open==='alerts'?'alerts-panel':'profile-panel'} className={'header-popover header-'+open}
        aria-label={open==='alerts'?'Project alerts':'Profile options'}
        initial={{opacity:0,y:reduced?0:-4}} animate={{opacity:1,y:0}} exit={{opacity:0,y:reduced?0:-4}} transition={{duration:reduced?0:.16}}>
        <div className="popover-heading">
          <strong>{open==='alerts'?'Project alerts':'Account'}</strong>
          <button className="icon-btn popover-close" onClick={close} aria-label={open==='alerts'?'Close alerts':'Close account options'}><X size={16} aria-hidden="true"/></button>
        </div>
        {open==='alerts'?pending.length>0?<>
          <div className="alert-summary">
            <span className="alert-summary-icon"><Clock3 size={18} aria-hidden="true"/></span>
            <span><strong>{money(dueTotal)} in pending dues</strong><small>{pending.length} open {pending.length===1?'expense':'expenses'}</small></span>
          </div>
          <ul className="alert-list">
            {pending.map(({expense,due})=><li key={expense.id}>
              <button onClick={()=>{close();openExpense(expense)}}>
                <span className="alert-title"><strong>{expense.title}</strong><small>{expense.vendor}</small></span>
                <b>{money(due)}</b><ArrowUpRight size={15} aria-hidden="true"/>
              </button>
            </li>)}
          </ul>
          <button className="mark-read" disabled={!unread} onClick={()=>setReadSignature(signature)}><CheckCircle2 size={16} aria-hidden="true"/>{unread?'Mark alerts as read':'All alerts marked as read'}</button>
        </>:<div className="no-alerts"><CheckCircle2 size={27} aria-hidden="true"/><strong>You’re all caught up</strong><p>No pending dues recorded.</p></div>:<>
          <div className="popover-profile">
            <span className="profile-avatar" aria-hidden="true">{admin?'AM':<Eye size={20}/>}</span>
            <div><strong>{admin?'Administrator':'Public viewer'}</strong><small>{demo?'Demo preview':admin?'Manage project records':'Public read-only access'}</small></div>
          </div>
          <NavLink className="profile-option" to="/project" onClick={()=>setOpen(null)}><House size={17} aria-hidden="true"/>Project details<ArrowUpRight size={15} aria-hidden="true"/></NavLink>
          <button className="profile-option" onClick={()=>{close();toggleAdmin()}}>
            {demo?<Eye size={17} aria-hidden="true"/>:admin?<LogOut size={17} aria-hidden="true"/>:<LockKeyhole size={17} aria-hidden="true"/>}
            {demo?(admin?'Switch to viewer preview':'Switch to admin preview'):(admin?'Sign out':'Administrator login')}
            <ArrowUpRight size={15} aria-hidden="true"/>
          </button>
          <p className="profile-disclaimer"><ShieldCheck size={15} aria-hidden="true"/>{demo?'Changes in the demo reset on reload.':'Project access is managed by Supabase.'}</p>
        </>}
      </motion.section>}
    </AnimatePresence>
  </div>;
}
