/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {matchCode} from './counter.mjs';
export function counterView({showDialog,closeDialog,getProducts,canEdit,changeQuantity,addProduct,basket,describeBasket,escape,money,onClose}) {
  let activity;
  function dismiss() {
    if(!activity)return false;
    const {camera}=activity;
    activity=null;
    camera?.stop();
    return true;
  }
  function open(prefill='') {
    showDialog('Scan items','<div class="counter-scan stack">'+
      '<div class="counter-viewfinder"><video aria-label="Live barcode viewfinder" playsinline muted hidden></video></div>'+
      '<div class="actions"><button type="button" class="button" data-scan="start">Start camera</button>'+
      '<button type="button" class="button" data-scan="stop" hidden>Stop camera</button>'+
      '<button type="button" class="button" data-scan="torch" aria-pressed="false" hidden>Torch</button></div>'+
      '<p data-scan-status class="subtle" role="status">Camera use is optional. ShopX reads barcodes on this device.</p>'+
      '<form class="counter-code"><label class="field"><span>Barcode or SKU</span>'+
      '<input name="code" value="'+escape(prefill)+'" required maxlength="48" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"></label>'+
      '<button type="submit" class="button">Add to bill</button></form>'+
      '<p data-scan-feedback class="notice" role="status" hidden></p>'+
      '<div data-scan-new hidden><button class="button" data-scan="create" type="button">Add this product</button></div>'+
      '<section class="counter-scan-basket" aria-label="Current basket"><h3>Current basket</h3>'+
      '<div data-scan-lines></div><div class="counter-scan-total"><strong data-scan-total aria-live="polite"></strong>'+
      '<button type="button" class="button primary" data-scan="done">Done scanning</button></div></section></div>');
    const node=document.querySelector('.counter-scan');
    if(!node)return;
    const q=selector=>node.querySelector(selector);
    const state={node,camera:null,version:0,unknown:''};activity=state;
    const code=q('input[name="code"]');
    const video=q('video');
    const start=q('[data-scan="start"]');
    const stop=q('[data-scan="stop"]');
    const torch=q('[data-scan="torch"]');
    const current=()=>activity===state&&node.isConnected;
    const cameraStatus=value=>{if(current())q('[data-scan-status]').textContent=value;};
    function paint(){
      const rows=basket();
      q('[data-scan-lines]').innerHTML=rows.length?rows.map(({id,name,count,unit})=>
        '<div class="counter-scan-line"><div><strong>'+escape(name)+'</strong>'+
        '<br><span class="subtle">'+escape(money(unit))+' each before tax</span></div>'+
        '<div class="quantity"><button class="icon-button" type="button" data-scan="minus" data-id="'+escape(id)+'" aria-label="Remove one '+escape(name)+'">−</button>'+
        '<span>'+escape(count)+'</span><button class="icon-button" type="button" data-scan="plus" data-id="'+escape(id)+'" aria-label="Add one '+escape(name)+'">+</button></div></div>'
      ).join(''):'<p class="subtle">Scan or type a product code to start the bill.</p>';
      q('[data-scan-total]').textContent=describeBasket();
    }
    function feedback(message,unknown=''){
      const target=q('[data-scan-feedback]');
      target.hidden=false;target.textContent=message;
      state.unknown=canEdit()?unknown:'';
      q('[data-scan-new]').hidden=!state.unknown;
    }
    function accept(value){
      if(!current())return;
      const result=matchCode(getProducts(),value);
      if(result.status==='found'){
        try {
          changeQuantity(result.product.id,1);
          paint();
          feedback(result.product.name+' added.');
        } catch(error){feedback(error.message);}
      }else if(result.status==='unknown'){
        feedback('No product matches '+result.code+'.',result.code);
      }else{
        feedback({invalid:'Enter a valid barcode or SKU.',archived:'This product is archived.',ambiguous:'This code matches more than one product. Verify it in Inventory.'}[result.status]||'Code not found.');
      }
    }
    function stopCamera(message=''){
      state.version++;
      state.camera?.stop();state.camera=null;
      start.disabled=false;stop.hidden=true;torch.hidden=true;torch.setAttribute('aria-pressed','false');
      if(message)cameraStatus(message);
    }
    async function startCamera(){
      if(start.disabled||state.camera)return;
      start.disabled=true;stop.hidden=false;
      cameraStatus('Preparing camera…');
      const version=++state.version;
      try {
        const {scanCamera}=await import('./scan-camera.mjs');
        if(!current()||version!==state.version)return;
        state.camera=scanCamera(video,{onCode:accept,onStatus:cameraStatus,onTorch:available=>{
          if(!current())return;
          torch.hidden=!available;torch.setAttribute('aria-pressed','false');
          if(video.hidden){start.disabled=false;stop.hidden=true;state.camera=null;}
        }});
        await state.camera.start();
        if(current()&&version===state.version&&video.hidden)stopCamera();
      } catch { if(current()&&version===state.version)stopCamera('Camera scanning is unavailable. Type or scan the code with a handheld scanner.'); }
    }
    state.pause=()=>stopCamera('Camera paused. Start it again or type a code.');
    q('form').addEventListener('submit',event=>{event.preventDefault();const value=code.value;code.value='';accept(value);code.focus();});
    node.addEventListener('click',async event=>{
      const button=event.target.closest('button[data-scan]');if(!button)return;
      const kind=button.dataset.scan;
      if(kind==='start')return startCamera();
      if(kind==='stop')return stopCamera('Camera is off. Type or scan a code with a handheld scanner.');
      if(kind==='torch'){
        const on=torch.getAttribute('aria-pressed')!=='true';
        try {await state.camera?.torch(on);torch.setAttribute('aria-pressed',String(on));}catch{cameraStatus('Torch is unavailable on this camera.');}
      }
      if(kind==='done'){closeDialog();return;}
      if(kind==='create'){
        if(!state.unknown||!canEdit())return;
        const value=state.unknown;
        dismiss();addProduct(value);return;
      }
      if(kind==='plus'||kind==='minus'){
        try{
          const id=button.dataset.id;
          changeQuantity(id,kind==='plus'?1:-1);paint();
          [...node.querySelectorAll('button[data-id]')].find(el=>el.dataset.id===id&&el.dataset.scan===kind)?.focus();
          if(!node.contains(document.activeElement))code.focus();
          feedback('Bill updated.');
        }catch(error){feedback(error.message);}
      }
    });
    paint();
    if(prefill)code.focus();
  }
  window.addEventListener('pagehide',()=>activity?.pause?.());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)activity?.pause?.();});
  return {open,dismiss,closed(){if(dismiss())onClose();}};
}
