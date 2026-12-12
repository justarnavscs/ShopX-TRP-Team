/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {event,id,toCents,toCount} from '../dist/core.mjs';
import {AppError,execute} from '../dist/domain.mjs';

export const CATALOGUE_COLUMNS=['sku','name','barcode','category','unit_price_inr','tax_rate_pct','reorder_point'];
export const CATALOGUE_TEMPLATE=CATALOGUE_COLUMNS.join(',')+'\r\nDEMO-SKU,Example product,0012345678905,General,100.00,5,3\r\n';
export const MAX_CATALOGUE_ROWS=300;
export const MAX_CATALOGUE_BYTES=200_000;
const EXPIRES_AFTER=10*60_000;
const fail=(status,message)=>{throw new AppError(status,message);};
const hash=s=>createHash('sha256').update(s).digest('hex');
const upper=s=>String(s??'').toUpperCase();
const keyFormat=/^[a-f0-9]{24}$/;
const formulaStart=/^[=+@-]/;
const unsafeText=/[\x00-\x1F\x7F\u2028\u2029]/;

// An inventory cell is deliberately one line. Quotes and escaped double quotes
// are accepted, but fields cannot hide additional rows or raw control characters.
function splitCSVRow(line) {
  const out=[];
  let i=0;
  while(i<=line.length) {
    if(out.length>=CATALOGUE_COLUMNS.length)throw new Error('Incorrect column count.');
    let value='';
    if(line[i]==='"') {
      let closed=false;
      for(i++;i<line.length;i++){
        if(line[i]!=='"'){value+=line[i];continue;}
        if(line[i+1]==='"'){value+='"';i++;continue;}
        closed=true;i++;break;
      }
      if(!closed||(i<line.length&&line[i]!==','))throw new Error('Invalid quoted field. Use doubled quotes for a literal quote.');
    }else{
      const comma=line.indexOf(',',i);
      const end=comma===-1?line.length:comma;
      value=line.slice(i,end);
      if(value.includes('"'))throw new Error('Quote the entire field if it contains quotes or commas.');
      i=end;
    }
    if(unsafeText.test(value))throw new Error('Remove control characters and line breaks from fields.');
    out.push(value.trim());
    if(i===line.length)break;
    i++;
  }
  if(out.length!==CATALOGUE_COLUMNS.length)throw new Error('Use all seven template columns, even when barcode or category is blank.');
  return out;
}

function rowFields(values) {
  let [sku,name,barcode,category,price,tax,reorder]=values;
  sku=upper(sku);
  if(!/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(sku))throw new Error('SKU must be 1–32 letters, numbers, periods, underscores or hyphens.');
  if(!name||name.length>90)throw new Error('Enter a product name under 91 characters.');
  if(barcode.length>48)throw new Error('Barcode cannot exceed 48 characters.');
  if(category.length>40)throw new Error('Category cannot exceed 40 characters.');
  if([name,barcode,category].some(x=>formulaStart.test(x)))throw new Error('Name, barcode and category cannot start with a spreadsheet formula marker.');
  try{toCents(price);}catch{throw new Error('Enter unit_price_inr as a nonnegative INR amount with at most two decimals.');}
  try{
    if(toCents(tax)>10_000)throw new Error();
  }catch{throw new Error('Enter tax_rate_pct from 0 to 100 with at most two decimals.');}
  try{toCount(reorder);}catch{throw new Error('Enter reorder_point as a whole number from 0 to 1,000,000.');}
  return {sku,name,barcode,category,price,tax,reorder,stock:'0',cost:'0'};
}

export function reviewCatalogue(csv,products) {
  if(typeof csv!=='string'||!csv.length||Buffer.byteLength(csv,'utf8')>MAX_CATALOGUE_BYTES) {
    fail(400,'Choose a nonempty UTF-8 CSV file under 200 KB.');
  }
  const lines=csv.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').split('\n');
  while(lines.length&&lines.at(-1)==='')lines.pop();
  if(lines.length>MAX_CATALOGUE_ROWS+1)fail(400,'A file can contain at most 300 products.');
  const errors=[];
  let errorCount=0;
  const issues=(line,reason)=>{
    errorCount++;
    if(errors.length<25)errors.push({line,reason});
  };
  if(lines[0]!==CATALOGUE_COLUMNS.join(',')) {
    issues(1,'The CSV header does not match the template. Keep the column names and order unchanged.');
    return {total:Math.max(lines.length-1,0),rows:[],errors,errorCount};
  }
  if(lines.length===1)issues(2,'Add at least one new product under the header row.');
  const existing=new Set(products.flatMap(p=>[upper(p.sku),upper(p.barcode)].filter(Boolean)));
  const inFile=new Map(),rows=[];
  for(let i=1;i<lines.length;i++) {
    const line=i+1;
    try {
      if(!lines[i].trim())throw new Error('Remove the blank row.');
      const product=rowFields(splitCSVRow(lines[i]));
      const keys=[...new Set([product.sku,upper(product.barcode)].filter(Boolean))];
      const used=keys.find(k=>existing.has(k));
      const firstDuplicate=keys.find(k=>inFile.has(k));
      if(used)throw new Error('SKU or barcode is already assigned to an existing product, including archived items.');
      if(firstDuplicate)throw new Error('SKU or barcode repeats a product on line '+inFile.get(firstDuplicate)+'.');
      for(const k of keys)inFile.set(k,line);
      rows.push({line,product});
    }catch(error){issues(line,error.message);}
  }
  return {total:Math.max(lines.length-1,0),rows,errors,errorCount};
}

export function setupCatalogueImport({allow,accessOf,read,save,valid,inTx,get,run,snapshot}) {
  const signingKey=randomBytes(32);
  const signature=(user,csv,revision,expires)=>createHmac('sha256',signingKey)
    .update(JSON.stringify([user.id,revision,hash(csv),expires])).digest('hex');
  function template(user){allow(user,'product',{stock:'0'});return CATALOGUE_TEMPLATE;}
  function preview(user,{csv}){
    allow(user,'product',{stock:'0'});
    const s=read();
    const {total,rows,errors,errorCount}=reviewCatalogue(csv,s.products);
    if(errorCount)return {total,errors,errorCount,rows:[],revision:s.rev,confirmation:null};
    const expires=Date.now()+EXPIRES_AFTER;
    const confirmation=expires+'.'+signature(user,csv,s.rev,expires);
    return {total,errors:[],errorCount:0,rows:rows.slice(0,20),revision:s.rev,confirmation};
  }
  function commit(user,{csv,revision,confirmation,key}) {
    allow(user,'product',{stock:'0'});
    if(typeof csv!=='string'||!csv.length||Buffer.byteLength(csv,'utf8')>MAX_CATALOGUE_BYTES||
      !Number.isSafeInteger(revision)||revision<0||
      typeof confirmation!=='string'||!/^\d{13}\.[a-f0-9]{64}$/.test(confirmation)||
      typeof key!=='string'||!keyFormat.test(key))fail(400,'Preview the CSV before confirming.');
    const fingerprint=hash(JSON.stringify(['catalogue-import',csv,revision,confirmation]));
    return inTx(()=>{
      const s=read();
      const known=get('SELECT * FROM retries WHERE user=? AND key=?',user.id,key);
      if(known){
        if(known.fingerprint!==fingerprint)fail(409,'This action reference has already been used.');
        return {...snapshot(s,user),result:JSON.parse(known.result)};
      }
      const [until,mac]=confirmation.split('.');
      const expires=Number(until);
      if(expires<=Date.now()||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(signature(user,csv,revision,expires),'hex'))) {
        fail(409,'This review is no longer valid. Preview the original CSV again.');
      }
      if(revision!==s.rev)fail(409,'Inventory changed after preview. Preview the CSV again before saving.');
      const reviewed=reviewCatalogue(csv,s.products);
      if(reviewed.errorCount)fail(409,'The CSV now conflicts with catalogue data. Preview it again.');
      const access=accessOf(user);
      for(const {product} of reviewed.rows)execute(s,access,user,'product',product);
      event(s,'Imported new products','Catalogue CSV',reviewed.rows.length+' created with zero stock');
      Object.assign(s.audit[0],{actor:user.id,id:id()});
      const result={added:reviewed.rows.length};
      s.rev++;
      valid(s);
      save(s);
      run('DELETE FROM retries WHERE created<?',Date.now()-7*86_400_000);
      run('INSERT INTO retries VALUES (?,?,?,?,?)',user.id,key,fingerprint,JSON.stringify(result),Date.now());
      return {...snapshot(s,user),result};
    });
  }
  return {template,preview,commit};
}
