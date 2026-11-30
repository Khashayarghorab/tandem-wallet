import { validMonth, validDate, people, periodRange, periodOf, addMonths, DEFAULT_MONTH, mergeLimits } from '../public/model.js';
import { receipt, insights } from '../server/ai.js';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const config=()=>Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_PUBLISHABLE_KEY);
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')));
async function upstream(path,{token,method='GET',body,headers={}}={}){
  const r=await fetch(process.env.SUPABASE_URL.replace(/\/$/,'')+path,{method,headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!r.ok){
    if(r.status===403&&path.startsWith('/rest/')) fail(403,'The database does not allow this change yet. Run db/update.sql once in the Supabase SQL editor, then try again.');
    if(r.status===401||r.status===403) fail(401,'Sign in again to continue.');
    if(r.status===429) fail(429,'Too many requests. Try again shortly.');
    if(path.startsWith('/auth/')&&r.status===400) fail(401,'Check your sign-in details and try again.');
    if(r.status===409) fail(409,'This record conflicts with an existing one. Refresh the wallet and try again.');
    fail(502,'The database request failed. Check that the wallet schema and household accounts are configured.');
  }
  const t=await r.text(); return t?JSON.parse(t):null;
}
function setSession(res,session){
  const secure=process.env.VERCEL||process.env.NODE_ENV==='production'?'; Secure':'';
  res.setHeader('Set-Cookie',[['tw_access',session?.access_token,session?.expires_in||3600],['tw_refresh',session?.refresh_token,60*60*24*30]].map(([name,value,age])=>name+'='+(value||'')+'; Max-Age='+(value?age:0)+'; Path=/api; HttpOnly; SameSite=Strict'+secure));
}
async function membership(token){
  const members=await upstream('/rest/v1/wallet_members?select=person&limit=1',{token});
  if(!members.length) fail(403,'This account is not a member of this wallet.');
  return members[0].person;
}
async function authenticate(req,res){
  const {tw_access,tw_refresh}=cookies(req);
  if(tw_access){
    try{return {token:tw_access,person:await membership(tw_access)};}catch(e){if(e.status!==401)throw e;}
  }
  if(!tw_refresh) fail(401,'Sign in to your shared wallet.');
  const s=await upstream('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:tw_refresh}});
  const person=await membership(s.access_token); setSession(res,s);return {token:s.access_token,person};
}
const table=(name,query)=>'/rest/v1/wallet_'+name+'?'+query;
async function allRows(name,query,token){
  const list=[]; const size=500;
  for(let offset=0;;offset+=size){
    const batch=await upstream(table(name,query+'&limit='+size+'&offset='+offset),{token});
    list.push(...batch); if(batch.length<size) return list;
  }
}
const catalogFor=token=>allRows('categories','select=category,subcategory&order=category,subcategory',token);
async function state(month,token){
  if(!validMonth(month)) fail(400,'Choose a valid month.');
  const {from,end}=periodRange(month);
  const [rows,limits,catalog]=await Promise.all([allRows('entries','select=*&kind=in.(income,expense)&date=gte.'+from+'&date=lt.'+end+'&order=date.desc,id.asc',token),allRows('limits','select=*&month=in.('+month+','+DEFAULT_MONTH+')&order=level,category',token),catalogFor(token)]);
  return {rows,limits:mergeLimits(limits,month),catalog};
}
const label=(v,n=64)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=9999999999;
const UUID=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export function entryFields(b){
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(b.id)||!validDate(b.date)||!['income','expense'].includes(b.kind)||!people.includes(b.person)||!amount(b.cents)||!label(b.description,120)) fail(400,'Check the date, amount, person and description.');
  const {id,date,kind,person,cents}=b;
  const expense=kind==='expense';
  if(expense&&(!label(b.category)||!label(b.subcategory)||!['Shared',...people].includes(b.owner))) fail(400,'Choose who the expense is for and its category.');
  if(expense&&people.some(p=>b.category===p+'’s expenses'&&b.owner!==p)) fail(400,'The personal category must match the expense owner.');
  const receipt=b.receipt==null||b.receipt===''?null:String(b.receipt);
  if(receipt&&(!expense||!UUID.test(receipt))) fail(400,'Check the receipt link.');
  return {id,date,kind,person,cents,description:b.description.trim(),owner:expense?b.owner:null,category:expense?b.category:null,subcategory:expense?b.subcategory:null,...(receipt?{receipt}:{})};
}
const getRules=token=>upstream(table('settings','select=value&key=eq.receipt_rules'),{token}).then(r=>r?.[0]?.value||'').catch(()=>'');
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const send=(code,v)=>{res.statusCode=code;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(v));};
  try{
    if(req.method!=='POST') fail(405,'Use POST.');
    if(!String(req.headers['content-type']).startsWith('application/json')) fail(415,'Use JSON.');
    if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403,'Invalid request origin.');
    const b=typeof req.body==='string'?JSON.parse(req.body):req.body||{};
    if(b.action==='config') return send(200,{configured:config(),demoAllowed:process.env.WALLET_LOCAL_PREVIEW==='1'&&!process.env.VERCEL,ai:Boolean(process.env.OPENAI_API_KEY)});
    if(!config()) fail(503,'Connect Supabase to enable the shared wallet.');
    if(b.action==='recover'){
      const email=String(b.email||'').trim().toLowerCase();
      if(!['ghorab.khashayar@gmail.com','abasimahenaz@gmail.com'].includes(email))fail(400,'Use your household email address.');
      await upstream('/auth/v1/recover',{method:'POST',body:{email}});
      return send(200,{message:'Check your inbox and Spam folder for a password reset email. Open the latest link to choose your new password.'});
    }
    if(b.action==='reset'){
      if(!label(b.password,256)||b.password.length<12)fail(400,'Choose a password with at least 12 characters.');
      if(!label(b.token,8192))fail(401,'Open the latest password reset link from your email.');
      await membership(b.token);
      await upstream('/auth/v1/user',{method:'PUT',token:b.token,body:{password:b.password}});
      setSession(res,null);
      return send(200,{message:'Password updated. Sign in with your new password.'});
    }
    if(b.action==='signup'){
      const email=String(b.email||'').trim().toLowerCase();
      if(!['ghorab.khashayar@gmail.com','abasimahenaz@gmail.com'].includes(email))fail(403,'Registration is restricted to the two household email addresses.');
      if(!label(b.password,256)||b.password.length<12)fail(400,'Choose a password with at least 12 characters.');
      await upstream('/auth/v1/signup',{method:'POST',body:{email,password:b.password}});
      return send(200,{message:'Check your email to confirm your account, then return here to sign in.'});
    }
    if(b.action==='login'){
      if(!label(b.email,254)||!label(b.password,256))fail(400,'Enter your email and password.');
      const s=await upstream('/auth/v1/token?grant_type=password',{method:'POST',body:{email:b.email.trim().toLowerCase(),password:b.password}});
      const person=await membership(s.access_token);setSession(res,s);return send(200,{person});
    }
    if(b.action==='logout'){
      const access=cookies(req).tw_access;
      setSession(res,null);
      if(access) await upstream('/auth/v1/logout?scope=local',{token:access,method:'POST'}).catch(()=>{});
      return send(200,{});
    }
    const {token,person}=await authenticate(req,res);
    if(b.action==='state'){const [s,rules]=await Promise.all([state(b.month,token),getRules(token)]);return send(200,{...s,rules,person});}
    if(b.action==='rules'){
      const rules=typeof b.rules==='string'?b.rules.trim():'';
      if(rules.length>2000)fail(400,'Keep the rules under 2000 characters.');
      await upstream(table('settings',''),{method:'POST',token,body:{key:'receipt_rules',value:rules},headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
      return send(200,{rules});
    }
    const insert=(name,body,prefer='return=minimal')=>upstream(table(name,''),{method:'POST',body,token,headers:{Prefer:prefer}});
    if(b.action==='entry'){await insert('entries',entryFields(b),'resolution=ignore-duplicates,return=minimal');return send(200,{});}
    if(b.action==='update'){
      const {id,...fields}=entryFields(b);
      const rows=await upstream(table('entries','id=eq.'+id),{method:'PATCH',body:fields,token,headers:{Prefer:'return=representation'}});
      if(!rows?.length)fail(404,'This transaction no longer exists. Refresh the wallet.');
      return send(200,{});
    }
    if(b.action==='remove'){
      const byReceipt=b.receipt!=null;
      if(!UUID.test(String(byReceipt?b.receipt:b.id)))fail(400,'Choose a transaction to delete.');
      const rows=await upstream(table('entries',(byReceipt?'receipt=eq.'+b.receipt:'id=eq.'+b.id)),{method:'DELETE',token,headers:{Prefer:'return=representation'}});
      if(!rows?.length)fail(404,'This transaction no longer exists. Refresh the wallet.');
      return send(200,{});
    }
    if(b.action==='category'){
      if(!label(b.category)||!label(b.subcategory))fail(400,'Enter both names using up to 64 characters.');
      await insert('categories',{category:b.category.trim(),subcategory:b.subcategory.trim()},'resolution=ignore-duplicates,return=minimal');return send(200,{});
    }
    if(b.action==='limit'){
      const forAll=b.scope==='default';
      if((!forAll&&!validMonth(b.month))||!amount(b.cents)||!label(b.category)||!['category','owner'].includes(b.level))fail(400,'Check the budget amount and month.');
      if(b.level==='owner'?!['Shared',...people].includes(b.category):!(await catalogFor(token)).some(c=>c.category===b.category))fail(400,'Choose a valid budget.');
      await insert('limits',{month:forAll?DEFAULT_MONTH:b.month,category:b.category,level:b.level,cents:b.cents},'resolution=merge-duplicates,return=minimal');return send(200,{});
    }
    if(b.action==='receipt'){
      const hint=typeof b.hint==='string'?b.hint.trim().slice(0,500):'';
      const [catalog,rules,history]=await Promise.all([catalogFor(token),getRules(token),upstream(table('entries','select=description,category,subcategory,owner&kind=eq.expense&order=date.desc,id.asc&limit=400'),{token}).catch(()=>[])]);
      return send(200,await receipt(b.image,catalog,{hint,rules,history}));
    }
    if(b.action==='insights'){
      if(!validMonth(b.month))fail(400,'Choose a valid month.');
      const [s,previous]=await Promise.all([state(b.month,token),allRows('entries','select=date,kind,person,owner,category,subcategory,cents&kind=in.(income,expense)&date=gte.'+periodRange(addMonths(b.month,-3)).from+'&date=lt.'+periodRange(b.month).from+'&order=date.asc,id.asc',token)]);
      return send(200,await insights(s.rows,s.limits,b.month,{previous}));
    }
    if(b.action==='history'){
      if(!validMonth(b.month))fail(400,'Choose a valid month.');
      const months=Array.from({length:12},(_,i)=>addMonths(b.month,i-11));
      const rows=await allRows('entries','select=date,kind,category,owner,cents&kind=in.(income,expense)&date=gte.'+periodRange(months[0]).from+'&date=lt.'+periodRange(b.month).end+'&order=date.asc,id.asc',token);
      const by=Object.fromEntries(months.map(m=>[m,{period:m,income:0,spent:0,byCategory:{},byOwner:{Shared:0,Mahnaz:0,Khashayar:0}}]));
      for(const r of rows){const p=by[periodOf(r.date)];if(!p)continue;const c=Number(r.cents);if(r.kind==='income')p.income+=c;else{p.spent+=c;p.byCategory[r.category]=(p.byCategory[r.category]||0)+c;if(r.owner in p.byOwner)p.byOwner[r.owner]+=c;}}
      return send(200,{months:months.map(m=>by[m])});
    }
    if(b.action==='trends'){
      if(!validMonth(b.month))fail(400,'Choose a valid month.');
      const months=Array.from({length:6},(_,i)=>addMonths(b.month,i-5));
      const rows=await allRows('entries','select=date,category,subcategory,owner,cents&kind=eq.expense&date=gte.'+periodRange(months[0]).from+'&date=lt.'+periodRange(b.month).end+'&order=date.asc,id.asc',token);
      const agg=new Map();
      for(const r of rows){const k=JSON.stringify([periodOf(r.date),r.category,r.subcategory,r.owner]);agg.set(k,(agg.get(k)||0)+Number(r.cents));}
      return send(200,{months,rows:[...agg].map(([k,cents])=>{const [period,category,subcategory,owner]=JSON.parse(k);return {period,category,subcategory,owner,cents};})});
    }
    if(b.action==='nearby'){
      if(!validDate(b.from)||!validDate(b.to)||b.from>b.to)fail(400,'Check the dates.');
      const rows=await upstream(table('entries','select=id,date,description,cents,receipt&kind=eq.expense&date=gte.'+b.from+'&date=lte.'+b.to+'&order=date.asc,id.asc&limit=1000'),{token});
      return send(200,{rows});
    }
    fail(400,'Unknown action.');
  }catch(e){send(e.status||500,{error:e.status?e.message:'The request could not be completed. Try again.'});}
}
