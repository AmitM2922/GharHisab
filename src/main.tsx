import React,{useState,useEffect,useRef,useMemo,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {HashRouter,NavLink,useLocation,useNavigate} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AnimatePresence,motion,MotionConfig,useReducedMotion} from 'framer-motion';
import {
  AlertCircle, ArrowUpRight, Boxes, Building2, CalendarDays, ChartNoAxesCombined,
  CheckCircle2, Download, Ellipsis, Eye, HardHat, History, House,
  LayoutDashboard, LockKeyhole, Menu, Plus, Printer, Receipt, RefreshCw,
  Search, ShieldCheck, Users, Wallet, X,
} from 'lucide-react';
import {type Expense,money} from './data';
import ExpenseForm from './ExpenseForm';
import OverviewHighlights from './OverviewHighlights';
import HeaderTools from './HeaderTools';
import ExpenseDetails from './ExpenseDetails';
import LedgerHistory,{exportExpenseCsv} from './pages/LedgerHistory';
import {historyLink} from './lib/history-filters';
import AuthDialog from './components/AuthDialog';
import {WorkspaceProvider,useWorkspace} from './app/Workspace';
import {dateRanges,inPeriod,totals} from './lib/accounting';
import {contributionSummary} from './lib/contributors';
import {latestPayment,paymentsForExpenses,type PaymentEntry} from './lib/payment-ledger';
import {usePaymentArrivals} from './usePaidToday';
import './styles.css';
import './transactions.css';
import './mobile.css';
import './materials.css';
import './contributions.css';
import './expense-details.css';
import './payment-images.css';
import './ledger-theme.css';
import './paid-today.css';
import './redesign.css';
import './workspace.css';
import './overview.css';
import './header-tools.css';

const Charts=lazy(()=>import('./charts'));
const FundingAnalytics=lazy(()=>import('./FundingAnalytics'));
const MaterialsPage=lazy(()=>import('./pages/Materials'));
const VendorsPage=lazy(()=>import('./pages/Vendors'));
const ProjectPage=lazy(()=>import('./pages/Project'));
const Reports=lazy(()=>import('./pages/Reports'));
const ActivityPage=lazy(()=>import('./pages/Activity'));

const navGroups=[
  {label:'Workspace',items:[['/','Overview',LayoutDashboard],['/project','Project details',House]]},
  {label:'Records',items:[['/expenses','Expense history',Receipt],['/materials','Materials',Boxes],['/contractors','Contractor costs',HardHat],['/vendors','Vendors',Users]]},
  {label:'Insights',items:[['/reports','Reports & analytics',ChartNoAxesCombined]]},
] as const;
const topNavItems=[
  ['/','Overview'],['/expenses','Expenses'],['/materials','Materials'],['/vendors','Vendors'],
  ['/contractors','Contractors'],['/reports','Reports'],['/project','Project'],
] as const;

type Notification={message:string; tone:'success'|'error'};

function Loading({label='Loading your project'}:{label?:string}){
  return <div className="workspace-loading" role="status" aria-label={label}>
    <div className="workspace-loading-label"><RefreshCw size={16} aria-hidden="true"/>{label}…</div>
    <div className="workspace-loading-metrics" aria-hidden="true">
      {[0,1,2].map(tile=><span className="skeleton" key={tile}/>)}
    </div>
    <div className="workspace-loading-panels" aria-hidden="true"><span className="skeleton"/><span className="skeleton"/></div>
  </div>;
}

function App(){
  const w=useWorkspace();
  const [auth,setAuth]=useState(false);
  const path=useLocation().pathname;
  const history=path==='/expenses'||path==='/contractors';
  const historyTitle=path==='/expenses'?'Expense history':'Contractor costs';

  if(!w.demo&&!w.configured)return <main className="workspace-state">
    <span className="workspace-state-icon"><Building2 size={26} aria-hidden="true"/></span>
    <h1>Connect your project</h1>
    <p>Add your Supabase project URL and publishable key to the local environment to load real records.</p>
    <p>Setup instructions are in <code>README.md</code>.</p>
  </main>;
  if(w.loading)return <div className="workspace-loading-page">
    {history&&<h1>{historyTitle}</h1>}
    <Loading label={history?'Loading expense records':'Loading your project'}/>
  </div>;
  if(!w.data)return <main className="workspace-state" role="alert">
    <span className="workspace-state-icon"><AlertCircle size={26} aria-hidden="true"/></span>
    <h1>{history?'We couldn’t load expense history':'We couldn’t load your project'}</h1>
    <p>{w.error?.message||'Apply the database migration first.'}</p>
    <button className="btn primary" onClick={()=>w.refresh().catch(()=>{})}><RefreshCw size={16} aria-hidden="true"/>Try again</button>
  </main>;
  return <><AppContent onLogin={()=>setAuth(true)}/>{auth&&<AuthDialog close={()=>setAuth(false)}/>}</>;
}

function AppContent({onLogin}:{onLogin:()=>void}){
  const w=useWorkspace(),data=w.data!,expenses=data.expenses,admin=w.admin,project=data.project;
  const path=useLocation().pathname;
  const isOverview=path==='/';
  const isReports=path==='/reports';
  const navigate=useNavigate();
  const reduced=useReducedMotion();
  const day=w.day;
  const [menu,setMenu]=useState(false);
  const [modal,setModal]=useState(false);
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [editing,setEditing]=useState<Expense|null>(null);
  const [range,setRange]=useState('All time');
  const [toast,setToast]=useState<Notification|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [selectedPaymentId,setSelectedPaymentId]=useState<string>();
  const toastTimer=useRef<ReturnType<typeof setTimeout>>();
  const menuOpener=useRef<HTMLElement|null>(null);
  const navRef=useRef<HTMLElement>(null);
  const selected=expenses.find(expense=>expense.id===selectedId)||null;
  const title=navGroups.flatMap(group=>[...group.items]).find(([url])=>url===path)?.[1]??(path==='/activity'?'Change history':'Overview');

  useEffect(()=>()=>clearTimeout(toastTimer.current),[]);
  useEffect(()=>{
    if(!admin){setModal(false);setEditing(null);setSelectedId(null)}
  },[admin]);
  useEffect(()=>{
    setMenu(false);
    window.scrollTo({top:0,behavior:'instant'});
  },[path]);
  useEffect(()=>{
    if(!menu)return;
    const targets=navRef.current?.querySelectorAll<HTMLElement>('button,a[href]');
    const first=targets?.[0],last=targets?.[targets.length-1];
    first?.focus({preventScroll:true});
    const keydown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        setMenu(false);
        menuOpener.current?.focus({preventScroll:true});
      }
      if(event.key!=='Tab'||!first||!last)return;
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
      if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    };
    document.addEventListener('keydown',keydown);
    return()=>document.removeEventListener('keydown',keydown);
  },[menu]);

  const notify=(message:string,tone:Notification['tone']='success')=>{
    clearTimeout(toastTimer.current);
    setToast({message,tone});
    toastTimer.current=setTimeout(()=>setToast(null),tone==='error'?7500:5000);
  };
  const account=()=>{
    if(w.demo)w.togglePreview();
    else if(admin)w.signOut().catch(error=>notify(error.message,'error'));
    else onLogin();
  };
  const entries=useMemo(()=>paymentsForExpenses(data.payments,expenses),[data.payments,expenses]);
  const todayEntries=useMemo(()=>entries.filter(({payment})=>payment.date===day).sort(latestPayment),[entries,day]);
  const arrivals=usePaymentArrivals(entries,day,isOverview,admin);
  const withinPeriod=inPeriod(range,day);
  const scoped=expenses.filter(expense=>withinPeriod(expense.date));
  const fundingPeriod=dateRanges.find(option=>option===range)??'All time';
  const sharedFunding=admin?undefined:data.projectFunding;
  const projectFunding=useMemo(()=>contributionSummary(entries,data.contributions,inPeriod('All time'),admin,sharedFunding?.['All time']),[entries,data.contributions,admin,sharedFunding]);
  const funding=useMemo(()=>fundingPeriod==='All time'?projectFunding:contributionSummary(entries,data.contributions,inPeriod(fundingPeriod,day),admin,sharedFunding?.[fundingPeriod]),[projectFunding,entries,data.contributions,fundingPeriod,day,admin,sharedFunding]);
  const reportTotals=totals(scoped);
  const viewPending=()=>navigate(historyLink({status:'Pending dues'}));
  const viewSearch=(value:string)=>navigate(historyLink({q:value}));
  const refreshRecords=async()=>{
    if(refreshing)return;
    setRefreshing(true);
    try{await w.refresh();notify('Your project is up to date')}
    catch(error){notify(error instanceof Error?error.message:'Refresh failed','error')}
    finally{setRefreshing(false)}
  };
  const openExpense=(expense:Expense,paymentId?:string)=>{setSelectedPaymentId(paymentId);setSelectedId(expense.id)};
  const openPayment=({expense,payment}:PaymentEntry)=>openExpense(expense,payment.id);
  const openAdd=()=>{setEditing(null);setModal(true)};
  const openMenu=(event:React.MouseEvent<HTMLButtonElement>)=>{menuOpener.current=event.currentTarget;setMenu(true)};
  const dismissMenu=()=>{setMenu(false);menuOpener.current?.focus({preventScroll:true})};

  return <div className="app workspace-shell">
    <aside id="main-navigation" ref={navRef} className={menu?'sidebar open':'sidebar'} aria-label="Main navigation">
      <div className="rail-top">
        <NavLink className="brand" to="/" onClick={()=>setMenu(false)}><span className="brand-icon"><House size={21} aria-hidden="true"/></span><span className="brand-name">GharHisab</span></NavLink>
        <button type="button" className="rail-close" aria-label="Close navigation menu" onClick={dismissMenu}><X size={20}/></button>
      </div>
      <NavLink to="/project" className="project-switch rail-project" onClick={()=>setMenu(false)}>
        <span className="project-icon"><Building2 size={18} aria-hidden="true"/></span>
        <span><strong>{project.name}</strong><small>{project.stage}</small></span>
        <ArrowUpRight size={15} aria-hidden="true"/>
      </NavLink>
      <nav className="rail-links" aria-label="Workspace pages">
        {navGroups.map(({label,items})=><div className="rail-group" key={label}>
          <span className="rail-group-label">{label}</span>
          {items.map(([url,label,Icon])=><NavLink end={url==='/'} to={url} key={url} onClick={()=>setMenu(false)}><Icon size={18} aria-hidden="true"/>{label}</NavLink>)}
          {label==='Insights'&&admin&&<NavLink to="/activity" onClick={()=>setMenu(false)}><History size={18} aria-hidden="true"/>Change history</NavLink>}
        </div>)}
      </nav>
      <div className="sidebar-bottom">
        <span className="rail-access"><ShieldCheck size={16} aria-hidden="true"/>{w.demo?'Demo workspace':admin?'Administrator access':'Public read-only access'}</span>
      </div>
    </aside>
    {menu&&<button className="nav-shade" aria-label="Close navigation" onClick={dismissMenu}/>}
    <main id="main-content">
      {w.demo&&<div className="demo-bar"><span>Demo mode<span className="demo-desc"> · Changes reset on reload</span></span><button onClick={account}><Eye size={14} aria-hidden="true"/>{admin?'Preview as viewer':'Preview as admin'}</button></div>}
      <header className="app-topbar">
        <div className="topbar-identity">
          <button className="icon-btn mobile-menu" aria-label="Open navigation" aria-expanded={menu} aria-controls="main-navigation" onClick={openMenu}><Menu size={21} aria-hidden="true"/></button>
          <NavLink to="/" end className="workspace-brand"><House size={24} aria-hidden="true"/>GharHisab</NavLink>
        </div>
        <nav className="topbar-nav" aria-label="Workspace navigation">
          {topNavItems.map(([url,label])=><NavLink key={url} to={url} end={url==='/'}>{label}</NavLink>)}
          <button type="button" className="topbar-more" aria-label="Open navigation" aria-expanded={menu} aria-controls="main-navigation" onClick={openMenu}><Ellipsis size={19} aria-hidden="true"/></button>
        </nav>
        <div className="topbar-meta">
          <form className="topbar-search" role="search" aria-label="Find an expense" onSubmit={event=>{
            event.preventDefault();
            const form=event.currentTarget;
            const query=new FormData(form).get('q')?.toString().trim()??'';
            viewSearch(query);
            form.reset();
          }}>
            <button type="submit" aria-label="Submit expense search"><Search size={15} aria-hidden="true"/></button>
            <input type="search" name="q" aria-label="Search expenses" placeholder="Search"/>
          </form>
          {!w.demo&&<div className="live-bar"><span className="live-dot" aria-hidden="true"/><span>Live</span></div>}
          <HeaderTools expenses={expenses} admin={admin} toggleAdmin={account} openExpense={openExpense}/>
          {admin&&<button type="button" className="btn primary topbar-add" onClick={openAdd}><Plus size={17} aria-hidden="true"/>Add expense</button>}
        </div>
      </header>
      <motion.div key={path} className="content" initial={reduced?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:reduced?0:.24,ease:'easeOut'}}>
        {!isOverview&&<div className="page-heading">
          <div className="page-heading-copy">
            <p className="project-label">{project.name}</p>
            <h1>{title}</h1>
          </div>
          <div className="heading-actions">
            <button className={'icon-btn refresh '+(refreshing?'spinning':'')} disabled={refreshing} aria-label="Refresh records" onClick={refreshRecords}><RefreshCw size={17} aria-hidden="true"/></button>
            {isReports&&<label className="select-wrap"><CalendarDays size={17} aria-hidden="true"/><select aria-label="Date range" value={range} onChange={event=>setRange(event.target.value)}>{dateRanges.map(option=><option key={option}>{option}</option>)}</select></label>}
          </div>
        </div>}
        <Suspense fallback={<Loading label={'Loading '+title.toLowerCase()}/>}>
          {isOverview&&<OverviewHighlights data={data} projectFunding={projectFunding} day={day} range={range} setRange={setRange} onPending={viewPending} entries={entries} todayEntries={todayEntries} arrivals={arrivals} openPayment={openPayment} refreshing={refreshing} onRefresh={refreshRecords}><FundingAnalytics funding={funding} admin={admin}/></OverviewHighlights>}
          {(path==='/expenses'||path==='/contractors')&&<LedgerHistory expenses={expenses} entries={entries} day={day} contractor={path==='/contractors'} demo={w.demo} admin={admin} error={w.error} open={openExpense} refresh={refreshRecords} notify={notify}/>}
          {isReports&&<>
            <section className="report-finances" aria-label="Report totals">
              <div className="report-finances-metrics">
                <div className="finance-tile"><small><Wallet size={16} aria-hidden="true"/>Amount paid</small><strong>{money(reportTotals.paid)}</strong></div>
                <div className="finance-tile"><small><Receipt size={16} aria-hidden="true"/>Invoice value</small><strong>{money(reportTotals.incurred)}</strong></div>
                <div className="finance-tile"><small><History size={16} aria-hidden="true"/>Pending payments</small><strong>{money(reportTotals.pending)}</strong></div>
              </div>
              <div className="report-finances-actions">
                <button className="btn" onClick={()=>{exportExpenseCsv(scoped,w.demo);notify('Report downloaded')}}><Download size={16} aria-hidden="true"/>Export CSV</button>
                <button className="btn" onClick={()=>window.print()}><Printer size={16} aria-hidden="true"/>Print report</button>
              </div>
            </section>
            <Charts expenses={scoped} trend basis="incurred"/><Reports expenses={scoped} range={range} funding={funding}/>
          </>}
          {path==='/materials'&&<MaterialsPage view={viewSearch}/>}
          {path==='/vendors'&&<VendorsPage view={viewSearch}/>}
          {path==='/project'&&<ProjectPage/>}
          {path==='/activity'&&(admin?<ActivityPage/>:<div className="card workspace-access"><LockKeyhole size={24} aria-hidden="true"/><h2>Administrator access required</h2><p>Sign in to view changes to project records.</p><button className="btn primary" onClick={account}>{w.demo?'Preview as admin':'Administrator login'}</button></div>)}
        </Suspense>
        <footer className="site-footer">
          <span><House size={14} aria-hidden="true"/>GharHisab</span>
          <span>Developed by <a href="https://amitm2922.github.io/amit-portfolio/" target="_blank" rel="noopener noreferrer">Amit S. Mulmule</a></span>
          <span><ShieldCheck size={14} aria-hidden="true"/>{w.demo?'Demo mode':admin?'Administrator':'Public read-only view'}</span>
        </footer>
      </motion.div>
    </main>

    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      <NavLink end to="/"><LayoutDashboard size={20} aria-hidden="true"/><span>Home</span></NavLink>
      <NavLink to="/expenses"><Receipt size={20} aria-hidden="true"/><span>Expenses</span></NavLink>
      {admin&&<button className="mobile-add" onClick={openAdd} aria-label="Add expense"><Plus size={23} aria-hidden="true"/><span>Add</span></button>}
      <NavLink to="/materials"><Boxes size={20} aria-hidden="true"/><span>Materials</span></NavLink>
      <button onClick={openMenu} aria-label="More pages" aria-expanded={menu} aria-controls="main-navigation"><Ellipsis size={23} aria-hidden="true"/><span>More</span></button>
    </nav>
    <AnimatePresence mode="wait">
      {modal&&admin?<ExpenseForm key={editing?.id||'new'} editing={editing} close={()=>{setModal(false);setEditing(null)}} save={async(input,key,payments)=>{
        await w.saveExpense(input,editing,key,payments);
        setModal(false);
        setEditing(null);
        notify('Expense saved.');
      }}/>:selected?<ExpenseDetails key={selected.id} expense={selected} paymentId={selectedPaymentId} admin={admin} onPaymentSaved={()=>notify('Payment saved.')} close={()=>setSelectedId(null)} edit={()=>{setEditing(selected);setSelectedId(null);setModal(true)}} remove={async()=>{
        await w.remove('expenses',selected.id);
        setSelectedId(null);
        notify('Expense deleted');
      }}/>:null}
    </AnimatePresence>
    <AnimatePresence>
      {toast&&<motion.div className="toast workspace-toast" data-tone={toast.tone} role={toast.tone==='error'?'alert':'status'} key={toast.message} initial={{opacity:0,y:reduced?0:10,x:'-50%'}} animate={{opacity:1,y:0,x:'-50%'}} exit={{opacity:0,y:reduced?0:8,x:'-50%'}}>
        <span className="toast-symbol">{toast.tone==='error'?<AlertCircle size={20} aria-hidden="true"/>:<CheckCircle2 size={20} aria-hidden="true"/>}</span>
        <span>{toast.message}</span>
        <button aria-label="Dismiss notification" onClick={()=>{clearTimeout(toastTimer.current);setToast(null)}}><X size={16} aria-hidden="true"/></button>
      </motion.div>}
    </AnimatePresence>
  </div>;
}

const queryClient=new QueryClient();
createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={queryClient}><HashRouter><WorkspaceProvider><MotionConfig reducedMotion="user"><App/></MotionConfig></WorkspaceProvider></HashRouter></QueryClientProvider></React.StrictMode>);
