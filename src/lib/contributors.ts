import type {Contribution} from '../types';
import {sumMoney} from './accounting';
import type {PaymentEntry} from './payment-ledger';

export const contributorNames=['Amit Mulmule','Sumit Mulmule','Government','Loan'] as const;
export type FundingSource=(typeof contributorNames)[number];
const defaultFundingSource=contributorNames[0];

export function contributorName(name:string){
 const trimmed=name.trim().replace(/\s+/g,' '),key=trimmed.toLowerCase();
 if(['amit','amit mulmule'].includes(key))return defaultFundingSource;
 if(['sumit','sumit mulmule'].includes(key))return contributorNames[1];
 if(['government','goverment','govt','govt.'].includes(key))return contributorNames[2];
 if(key==='loan')return contributorNames[3];
 return trimmed;
}

export function contributionSummary(entries:PaymentEntry[],records:Contribution[],inRange:(date:string)=>boolean,includeAutomaticAmit:boolean){
 const history=records.filter(record=>inRange(record.date));
 const sources=new Map<string,{contributed:number;spent:number}>(
  contributorNames.map(name=>[name,{contributed:0,spent:0}]),
 );
 for(const record of history){
  const name=contributorName(record.name);
  const source=sources.get(name)??{contributed:0,spent:0};
  source.contributed=sumMoney([source.contributed,record.amount]);
  sources.set(name,source);
 }
 let hasUnassignedPayments=false;
 for(const {expense,payment} of entries){
  if(!inRange(payment.date))continue;
  const name=expense.funding_source??defaultFundingSource;
  const source=sources.get(name)!;
  source.spent=sumMoney([source.spent,payment.amount]);
  if(!expense.funding_source)hasUnassignedPayments=true;
 }
 const loanSource=contributorNames[3];
 const contributed=sumMoney([...sources.values()].map(source=>source.contributed));
 const spent=sumMoney([...sources.values()].map(source=>source.spent));
 const amitRecorded=sources.get(defaultFundingSource)!.contributed;
 const loanUsed=sources.get(loanSource)!.spent;
 const otherContributions=sumMoney([...sources].flatMap(([name,source])=>
  name===defaultFundingSource||name===loanSource?[]:[source.contributed],
 ));
 const amitShare=includeAutomaticAmit?Math.max(0,sumMoney([spent,-loanUsed,-otherContributions])):amitRecorded;
 const funded=sumMoney([contributed,Math.max(0,sumMoney([amitShare,-amitRecorded]))]);
 const people=Array.from(sources,([name,amounts])=>({
  name,...amounts,
  share:name===defaultFundingSource?amitShare:includeAutomaticAmit&&name===loanSource?loanUsed:amounts.contributed,
 }));
 return {people,contributed,funded,spent,balance:sumMoney([funded,-spent]),history,hasUnassignedPayments};
}

export type ContributionSummary=ReturnType<typeof contributionSummary>;
