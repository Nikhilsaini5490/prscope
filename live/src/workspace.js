import {createClient} from '@supabase/supabase-js';
import {saveReview,listReviews,removeReview} from './history.js';
const db=PRSCOPE_URL?createClient(PRSCOPE_URL,PRSCOPE_KEY,{auth:{flowType:'pkce',storage:sessionStorage}}):null;

export async function workspace(root,latest,open){
  root.replaceChildren();
  function add(tag,text){
    const item=document.createElement(tag);
    item.textContent=text;root.append(item);return item;
  }
  const error=add('p','');
  error.setAttribute('role','alert');
  const reload=()=>workspace(root,latest,open);
  function button(label,action){
    const b=add('button',label);
    b.onclick=async()=>{
      b.disabled=true;
      try{await action()}catch(e){error.textContent=e.message;root.scrollIntoView()}
      finally{b.disabled=false}
    };
  }
  add('h3','On this device');
  add('p','Local snapshots include both Java versions and checks. Anyone using this browser profile can reopen them.');
  if(latest)button('Save latest browser review',async()=>{await saveReview(latest.input);await reload()});
  try{
    const rows=await listReviews();
    if(!rows.length)add('p','No saved reviews yet.');
    for(const row of rows){
      add('h4',row.input.title||row.input.file||'Java review');
      add('p',(row.input.file||'')+' · '+new Date(row.date).toLocaleString());
      button('Reopen',()=>open(row.input));
      button('Delete',async()=>{if(confirm('Remove this snapshot?')){await removeReview(row.id);await reload()}});
    }
  }catch{add('p','Browser storage unavailable.')}
  if(!db)return;
  add('h3','Team summaries');
  async function query(q){const res=await q;if(res.error)throw res.error;return res.data}
  const {session}=await query(db.auth.getSession());
  if(!session){
    const settings=await fetch(PRSCOPE_URL+'/auth/v1/settings',{headers:{apikey:PRSCOPE_KEY},signal:AbortSignal.timeout(10000)});
    if(!settings.ok)throw Error('Team sign-in unavailable. Local history still works.');
    const config=await settings.json();
    if(config.external?.email){
      add('p','Sign in to share summaries. Your Java files stay on this device.');
      const form=add('form','');
      function field(type,label){
        const input=document.createElement('input');
        input.type=type;input.required=true;input.placeholder=label;
        input.setAttribute('aria-label',label);input.autocomplete=type==='email'?'username':'current-password';
        form.append(input);return input;
      }
      const email=field('email','Email address'),password=field('password','Password');
      form.onsubmit=e=>e.preventDefault();
      const credentials=()=>({email:email.value.trim(),password:password.value});
      button('Sign in',async()=>{
        if(!form.reportValidity())return;
        await query(db.auth.signInWithPassword(credentials()));await reload();
      });
      if(!config.disable_signup)button('Create account',async()=>{
        if(!form.reportValidity())return;
        if(password.value.length<10)throw Error('Choose at least 10 characters.');
        const result=await query(db.auth.signUp({...credentials(),options:{emailRedirectTo:location.origin+location.pathname}}));
        if(result.session)return reload();
        password.value='';
        add('p','Check your email for confirmation, then return here to sign in.');
      });
    }
    if(config.external?.github)button('Sign in with GitHub',()=>query(db.auth.signInWithOAuth({provider:'github',options:{redirectTo:location.origin+location.pathname}})));
    return;
  }
  const uid=session.user.id;
  add('p','Your member ID is '+uid);
  button('Sign out',async()=>{await query(db.auth.signOut({scope:'local'}));await reload()});
  add('p','Readers can see all your shared summaries. Only title, status and method counts are shared. Check the title before saving.');
  if(latest){
    const r=latest.report,title=add('input','');title.value=r.title;title.maxLength=240;title.setAttribute('aria-label','Shared title');
    button('Share summary',async()=>{
      const changed=r.nodes.filter(n=>!n.depth).length;
      await query(db.from('review_history').insert({title:title.value.trim(),outcome:r.status,changed,callers:r.nodes.length-changed}));
      await reload();
    });
  }
  const id=add('input','');id.placeholder='Collaborator member ID';id.setAttribute('aria-label',id.placeholder);
  button('Grant read access',async()=>{await query(db.from('review_members').insert({member_id:id.value.trim()}));await reload()});
  for(const m of await query(db.from('review_members').select('member_id').eq('owner_id',uid))){
    add('p',m.member_id);
    button('Revoke',async()=>{await query(db.from('review_members').delete().eq('owner_id',uid).eq('member_id',m.member_id));await reload()});
  }
  add('h3','Latest 100 summaries');
  for(const row of await query(db.from('review_history').select('*').order('saved_at',{ascending:false}).limit(100))){
    add('h4',row.title+' · '+row.outcome);
    add('p',(row.owner_id===uid?'You':row.owner_id)+' · '+new Date(row.saved_at).toLocaleString());
    add('p',row.changed+' changes · '+row.callers+' callers');
    if(row.owner_id===uid)button('Delete summary',async()=>{if(confirm('Delete shared summary?')){await query(db.from('review_history').delete().eq('id',row.id));await reload()}});
  }
}
