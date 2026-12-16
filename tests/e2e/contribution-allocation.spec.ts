import {test,expect} from '@playwright/test';

test('Amit covers the remaining spend after loan use, Sumit and Government funding',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-14T08:00:00Z'));
 await page.goto('/');
 const dashboard=page.getByRole('region',{name:'People’s contributions'});
 const sources=dashboard.getByRole('table',{name:'Funding by source'});
 const amit=sources.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Amit Mulmule',exact:true})});
 const loan=sources.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Loan',exact:true})});
 const balance=dashboard.locator('.contribution-total strong');

 await expect(sources.getByRole('columnheader')).toHaveText(['Source','Contribution share']);
 await expect(amit.getByRole('cell')).toHaveText('₹3,68,300');
 await page.getByLabel('Date range').selectOption('This month');
 for(const [name,amount] of [['Sumit Mulmule','45000'],['Government','39000'],['Loan','100000']]){
  await dashboard.getByRole('button',{name:'Add contribution'}).click();
  const dialog=page.getByRole('dialog',{name:'Add contribution'});
  await dialog.getByLabel('Contributor name').selectOption(name);
  await dialog.getByLabel('Amount contributed').fill(amount);
  await dialog.getByRole('button',{name:'Save record'}).click();
  await expect(dialog).toHaveCount(0);
 }
 await expect(balance).toHaveText('₹1,84,000');

 for(const [title,total,paid,source] of [
  ['Loan-funded site work','70000','49100','Loan'],
  ['Other site costs','183418','183418','Amit Mulmule'],
 ]){
  await page.getByRole('button',{name:'Add expense',exact:true}).first().click();
  const expense=page.getByRole('dialog',{name:'Expense form'});
  await expense.getByLabel('Expense title').fill(title);
  await expense.getByLabel('Expense type').selectOption('Other');
  await expense.getByLabel('Agreed total cost').fill(total);
  await expense.getByLabel('Vendor / contractor').fill('Local test supplier');
  await expense.getByLabel('Initial amount paid').fill(paid);
  await expense.getByLabel('Funding source').selectOption(source);
  await expense.getByRole('button',{name:'Save expense'}).click();
  await expect(expense).toHaveCount(0);
 }
 await expect(amit.getByRole('cell')).toHaveText('₹99,418');
 await expect(loan.getByRole('cell')).toContainText('₹49,100');
 await expect(loan.getByRole('cell')).toContainText('₹1,00,000 received');
 await expect(balance).toHaveText('₹50,900');

 await page.evaluate(()=>{location.hash='/reports'});
 const report=page.getByRole('combobox',{name:'Report type',exact:true});
 await report.selectOption('Contributions');
 await expect(page.locator('.report-allocation-note')).toContainText('Balance ₹50,900');
 const reportLoan=page.locator('.report-scroll tbody tr').filter({hasText:'Loan'});
 await expect(reportLoan.getByRole('cell')).toHaveText(['Loan','₹49,100','₹49,100']);
 const reportAmit=page.locator('.report-scroll tbody tr').filter({hasText:'Amit Mulmule'});
 await expect(reportAmit.getByRole('cell').nth(1)).toHaveText('₹99,418');
 await report.selectOption('Contribution history');
 await expect(page.locator('.report-scroll tbody tr')).toHaveCount(3);
 await expect(reportLoan.getByRole('cell').last()).toHaveText('₹1,00,000');

 await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link',{name:'Home'}).click();
 await page.getByRole('button',{name:'Preview as viewer',exact:true}).click();
 await expect(dashboard.getByText('Visible balance',{exact:true})).toBeVisible();
 await expect(balance).toHaveText('-₹48,518');
 await expect(sources.getByRole('columnheader')).toHaveText(['Source','Contributed']);
});
