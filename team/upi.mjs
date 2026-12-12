/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createHash,randomBytes} from 'node:crypto';
import {saleTotals} from '../dist/core.mjs';
import {AppError} from '../dist/domain.mjs';
import {merchantVpa,bankUpiReference,upiUri} from '../dist/upi.mjs';

const bad=(status,message)=>{throw new AppError(status,message);};
const lifetime=15*60_000;
const fingerprint=v=>createHash('sha256').update(JSON.stringify([
  v.cart?.map(line=>[line.id,line.quantity]),v.orderId||'',v.discountPercent||'',v.discountAmount||'',
  v.partyId||'',v.centre||''
])).digest('hex');
const canSell=a=>a.owner||a.permissions.includes('Point of sale');
const expire=(message='The UPI request expired or changed. If the customer already paid, check your bank before requesting another payment.')=>bad(409,message);
function quoteTotal(s,v){
  if(!Array.isArray(v.cart)||v.cart.length<1||v.cart.length>250||v.cart.some(x=>!x||typeof x.id!=='string'||!Number.isSafeInteger(x.quantity)))
    bad(422,'Check the items and quantities in the basket.');
  try{return saleTotals(s,v.cart,v,v.orderId||'').totals.total;}
  catch(error){bad(422,error.message);}
}

export function setupUpi(db,{get,run}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS upi_profile (id INTEGER PRIMARY KEY CHECK(id=1), vpa TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS upi_quotes (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), request TEXT NOT NULL, vpa TEXT NOT NULL, paise INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS upi_quotes_expiry ON upi_quotes(expires);
    CREATE INDEX IF NOT EXISTS upi_quotes_actor ON upi_quotes(actor);
  `);
  const vpa=()=>get('SELECT vpa FROM upi_profile WHERE id=1')?.vpa||'';
  return {
    profile(){return {vpa:vpa()};},
    enabled(access){return canSell(access)&&!!vpa();},
    setProfile(input){
      if(typeof input.vpa!=='string'||input.vpa.length>128)bad(422,'Enter a UPI ID, or leave it blank to disable payment requests.');
      const value=input.vpa.trim(), normalized=merchantVpa(value);
      if(value&&!normalized)bad(422,'Enter a valid merchant UPI ID, for example shop@bank.');
      if(vpa()!==normalized)run('DELETE FROM upi_quotes');
      run('INSERT INTO upi_profile VALUES (1,?) ON CONFLICT(id) DO UPDATE SET vpa=excluded.vpa',normalized);
      return {vpa:normalized};
    },
    quote(s,user,access,body){
      if(!canSell(access))bad(403,'This role cannot open a POS payment request.');
      const address=vpa();
      if(!address)bad(409,'The owner has not configured a UPI ID.');
      if(body.rev!==s.rev)bad(409,'The company changed. Refresh and check the basket before requesting payment.');
      const sale=body.sale;
      if(!sale||typeof sale!=='object'||sale.method!=='UPI')bad(422,'Select UPI for this sale.');
      if(!access.owner&&(sale.discountAmount||sale.discountPercent||sale.partyId||sale.orderId||sale.centre))bad(403,'This role can request payment only for normal POS sales.');
      const paise=quoteTotal(s,sale);
      if(paise<=0)bad(422,'A UPI request needs a positive total.');
      const now=Date.now(), expires=now+lifetime;
      run('DELETE FROM upi_quotes WHERE expires<=?',now);
      if(get('SELECT count(*) AS n FROM upi_quotes WHERE actor=?',user.id).n>=40||get('SELECT count(*) AS n FROM upi_quotes').n>=300)
        bad(429,'Too many open payment requests. Wait for an older request to expire.');
      const id='SX'+randomBytes(12).toString('hex').toUpperCase();
      const uri=upiUri({vpa:address,name:s.store.name,paise,reference:id});
      run('INSERT INTO upi_quotes VALUES (?,?,?,?,?,?)',id,user.id,fingerprint(sale),address,paise,expires);
      return {id,uri,vpa:address,paise,expires};
    },
    validateSale(s,user,payload){
      const address=vpa(), hasQuote=payload.upiQuote!==undefined||payload.upiReference!==undefined||payload.upiConfirmed!==undefined;
      if(payload.method!=='UPI'){
        if(hasQuote)bad(422,'This payment request is for UPI only.');
        return null;
      }
      if(!address&&!hasQuote)return null; // Record an externally received payment when ShopX QR is not configured.
      if(!address)expire();
      if(!hasQuote)bad(422,'Open the UPI QR and confirm the payment separately before issuing the receipt.');
      const reference=bankUpiReference(payload.upiReference);
      if(payload.upiConfirmed!==true||!reference)bad(422,'Confirm the payment in the merchant account and enter its UPI transaction reference.');
      if(typeof payload.upiQuote!=='string'||!/^SX[A-F0-9]{24}$/.test(payload.upiQuote))expire();
      const quote=get('SELECT * FROM upi_quotes WHERE id=? AND actor=? AND expires>?',payload.upiQuote,user.id,Date.now());
      if(!quote||quote.vpa!==address||quote.request!==fingerprint(payload)||quote.paise!==quoteTotal(s,payload))expire();
      if(s.invoices.some(i=>i.payments.some(p=>p.upiReference===reference)))bad(409,'That UPI transaction reference was already recorded.');
      return {id:quote.id,paise:quote.paise,reference};
    },
    recordSale(s,billId,charge){
      if(!charge)return;
      const bill=s.invoices.find(i=>i.id===billId);
      const paid=bill?.payments.find(p=>p.method==='UPI');
      if(!paid||paid.amount!==charge.paise)expire();
      paid.upiReference=charge.reference;
      paid.upiRequest=charge.id;
      run('DELETE FROM upi_quotes WHERE id=?',charge.id);
    }
  };
}
