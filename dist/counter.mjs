/* SPDX-License-Identifier: MIT OR Apache-2.0 */
const normalizeCode = value => String(value ?? '').trim().toUpperCase();
export function matchCode(products, raw) {
  const code = String(raw ?? '').trim();
  if (!code || code.length > 48 || /[\x00-\x1f\x7f]/.test(code)) return {status:'invalid'};
  const normalized = normalizeCode(code);
  const matches = products.filter(p => normalized === normalizeCode(p.barcode) || normalized === p.sku);
  if (matches.length > 1) return {status:'ambiguous',code};
  if (!matches.length) return {status:'unknown',code};
  return {status:matches[0].archived?'archived':'found',code,product:matches[0]};
}

// A code becomes eligible again after it has been absent from consecutive samples.
export function scannerPresence(absentSamples = 3) {
  const visible = new Map();
  return values => {
    const current = new Set(values.map(value => String(value ?? '').trim()).filter(Boolean));
    for (const [code,misses] of visible) {
      if (current.has(code)) visible.set(code,0);
      else if (misses+1 >= absentSamples) visible.delete(code);
      else visible.set(code,misses+1);
    }
    const added=[];
    for (const code of current) {
      if (!visible.has(code)) added.push(code);
      visible.set(code,0);
    }
    return added;
  };
}

const photoPrefix='data:image/jpeg;base64,';
export const validProductPhoto=value=>typeof value==='string'&&value.length<=48000&&
  /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]*={0,2}$/.test(value);
export async function productThumbnail(file) {
  if(!file||!file.size||file.size>10_000_000||!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('Choose a JPEG, PNG or WebP picture under 10 MB.');
  let image;
  try{image=await createImageBitmap(file);}
  catch{throw new Error('This image could not be opened. Choose a different picture.');}
  try{
    if(image.width*image.height>30_000_000)throw new Error('Choose a photo below 30 megapixels.');
    const canvas=document.createElement('canvas');const scale=Math.min(1,240/Math.max(image.width,image.height));
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    const context=canvas.getContext('2d');
    if(!context)throw new Error('This browser could not process the photo.');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.75,.55,.35]) {
      const data=canvas.toDataURL('image/jpeg',quality);
      if(data.startsWith(photoPrefix)&&validProductPhoto(data))return data;
    }
    throw new Error('The thumbnail is still too large. Choose a different picture.');
  }finally{image.close();}
}
