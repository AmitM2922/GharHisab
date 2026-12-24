import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contributionSummary,projectFundingByPeriod} from '../src/lib/contributors';
import {inPeriod,totals} from '../src/lib/accounting';
import {paymentsForExpenses} from '../src/lib/payment-ledger';
import {seed} from '../src/data';
import type {Expense} from '../src/data';
import type {Payment} from '../src/types';

const expense=(id:string,amount:number,paid:number,funding_source?:Expense['funding_source']):Expense=>({...seed[0],id,amount,paid,funding_source});
const payment=(id:string,invoice:Expense,amount:number,date='2026-12-14'):Payment=>({id,expense_id:invoice.id,date,amount,method:'UPI'});
const records=(entries:[string,number,string?][])=>entries.map(([name,amount,date='2026-12-14'],i)=>({id:String(i),name,amount,date}));

test('funding shows the balance between recorded contributions and payments',()=>{
 const invoices=[expense('loan',120000,100000,'Loan'),expense('pending',5000,0,'Government')];
 const payments=paymentsForExpenses([payment('p1',invoices[0],20000),payment('p2',invoices[0],80000)],invoices);
 const result=contributionSummary(payments,records([['Amit',10000],[' loan ',100000]]),inPeriod('All time'),true);
 assert.deepEqual(result.people,[
  {name:'Amit Mulmule',contributed:10000,spent:0,share:0},
  {name:'Sumit Mulmule',contributed:0,spent:0,share:0},
  {name:'Government',contributed:0,spent:0,share:0},
  {name:'Loan',contributed:100000,spent:100000,share:100000},
 ]);
 assert.equal(result.contributed,110000);
 assert.equal(result.spent,100000);
 assert.equal(result.balance,10000);
 assert.equal(totals(invoices).pending,25000);
});

test('Amit covers the remainder after loan spending and recorded funding from others',()=>{
 const invoices=[expense('loan',70000,49100,'Loan'),expense('other',183418,183418,'Amit Mulmule')];
 const payments=paymentsForExpenses([payment('p1',invoices[0],49100),payment('p2',invoices[1],183418)],invoices);
 const funding:[string,number][]=[['Loan',100000],['Sumit',45000],['Govt.',39000]];
 for(const amitRecorded of [0,25000]){
  const history=records(amitRecorded?[...funding,['Amit',amitRecorded]]:funding);
  const result=contributionSummary(payments,history,inPeriod('All time'),true);
  assert.deepEqual(result.people.map(person=>person.share),[99418,45000,39000,49100]);
  assert.equal(result.contributed,184000+amitRecorded);
  assert.equal(result.funded,283418);
  assert.equal(result.spent,232518);
  assert.equal(result.balance,50900);
  assert.deepEqual(result.history,history);
 }
 const publicSummary=contributionSummary(payments,records(funding),inPeriod('All time'),false);
 assert.deepEqual(publicSummary.people.map(person=>person.share),[0,45000,39000,100000]);
 assert.equal(publicSummary.balance,-48518);

 const visibleHistory=records(funding).filter(record=>record.name!=='Govt.');
 const shared=projectFundingByPeriod(payments,records(funding),'2026-12-14')['This month'];
 const publicProject=contributionSummary(payments.slice(1),visibleHistory,inPeriod('This month','2026-12-14'),false,shared);
 assert.deepEqual(publicProject.people.map(person=>person.share),[99418,45000,39000,49100]);
 assert.equal(publicProject.funded,283418);
 assert.equal(publicProject.spent,232518);
 assert.equal(publicProject.balance,50900);
 assert.deepEqual(publicProject.history,visibleHistory);
});

test('changing the source moves only spending and unassigned expenses count under Amit',()=>{
 const legacy=expense('legacy',900,450);
 const assigned=expense('assigned',600,500,'Sumit Mulmule');
 const payments=[payment('p1',legacy,450),payment('p2',assigned,500)];
 const contributions=records([['Other relative',49.7],['Sumit',100],['Govt.',200.25]]);
 const summarize=(invoice:Expense)=>contributionSummary(paymentsForExpenses(payments,[legacy,invoice]),contributions,inPeriod('All time'),true);
 const original=summarize(assigned);
 const revised=summarize({...assigned,funding_source:'Government'});
 assert.equal(original.people[0].spent,450);
 assert.equal(original.people[1].spent,500);
 assert.equal(revised.people[1].spent,0);
 assert.equal(revised.people[2].spent,500);
 assert.equal(revised.people[2].contributed,200.25);
 assert.deepEqual(revised.people.at(-1),{name:'Other relative',contributed:49.7,spent:0,share:49.7});
 assert.equal(revised.people[0].share,600.05);
 assert.equal(revised.balance,0);
 assert.equal(revised.balance,original.balance);
 assert.equal(revised.hasUnassignedPayments,true);
});

test('the selected period includes payments by payment date and contributions by entry date',()=>{
 const invoice=expense('old-invoice',1000,1000,'Government');
 const payments=paymentsForExpenses([payment('p1',invoice,300,'2026-11-18'),payment('p2',invoice,700,'2026-12-14')],[invoice]);
 const contributions=records([['Government',350,'2026-11-19'],['Government',800]]);
 const result=contributionSummary(payments,contributions,inPeriod('This month','2026-12-14'),true);
 assert.equal(result.spent,700);
 assert.equal(result.contributed,800);
 assert.equal(result.balance,100);
 assert.deepEqual(result.history,[contributions[1]]);
});
