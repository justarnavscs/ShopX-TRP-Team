/* SPDX-License-Identifier: MIT OR Apache-2.0 */
export const shared=!!document.querySelector('meta[name="shopx-mode"][content="team"]');
function takeTeamInvite(){
  if(!shared||!location.hash.startsWith('#join='))return null;
  const code=location.hash.slice(6);
  history.replaceState(null,'',location.pathname+location.search);
  return /^[\w-]{43}$/.test(code)?code:'';
}
let joinCode=takeTeamInvite()??'';
export async function teamRequest(path,body){
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body})});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'ShopX could not finish this request.'),{status:response.status});
  return result;
}
export function teamAuth($,escape,refresh,hasSession){
  let rendering=false;
  async function show(){
    if(rendering)return;
    rendering=true;
    try {
      const {initialized,signedIn}=await teamRequest('./api/auth/status');
      if(signedIn){joinCode='';$('content').querySelector('[data-team-auth]')?.remove();await refresh();return;}
      let mode=joinCode?'join':initialized?'login':'setup';
      function render(){
        const setup=mode==='setup',join=mode==='join';
        const title=setup?'Set up your company':join?'Join your ShopX team':'Sign in to ShopX';
        $('content').innerHTML='<section class="page-heading"><div><h1>'+title+'</h1><p>ShopX TRP Team Edition · No ChatGPT account needed</p></div></section>'+
          '<section class="panel"><p class="notice">'+(setup?'The owner does this once. Get the private setup code from your server console.':join?'Use the email the owner invited and choose a password.':'Staff: ask your owner for an invite if you haven’t joined yet.')+'</p>'+
          '<form data-team-auth class="layout-gap">'+(setup?'<label class="field"><span>Company name</span><input name="company" maxlength="90" required autocomplete="organization"></label><label class="field"><span>Setup code</span><input name="code" maxlength="43" required autocomplete="off" spellcheck="false"></label>':join&&!joinCode?'<label class="field"><span>Invite code</span><input name="code" maxlength="43" required autocomplete="off" spellcheck="false"></label>':'')+
          '<label class="field"><span>Email</span><input name="email" type="email" maxlength="254" required autocomplete="username" autocapitalize="none"></label>'+
          '<label class="field"><span>Password</span><input name="password" type="password" minlength="12" required autocomplete="'+(mode==='login'?'current-password':'new-password')+'"></label>'+
          '<p class="notice error" role="alert" data-team-error hidden></p><div class="actions layout-gap"><button type="submit" class="button primary">'+title+'</button>'+
          (initialized?'<button type="button" class="button flat" data-team-toggle>'+(join?'Back to sign-in':'Enter invite code')+'</button>':'')+'</div></form></section>';
        const form=$('content').querySelector('[data-team-auth]');
        form.querySelector('[data-team-toggle]')?.addEventListener('click',()=>{mode=join?'login':'join';joinCode='';render();});
        form.addEventListener('submit',async e=>{
          e.preventDefault();
          const submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-team-error]');
          if(submit.disabled)return;
          submit.disabled=true;error.hidden=true;
          const data=Object.fromEntries(new FormData(form));if(joinCode)data.code=joinCode;
          try{await teamRequest('./api/auth/'+mode,JSON.stringify(data));joinCode='';await refresh();}
          catch(err){error.textContent=err.message;error.hidden=false;}
          finally{submit.disabled=false;}
        });
      }
      render();
    }catch(error){
      $('content').innerHTML='<section class="page-heading"><div><h1>ShopX server unavailable</h1><p>'+escape(error.message)+'</p></div></section><button type="button" class="button" data-action="refresh">Try again</button>';
    }finally{rendering=false;}
  }
  // An invitation can be opened in a tab that already shows the same server.
  // A fragment-only navigation does not load this module again.
  window.addEventListener('hashchange',()=>{
    const code=takeTeamInvite();
    if(code===null||hasSession()||$('content').querySelector('[data-team-auth] [type=submit]:disabled'))return;
    joinCode=code;
    void show();
  });
  return show;
}
