import type {FocusEventHandler} from 'react';
import {Boxes,ChevronRight,HardHat,ReceiptText} from 'lucide-react';
import {money} from '../data';
import {displayDate} from '../lib/history-filters';
import type {PaymentEntry} from '../lib/payment-ledger';

type Props={
 entry:PaymentEntry;
 open:(entry:PaymentEntry)=>void;
 showDate?:boolean;
 onFocus?:FocusEventHandler<HTMLButtonElement>;
 onBlur?:FocusEventHandler<HTMLButtonElement>;
};

export default function PaymentPreview({entry,open,showDate,onFocus,onBlur}:Props){
 const {expense,payment}=entry;
 const Icon=expense.category==='Materials'?Boxes:expense.category==='Contractor costs'?HardHat:ReceiptText;
 return <button type="button" className="payment-preview" onFocus={onFocus} onBlur={onBlur}
  onClick={event=>{event.currentTarget.focus({preventScroll:true});open(entry)}}>
  <span className="recent-payment-icon" aria-hidden="true"><Icon size={16}/></span>
  <span className="recent-payment-name"><strong>{expense.title}</strong><small>{expense.vendor}</small></span>
  <span className="recent-payment-value">
   <strong>{money(payment.amount)}</strong>
   {showDate?<time dateTime={payment.date}>{displayDate(payment.date,'d MMM')}</time>:<small>{payment.method}</small>}
  </span>
  <ChevronRight className="payment-preview-chevron" size={15} aria-hidden="true"/>
 </button>;
}
