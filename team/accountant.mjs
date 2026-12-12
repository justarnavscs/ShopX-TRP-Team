/* SPDX-License-Identifier: MIT OR Apache-2.0 */
// A separate projection, not the company with a handful of fields deleted.
// Descriptions (e.g. expense references) can contain customer/private details.
const classes=new Set(['Opening stock','Stock purchase','Stock adjustment','Sale','Payment','Sale reversal',
  'Payment reversal','Expense','Purchase','Supplier payment','Sales return','Purchase return',
  'Voucher reversal','Contra voucher','Journal voucher','Payment voucher','Receipt voucher']);

export function financeProjection(s,{flags}) {
  const catalogue=flags.includes('catalogue');
  return {
    accountGroups:s.accountGroups.map(({id,name,parent,kind})=>({id,name,parent,kind})),
    ledgerAccounts:s.ledgerAccounts.map(({id,name,group,active,liquid})=>({id,name,group,active,liquid})),
    costCentres:s.costCentres.map(({id,name})=>({id,name})),
    products:s.products.map(({id,sku,name,stock,reorder,value,archived,barcode,price,tax,category,photo})=>({
      sku,name,stock,reorder,value,archived,
      ...(catalogue?{id,barcode,price,tax,category,photo}:{})
    })),
    journal:s.journal.map(({date,type,lines,centres},index)=>{
      // New postings are prepended. Never send raw receipts, party records or free-text posting references.
      const ref='J-'+String(s.journal.length-index).padStart(6,'0');
      return {id:ref,ref,date,type:classes.has(type)?type:'Posting',
        lines:lines.map(([account,debit,credit])=>[account,debit,credit]),
        ...(Array.isArray(centres)?{centres:lines.map((_,i)=>typeof centres[i]==='string'?centres[i]:'')}:{})};
    })
  };
}
