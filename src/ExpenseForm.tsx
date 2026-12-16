import {useRef,useState} from 'react';
import {Banknote,Check,ClipboardList,FileText,LoaderCircle,Plus,Receipt,Wallet} from 'lucide-react';
import {useFieldArray,useForm} from 'react-hook-form';
import {z} from 'zod';
import {zodResolver} from '@hookform/resolvers/zod';
import {Expense,MaterialLine,money} from './data';
import type {ExpensePaymentChange} from './types';
import {useWorkspace} from './app/Workspace';
import EditorDialog from './components/EditorDialog';
import {DialogConfirmation,FormMessage} from './components/FormMessage';
import MaterialLineEditor from './components/MaterialLineEditor';
import PaymentProofUpload from './PaymentProofUpload';
import PaymentImagesUpload from './components/PaymentImagesUpload';
import {expenseReceiptImages} from './lib/payment-images';
import {materialLines} from './lib/materials';
import {purchaseAmount,roundMoney,sumMoney,today} from './lib/accounting';
import {paymentMethods} from './lib/history-filters';
import {contributorNames} from './lib/contributors';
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
 funding_source:z.union([z.enum(contributorNames),z.literal('')]),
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
 const multipleReceipts=w.demo||w.data?.expenseReceiptImages;
 const fundingEnabled=w.demo||w.data?.expenseFundingSources;
 const fundingRequired=fundingEnabled&&(!editing||!!editing.funding_source);
 const [items,setItems]=useState<MaterialLine[]>(editing?materialLines(editing):[]);
 const initialItems=useRef(items);
 const [originalPayments]=useState(()=>editing?w.data!.payments.filter(payment=>payment.expense_id===editing.id):[]);
 const [proofs,setProofs]=useState(()=>expenseReceiptImages(editing));
 const initialProofs=useRef(proofs);
 const [uploading,setUploading]=useState(false);
 const [failure,setFailure]=useState('');
 const [duplicate,setDuplicate]=useState(false);
 const [confirmDiscard,setConfirmDiscard]=useState(false);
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
   funding_source:editing?.funding_source||'',description:editing?.description||'',notes:editing?.notes||'',is_public:editing?.is_public??true,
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
  if(isSubmitting||uploading)return;
  if(confirmDiscard)setConfirmDiscard(false);
  else if(isDirty||proofs!==initialProofs.current||items!==initialItems.current)setConfirmDiscard(true);
  else close();
 }
 const invalid=(key:keyof Form)=>errors[key]?.message&&<small className="error">{errors[key]?.message}</small>;

 async function submit({payments:paymentDrafts,funding_source,...v}:Form){
  if(uploading||saving.current||confirmDiscard)return;
  setFailure('');
  if(fundingRequired&&!funding_source){
   setError('funding_source',{message:'Choose a funding source.'},{shouldFocus:true});
   return;
  }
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
    ...v,method,paid,amount:amt,funding_source:funding_source||undefined,
    ...(multipleReceipts?{proofs}:{proof:proofs[0]}),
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

 return <EditorDialog title={editing?'Edit expense':'Add expense'} context={editing?.title}
  label="Expense form" closeLabel="Close form" icon={Receipt} onClose={exit} busy={isSubmitting||uploading} sheet>
    <form onSubmit={handleSubmit(submit)} onChange={()=>{if(duplicate)setDuplicate(false)}} aria-busy={isSubmitting||undefined}>
     <div className="form-body">
      <fieldset className="editor-sections" disabled={isSubmitting||confirmDiscard}>
       <section className="editor-section" aria-labelledby="expense-invoice-heading">
       <h3 className="editor-section-title" id="expense-invoice-heading"><ClipboardList size={17} aria-hidden="true"/>Invoice details</h3>
       <label>Expense title<input placeholder="e.g. Cement delivery" aria-invalid={Boolean(errors.title)} {...register('title')}/>{invalid('title')}</label>
       <div className="form-grid">
        <label>Expense date<input type="date" {...register('date')}/>{invalid('date')}</label>
        <label>Expense type<select {...register('category')}><option>Materials</option><option>Contractor costs</option><option>Other</option></select></label>
       </div>
       <label>Vendor / contractor
        <input list="vendor-options" placeholder="Choose or enter a name" {...register('vendor')}/>
        <datalist id="vendor-options">{w.data!.vendors.map(v=><option key={v.id}>{v.name}</option>)}</datalist>
        {invalid('vendor')}
       </label>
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
       </section>
       <section className="editor-section" aria-labelledby="expense-payment-heading">
       <h3 className="editor-section-title" id="expense-payment-heading"><Banknote size={17} aria-hidden="true"/>Payments</h3>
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
       </section>
       <section className="editor-section" aria-labelledby="expense-documentation-heading">
       <h3 className="editor-section-title" id="expense-documentation-heading"><FileText size={17} aria-hidden="true"/>Notes and receipts</h3>
       <label>Description · public<textarea rows={2} {...register('description')}/></label>
       <label>Private notes<textarea rows={2} {...register('notes')}/></label>
       <label className="checkbox-label"><input type="checkbox" {...register('is_public')}/>Allow public viewers to see this expense</label>
       {multipleReceipts?<PaymentImagesUpload kind="expense" proofs={proofs} change={setProofs} onBusy={setUploading} canShare={watch('is_public')}/>:
        <PaymentProofUpload proof={proofs[0]} onChange={proof=>setProofs(proof?[proof]:[])} onBusy={setUploading} isPublic={watch('is_public')}/>}
       </section>
       <section className="editor-section" aria-labelledby="expense-funding-heading">
       <h3 className="editor-section-title" id="expense-funding-heading"><Wallet size={17} aria-hidden="true"/>Funding</h3>
       {fundingEnabled?<>
        <label>Funding source
        <select required={fundingRequired} aria-invalid={Boolean(errors.funding_source)}
         onInvalid={event=>{event.preventDefault();setError('funding_source',{message:'Choose a funding source.'},{shouldFocus:true})}}
         aria-describedby={errors.funding_source?'expense-source-error':undefined} {...register('funding_source')}>
         <option value="">{editing&&!editing.funding_source?'Unassigned':'Choose a funding source'}</option>
         {contributorNames.map(name=><option key={name}>{name}</option>)}
        </select>
        </label>
        {errors.funding_source&&<small className="error" id="expense-source-error" role="alert">{errors.funding_source.message}</small>}
       </>:<p className="muted">Funding sources require the expense funding update in Supabase.</p>}
       </section>
      </fieldset>
     </div>
     <div className="form-footer">
      {confirmDiscard?<DialogConfirmation title="Discard unsaved changes?" body="The changes to this expense will be lost."
       confirmLabel="Discard changes" onCancel={()=>setConfirmDiscard(false)} onConfirm={close}/>:<>
       {duplicate&&<FormMessage warning>Possible duplicate payment. Another payment has this date, payee, and amount.</FormMessage>}
       {failure&&<FormMessage>{failure}</FormMessage>}
       <div className="editor-footer-actions">
        <button type="button" className="btn" disabled={isSubmitting||uploading} onClick={exit}>Cancel</button>
        <button type="submit" className="btn primary" disabled={isSubmitting||uploading}>
         {isSubmitting?<LoaderCircle size={17} className="spinning" aria-hidden="true"/>:<Check size={17} aria-hidden="true"/>}
         {isSubmitting?'Saving…':duplicate?'Save anyway':editing?'Save changes':'Save expense'}
        </button>
       </div>
      </>}
     </div>
    </form>
 </EditorDialog>;
}
