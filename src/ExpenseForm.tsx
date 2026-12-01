import {useRef,useState} from 'react';
import {motion} from 'framer-motion';
import {Check,Plus,ShieldCheck,X} from 'lucide-react';
import {useFieldArray,useForm} from 'react-hook-form';
import {z} from 'zod';
import {zodResolver} from '@hookform/resolvers/zod';
import {Expense,MaterialLine,money} from './data';
import type {ExpensePaymentChange} from './types';
import {useDialog} from './useDialog';
import {useWorkspace} from './app/Workspace';
import ModalPortal from './components/ModalPortal';
import MaterialLineEditor from './components/MaterialLineEditor';
import PaymentProofUpload from './PaymentProofUpload';
import {materialLines} from './lib/materials';
import {purchaseAmount,roundMoney,sumMoney,today} from './lib/accounting';
import {paymentMethods} from './lib/history-filters';
import {hasMatchingPayment,paymentsForExpenses,paymentSignature} from './lib/payment-ledger';

const maxAmount=999999999;
const dateField=z.string().regex(/^\d{4}-\d{2}-\d{2}$/,'Select a date');
const paidField=z.coerce.number<number>().min(0,'Enter zero or a positive amount').max(maxAmount);
const paymentSchema=z.object({
 paymentId:z.string().optional(),
 amount:paidField,
 date:dateField,
 method:z.enum(paymentMethods),
});
const schema=z.object({
 title:z.string().trim().min(3,'Enter at least 3 characters').max(180),
 date:dateField,
 category:z.enum(['Materials','Contractor costs','Other']),
 material:z.string().max(4096),
 quantity:z.coerce.number<number>().positive('Enter a positive quantity').max(maxAmount),
 unit:z.string().min(1).max(20),
 rate:z.coerce.number<number>().min(0,'Enter a positive amount').max(maxAmount),
 vendor:z.string().trim().min(2,'Enter a vendor').max(120),
 paid:paidField,
 method:z.enum(paymentMethods),
 payments:z.array(paymentSchema),
 description:z.string().max(4000),
 notes:z.string().max(4000),
 is_public:z.boolean(),
 work_type:z.string(),
 workers:z.string(),
 days:z.string(),
 daily_rate:z.string(),
 period_end:z.string(),
});
type Form=z.infer<typeof schema>;
const methodOptions=paymentMethods.map(method=><option key={method}>{method}</option>);

export default function ExpenseForm({editing,close,save}:{
 editing:Expense|null;
 close:()=>void;
 save:(expense:Omit<Expense,'id'>,key:string,payments:ExpensePaymentChange[])=>Promise<unknown>;
}){
 const w=useWorkspace();
 const [items,setItems]=useState<MaterialLine[]>(editing?materialLines(editing):[]);
 const initialItems=useRef(items);
 const [originalPayments]=useState(()=>editing?w.data!.payments.filter(payment=>payment.expense_id===editing.id):[]);
 const [proof,setProof]=useState<Expense['proof']>(editing?.proof);
 const [uploading,setUploading]=useState(false);
 const [failure,setFailure]=useState('');
 const [duplicate,setDuplicate]=useState(false);
 const request=useRef(crypto.randomUUID());
 const saving=useRef(false);

 const {control,register,watch,handleSubmit,setError,formState:{errors,isSubmitting,isDirty}}=useForm<Form>({
  resolver:zodResolver(schema),
  defaultValues:{
   title:editing?.title||'',date:editing?.date||today(),category:editing?.category as Form['category']||'Materials',
   material:editing?.material||'Cement',quantity:editing?.quantity||1,unit:editing?.unit||'bags',rate:editing?.rate||0,
   vendor:editing?.vendor||'',paid:0,method:editing?.method as Form['method']||'UPI',
   payments:originalPayments.length
    ?originalPayments.map(payment=>({paymentId:payment.id,amount:payment.amount,date:payment.date,method:payment.method as Form['method']}))
    :editing?[{amount:0,date:today(),method:editing.method as Form['method']}]:[],
   description:editing?.description||'',notes:editing?.notes||'',is_public:editing?.is_public??true,
   work_type:editing?.labour?.work_type||'',workers:String(editing?.labour?.workers||''),
   days:String(editing?.labour?.days||''),daily_rate:String(editing?.labour?.daily_rate||''),period_end:editing?.labour?.period_end||'',
  },
 });
 const {fields,append,remove}=useFieldArray({control,name:'payments'});
 const category=watch('category');
 const paymentDrafts=watch('payments');
 const paidTotal=sumMoney(paymentDrafts.map(payment=>Number(payment.amount)).filter(Number.isFinite));
 let amount=0;
 try{amount=category==='Materials'?sumMoney(items.map(item=>item.amount)):roundMoney(watch('rate')||0)}
 catch{ /* Invalid values are handled by form validation. */ }

 function exit(){
  if(!isSubmitting&&((!isDirty&&proof===editing?.proof&&items===initialItems.current&&!uploading)||confirm('Discard unsaved changes?')))close();
 }
 useDialog(true,exit);
 const invalid=(key:keyof Form)=>errors[key]?.message&&<small className="error">{errors[key]?.message}</small>;

 async function submit({payments:paymentDrafts,...v}:Form){
  if(uploading||saving.current)return;
  setFailure('');
  const amt=v.category==='Materials'?sumMoney(items.map(item=>purchaseAmount(item.quantity,item.rate,!!item.roundToRupee))):roundMoney(v.rate);
  if(!Number.isFinite(amt)||amt<=0||amt>maxAmount){
   if(v.category==='Materials')setFailure('Select materials and enter positive quantities and rates. The total must be below ₹1,00,00,00,000.');
   else setError('rate',{message:'Enter a valid positive amount below ₹1,00,00,00,000'});
   return;
  }
  const paid=editing?sumMoney(paymentDrafts.map(payment=>roundMoney(payment.amount))):roundMoney(v.paid);
  if(paid>amt){
   const message='Paid amount cannot exceed the expense total.';
   if(editing)setFailure(message);
   else setError('paid',{message});
   return;
  }
  if(v.category==='Materials'&&(!items.length||items.some(item=>!item.material.trim()||item.quantity<=0||item.rate<=0))){
   setFailure('Select at least one material and enter a positive quantity and rate for each.');
   return;
  }
  if(v.category==='Contractor costs'&&[v.workers,v.days,v.daily_rate].some(n=>n!==''&&(!Number.isFinite(Number(n))||Number(n)<=0))){
   setFailure('Workers, days and daily rate must be positive when entered.');
   return;
  }

  const changes:ExpensePaymentChange[]=[];
  const candidates:ExpensePaymentChange[]=[];
  for(const {paymentId,amount,date,method} of paymentDrafts){
   const previous=originalPayments.find(payment=>payment.id===paymentId);
   const rounded=roundMoney(amount);
   if(!previous&&!rounded)continue;
   if(previous?.amount===rounded&&previous.date===date&&previous.method===method)continue;
   const change={id:paymentId,version:previous?.version,amount:rounded,date,method};
   changes.push(change);
   if(rounded&&(previous?.amount!==rounded||previous.date!==date))candidates.push(change);
  }
  if(!editing&&paid>0)candidates.push({amount:paid,date:v.date,method:v.method});
  if(!duplicate&&candidates.length){
   const {payments,expenses}=w.data!;
   const changedIds=new Set(changes.map(change=>change.id));
   const entries=paymentsForExpenses(payments.filter(payment=>!changedIds.has(payment.id)),expenses);
   const matches=candidates.some(candidate=>{
    const signature=paymentSignature(candidate.date,v.vendor,candidate.amount);
    return hasMatchingPayment(entries,signature)
     || changes.some(other=>other!==candidate&&other.date===candidate.date&&other.amount===candidate.amount);
   });
   if(matches){
    setDuplicate(true);
    return;
   }
  }

  const onlyPayment=paymentDrafts.length===1?paymentDrafts[0]:undefined;
  const method=onlyPayment&&onlyPayment.method!==originalPayments[0]?.method?onlyPayment.method:v.method;
  saving.current=true;
  try{
   await save({
    ...v,method,proof,paid,amount:amt,
    items:v.category==='Materials'?items:[],
    rate:v.category==='Materials'?(items.length===1?items[0].rate:amt):v.rate,
    unit:v.category==='Materials'?(items.length===1?items[0].unit:'materials'):v.unit,
    quantity:v.category==='Materials'?(items.length===1?items[0].quantity:items.length):1,
    material:v.category==='Materials'?items.map(item=>item.material).join(', '):'',
    labour:v.category==='Contractor costs'?{
     work_type:v.work_type,workers:v.workers?Number(v.workers):undefined,days:v.days?Number(v.days):undefined,
     daily_rate:v.daily_rate?Number(v.daily_rate):undefined,period_end:v.period_end||undefined,
    }:undefined,
   },request.current,changes);
  }catch(e){setFailure(e instanceof Error?e.message:'Could not save. Try again.')}
  finally{saving.current=false}
 }

 return <ModalPortal>
  <motion.div className="overlay" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={exit}>
   <motion.section role="dialog" aria-modal="true" aria-label="Expense form" className="drawer" initial={{x:80}} animate={{x:0}} exit={{x:80}} onClick={e=>e.stopPropagation()}>
    <div className="drawer-header">
     <div><h2>{editing?'Edit expense':'Add expense'}</h2></div>
     <button className="icon-btn" aria-label="Close form" disabled={isSubmitting} onClick={exit}><X/></button>
    </div>
    <form onSubmit={handleSubmit(submit)} onChange={()=>{if(duplicate)setDuplicate(false)}}>
     <div className="form-body">
      <div className="form-note"><ShieldCheck size={16}/>{w.demo?'Demo · changes reset on reload':'Secure project record · admin access only'}</div>
      <fieldset disabled={isSubmitting}>
       <label>Expense title<input autoFocus placeholder="e.g. Cement delivery" {...register('title')}/>{invalid('title')}</label>
       <div className="form-grid">
        <label>Expense date<input type="date" {...register('date')}/>{invalid('date')}</label>
        <label>Expense type<select {...register('category')}><option>Materials</option><option>Contractor costs</option><option>Other</option></select></label>
       </div>
       {category==='Materials'
        ?<MaterialLineEditor items={items} change={setItems} materials={w.data!.materials}/>
        :<label>Agreed total cost (₹)<input type="number" inputMode="decimal" step="0.01" {...register('rate')}/>{invalid('rate')}</label>}
       {category==='Contractor costs'&&<>
        <label>Work type<input placeholder="e.g. Masonry, plumbing or roofing" {...register('work_type')}/></label>
        <div className="form-grid">
         <label>Number of workers · optional<input type="number" min="1" step="1" {...register('workers')}/></label>
         <label>Number of days · optional<input type="number" min="0.01" step="0.01" {...register('days')}/></label>
         <label>Daily rate (₹) · optional<input type="number" min="0.01" step="0.01" {...register('daily_rate')}/></label>
         <label>Work period ends · optional<input type="date" {...register('period_end')}/></label>
        </div>
       </>}
       <div className="calculated"><span>Invoice total<small>{category==='Materials'?'Sum of material line totals':'Agreed invoice amount'}</small></span><strong>{money(amount)}</strong></div>
       <label>Vendor / contractor
        <input list="vendor-options" placeholder="Choose or enter a name" {...register('vendor')}/>
        <datalist id="vendor-options">{w.data!.vendors.map(v=><option key={v.id}>{v.name}</option>)}</datalist>
        {invalid('vendor')}
       </label>
       {editing?<section className="expense-payment-fields" aria-label="Payments">
        {fields.length>1&&<>
         <div className="calculated"><span>Paid so far</span><strong>{money(paidTotal)}</strong></div>
         <label>Expense payment method<select {...register('method')}>{methodOptions}</select></label>
        </>}
        {fields.map((field,index)=>{
         const paymentErrors=errors.payments?.[index];
         const previous=originalPayments.find(payment=>payment.id===field.paymentId);
         const multiple=fields.length>1;
         return <fieldset key={field.id} className="expense-payment-entry">
          {multiple&&<legend>Payment {index+1}</legend>}
          <div className="form-grid">
           <label>{multiple?'Amount paid (₹)':'Paid so far (₹)'}
            <input type="number" inputMode="decimal" min="0" step="0.01" required {...register(`payments.${index}.amount`)}/>
            {paymentErrors?.amount&&<small className="error">{paymentErrors.amount.message}</small>}
           </label>
           <label>Payment method<select {...register(`payments.${index}.method`)}>{methodOptions}</select></label>
          </div>
          <label>Payment date<input type="date" required {...register(`payments.${index}.date`)}/>
           {paymentErrors?.date&&<small className="error">{paymentErrors.date.message}</small>}
          </label>
          {previous&&Number(paymentDrafts[index]?.amount)===0&&<p className="muted">Saving ₹0 removes this payment{previous.proofs?.length?' and its attached images':''}.</p>}
          {index>0&&!previous&&<button type="button" className="btn" onClick={()=>{remove(index);setDuplicate(false)}}>Discard new payment</button>}
         </fieldset>;
        })}
        <button type="button" className="btn" onClick={()=>{
         append({amount:0,date:today(),method:watch('method')},{focusName:`payments.${fields.length}.amount`});
         setDuplicate(false);
        }}><Plus size={15}/>Add another payment</button>
       </section>:<div className="form-grid">
        <label>Initial amount paid (₹)<input type="number" inputMode="decimal" step="0.01" {...register('paid')}/>{invalid('paid')}</label>
        <label>Payment method<select {...register('method')}>{methodOptions}</select></label>
       </div>}
       <label>Description · public<textarea rows={2} {...register('description')}/></label>
       <label>Private notes<textarea rows={2} {...register('notes')}/></label>
       <label className="checkbox-label"><input type="checkbox" {...register('is_public')}/>Allow public viewers to see this expense</label>
       <PaymentProofUpload proof={proof} onChange={setProof} onBusy={setUploading} isPublic={watch('is_public')}/>
       <p className="muted">Notes are visible to admins only.</p>
      </fieldset>
      {duplicate&&<p className="duplicate-payment" role="alert">Possible duplicate payment. Another payment has this date, payee, and amount.</p>}
      {failure&&<p className="form-error" role="alert">{failure}</p>}
     </div>
     <div className="form-footer">
      <button type="button" className="btn" disabled={isSubmitting} onClick={exit}>Cancel</button>
      <button type="submit" className="btn primary" disabled={isSubmitting||uploading}><Check size={17}/>
       {isSubmitting?'Saving…':duplicate?'Save anyway':editing?'Save changes':'Save expense'}
      </button>
     </div>
    </form>
   </motion.section>
  </motion.div>
 </ModalPortal>;
}
