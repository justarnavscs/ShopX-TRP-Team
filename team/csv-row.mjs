/* SPDX-License-Identifier: MIT OR Apache-2.0 */
const unsafeText=/[\x00-\x1F\x7F\u2028\u2029]/;

// A CSV cell is deliberately one line. Quotes and escaped double quotes
// are accepted, but fields cannot hide additional rows or raw control characters.
export function splitCSVRow(line,width,missingColumns) {
  const out=[];
  let i=0;
  while(i<=line.length) {
    if(out.length>=width)throw new Error('Incorrect column count.');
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
  if(out.length!==width)throw new Error(missingColumns);
  return out;
}
