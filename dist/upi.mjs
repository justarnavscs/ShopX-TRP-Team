/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {qrcodegen} from './vendor-qrcodegen.mjs';

export function merchantVpa(input) {
  if (typeof input!=='string'||input.length>128) return '';
  const value=input.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}@[A-Za-z0-9][A-Za-z0-9.-]{0,47}$/.test(value)?value:'';
}

export function bankUpiReference(input) {
  if(typeof input!=='string'||input.length>44) return '';
  const value=input.trim().toUpperCase();
  return /^[A-Z0-9]{8,35}$/.test(value)?value:'';
}

export function upiUri({vpa,name,paise,reference}) {
  if(!merchantVpa(vpa)||typeof name!=='string'||!name.trim()||name.length>90||
    !Number.isSafeInteger(paise)||paise<=0||typeof reference!=='string'||!/^SX[A-F0-9]{24}$/.test(reference)) {
    throw new TypeError('Invalid UPI payment request.');
  }
  const units=Math.floor(paise/100), minor=String(paise%100).padStart(2,'0');
  const fields={pa:merchantVpa(vpa),pn:name.trim().toWellFormed(),tr:reference,tn:'ShopX POS',am:units+'.'+minor,cu:'INR'};
  return 'upi://pay?'+Object.entries(fields).map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
}

export function upiQrData(uri) {
  if(typeof uri!=='string'||uri.length>1200||!uri.startsWith('upi://pay?')) throw new TypeError('Invalid UPI QR payload.');
  const qr=qrcodegen.QrCode.encodeText(uri,qrcodegen.QrCode.Ecc.MEDIUM);
  const quiet=4, size=qr.size+quiet*2;
  let path='';
  for(let y=0;y<qr.size;y++){
    for(let x=0;x<qr.size;){
      if(!qr.getModule(x,y)){x++;continue;}
      const start=x;
      while(x<qr.size&&qr.getModule(x,y)) x++;
      path+='M'+(start+quiet)+' '+(y+quiet)+'h'+(x-start)+'v1h-'+(x-start)+'z';
    }
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'" fill="black"/></svg>';
  return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
