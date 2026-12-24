import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
test('PostgreSQL migration: permissions, public privacy, accounting, idempotency and stock',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated;
 grant select,insert,delete on storage.objects to anon,authenticated;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`);
 const migration=(await readFile('supabase/migrations/202611170001_core.sql','utf8')).replace('create extension if not exists pgcrypto;','-- gen_random_uuid is built into PostgreSQL');
 await db.exec(migration);
 const admin=randomUUID(),other=randomUUID();await db.query('insert into auth.users values($1),($2)',[admin,other]);await db.query('insert into public.admin_profiles(user_id) values($1)',[admin]);
 const role=async(user?:string)=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);await db.exec('set role '+(user?'authenticated':'anon'))};
 const snapshot=async()=>((await db.query<{s:any}>('select public.app_snapshot() s')).rows[0].s);
 const expense={title:'Cement invoice',date:'2026-11-17',category:'Materials',material:'Cement',unit:'bags',quantity:100,rate:385,vendor:'Test supplier',paid:8000,method:'UPI',notes:'PRIVATE_EXPENSE_NOTE',description:'Public description'};
 const save=async(p:any,key=randomUUID())=>(await db.query<{id:string}>('select public.save_expense($1::jsonb,$2::uuid) id',[JSON.stringify(p),key])).rows[0].id;
 const record=async(kind:string,p:any,key=randomUUID())=>(await db.query<{id:string}>('select public.save_record($1,$2::jsonb,$3::uuid) id',[kind,JSON.stringify(p),key])).rows[0].id;
 const remove=async(kind:string,id:string)=>db.query('select public.delete_record($1,$2::uuid)',[kind,id]);
 // Migrate an existing invoice rather than testing only an empty installation.
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
 const legacy=await save(expense);const legacyBefore=(await snapshot()).expenses[0];
 await db.exec(await readFile('supabase/migrations/202611180001_material_lines.sql','utf8'));
 const migrated=(await snapshot()).expenses.find((e:any)=>e.id===legacy);
 assert.equal(migrated.amount,legacyBefore.amount);assert.equal(migrated.paid,legacyBefore.paid);
 assert.equal(migrated.items.length,1);assert.equal(migrated.items[0].quantity,100);
 assert.equal(migrated.items[0].materialId,legacyBefore.materialId);
 await remove('expenses',legacy);
 await role();assert.equal((await snapshot()).admin,false);assert.equal((await snapshot()).expenses.length,0);
 await assert.rejects(save(expense),/permission denied/);
 await role(other);await assert.rejects(save(expense),/administrator/);
 await role(admin);const request=randomUUID(),id=await save(expense,request);assert.equal(await save(expense,request),id);
 let s=await snapshot();assert.equal(s.expenses.length,1);assert.equal(s.expenses[0].amount,38500);assert.equal(s.expenses[0].paid,8000);
 const mid=s.expenses[0].materialId,vid=s.expenses[0].vendorId;
 const payment=async(amount:number,key=randomUUID())=>(await db.query<{id:string}>('select public.save_payment($1::jsonb,$2::uuid) id',[JSON.stringify({expense_id:id,date:'2026-11-17',amount,method:'Bank Transfer',reference:'PRIVATE_BANK_REFERENCE',notes:'PRIVATE_PAYMENT_NOTE'}),key])).rows[0].id;
 const payKey=randomUUID(),pid=await payment(5000,payKey);assert.equal(await payment(5000,payKey),pid);
 assert.equal((await snapshot()).expenses[0].paid,13000);assert.equal((await snapshot()).expenses[0].amount,38500);
 await assert.rejects(payment(30000),/exceeds/);
 const usage=await record('material_consumption',{material_id:mid,date:'2026-11-17',quantity:65,location:'Foundation',notes:'PRIVATE_USAGE_NOTE'});
 assert.equal((await snapshot()).expenses[0].amount,38500);
 await assert.rejects(record('material_consumption',{material_id:mid,date:'2026-11-17',quantity:36,location:'Walls'}),/exceeds/);
 await assert.rejects(save({...expense,id,version:1,quantity:50}),/exceeds/);
 await assert.rejects(remove('expenses',id),/exceeds/);
 await assert.rejects(save({...expense,id,version:0}),/another session/);
 await record('contributions',{name:'Family',date:'2026-11-17',amount:60000});
 await record('vendors',{id:vid,name:'Test supplier',phone:'PRIVATE_PHONE',address:'PRIVATE_ADDRESS',notes:'PRIVATE_VENDOR_NOTE'});
 assert.equal((await snapshot()).expenses[0].amount,38500);
 await role();s=await snapshot();assert.equal(s.expenses[0].paid,13000);assert.equal(s.payments.length,2);assert.equal(s.expenses[0].description,'Public description');assert.equal(s.activity.length,0);
 assert(!JSON.stringify(s).includes('PRIVATE_'));
 for(const table of ['expenses','expense_items','vendors','payments','receipt_metadata','admin_profiles','activity_logs','material_consumption','project_settings','contributions','materials','labour_entries'])await assert.rejects(db.query('select * from public.'+table),/permission denied/);
 await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('receipts','unauthorized/image')"),/row-level security/);
 await role(other);await assert.rejects(db.exec("insert into storage.objects(bucket_id,name) values('receipts','unauthorized/image')"),/row-level security/);
 await assert.rejects(db.query('insert into public.admin_profiles(user_id) values($1)',[other]),/permission denied/);
 await role(admin);await record('material_consumption',{id:usage,material_id:mid,date:'2026-11-17',quantity:40,location:'Corrected foundation'});
 await save({...expense,id,version:1,quantity:50});assert.equal((await snapshot()).expenses[0].amount,19250);
 await assert.rejects(db.query('update public.expenses set amount=1'),/permission denied/);
 const hidden=await save({...expense,title:'Private invoice',is_public:false,paid:0});
 await role();s=await snapshot();assert(!s.expenses.some((e:any)=>e.id===hidden));assert.equal(s.materials[0].partial,true);assert.equal(s.consumption.length,0);
 await role(admin);await remove('material_consumption',usage);await remove('expenses',hidden);await remove('expenses',id);s=await snapshot();assert.equal(s.expenses.length,0);assert.equal(s.payments.length,0);assert(s.activity.some((a:any)=>a.action==='DELETE'));
 await assert.rejects(remove('expenses',randomUUID()),/not found/);
 const multiKey=randomUUID();const multi={...expense,title:'Multi-material invoice',paid:2000,items:[{material:'Cement',quantity:10,unit:'bags',rate:400},{material:'Steel',quantity:50,unit:'kg',rate:60},{material:'Waterproofing compound',quantity:2,unit:'litres',rate:350}]};
 const multiId=await save(multi,multiKey);assert.equal(await save(multi,multiKey),multiId);
 s=await snapshot();assert.equal(s.expenses.length,1);let invoice=s.expenses[0];assert.equal(invoice.amount,7700);assert.equal(invoice.paid,2000);assert.equal(invoice.items.length,3);assert.equal(s.payments.length,1);
 const cementId=invoice.items.find((i:any)=>i.material==='Cement').materialId;
 const multiUsage=await record('material_consumption',{material_id:cementId,date:'2026-11-18',quantity:8,location:'Multi-material work'});
 await assert.rejects(save({...multi,id:multiId,version:1,items:multi.items.slice(1)}),/exceeds/);
 assert.equal((await snapshot()).expenses[0].items.length,3);
 await save({...multi,id:multiId,version:1,items:[{...multi.items[0],quantity:8},...multi.items.slice(1)]});
 invoice=(await snapshot()).expenses[0];assert.equal(invoice.amount,6900);assert.equal(invoice.paid,2000);
 await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1)",[admin+'/multi-proof']);
 await save({...multi,id:multiId,version:2,items:[{...multi.items[0],quantity:8},...multi.items.slice(1)],proof:{path:admin+'/multi-proof',name:'upi.png',type:'image/png'}});
 assert.equal((await snapshot()).expenses[0].proof.path,admin+'/multi-proof');
 await role();s=await snapshot();invoice=s.expenses[0];assert.equal(s.schemaVersion,2);assert.equal(invoice.items.length,3);assert.equal(invoice.amount,6900);assert(!invoice.proof);assert(!JSON.stringify(s).includes('PRIVATE_'));
 await role(admin);const hiddenMulti=await save({...multi,paid:0,is_public:false});await role();s=await snapshot();assert.equal(s.expenses.length,1);assert(s.materials.find((m:any)=>m.id===cementId).partial);assert(!s.consumption.some((c:any)=>c.id===multiUsage));
 await role(admin);await remove('expenses',hiddenMulti);await remove('material_consumption',multiUsage);await remove('expenses',multiId);assert.equal((await snapshot()).expenses.length,0);
 // Reproduce the reported invoice and retain another genuinely paise-paid bill.
 const roundedTarget='f67f6bf1-4bff-4c78-991d-e329117aba93';
 const steelId=(await snapshot()).materials.find((m:any)=>m.name==='Steel').id;
 const exactPayload={...expense,title:'Exact paise payment',material:'Steel',unit:'tonnes',quantity:1.5,rate:6526.67,paid:9790.01};
 const exactId=await save(exactPayload);
 await db.exec('reset role');await db.exec('begin');
 await db.query("insert into public.expenses(id,request_key,title,date,category,material_id,vendor_id,quantity,rate,amount,method) values($1,$2,'Reported steel invoice','2026-11-08','Materials',$3,$4,1.5,6526.67,9790.01,'UPI')",[roundedTarget,randomUUID(),steelId,vid]);
 await db.query('insert into public.expense_items(expense_id,material_id,position,quantity,rate) values($1,$2,1,1.5,6526.67)',[roundedTarget,steelId]);
 await db.query("insert into public.payments(request_key,expense_id,date,amount,method) values($1,$2,'2026-11-08',9790,'UPI')",[randomUUID(),roundedTarget]);await db.exec('commit');
 const paymentIds=(await snapshot()).payments.map((p:any)=>p.id).sort();
 await db.exec(await readFile('supabase/migrations/202611180002_whole_rupee_rounding.sql','utf8'));
 s=await snapshot();const repaired=s.expenses.find((e:any)=>e.id===roundedTarget);
 assert.equal(repaired.amount,9790);assert.equal(repaired.paid,9790);assert.equal(repaired.items[0].quantity,1.5);assert.equal(repaired.items[0].roundToRupee,true);
 assert.deepEqual(s.payments.map((p:any)=>p.id).sort(),paymentIds);
 assert.equal(s.expenses.find((e:any)=>e.id===exactId).amount,9790.01);
 await role(admin);await assert.rejects(save({...exactPayload,id:exactId,version:1,items:[{material:'Steel',unit:'tonnes',quantity:1.5,rate:6526.67,roundToRupee:true}]}),/exceeds/);
 const roundedId=await save({...exactPayload,title:'Rounded steel invoice',paid:9790,items:[{material:'Steel',unit:'tonnes',quantity:1.5,rate:6526.67,roundToRupee:true}]});
 const rounded=(await snapshot()).expenses.find((e:any)=>e.id===roundedId);assert.equal(rounded.amount,9790);assert.equal(rounded.items[0].amount,9790);assert.equal(rounded.paid,9790);
 await role();assert.equal((await snapshot()).wholeRupeeRounding,true);
 // Payment attachments migrate existing records without moving invoice receipts.
 await db.exec('reset role');await db.exec(await readFile('supabase/migrations/202611180003_payment_images.sql','utf8'));
 await role(admin);s=await snapshot();assert.equal(s.paymentAttachments,true);assert.deepEqual(s.payments.map((p:any)=>p.id).sort(),[...paymentIds,...s.payments.filter((p:any)=>p.expense_id===roundedId).map((p:any)=>p.id)].sort());
 const imageInvoice={...expense,title:'Two instalments',date:'2026-11-01',quantity:100,rate:500,paid:30000};
 const imageExpense=await save(imageInvoice);
 let first=(await snapshot()).payments.find((p:any)=>p.expense_id===imageExpense);
 const paths=Array.from({length:6},(_,i)=>`${admin}/payments/test/${i}`);
 for(const path of paths)await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1)",[path]);
 const proof=(i:number)=>({path:paths[i],name:`PRIVATE_PAYMENT_${i}.png`,type:'image/png'});
 const savePayment=async(p:any,key=randomUUID())=>(await db.query<{id:string}>('select public.save_payment($1::jsonb,$2::uuid) id',[JSON.stringify(p),key])).rows[0].id;
 const firstPayload={...first,proofs:[proof(0),proof(1)]};await savePayment(firstPayload);
 await assert.rejects(savePayment(firstPayload),/another session/);
 const secondPayload={expense_id:imageExpense,date:'2026-11-19',amount:20000,method:'UPI',proofs:[proof(2),proof(3)]},imageKey=randomUUID();
 const secondId=await savePayment(secondPayload,imageKey);assert.equal(await savePayment(secondPayload,imageKey),secondId);
 s=await snapshot();let attached=s.payments.filter((p:any)=>p.expense_id===imageExpense);assert.equal(attached.length,2);assert.equal(attached.find((p:any)=>p.id===first.id).date,'2026-11-01');assert.equal(attached.find((p:any)=>p.id===secondId).date,'2026-11-19');assert(attached.every((p:any)=>p.proofs.length===2));
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).amount,50000);assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).paid,50000);
 let second=attached.find((p:any)=>p.id===secondId);
 for(const bad of [paths.map((_,i)=>proof(i)),[proof(0)],[proof(4),proof(4)],[{...proof(4),type:'text/html'}],[{...proof(4),path:`${admin}/missing`}],[{...proof(4),path:'someone-else/image'}]])await assert.rejects(savePayment({...second,proofs:bad}));
 await assert.rejects(savePayment({...second,amount:20001,proofs:[proof(4)]}),/exceeds/);
 second=(await snapshot()).payments.find((p:any)=>p.id===secondId);assert.equal(second.proofs.length,2);assert.equal(second.version,1);
 await savePayment({...second,proofs:[proof(4)]});s=await snapshot();assert.equal(s.payments.find((p:any)=>p.id===secondId).proofs.length,1);assert.equal(s.payments.find((p:any)=>p.id===first.id).proofs.length,2);assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).paid,50000);
 // An older client omitting proofs must preserve attachments.
 second=s.payments.find((p:any)=>p.id===secondId);delete second.proofs;await savePayment(second);assert.equal((await snapshot()).payments.find((p:any)=>p.id===secondId).proofs.length,1);
 await role();s=await snapshot();assert(!JSON.stringify(s).includes('PRIVATE_PAYMENT_'));assert(s.payments.every((p:any)=>!('proofs' in p)));await assert.rejects(db.query('select * from public.payment_receipts'),/permission denied/);await assert.rejects(savePayment(second),/permission denied/);
 await role(other);await assert.rejects(savePayment(second),/administrator/);await assert.rejects(db.exec('select private.app_snapshot_before_payment_images()'),/permission denied/);
 const receiptPath=admin+'/public-expense-receipt';
 await db.exec('reset role');
 await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1)",[receiptPath]);
 await role(admin);
 const receiptExpense={...expense,category:'Other',paid:0,proof:{path:receiptPath,name:'invoice.png',type:'image/png'}};
 const receiptId=await save(receiptExpense);
 await db.exec('reset role');
 const receiptMigration=await readFile('supabase/migrations/202611200001_public_expense_receipts.sql','utf8');
 await db.exec(receiptMigration);
 await db.exec(receiptMigration);
 await db.exec(await readFile('supabase/migrations/202611200002_payment_order.sql','utf8'));
 for(const viewer of [undefined,other]){
  await role(viewer);
  const publicSnapshot=await snapshot();
  assert.equal(publicSnapshot.publicExpenseReceipts,true);
  assert(publicSnapshot.payments.length>0);
  assert(publicSnapshot.payments.every((p:any)=>p.created_at&&!('proofs' in p)&&!('notes' in p)));
  const publicInvoice=publicSnapshot.expenses.find((e:any)=>e.id===receiptId);
  assert.equal(publicInvoice.proof.path,receiptPath);
  assert.equal(publicInvoice.notes,undefined);
  assert.deepEqual((await db.query("select name from storage.objects where bucket_id='receipts'")).rows,[{name:receiptPath}]);
 }
 await role(admin);
 await save({...receiptExpense,id:receiptId,version:1,is_public:false});
 assert.equal((await snapshot()).expenses.find((e:any)=>e.id===receiptId).proof.path,receiptPath);
 await role();
 assert(!(await snapshot()).expenses.some((e:any)=>e.id===receiptId));
 assert.deepEqual((await db.query("select name from storage.objects where bucket_id='receipts'")).rows,[]);
 await role(admin);await remove('expenses',receiptId);

 // The new policy exposes only opted-in images on publicly visible expenses.
 await db.exec('reset role');
 await db.exec(await readFile('supabase/migrations/202611200003_public_payment_receipts.sql','utf8'));
 const visiblePaths=async()=>(await db.query<{name:string}>("select name from storage.objects where bucket_id='receipts' order by name")).rows.map(r=>r.name);
 await role();
 assert.equal((await snapshot()).publicPaymentReceipts,true);
 assert.deepEqual(await visiblePaths(),[]);
 assert((await snapshot()).payments.every((p:any)=>!('proofs' in p)));
 await role(admin);
 first=(await snapshot()).payments.find((p:any)=>p.id===first.id);
 assert(first.proofs.every((image:any)=>image.is_public===false));
 await savePayment({...first,reference:'PRIVATE_PAYMENT_REFERENCE',notes:'PRIVATE_PAYMENT_NOTE',proofs:[{...proof(0),is_public:true},proof(1)]});
 first=(await snapshot()).payments.find((p:any)=>p.id===first.id);
 // The previous frontend sent image metadata without a visibility field.
 await savePayment({...first,proofs:[proof(0),proof(1)]});
 for(const viewer of [undefined,other]){
  await role(viewer);
  const publicSnapshot=await snapshot();
  const payment=publicSnapshot.payments.find((p:any)=>p.id===first.id);
  assert.deepEqual(payment.proofs.map((image:any)=>image.path),[paths[0]]);
  assert(!('notes' in payment)&&!('reference' in payment));
  assert(!('proofs' in publicSnapshot.payments.find((p:any)=>p.id===secondId)));
  assert.deepEqual(await visiblePaths(),[paths[0]]);
  await assert.rejects(savePayment({...first,proofs:[{...proof(1),is_public:true}]}),/permission denied|administrator/);
 }
 await role(admin);
 let publicImageInvoice=(await snapshot()).expenses.find((e:any)=>e.id===imageExpense);
 await save({...imageInvoice,id:imageExpense,version:publicImageInvoice.version,is_public:false});
 await role();
 assert(!(await snapshot()).payments.some((p:any)=>p.expense_id===imageExpense));
 assert.deepEqual(await visiblePaths(),[]);
 await role(admin);
 publicImageInvoice=(await snapshot()).expenses.find((e:any)=>e.id===imageExpense);
 await save({...imageInvoice,id:imageExpense,version:publicImageInvoice.version,is_public:true});
 first=(await snapshot()).payments.find((p:any)=>p.id===first.id);
 await savePayment({...first,proofs:[{...proof(0),is_public:false},proof(1)]});
 await role();
 assert((await snapshot()).payments.every((p:any)=>!('proofs' in p)));
 assert.deepEqual(await visiblePaths(),[]);
 await db.exec('reset role');
 await db.exec(await readFile('supabase/migrations/202612010001_expense_payment_edits.sql','utf8'));
 await db.exec(await readFile('supabase/migrations/202612090001_expense_funding_sources.sql','utf8'));
 const saveExpenseWithPayments=async(p:any,changes:any[])=>(await db.query<{result:{id:string;removed_receipts:string[]}}>(
  'select public.save_expense_with_payments($1::jsonb,$2::uuid,$3::jsonb) result',
  [JSON.stringify(p),randomUUID(),JSON.stringify(changes)],
 )).rows[0].result;
 await role(admin);
 s=await snapshot();
 assert.equal(s.expenseFundingSources,true);
 const fundingKey=randomUUID();
 const funded={...expense,title:'Invoice with assigned funding',funding_source:'Amit Mulmule',paid:0};
 const fundedId=await save(funded,fundingKey);
 assert.equal(await save({...funded,funding_source:'Sumit Mulmule'},fundingKey),fundedId);
 assert.equal((await snapshot()).expenses.find((e:any)=>e.id===fundedId).funding_source,'Amit Mulmule');
 await assert.rejects(save({...funded,funding_source:'Unknown source'}),/check constraint/);
 await remove('expenses',fundedId);
 first=s.payments.find((p:any)=>p.id===first.id);
 second=s.payments.find((p:any)=>p.id===secondId);
 publicImageInvoice=s.expenses.find((e:any)=>e.id===imageExpense);
 const revisedInvoice={...imageInvoice,id:imageExpense,version:publicImageInvoice.version,rate:460,funding_source:'Loan'};
 const firstChange={id:first.id,version:first.version,amount:25000,date:'2026-11-03',method:'Cash'};
 const newPayment={amount:1000,date:'2026-11-30',method:'UPI'};
 for(const viewer of [undefined,other]){
  await role(viewer);
  await assert.rejects(saveExpenseWithPayments(revisedInvoice,[firstChange]),/permission denied|administrator/);
 }
 await role(admin);
 await assert.rejects(saveExpenseWithPayments(revisedInvoice,[{...firstChange,version:first.version-1}]),/another session/);
 await assert.rejects(saveExpenseWithPayments(revisedInvoice,[{...firstChange,amount:27000},newPayment]),/exceeds/);
 await assert.rejects(saveExpenseWithPayments(revisedInvoice,[{...firstChange,id:paymentIds[0]}]),/another session/);
 s=await snapshot();
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).version,publicImageInvoice.version);
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).amount,50000);
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).funding_source,undefined);
 assert.equal(s.payments.find((p:any)=>p.id===first.id).amount,30000);
 assert.deepEqual(await saveExpenseWithPayments(revisedInvoice,[firstChange,newPayment]),{id:imageExpense,removed_receipts:[]});
 s=await snapshot();
 const revised=s.expenses.find((e:any)=>e.id===imageExpense);
 assert.equal(revised.amount,46000);
 assert.equal(revised.paid,46000);
 assert.equal(revised.funding_source,'Loan');
 assert.equal(s.payments.filter((p:any)=>p.expense_id===imageExpense).length,3);
 const revisedFirst=s.payments.find((p:any)=>p.id===first.id);
 assert.equal(revisedFirst.amount,25000);
 assert.equal(revisedFirst.date,firstChange.date);
 assert.equal(revisedFirst.method,firstChange.method);
 for(const field of ['proofs','reference','notes','created_at'])assert.deepEqual(revisedFirst[field],first[field]);
 assert.deepEqual(s.payments.find((p:any)=>p.id===secondId),second);
 const removed=await saveExpenseWithPayments({...revisedInvoice,funding_source:undefined,version:revised.version},[{id:second.id,version:second.version,amount:0}]);
 assert.deepEqual(removed,{id:imageExpense,removed_receipts:[paths[4]]});
 s=await snapshot();
 assert(!s.payments.some((p:any)=>p.id===secondId));
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).paid,26000);
 assert.equal(s.expenses.find((e:any)=>e.id===imageExpense).funding_source,'Loan');
 for(const viewer of [undefined,other]){
  await role(viewer);
  assert.equal((await snapshot()).expenses.find((e:any)=>e.id===imageExpense).funding_source,undefined);
  await assert.rejects(db.exec('select private.app_snapshot_before_expense_funding()'),/permission denied/);
 }
 await role(admin);
 await remove('expenses',imageExpense);await db.exec('reset role');assert.equal((await db.query<{n:number}>('select count(*)::int n from public.payment_receipts')).rows[0].n,0);

 const extraReceipts=['page-2.png','page-3.png'].map(name=>({path:admin+'/receipt-'+name,name,type:'image/png'}));
 for(const image of extraReceipts)await db.query("insert into storage.objects(bucket_id,name) values('receipts',$1)",[image.path]);
 await role(admin);
 const legacyReceiptInvoice=await save(receiptExpense);
 await db.exec('reset role');
 await db.exec(await readFile('supabase/migrations/202612140001_expense_receipt_images.sql','utf8'));
 const saveReceipts=async(p:any,changes:any[]=[],key=randomUUID())=>(await db.query<{result:{id:string;removed_receipts:string[]}}>(
  'select public.save_expense_with_receipts($1::jsonb,$2::uuid,$3::jsonb) result',
  [JSON.stringify(p),key,JSON.stringify(changes)],
 )).rows[0].result;
 const receiptInvoice=async()=>(await snapshot()).expenses.find((e:any)=>e.id===legacyReceiptInvoice);
 await role(admin);
 assert.equal((await snapshot()).expenseReceiptImages,true);
 assert.deepEqual((await receiptInvoice()).proofs.map((image:any)=>image.path),[receiptPath]);
 const receiptEdit={...receiptExpense,id:legacyReceiptInvoice,version:1,proofs:[receiptExpense.proof,...extraReceipts]};
 await assert.rejects(saveReceipts({...receiptEdit,proofs:Array(6).fill(receiptExpense.proof)}),/At most 5/);
 await assert.rejects(saveReceipts({...receiptEdit,proofs:[extraReceipts[0],extraReceipts[0]]}),/duplicate/);
 await assert.rejects(saveReceipts(receiptEdit,[{amount:99999,date:'2026-11-27',method:'UPI'}]),/exceeds/);
 assert.equal((await receiptInvoice()).proofs.length,1);
 assert.deepEqual(await saveReceipts(receiptEdit,[{amount:100,date:'2026-11-27',method:'UPI'}]),{id:legacyReceiptInvoice,removed_receipts:[]});
 assert.equal((await receiptInvoice()).paid,100);
 const allReceiptPaths=[receiptPath,...extraReceipts.map(image=>image.path)];
 assert.deepEqual((await receiptInvoice()).proofs.map((image:any)=>image.path),allReceiptPaths);
 await assert.rejects(savePayment({expense_id:legacyReceiptInvoice,amount:1,date:'2026-11-27',method:'Cash',proofs:[extraReceipts[0]]}),/already attached/);

 for(const viewer of [undefined,other]){
  await role(viewer);
  assert.equal((await receiptInvoice()).proof.path,receiptPath);
  assert.deepEqual((await receiptInvoice()).proofs.map((image:any)=>image.path),allReceiptPaths);
  assert.deepEqual(await visiblePaths(),[...allReceiptPaths].sort());
  await assert.rejects(saveReceipts({...receiptEdit,version:2}),/permission denied|administrator/);
  await assert.rejects(db.query('select * from public.additional_expense_receipts'),/permission denied/);
 }
 await role(admin);
 await save({...receiptExpense,id:legacyReceiptInvoice,version:2,is_public:false});
 assert.equal((await receiptInvoice()).proofs.length,3,'Older clients preserve additional receipts');
 await role();
 assert.equal(await receiptInvoice(),undefined);
 assert.deepEqual(await visiblePaths(),[]);

 await role(admin);
 const promote={...receiptEdit,version:3,is_public:false,proofs:extraReceipts};
 assert.deepEqual(await saveReceipts(promote),{id:legacyReceiptInvoice,removed_receipts:[receiptPath]});
 assert.equal((await receiptInvoice()).proof.path,extraReceipts[0].path);
 assert.deepEqual((await receiptInvoice()).proofs.map((image:any)=>image.path),extraReceipts.map(image=>image.path));
 await assert.rejects(saveReceipts(promote),/changed in another session/);
 await remove('expenses',legacyReceiptInvoice);
 const receiptKey=randomUUID();
 const created=await saveReceipts({...receiptExpense,proofs:extraReceipts},[],receiptKey);
 assert.deepEqual(await saveReceipts({...receiptExpense,proofs:[]},[],receiptKey),created);
 assert.equal((await snapshot()).expenses.find((e:any)=>e.id===created.id).proofs.length,2);
 await remove('expenses',created.id);
 await db.exec('reset role');
 assert.equal((await db.query<{n:number}>('select count(*)::int n from public.additional_expense_receipts')).rows[0].n,0);

 // Isolate funding totals from the earlier invoice and contribution fixtures.
 await role(admin);
 const existing = await snapshot();
 for(const invoice of existing.expenses)await remove('expenses',invoice.id);
 for(const contribution of existing.contributions)await remove('contributions',contribution.id);
 const {current_month,last_month,older_month,next_month}=(await db.query<{
  current_month:string;last_month:string;older_month:string;next_month:string;
 }>(`with calendar as (select date_trunc('month',now() at time zone 'Asia/Kolkata')::date as month_start)
 select month_start::text as current_month,
  (month_start-interval '1 month')::date::text as last_month,
  (month_start-interval '2 months')::date::text as older_month,
  (month_start+interval '1 month')::date::text as next_month
 from calendar`)).rows[0];
 const publicFunded=await save({...expense,date:older_month,paid:1000,funding_source:'Amit Mulmule'});
 await savePayment({expense_id:publicFunded,date:last_month,amount:9990.5,method:'UPI'});
 const privateLoan=await save({...expense,title:'PRIVATE_FUNDING_INVOICE',date:older_month,paid:0,funding_source:'Loan',is_public:false});
 const privateLoanPayment=await savePayment({expense_id:privateLoan,date:current_month,amount:4910.25,method:'UPI'});
 await record('contributions',{name:'Loan',date:current_month,amount:10000});
 await record('contributions',{name:'Sumit',date:last_month,amount:4500});
 const privateContribution=await record('contributions',{name:'Government',date:current_month,amount:3900,is_public:false});
 await record('contributions',{name:'Government',date:older_month,amount:100.25});
 await record('contributions',{name:'Government',date:next_month,amount:26.5});
 await db.exec('reset role');
 await db.exec(await readFile('supabase/migrations/202612160001_shared_funding_totals.sql','utf8'));
 await role(admin);
 const adminFundingSnapshot=await snapshot();
 assert.equal(adminFundingSnapshot.projectFunding,undefined);
 assert.equal(adminFundingSnapshot.expenses.find((e:any)=>e.id===privateLoan).funding_source,'Loan');
 assert(adminFundingSnapshot.contributions.some((c:any)=>c.id===privateContribution));
 for(const viewer of [undefined,other]){
  await role(viewer);
  const publicFundingSnapshot=await snapshot();
  assert.deepEqual(publicFundingSnapshot.projectFunding,{
   'All time':{
    contributions:[{name:'Government',amount:4026.75},{name:'Loan',amount:10000},{name:'Sumit',amount:4500}],
    spent:15900.75,loanUsed:4910.25,
   },
   'This month':{
    contributions:[{name:'Government',amount:3900},{name:'Loan',amount:10000}],spent:4910.25,loanUsed:4910.25,
   },
   'Last month':{
    contributions:[{name:'Sumit',amount:4500}],spent:9990.5,loanUsed:0,
   },
   'Last 2 months':{
    contributions:[{name:'Government',amount:3900},{name:'Loan',amount:10000},{name:'Sumit',amount:4500}],
    spent:14900.75,loanUsed:4910.25,
   },
  });
  assert(!publicFundingSnapshot.expenses.some((e:any)=>e.id===privateLoan));
  assert(!publicFundingSnapshot.payments.some((p:any)=>p.id===privateLoanPayment));
  assert(!publicFundingSnapshot.contributions.some((c:any)=>c.id===privateContribution));
  assert.equal(publicFundingSnapshot.expenses.find((e:any)=>e.id===publicFunded).funding_source,undefined);
  assert.equal(publicFundingSnapshot.activity.length,0);
  await assert.rejects(db.exec('select private.app_snapshot_before_shared_funding()'),/permission denied/);
 }
 }finally{await db.close()}
});
