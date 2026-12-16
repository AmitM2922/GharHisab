import {format} from 'date-fns';
import {ArrowUpRight,Building2,Receipt} from 'lucide-react';
import {Expense, money, status} from '../data';
import type {Payment} from '../types';
import {expenseReceiptImages} from '../lib/payment-images';
import CategoryPhoto from './CategoryPhoto';
import {TableEmpty,TableSortHeader,useTableScroll} from './TableControls';
import type {TableSort} from '../lib/table-view';

export default function ExpenseTable({rows, open, filtered, payments = false, today = false, clear, view, sort, changeSort}: {
 rows: {expense: Expense; payment?: Payment; paymentCount: number; imageCount: number}[];
 open: (expense: Expense, paymentId?: string) => void;
 filtered: boolean;
 payments?: boolean;
 today?: boolean;
 clear?: () => void;
 view: string;
 sort: TableSort;
 changeSort: (column:number)=>void;
}) {
 const item = payments ? 'payments' : 'expenses';
 const viewport=useTableScroll(view);
 if (!rows.length) return <TableEmpty title={filtered ? `No matching ${item}` : today ? 'No payments today' : `No ${item} yet`}
  description={filtered ? 'Try another search or clear the filters.' : today ? 'Completed payments will appear here as they are recorded.' : `Recorded ${item} will appear here.`}
  clear={clear}/>;

 return <div ref={viewport} className="table-wrap expense-table table-viewport" role="region" aria-label={payments?'Payment records table':'Invoice records table'} tabIndex={0}><table className="workspace-data-table">
  <thead><tr>
   <TableSortHeader column={0} label={payments?'Payment date':'Date'} sort={sort} changeSort={changeSort}/>
   <TableSortHeader column={1} label="Item" sort={sort} changeSort={changeSort}/>
   <TableSortHeader column={2} label="Payee / Payment method" sort={sort} changeSort={changeSort}/>
   <th scope="col">Status</th>
   <TableSortHeader column={4} label={payments?'Amount paid':'Invoice amount'} sort={sort} changeSort={changeSort} numeric/>
  </tr></thead>
  <tbody>{rows.map(({expense,payment,paymentCount,imageCount}) => {
   const label = payment ? 'Completed' : status(expense);
   const date = payment?.date ?? expense.date;
   const method = payment?.method ?? expense.method;
   const title = payment ? `payment for ${expense.title}` : expense.title;
   return <tr key={payment?.id ?? expense.id} onClick={() => open(expense,payment?.id)} aria-label={`View ${title}`}>
    <td><time dateTime={date}>{format(new Date(date + 'T12:00:00'), 'd MMM yyyy')}</time></td>
    <td><div className="expense-cell">
     <CategoryPhoto category={expense.category} className="expense-category-photo"/>
     <div>
      <button className="expense-title" type="button" onClick={event => {
       event.stopPropagation();
       event.currentTarget.focus({preventScroll:true});
       open(expense,payment?.id);
      }} aria-label={`Open ${title}`}>
       {expense.title}{!payment&&expenseReceiptImages(expense).length>0&&<span className="has-proof" title="Invoice receipt attached" role="img" aria-label="Invoice receipt attached"><Receipt size={12} /></span>}
      </button>
      <small className="expense-record-meta"><span>{expense.category}</span>
       {paymentCount>0&&<span>{paymentCount} {paymentCount===1?'payment':'payments'}</span>}
       {imageCount>0&&<span>{imageCount} payment {imageCount===1?'image':'images'}</span>}
      </small>
      <small className="mobile-vendor-name"><Building2 size={12} /><span>{expense.vendor}{method&&` · ${method}`}</span></small>
     </div>
    </div></td>
    <td className="vendor-col"><span>{expense.vendor}</span>{method&&<small className="expense-method">{method}</small>}</td>
    <td><span className={`badge ${label.toLowerCase().replace(' ', '-')}`}><i />{label}</span></td>
    <td className="right"><strong>{money(payment?.amount ?? expense.amount)}</strong><ArrowUpRight className="table-row-arrow" size={14} aria-hidden="true"/></td>
   </tr>;
  })}</tbody>
 </table></div>;
}
