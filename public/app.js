import { people, colors, cash, cents, localDate, validMonth, summary, sample, periodOf, periodRange, inPeriod, periodLabel, DEFAULT_MONTH, mergeLimits, addMonths } from './model.js';
const $=s=>document.querySelector(s);
const el=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={flag:'M5 21V4 M5 4h11l-2 4 2 4H5',note:'M5 4h14v12l-4 4H5z M15 20v-4h4 M8 9h8 M8 13h5',plus:'M12 5v14 M5 12h14',scan:'M3 8V4h4 M17 4h4v4 M21 16v4h-4 M7 20H3v-4 M6 12h12',income:'M6 7l9 9 M8 16h7V9',expense:'M6 17l9-9 M8 8h7v7',wallet:'M3 7h17v13H3z M4 7V5l13-2v4 M16 11h5v5h-5z',people:'M5 19c0-4 2-6 6-6s6 2 6 6 M8 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M17 7q4 0 3 4 M18 14q4 1 4 5',receipt:'M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6',spark:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',bag:'M4 8h16l-1 13H5z M9 8V6a3 3 0 0 1 6 0v2',home:'M3 11l9-8 9 8 M6 10v11h12V10',close:'M6 6l12 12 M18 6L6 18',down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',edit:'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',trash:'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',transfer:'M3 8h17l-4-4 M21 16H4l4 4'};
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]||paths.wallet}"/></svg>`;
const opts=arr=>arr.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
const navs=['Overview','Transactions','Categories','History','Reports','Budgets','Insights','Settings'];
const MAIN=['Overview','Transactions','Budgets','Insights'],MORE=['Categories','History','Reports','Settings'];let moreOpen=false;
const FLAGS={return:'Return',reimburse:'Reimbursement',follow_up:'Follow up'};
let needReview=null,busyNeeds=false;
let page='Overview',month=periodOf(localDate()),data={rows:[],catalog:[],limits:[]},cfg={},demo=false,who='',ready=false,rev=0,tips=null,filter='All',search='',busyAI=false;
const keys=()=>[...new Set(data.catalog.map(r=>r.category))].sort();
const monthName=()=>periodLabel(month);
const dateLabel=s=>new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(s+'T12:00Z'));
let timer;
function toast(message){el('toast').textContent=message;clearTimeout(timer);timer=setTimeout(()=>el('toast').textContent='',3500);}
async function api(action,params={}){
  const r=await fetch('/api/wallet',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...params})});
  const out=await r.json();
  if(!r.ok){if(r.status===401&&ready){ready=false;who='';tips=null;data={rows:[],catalog:[],limits:[]};if(el('dialog').open)el('dialog').close();login();}throw Object.assign(Error(out.error||'Request failed.'),{status:r.status});}
  return out;
}
const demoKey='tandem-sample-v1';
const dupKey='tandem-duplicate-check';
const dupOn=()=>{try{return localStorage.getItem(dupKey)!=='off';}catch{return true;}};
const shiftDate=(d,n)=>{const x=new Date(d+'T12:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
const dayGap=(a,b)=>Math.abs((new Date(a+'T12:00Z')-new Date(b+'T12:00Z'))/864e5);
// Same amount within 3 days of an existing expense (or a whole receipt's total) is a likely duplicate.
async function duplicates(list){
  if(!dupOn()||!list.length)return [];
  const dates=list.map(b=>b.date).filter(Boolean).sort();if(!dates.length)return [];
  const from=shiftDate(dates[0],-3),to=shiftDate(dates[dates.length-1],3);
  let rows=demo?demoDB().rows.filter(r=>r.kind==='expense'&&r.date>=from&&r.date<=to):(await api('nearby',{from,to})).rows;
  const ids=new Set(list.map(b=>b.id));rows=rows.filter(r=>!ids.has(r.id));
  const units=rows.map(r=>({date:r.date,cents:r.cents,description:r.description}));
  const groups=new Map();
  for(const r of rows)if(r.receipt){const g=groups.get(r.receipt)||{date:r.date,cents:0,rows:[]};g.cents+=r.cents;g.rows.push(r);groups.set(r.receipt,g);}
  for(const g of groups.values())if(g.rows.length>1)units.push({date:g.date,cents:g.cents,description:storeOf(g.rows)+' receipt'});
  const mine=list.map(b=>({date:b.date,cents:b.cents,description:b.description}));
  if(list.length>1&&list.every(b=>b.receipt&&b.receipt===list[0].receipt))mine.push({date:list[0].date,cents:list.reduce((s,b)=>s+b.cents,0),description:'This receipt total'});
  const hits=[];
  for(const m of mine){const u=units.find(u=>u.cents===m.cents&&dayGap(u.date,m.date)<=3);if(u)hits.push(`${m.description} (${cash(m.cents)}) matches “${u.description}” on ${dateLabel(u.date)}`);}
  return [...new Set(hits)].slice(0,4);
}
const dupMessage=d=>'Possible duplicate: '+d.join('; ')+'. Click save again to save anyway, or remove the duplicate.';
function demoDB(){
  const raw=localStorage.getItem(demoKey);
  if(raw)return JSON.parse(raw);
  const d=sample(periodOf(localDate()));localStorage.setItem(demoKey,JSON.stringify(d));return d;
}
async function refresh(first=false){
  trendCache={};histCache={};
  const ticket=++rev;
  let next;
  if(demo){const d=demoDB();next={catalog:d.catalog,rows:d.rows.filter(r=>inPeriod(r.date,month)),limits:mergeLimits(d.limits,month),goals:d.goals||[],recurring:d.recurring||[],flagged:d.rows.filter(r=>r.flag).sort((a,b)=>b.date.localeCompare(a.date))};}
  else next=await api('state',{month});
  if(ticket!==rev)return;
  data={...next,flagged:next.flagged||[],rows:next.rows.filter(r=>r.kind!=='transfer')};needReview=needReview?.month===month?needReview:null;who=next.person||'Khashayar';ready=true;if(first)page=navs.find(n=>'#'+n.toLowerCase()===location.hash)||'Overview';
  data.rows.sort((a,b)=>b.date.localeCompare(a.date)||a.description.localeCompare(b.description));render();
}
async function write(action,b){
  if(!demo)return api(action,b);
  const d=demoDB();
  if(action==='entry'&&!d.rows.some(r=>r.id===b.id))d.rows.push(b);
  if(action==='update')d.rows=d.rows.map(r=>r.id===b.id?b:r);
  if(action==='remove')d.rows=d.rows.filter(r=>b.receipt?r.receipt!==b.receipt:r.id!==b.id);
  if(action==='goalSave'){d.goals??=[];const i=d.goals.findIndex(g=>g.id===b.id),g={id:b.id,name:b.name,target_cents:b.target_cents,deadline:b.deadline,saved_cents:i>=0?d.goals[i].saved_cents:0};i>=0?d.goals[i]=g:d.goals.push(g);}
  if(action==='goalAdd'){const g=(d.goals||[]).find(g=>g.id===b.id);if(g)g.saved_cents=Math.max(0,g.saved_cents+b.cents);}
  if(action==='goalRemove')d.goals=(d.goals||[]).filter(g=>g.id!==b.id);
  if(action==='recurringSave'){d.recurring??=[];const i=d.recurring.findIndex(r=>r.id===b.id);i>=0?d.recurring[i]={...d.recurring[i],...b}:d.recurring.push({...b,last_period:null});}
  if(action==='recurringRemove')d.recurring=(d.recurring||[]).filter(r=>r.id!==b.id);
  if(action==='limit'){const m=b.scope==='default'?DEFAULT_MONTH:b.month;d.limits=d.limits.filter(l=>!(l.month===m&&l.level===b.level&&l.category===b.category));d.limits.push({month:m,category:b.category,level:b.level,cents:b.cents});}
  if(action==='category'&&!d.catalog.some(r=>r.category===b.category&&r.subcategory===b.subcategory))d.catalog.push(b);
  localStorage.setItem(demoKey,JSON.stringify(d));
}
// Tandem is invite-only: visitors can email the owner to ask for an account.
const ACCESS_EMAIL='ghorab.khashayar@gmail.com';
const accessLink=()=>`mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent('Tandem access request')}&body=${encodeURIComponent('Hi Khashayar,\n\nI would like an account on Tandem.\n\nMy name:\nMy email for the account:\nWho will use it with me (if anyone):\n\nThank you!')}`;
function login(message='',register=false){
  el('nav').innerHTML='';el('mode').textContent='CAD · Calgary';
  el('app').innerHTML=`<section class="login"><p class="eyebrow">Household wallet</p><h1>Welcome to Tandem.</h1><div class="panel"><h2>${register?'Create your account':'Sign in'}</h2><p class="muted">Mahnaz and Khashayar’s shared wallet</p><form id="signin" class="form"><label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="12"':''} required></label><button class="primary" ${cfg.configured?'':'disabled'}>${register?'Create account':'Sign in'}</button><button type="button" id="authToggle" class="textbtn">${register?'Already registered? Sign in':'First visit? Create account'}</button><button type="button" id="forgotPassword" class="textbtn">Forgot password?</button><div class="error" role="alert" id="loginError">${esc(message||(!cfg.configured?'Connect Supabase to enable household sign-in.':''))}</div></form><div class="access"><b>Don’t have an account?</b><p class="small">Tandem is invite-only for now. Send an email to ask for access.</p><a class="accessbtn" href="${accessLink()}">${icon('note')}Request access by email</a><p class="small">Or write to <a href="mailto:${ACCESS_EMAIL}">${ACCESS_EMAIL}</a></p></div></div></section>`;
  el('signin').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;try{if(register){const result=await api('signup',Object.fromEntries(new FormData(e.target)));login(result.message);return;}await api('login',Object.fromEntries(new FormData(e.target)));await refresh(true);}catch(x){el('loginError').textContent=x.message;}finally{btn.disabled=false;}};
  el('authToggle').onclick=()=>login('',!register);
  el('forgotPassword').onclick=()=>passwordForm();
}
const btn=(action,label,k='',style='')=>`<button data-action="${action}" class="${style}">${k?icon(k):''}${esc(label)}</button>`;
function heading(title,actions){return `<div class="head"><div><p class="eyebrow">Mahnaz &amp; Khashayar ${demo?'<span class="demotag">Sample wallet</span>':''}</p><h1>${title}</h1><label class="month"><input aria-label="Wallet month" id="month" type="month" min="1900-01" max="2199-12" value="${month}"></label><span class="period">${esc(periodLabel(month))}</span></div><div class="actions">${actions}</div></div>`;}
function card(label,value,caption,k,theme=''){return `<article class="card ${theme}">${theme==='dark'?'<div class="rings"></div>':''}<div class="klabel"><span class="ico ${k==='expense'?'peach':''}">${icon(k)}</span>${label}</div><div class="value">${cash(value)}</div><div class="small">${caption}</div></article>`;}
function meter(name,spent,limit,isDefault=false){
  const balance=limit-spent,over=limit&&balance<0,pct=limit?Math.min(100,spent/limit*100):0;
  return `<div class="budgetrow"><div class="line"><b>${esc(name)}</b><span class="num">${cash(spent)}</span></div><div class="track"><div class="fill" style="--swatch:${over?'#ad624a':name==='Mahnaz'?'#cd997c':name==='Khashayar'?'#a196ba':'#5c876c'};--progress:${pct}%"></div></div><div class="small ${over?'over':''}">${limit?`${cash(Math.abs(balance))} ${over?'over':'left'} of ${cash(limit)}${isDefault?' · default':' · this month'}`:'No limit set'}</div></div>`;
}
function categoryMeters(s){const list=data.limits.filter(l=>l.level==='category');return list.length?`<h3 class="pulseHead">Category limits</h3>${list.map(l=>meter(l.category,s.byCategory[l.category]||0,l.cents,l.isDefault)).join('')}`:'';}
function ownerMeters(s){return ['Shared',...people].map(name=>{const l=data.limits.find(l=>l.level==='owner'&&l.category===name);return meter(name,s.byOwner[name],l?.cents||0,l?.isDefault);}).join('');}
// Full picture of one budget month: money in and out, pace, every budget and limit, every category, needs/wants and flags.
function snapshot(s){
  const {from,end}=periodRange(month),today=localDate(),live=today>=from&&today<end;
  const days=Math.round((Date.parse(end)-Date.parse(from))/864e5),gone=live?Math.round((Date.parse(today)-Date.parse(from))/864e5)+1:days,left=days-gone;
  const ex=data.rows.filter(r=>r.kind==='expense'),FIXED=['Rent','Utilities'],fixed=ex.filter(r=>FIXED.includes(r.category)).reduce((a,r)=>a+r.cents,0),perDay=gone?Math.round((s.spent-fixed)/gone):0;
  const mini=(label,value,sub='',cls='')=>`<div class="mini ${cls}"><span>${label}</span><b>${value}</b>${sub?`<small>${sub}</small>`:''}</div>`;
  const cats=Object.entries(s.byCategory).sort((a,b)=>b[1]-a[1]);
  const t=needSplit(data.rows),flags=(data.flagged||[]).length;
  const big=[...ex].sort((a,b)=>b.cents-a.cents).slice(0,3);
  return `<section class="panel listpanel">${panelTitle('Monthly snapshot',esc(monthName())+(live?` · day ${gone} of ${days}, ${left} day${left===1?'':'s'} left`:''))}
<div class="minis">${mini('Income',cash(s.income),s.income?'From both partners':'None recorded yet',s.income?'':'warnmini')}${mini('Spending',cash(s.spent),`${ex.length} expense${ex.length===1?'':'s'}`)}${mini('Net',cash(s.net),'Income minus spending',s.net<0?'neg':'')}${mini('Per day',cash(perDay),(live&&left?`At this pace: ${cash(fixed+perDay*days)} this month`:'Average')+' · not counting rent and bills')}</div>
${!s.income?`<p class="snapnote">No income is recorded for this month yet, so Net is below zero. Add your pay with <b>Add transaction → Income</b>, or set it up once in <b>Budgets → Recurring bills &amp; income</b>.</p>`:''}
<div class="snapgrid"><div><h3 class="pulseHead">Budgets</h3>${ownerMeters(s)}${categoryMeters(s)}</div>
<div><h3 class="pulseHead">Spending by category</h3>${cats.map(([c,v])=>`<div class="catline"><span>${esc(c)}</span><span class="num">${cash(v)} <small>${s.spent?Math.round(v*100/s.spent):0}%</small></span></div>`).join('')||'<p class="empty">No expenses yet.</p>'}
<h3 class="pulseHead">Needs vs wants</h3><div class="catline"><span>Needs</span><span class="num">${cash(t.need)}</span></div><div class="catline"><span>Wants</span><span class="num">${cash(t.want)}</span></div>${t.none?`<div class="catline"><span>Not labeled</span><span class="num">${cash(t.none)}</span></div>`:''}
${big.length?`<h3 class="pulseHead">Biggest expenses</h3>${big.map(r=>`<div class="catline"><span>${esc(r.description)} <small>${dateLabel(r.date)}</small></span><span class="num">${cash(r.cents)}</span></div>`).join('')}`:''}
${flags?`<p class="small">${icon('flag')} ${flags} item${flags===1?'':'s'} need${flags===1?'s':''} attention (return, pay back or follow up).</p>`:''}</div></div></section>`;}
function pie(s){
  let ranked=Object.entries(s.byCategory).sort((a,b)=>b[1]-a[1]);
  if(!ranked.length)return '<p class="empty">Your first expense will appear here.</p>';
  if(ranked.length>4)ranked=[...ranked.slice(0,4),['Remaining categories',ranked.slice(4).reduce((a,r)=>a+r[1],0)]];
  let pos=0;
  const stops=ranked.map((r,i)=>{const start=pos;pos+=r[1]*100/s.spent;return `${colors[i]} ${start}% ${pos}%`;});
  return `<div class="piearea"><div class="pie" style="background:conic-gradient(${stops.join(',')})"><div class="piecenter"><span>Spent</span><b>${cash(s.spent,false)}</b></div></div><div class="legend">${ranked.map(([name,v],i)=>`<div class="legendrow"><span class="dot" style="--swatch:${colors[i]}"></span><span>${esc(name)}</span><b>${Math.round(v/s.spent*100)}%</b></div>`).join('')}</div></div>`;
}
let openReceipts=new Set();
function groupRows(rows){
  const out=[],seen=new Map();
  for(const r of rows){
    if(!r.receipt){out.push({rows:[r]});continue;}
    let g=seen.get(r.receipt);
    if(!g){g={receipt:r.receipt,rows:[]};seen.set(r.receipt,g);out.push(g);}
    g.rows.push(r);
  }
  return out;
}
const storeOf=rows=>{const p=rows.map(r=>r.description.includes(' · ')?r.description.split(' · ')[0]:'');return p[0]&&p.every(x=>x===p[0])?p[0]:'Receipt';};
const itemName=r=>r.receipt&&r.description.includes(' · ')?r.description.split(' · ').slice(1).join(' · '):r.description;
function entryRow(r,sub=false){
  return `<tr class="${sub?'sub':''}"><td><div class="desc"><span class="ico">${icon(r.kind==='expense'?(r.category==='Rent'?'home':'bag'):r.kind==='income'?'income':'transfer')}</span><div><b>${esc(sub?itemName(r):r.description)}</b><small>${r.kind==='expense'?esc(r.category)+' · '+esc(r.subcategory):r.kind==='income'?'Income':'Contribution to shared wallet'}</small>${badges(r)}</div></div></td><td class="optional">${sub?'':dateLabel(r.date)}</td><td><span class="pill tag${esc(r.owner||r.person)}">${esc(r.owner||r.person)}</span>${r.kind==='expense'&&!sub?`<div class="small">${esc(r.person)+' paid'}</div>`:''}</td><td class="amount ${r.kind==='income'?'income':''}">${r.kind==='expense'?'−':r.kind==='income'?'+':''}${cash(r.cents)}</td><td class="rowactions"><button class="iconbtn" data-action="edit" data-id="${esc(r.id)}" aria-label="Edit ${esc(r.description)}" title="Edit">${icon('edit')}</button><button class="iconbtn" data-action="remove" data-id="${esc(r.id)}" aria-label="Delete ${esc(r.description)}" title="Delete">${icon('trash')}</button></td></tr>`;
}
// Small labels under a transaction: Need / Want, a flag that needs action, and a note.
function badges(r){const b=[];
  if(r.need)b.push(`<span class="badge ${r.need}">${r.need==='need'?'Need':'Want'}</span>`);
  if(r.flag)b.push(`<span class="badge flag">${icon('flag')}${FLAGS[r.flag]||'Flag'}</span>`);
  if(r.note)b.push(`<span class="badge note" title="${esc(r.note)}">${icon('note')}${esc(r.note.length>40?r.note.slice(0,40)+'…':r.note)}</span>`);
  return b.length?`<div class="badges">${b.join('')}</div>`:'';}
function needSplit(rows){const t={need:0,want:0,none:0};for(const r of rows)if(r.kind==='expense')t[r.need||'none']+=r.cents;return t;}
function needsPanel(){
  const t=needSplit(data.rows),all=t.need+t.want+t.none;
  if(!all)return '';
  const pc=v=>Math.round(v*100/all),seg=(k,v,label)=>v?`<span class="seg ${k}" style="width:${v*100/all}%" title="${label}: ${cash(v)}"></span>`:'';
  return `<section class="panel gap">${panelTitle('Needs vs wants',esc(monthName()),cfg.ai&&!demo?btn('checkNeedsGo','Check with AI','spark','textbtn'):'')}<div class="needbar" role="img" aria-label="Needs ${pc(t.need)}%, wants ${pc(t.want)}%, not set ${pc(t.none)}%">${seg('need',t.need,'Needs')}${seg('want',t.want,'Wants')}${seg('none',t.none,'Not set')}</div><div class="needlegend"><span><i class="dot need"></i>Needs <b>${cash(t.need)}</b> · ${pc(t.need)}%</span><span><i class="dot want"></i>Wants <b>${cash(t.want)}</b> · ${pc(t.want)}%</span>${t.none?`<span><i class="dot none"></i>Not set <b>${cash(t.none)}</b> · ${pc(t.none)}%</span>`:''}</div>${t.none?'<p class="small">Mark expenses as Need or Want when you add or edit them, or let the AI suggest labels on the Insights page.</p>':''}</section>`;}
function flaggedPanel(){
  const list=data.flagged||[];if(!list.length)return '';
  return `<section class="panel gap attention">${panelTitle('Needs attention',`${list.length} item${list.length===1?'':'s'} to return, get paid back or follow up`)}${list.map(r=>`<div class="flagrow"><div><b>${esc(r.description)}</b> <span class="badge flag">${icon('flag')}${FLAGS[r.flag]}</span><div class="small">${dateLabel(r.date)}, ${r.date.slice(0,4)} · ${cash(r.cents)} · ${esc(r.owner||r.person)}</div>${r.note?`<div class="flagnote">${esc(r.note)}</div>`:''}</div><div class="flagactions"><button class="iconbtn" data-action="edit" data-id="${esc(r.id)}" aria-label="Edit ${esc(r.description)}" title="Edit">${icon('edit')}</button><button data-action="flagDone" data-id="${esc(r.id)}">Done</button></div></div>`).join('')}</section>`;}
function needsReviewPanel(){
  const head=panelTitle('<span id="needReview">Was it necessary?</span>','The AI looks at each purchase this month, finds the ones you could skip next time, and suggests smarter buys.');
  if(demo||!cfg.ai)return `<section class="panel gap">${head}<p class="muted">${demo?'You’re viewing sample data. The AI check works in the connected wallet.':'Add the AI provider key to use this check.'}</p></section>`;
  const r=needReview;
  const known=id=>data.rows.find(x=>x.id===id);
  const review=r?r.review.map(v=>{const row=known(v.id);return `<div class="reviewitem"><div class="reviewhead"><b>${esc(v.description)}</b><span class="amount">${cash(v.cents)}</span></div><div><span class="badge ${v.necessary==='no'?'no':'maybe'}">${v.necessary==='no'?'Not necessary':'Maybe not necessary'}</span> <span class="small">${dateLabel(v.date)}</span></div><p>${esc(v.reason)}</p><p class="advice">${icon('spark')}${esc(v.advice)}</p>${row?`<div class="actions">${row.need!=='want'?`<button data-action="markWant" data-id="${esc(v.id)}">Mark as want</button>`:''}${row.flag?'':`<button data-action="flagReturn" data-id="${esc(v.id)}">Flag to return</button>`}</div>`:''}</div>`;}).join('')||'<p class="empty">Nothing looks unnecessary this month. Nice work!</p>':'';
  const labels=r?r.labels.filter(l=>{const x=known(l.id);return x&&!x.need;}):[];
  return `<section class="panel gap">${head}<p class="muted">Item names, categories and amounts for ${esc(monthName())} are sent to the AI provider.</p><button class="primary" data-action="checkNeeds" ${busyNeeds||!data.rows.some(x=>x.kind==='expense')?'disabled':''}>${icon('spark')}${busyNeeds?'Checking…':r?'Check again':'Check this month'}</button>${r?`<div aria-live="polite"><p class="needsummary">${esc(r.summary)}</p>${labels.length?`<div class="insight"><b>${labels.length} expense${labels.length===1?' has':'s have'} no Need/Want label.</b> The AI suggests: ${labels.filter(l=>l.need==='need').length} need, ${labels.filter(l=>l.need==='want').length} want. <button data-action="applyLabels">Apply these labels</button></div>`:''}<h3 class="subhead">Could skip next time</h3>${review}${r.buy.length?`<h3 class="subhead">Smart buys</h3>${r.buy.map(b=>`<div class="insight"><b>${esc(b.title)}</b><div class="small">${esc(b.detail)}</div></div>`).join('')}`:''}</div>`:''}</section>`;}
async function runNeeds(){if(busyNeeds)return;const forMonth=month;busyNeeds=true;render();try{const r=await api('necessity',{month});if(month===forMonth)needReview={...r,month};}finally{busyNeeds=false;render();}}
function receiptRow(g){
  const open=openReceipts.has(g.receipt),total=g.rows.reduce((s,r)=>s+r.cents,0);
  const owners=[...new Set(g.rows.map(r=>r.owner))],cats=[...new Set(g.rows.map(r=>r.category))];
  return `<tr class="receiptrow"><td><div class="desc"><button class="iconbtn toggle" data-action="toggle" data-receipt="${esc(g.receipt)}" aria-expanded="${open}" aria-label="${open?'Hide':'Show'} receipt items" title="${open?'Hide':'Show'} items">${icon(open?'down':'right')}</button><span class="ico">${icon('receipt')}</span><div><b>${esc(storeOf(g.rows))}</b><small>${g.rows.length} items · ${esc(cats.slice(0,3).join(', '))}${cats.length>3?'…':''}</small>${g.rows.some(r=>r.flag)?`<div class="badges"><span class="badge flag">${icon('flag')}${g.rows.filter(r=>r.flag).length} flagged</span></div>`:''}</div></div></td><td class="optional">${dateLabel(g.rows[0].date)}</td><td>${owners.map(o=>`<span class="pill tag${esc(o)}">${esc(o)}</span>`).join(' ')}<div class="small">${esc(g.rows[0].person)} paid</div></td><td class="amount">−${cash(total)}</td><td class="rowactions"><button class="iconbtn" data-action="editReceipt" data-receipt="${esc(g.receipt)}" aria-label="Edit receipt" title="Edit receipt">${icon('edit')}</button><button class="iconbtn" data-action="removeReceipt" data-receipt="${esc(g.receipt)}" aria-label="Delete receipt" title="Delete receipt">${icon('trash')}</button></td></tr>${open?g.rows.map(r=>entryRow(r,true)).join(''):''}`;
}
function table(rows,limit=Infinity){
  if(!rows.length)return '<p class="empty">No transactions match this view.</p>';
  const groups=groupRows(rows).slice(0,limit);
  return `<div class="scroll"><table class="table"><thead><tr><th>Transaction</th><th class="optional">Date</th><th>Budget / person</th><th>Amount</th><th aria-label="Actions"></th></tr></thead><tbody>${groups.map(g=>g.receipt&&g.rows.length>1?receiptRow(g):g.rows.map(r=>entryRow(r)).join('')).join('')}</tbody></table></div>`;
}
const panelTitle=(title,sub='',action='')=>`<div class="panelhead"><div><h2>${title}</h2>${sub?`<p class="muted">${sub}</p>`:''}</div>${action}</div>`;
function render(){
  if(!ready)return;
  // 4 main tabs; the rest sit under "More" so the header is not crowded.
  const tabBtn=n=>`<button class="tab ${page===n?'active':''}" ${page===n?'aria-current="page"':''} data-page="${n}">${n}</button>`,inMore=MORE.includes(page);
  el('nav').innerHTML=MAIN.map(tabBtn).join('')+`<div class="moremenu"><button class="tab ${inMore?'active':''}" data-action="toggleMore" aria-haspopup="true" aria-expanded="${moreOpen}">${inMore?page:'More'} ${icon('down')}</button>${moreOpen?`<div class="moredrop" role="menu">${MORE.map(n=>`<button role="menuitem" class="${page===n?'active':''}" data-page="${n}">${n}</button>`).join('')}</div>`:''}</div>`;
  el('mode').innerHTML=demo?'Local sample · CAD':`${esc(who)} · CAD ${btn('logout','Sign out','','textbtn')}`;
  const s=summary(data.rows,data.limits);
  const add=btn('scan','Scan receipt','scan')+btn('add','Add transaction','plus','primary');
  let view='';
  if(page==='Overview')view=heading('Wallet overview',add)+statusStrip(s)+flaggedPanel()+`<div class="kpis">${card('Income left this month',s.net,'Income minus household spending','wallet','dark')}${card('Pooled income',s.income,'From both partners','income')}${card('Total spending',s.spent,'Shared and personal expenses','expense')}</div><div class="grid"><section class="panel">${panelTitle('Spending breakdown','By expense category')}${pie(s)}</section><section class="panel">${panelTitle('Budget pulse','Monthly spending against your limits',btn('budgets','Manage','','textbtn'))}${ownerMeters(s)}${categoryMeters(s)}</section></div>${needsPanel()}<section class="panel">${panelTitle('Recent transactions','',btn('transactions','View all','','textbtn'))}${table(data.rows,5)}</section>${members(s)}`;
  if(page==='Transactions')view=heading('Transactions',add)+`<section class="panel"><div class="toolrow"><input type="search" id="query" aria-label="Search transactions" placeholder="Search transactions" value="${esc(search)}"><select aria-label="Filter by transaction type" id="filter">${opts(['All','Expense','Income','Needs','Wants','Flagged'])}</select></div><div id="entries"></div></section>${members(s)}`;
  if(page==='Budgets')view=heading('Monthly budgets',btn('category','Add category','plus')+btn('limit','Set a limit','wallet','primary'))+`<div class="grid"><section class="panel">${panelTitle('Shared & personal','Each expense uses one of these three budgets.')}${ownerMeters(s)}</section><section class="panel">${panelTitle('Category limits','Category limits track the same spending by purpose.')}${data.limits.filter(l=>l.level==='category').map(l=>meter(l.category,s.byCategory[l.category]||0,l.cents,l.isDefault)).join('')||'<p class="empty">Set a category limit for this month.</p>'}</section></div><section class="panel">${panelTitle('Expense categories')}${keys().map(c=>`<div class="insight"><b>${esc(c)}</b><div class="small">${data.catalog.filter(r=>r.category===c).map(r=>esc(r.subcategory)).join(' · ')}</div></div>`).join('')}</section>`;
  if(page==='Budgets')view+=goalsSection()+recurringSection();
  if(page==='Reports')view=heading('Reports','')+`<p class="muted">Search any dates, even across months, and download the result.</p>`+reportForm()+`<div id="reportview">${reportDone?drawReport():'<p class="empty">Choose dates and press Run report.</p>'}</div>`;
  if(page==='History')view=heading('Last 12 months','')+`<p class="muted">The 12 budget months up to ${esc(monthName())}. Click a bar to open that month.</p><div id="histview"><p class="empty">Loading history…</p></div>`;
  if(page==='Categories')view=heading('Categories','')+`<p class="muted">Spending by category for ${esc(monthName())}, compared with your usual (average of the 3 months before).</p><div id="catview" class="catgrid"><p class="empty">Loading categories…</p></div>`;
  if(page==='Settings')view=heading('Settings','')+(demo?'':`<section class="panel">${panelTitle('Receipt AI rules','The AI follows these on every receipt scan. It also learns from items you save or edit.')}<textarea id="rulesText" class="rules" maxlength="2000" rows="6" aria-label="Receipt AI rules" placeholder="One rule per line. Examples:\nCoffee beans → Groceries / Food, Shared\nMakeup and skin care → Mahnaz’s expenses / Other\nGym supplements → Khashayar’s expenses / Health\nCostco gas → Transport / Fuel">${esc(data.rules||'')}</textarea><div class="actions">${btn('saveRules','Save rules','','primary')}</div></section>`)+`<section class="panel">${panelTitle('Duplicate check','Before saving, Tandem warns you when an expense has the same amount as another one within 3 days. This catches a receipt and a card statement for the same purchase.')}<label class="switch"><input type="checkbox" id="dupToggle" ${dupOn()?'checked':''}> Warn me about possible duplicates</label><p class="small">This setting is saved on this device.</p></section>`+`<section class="panel">${panelTitle('Alerts','Tandem warns you at the top of the Overview when a budget gets close to its limit.')}<label class="inline">Warn me when a budget reaches <select id="alertLevel">${opts(['70%','80%','90%'])}</select></label>${'Notification' in window?`<label class="switch"><input type="checkbox" id="notifyToggle" ${notifyOn()&&Notification.permission==='granted'?'checked':''}> Also show a notification on this device</label><p class="small">Notifications appear when you open Tandem and a budget passes your level. On iPhone, install Tandem on the home screen first.</p>`:'<p class="small">This browser cannot show notifications. On iPhone, install Tandem on the home screen first.</p>'}</section><section class="panel">${panelTitle('Install on your phone','Open Tandem like an app from your home screen.')}${installEvt?btn('install','Install Tandem','plus','primary'):matchMedia('(display-mode: standalone)').matches?'<p class="small">Tandem is installed on this device. ✅</p>':'<ul class="steps small"><li><b>iPhone (Safari):</b> tap Share, then “Add to Home Screen”.</li><li><b>Android (Chrome):</b> tap ⋮, then “Install app” or “Add to Home screen”.</li><li><b>Computer (Chrome/Edge):</b> click the install icon in the address bar.</li></ul>'}</section><section class="panel">${panelTitle('Backup & export','Download every transaction as a CSV file. It opens in Excel and is a full copy of your data.')}${btn('backup','Download all data','receipt','primary')}<p class="small">Tip: download a backup once a month and keep it in OneDrive. For a custom date range, use Reports.</p></section>`;
  if(page==='Insights')view=heading('Spending insights','')+statusStrip(s)+snapshot(s)+`<section class="panel">${panelTitle('Budget advice','Generate suggestions from this month’s totals and limits.')}<p class="muted">${demo?'You’re viewing sample data. AI advice is available in the connected wallet.':cfg.ai?'Only monthly amounts, budget names and limits are sent to the AI provider.':'Add the AI provider key to enable suggestions.'}</p>${!demo&&cfg.ai?`<button class="primary" data-action="advise" ${busyAI||!data.rows.length?'disabled':''}>${icon('spark')}${busyAI?'Generating…':'Generate advice'}</button>`:''}<div aria-live="polite">${(tips||[]).map(t=>`<div class="insight">${esc(t)}</div>`).join('')}</div></section>`+needsPanel()+needsReviewPanel();
  el('app').innerHTML=view;
  el('nav').querySelector('.active')?.scrollIntoView({inline:'nearest',block:'nearest'});
  el('month').onchange=async e=>{if(!validMonth(e.target.value))return;const before=month;month=e.target.value;tips=null;try{await refresh();}catch(x){month=before;render();toast(x.message);}};
  if(page==='History'){const forMonth=month;loadHistory().then(h=>{if(page==='History'&&month===forMonth&&el('histview'))el('histview').innerHTML=drawHistory(h);}).catch(x=>{if(el('histview'))el('histview').innerHTML=`<p class="empty">${esc(x.message)}</p>`;});}
  if(page==='Categories'){const forMonth=month;loadTrends().then(t=>{if(page==='Categories'&&month===forMonth&&el('catview'))el('catview').innerHTML=drawCategories(t);}).catch(x=>{if(el('catview'))el('catview').innerHTML=`<p class="empty">${esc(x.message)}</p>`;});}
  if(page==='Overview')notifyAlerts(s);
  if(page==='Budgets'){loadSuggestions().then(list=>{if(page==='Budgets'&&el('suggestions'))el('suggestions').innerHTML=drawSuggestions(list);}).catch(()=>{});}
  if(page==='Reports'){const f=el('reportForm');for(const k of ['kind','category','owner','person'])f.elements[k].value=report[k];f.onsubmit=async e=>{e.preventDefault();const v=new FormData(f);Object.assign(report,{from:v.get('from'),to:v.get('to'),kind:v.get('kind'),category:v.get('category'),owner:v.get('owner'),person:v.get('person'),text:v.get('text').trim()});if(report.from>report.to){toast('The start date must be before the end date.');return;}reportDone=false;await runReport();};if(reportDone)runReport();}
  if(page==='Settings'){const al=el('alertLevel');al.value=alertLevel()+'%';al.onchange=()=>{lsSet('tandem-alert-level',String(parseInt(al.value)));toast('Alert level saved.');};const nt=el('notifyToggle');if(nt)nt.onchange=async e=>{if(e.target.checked){const p=await Notification.requestPermission();if(p==='granted'){lsSet('tandem-notify','on');toast('Notifications are on.');}else{e.target.checked=false;toast('Notifications are blocked in your browser settings.');}}else{lsSet('tandem-notify','off');toast('Notifications are off.');}};}
  if(page==='Settings')el('dupToggle').onchange=e=>{try{localStorage.setItem(dupKey,e.target.checked?'on':'off');}catch{}toast(e.target.checked?'Duplicate check is on.':'Duplicate check is off.');};
  if(page==='Transactions'){el('filter').value=filter;el('query').oninput=e=>{search=e.target.value;drawEntries();};el('filter').onchange=e=>{filter=e.target.value;drawEntries();};drawEntries();}
}
let histCache={};
async function loadHistory(){
  if(histCache[month])return histCache[month];
  let out;
  if(demo){const months=Array.from({length:12},(_,i)=>addMonths(month,i-11));const by=Object.fromEntries(months.map(m=>[m,{period:m,income:0,spent:0,byCategory:{},byOwner:{Shared:0,Mahnaz:0,Khashayar:0}}]));for(const r of demoDB().rows){const p=by[periodOf(r.date)];if(!p)continue;if(r.kind==='income')p.income+=r.cents;else if(r.kind==='expense'){p.spent+=r.cents;p.byCategory[r.category]=(p.byCategory[r.category]||0)+r.cents;if(r.owner in p.byOwner)p.byOwner[r.owner]+=r.cents;}}out={months:months.map(m=>by[m])};}
  else out=await api('history',{month});
  return histCache[month]=out;
}
// Validated categorical palette (fixed order); everything past slot 6 folds into "Other".
const SERIES=['#257de0','#f47230','#00b894','#f2a600','#ee7fac','#008a17'],OTHER='#9aa39b',REST='\u0000rest';
const roundMax=v=>{const step=Math.pow(10,Math.floor(Math.log10(Math.max(v,1))));return Math.ceil(v/step/2)*step*2;};
function plotGrid(max){return [1,.5,0].map(f=>`<div class="hgrid" style="top:${(1-f)*100}%"><b>${cash(max*f,false)}</b></div>`).join('');}
function drawHistory(h){
  const ms=h.months;
  if(!ms.some(m=>m.income||m.spent))return '<p class="empty">No history yet.</p>';
  const labels=`<div class="hlabels">${ms.map(m=>`<span class="${m.period===month?'cur':''}">${shortMonth(m.period)}</span>`).join('')}</div>`;
  const max1=roundMax(Math.max(...ms.flatMap(m=>[m.income,m.spent])));
  const c1=`<h3 class="chartTitle">Income vs spending</h3><div class="legend2"><span><i style="--c:${SERIES[0]}"></i>Income</span><span><i style="--c:${SERIES[1]}"></i>Spending</span></div><div class="hplot">${plotGrid(max1)}<div class="hcols">${ms.map(m=>{const net=m.income-m.spent;return `<button class="hcol ${m.period===month?'cur':''}" data-action="gotoMonth" data-month="${m.period}" title="${esc(periodLabel(m.period))}\nIncome ${cash(m.income)}\nSpending ${cash(m.spent)}\nNet ${net<0?'−':''}${cash(Math.abs(net))}" aria-label="${esc(periodLabel(m.period))}: income ${cash(m.income)}, spending ${cash(m.spent)}"><i class="hbar" style="--c:${SERIES[0]};height:${m.income/max1*100}%"></i><i class="hbar" style="--c:${SERIES[1]};height:${m.spent/max1*100}%"></i></button>`;}).join('')}</div></div>${labels}`;
  const totals={};for(const m of ms)for(const [c,v] of Object.entries(m.byCategory))totals[c]=(totals[c]||0)+v;
  const ranked=Object.entries(totals).sort((a,b)=>b[1]-a[1]).map(([c])=>c),top=ranked.slice(0,SERIES.length),hasOther=ranked.length>top.length;
  const colorOf=c=>top.includes(c)?SERIES[top.indexOf(c)]:OTHER;
  const max2=roundMax(Math.max(...ms.map(m=>m.spent)));
  const c2=`<h3 class="chartTitle">Spending by category</h3><div class="legend2">${top.map(c=>`<span><i style="--c:${colorOf(c)}"></i>${esc(c)}</span>`).join('')}${hasOther?`<span><i style="--c:${OTHER}"></i>All other categories</span>`:''}</div><div class="hplot">${plotGrid(max2)}<div class="hcols">${ms.map(m=>{const segs=top.map(c=>[c,m.byCategory[c]||0]);if(hasOther)segs.push([REST,Object.entries(m.byCategory).filter(([c])=>!top.includes(c)).reduce((a,[,v])=>a+v,0)]);const shown=segs.filter(([,v])=>v>0);return `<button class="hcol ${m.period===month?'cur':''}" data-action="gotoMonth" data-month="${m.period}" title="${esc(periodLabel(m.period))} · ${cash(m.spent)}\n${shown.map(([c,v])=>`${esc(c===REST?'All other categories':c)}: ${cash(v)}`).join('\n')}" aria-label="${esc(periodLabel(m.period))}: spending ${cash(m.spent)}"><span class="hstack" style="height:${m.spent/max2*100}%">${shown.map(([c,v])=>`<i style="--c:${colorOf(c)};flex:${v} 1 0"></i>`).join('')}</span></button>`;}).join('')}</div></div>${labels}`;
  const tableView=`<details class="tableview"><summary>Show as a table</summary><div class="scroll"><table class="table"><thead><tr><th>Month</th><th>Income</th><th>Spending</th><th>Net</th>${top.map(c=>`<th>${esc(c)}</th>`).join('')}${hasOther?'<th>All other categories</th>':''}</tr></thead><tbody>${ms.slice().reverse().map(m=>{const net=m.income-m.spent;return `<tr><td>${esc(periodLabel(m.period))}</td><td>${cash(m.income)}</td><td>${cash(m.spent)}</td><td class="${net<0?'up':'down'}">${net<0?'−':''}${cash(Math.abs(net))}</td>${top.map(c=>`<td>${cash(m.byCategory[c]||0)}</td>`).join('')}${hasOther?`<td>${cash(Object.entries(m.byCategory).filter(([c])=>!top.includes(c)).reduce((a,[,v])=>a+v,0))}</td>`:''}</tr>`;}).join('')}</tbody></table></div></details>`;
  // Shared vs personal spending per month
  const owners=['Shared',...people],max3=roundMax(Math.max(...ms.map(m=>m.spent)));
  const c3=`<h3 class="chartTitle">Shared vs personal</h3><div class="legend2">${owners.map((o,i)=>`<span><i style="--c:${SERIES[i]}"></i>${esc(o)}</span>`).join('')}</div><div class="hplot">${plotGrid(max3)}<div class="hcols">${ms.map(m=>{const bo=m.byOwner||{};const shown=owners.map((o,i)=>[o,bo[o]||0,SERIES[i]]).filter(([,v])=>v>0);return `<button class="hcol ${m.period===month?'cur':''}" data-action="gotoMonth" data-month="${m.period}" title="${esc(periodLabel(m.period))}\n${shown.map(([o,v])=>`${esc(o)}: ${cash(v)}`).join('\n')}" aria-label="${esc(periodLabel(m.period))}: ${shown.map(([o,v])=>`${esc(o)} ${cash(v)}`).join(', ')}"><span class="hstack" style="height:${m.spent/max3*100}%">${shown.map(([,v,col])=>`<i style="--c:${col};flex:${v} 1 0"></i>`).join('')}</span></button>`;}).join('')}</div></div>${labels}`;
  // Summary tiles
  const active=ms.filter(m=>m.spent>0),inc=ms.reduce((a,m)=>a+m.income,0),sp=ms.reduce((a,m)=>a+m.spent,0),net=inc-sp;
  const hi=active.reduce((a,m)=>m.spent>a.spent?m:a,active[0]),lo=active.filter(m=>m.period!==month).reduce((a,m)=>!a||m.spent<a.spent?m:a,null)||hi;
  const tile=(label,value,note='')=>`<article class="stat"><span>${label}</span><b>${value}</b>${note?`<small>${note}</small>`:''}</article>`;
  const tiles=`<div class="stats">${tile('Income',cash(inc,false),`${ms.filter(m=>m.income>0).length} months with income`)}${tile('Spending',cash(sp,false),`${active.length} months with spending`)}${tile(net>=0?'Saved':'Spent more than earned',`${net<0?'−':''}${cash(Math.abs(net),false)}`,ms.some(m=>m.spent&&!m.income)?`Income minus spending · ${ms.filter(m=>m.spent&&!m.income).length} months have no income recorded`:'Income minus spending')}${tile('Average spending',cash(active.length?Math.round(sp/active.length):0,false),'per budget month')}${tile('Highest month',hi?cash(hi.spent,false):'—',hi?esc(periodLabel(hi.period)):'')}${tile('Lowest month',lo?cash(lo.spent,false):'—',lo?esc(periodLabel(lo.period))+(lo.period===month?'':''):'')}</div>`;
  // Category details: total, average, highest month, trend (last 3 vs the 3 before)
  const last3=ms.slice(-4,-1),prev3=ms.slice(-7,-4);
  const catRows=ranked.map(c=>{const vals=ms.map(m=>m.byCategory[c]||0),tot=vals.reduce((a,v)=>a+v,0),n=active.length||1,best=ms.reduce((a,m)=>(m.byCategory[c]||0)>(a.byCategory[c]||0)?m:a,ms[0]);const r3=last3.reduce((a,m)=>a+(m.byCategory[c]||0),0),p3=prev3.reduce((a,m)=>a+(m.byCategory[c]||0),0),ch=p3?Math.round((r3-p3)/p3*100):null;return `<tr><td><span class="dot" style="--swatch:${colorOf(c)}"></span> ${esc(c)}</td><td>${cash(tot,false)}</td><td>${Math.round(tot/sp*100)}%</td><td>${cash(Math.round(tot/n),false)}</td><td>${esc(shortMonth(best.period))} · ${cash(best.byCategory[c]||0,false)}</td><td class="${ch===null?'':ch>5?'up':ch<-5?'down':''}">${ch===null?'—':ch>5?`▲ ${ch}%`:ch<-5?`▼ ${-ch}%`:'About the same'}</td></tr>`;}).join('');
  const catTable=`<h3 class="chartTitle">Categories over 12 months</h3><p class="small">Trend compares the last 3 finished months with the 3 months before them.</p><div class="scroll"><table class="table"><thead><tr><th>Category</th><th>Total</th><th>Share</th><th>Per month</th><th>Highest month</th><th>Trend</th></tr></thead><tbody>${catRows}</tbody></table></div>`;
  return `${tiles}<section class="panel"><div class="hcharts"><div>${c1}</div><div>${c3}</div></div></section><section class="panel">${c2}</section><section class="panel">${catTable}${tableView}</section>`;
}
let trendCache={};
async function loadTrends(){
  if(trendCache[month])return trendCache[month];
  let out;
  if(demo){const months=Array.from({length:6},(_,i)=>addMonths(month,i-5));out={months,rows:demoDB().rows.filter(r=>r.kind==='expense'&&months.includes(periodOf(r.date))).map(r=>({period:periodOf(r.date),category:r.category,subcategory:r.subcategory,owner:r.owner,cents:r.cents}))};}
  else out=await api('trends',{month});
  return trendCache[month]=out;
}
const shortMonth=p=>new Intl.DateTimeFormat('en-CA',{month:'short',timeZone:'UTC'}).format(new Date(p+'-01T12:00Z'));
function drawCategories(t){
  const cur=month,prev=t.months.slice(-4,-1);
  const {from,end}=periodRange(cur),today=localDate(),live=today>=from&&today<end;
  const days=(Date.parse(end)-Date.parse(from))/864e5,elapsed=live?(Date.parse(today)-Date.parse(from))/864e5+1:days;
  const cats={};
  for(const r of t.rows){const c=cats[r.category]??={total:{},subs:{},owners:{}};c.total[r.period]=(c.total[r.period]||0)+r.cents;if(r.period===cur){c.subs[r.subcategory]=(c.subs[r.subcategory]||0)+r.cents;c.owners[r.owner]=(c.owners[r.owner]||0)+r.cents;}}
  const list=Object.entries(cats).map(([name,c])=>({name,c,now:c.total[cur]||0,avg:Math.round(prev.reduce((a,p)=>a+(c.total[p]||0),0)/prev.length)})).filter(x=>x.now||x.avg).sort((a,b)=>b.now-a.now||b.avg-a.avg);
  if(!list.length)return '<p class="empty">No expenses in these months yet.</p>';
  const spent=list.reduce((a,x)=>a+x.now,0);
  return list.map(({name,c,now,avg})=>{
    const basis=Math.round(avg*elapsed/days),diff=now-basis,pct=basis?Math.round(diff/basis*100):0;
    const change=!avg?'<span class="small">No spending in the 3 months before.</span>':Math.abs(pct)<5?`<span class="small">About the same as usual${live?' so far':''} (usual ${cash(avg)} a month).</span>`:`<span class="small ${diff>0?'up':'down'}">${diff>0?'▲':'▼'} ${cash(Math.abs(diff))} (${Math.abs(pct)}%) ${diff>0?'more':'less'} than usual${live?' so far':''} · usual ${cash(avg)} a month</span>`;
    const lim=data.limits.find(l=>l.level==='category'&&l.category===name);
    const limit=lim?(()=>{const left=lim.cents-now,over=left<0;return `<div class="track"><div class="fill" style="--swatch:${over?'#ad624a':'#5c876c'};--progress:${Math.min(100,now/lim.cents*100)}%"></div></div><div class="small ${over?'over':''}">${cash(Math.abs(left))} ${over?'over':'left'} of ${cash(lim.cents)} limit</div>`;})():'';
    const top=Math.max(1,...t.months.map(p=>c.total[p]||0));
    const spark=`<div class="spark">${t.months.map(p=>{const v=c.total[p]||0;return `<div class="bar ${p===cur?'cur':''}" title="${esc(periodLabel(p))}: ${cash(v)}"><div class="col"><i style="height:${Math.max(v?4:0,Math.round(v/top*100))}%"></i></div><span>${shortMonth(p)}</span></div>`;}).join('')}</div>`;
    const subs=Object.entries(c.subs).sort((a,b)=>b[1]-a[1]).map(([s,v])=>`<div class="subrow"><span>${esc(s)}</span><div class="track"><div class="fill" style="--progress:${Math.round(v/now*100)}%"></div></div><b>${cash(v)}</b></div>`).join('');
    const owners=Object.entries(c.owners).sort((a,b)=>b[1]-a[1]);
    const who=owners.length>1||(owners[0]&&owners[0][0]!=='Shared')?`<div class="small">${owners.map(([o,v])=>`<span class="pill tag${esc(o)}">${esc(o)}</span> ${cash(v)}`).join(' &nbsp; ')}</div>`:'';
    return `<article class="catcard"><div class="cathead"><div><h3>${esc(name)}</h3><p class="small">${spent?Math.round(now/spent*100):0}% of spending this month</p></div><div class="big">${cash(now)}</div></div>${limit}${change}${spark}${subs?`<div class="subs">${subs}</div>`:''}${who}<button class="textbtn" data-action="catTx" data-cat="${esc(name)}">View transactions</button></article>`;
  }).join('');
}
// A short, data-based tip for each partner, shown at the top of the Overview.
function coachTips(s,today=localDate()){
  const {from,end}=periodRange(month),live=today>=from&&today<end;
  const days=Math.round((Date.parse(end)-Date.parse(from))/864e5),elapsed=live?Math.round((Date.parse(today)-Date.parse(from))/864e5)+1:days,left=days-elapsed,pace=elapsed/days;
  const lim=(level,c)=>data.limits.find(l=>l.level===level&&l.category===c)?.cents||0;
  const risky=data.limits.filter(l=>l.level==='category').map(l=>({c:l.category,spent:s.byCategory[l.category]||0,cents:l.cents})).map(x=>({...x,use:x.spent/x.cents})).sort((a,b)=>(b.use-pace)-(a.use-pace));
  const shared=i=>{
    const x=risky[i]||risky[0];if(!x)return '';
    if(x.spent>x.cents)return ` Shared ${x.c} is ${cash(x.spent-x.cents)} over its ${cash(x.cents)} limit, so let's keep it light there until the 25th.`;
    if(live&&x.use>pace+.1)return ` Shared ${x.c} is moving fast: ${cash(x.spent)} of ${cash(x.cents)} already. A small plan for the next few days will help.`;
    return live?` Shared ${x.c} looks good too (${cash(x.spent)} of ${cash(x.cents)}).`:'';
  };
  return people.map((p,i)=>{
    const spent=s.byOwner[p]||0,cap=lim('owner',p);let text,tone='good';
    if(!cap)text=live?`${p}, you have spent ${cash(spent)} from your own budget this month. Set a personal limit in Budgets so I can help you stay on track.`:`${p}, you spent ${cash(spent)} from your own budget this month.`;
    else if(!live){const d=cap-spent;tone=d>=0?'good':'warn';text=d>=0?`${p}, you finished this month ${cash(d)} under your ${cash(cap)} budget. Well done, that is real progress!`:`${p}, this month ended ${cash(-d)} over your ${cash(cap)} budget. A fresh month is a fresh start. You can do it!`;}
    else if(spent>cap){tone='warn';text=`${p}, you are ${cash(spent-cap)} over your ${cash(cap)} budget with ${left} day${left===1?'':'s'} left. Try a few no-spend days; every day without spending helps.`;}
    else if(spent===0)text=`${p}, you have not used your ${cash(cap)} budget yet. Great control! Save it for something that really matters to you.`;
    else{const daily=left>0?Math.floor((cap-spent)/left):cap-spent;const use=spent/cap;
      if(use>pace+.15){tone='warn';text=`${p}, you have used ${Math.round(use*100)}% of your ${cash(cap)} budget, but only ${Math.round(pace*100)}% of the month is gone. Slow down a little: about ${cash(daily,false)} a day keeps you on track.`;}
      else text=`${p}, nice work! You have ${cash(cap-spent)} left from your ${cash(cap)} budget for ${left} day${left===1?'':'s'}. That is about ${cash(daily,false)} a day. Keep going!`;}
    return {person:p,tone,text:text+shared(i)};
  });
}
function coach(s){if(demo)return '';return `<section class="coach" aria-label="Personal tips">${coachTips(s).map(t=>`<article class="coachcard ${t.tone}${t.person===who?' me':''}"><span class="coachname">${t.tone==='warn'?'⚠️':'💪'} For ${esc(t.person)}</span><p>${esc(t.text)}</p></article>`).join('')}</section>`;}
// ---------- Alerts ----------
const lsGet=(k,d)=>{try{return localStorage.getItem(k)??d;}catch{return d;}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
const alertLevel=()=>Number(lsGet('tandem-alert-level','80'))||80;
const notifyOn=()=>lsGet('tandem-notify','off')==='on';
function alertList(s){
  const lvl=alertLevel()/100,out=[];
  for(const l of data.limits){
    const spent=l.level==='owner'?(s.byOwner[l.category]||0):(s.byCategory[l.category]||0),use=spent/l.cents;
    const name=l.level==='owner'?(l.category==='Shared'?'Shared budget':`${l.category}’s budget`):l.category;
    if(use>=1)out.push({key:l.level+':'+l.category+':over',level:'over',text:`${name} is over: ${cash(spent)} of ${cash(l.cents)} (${cash(spent-l.cents)} over).`});
    else if(use>=lvl)out.push({key:l.level+':'+l.category+':warn',level:'warn',text:`${name} has used ${Math.round(use*100)}%: ${cash(spent)} of ${cash(l.cents)}. ${cash(l.cents-spent)} left.`});
  }
  for(const g of data.goals||[]){
    if(!g.deadline||g.saved_cents>=g.target_cents)continue;
    const days=Math.round((Date.parse(g.deadline)-Date.parse(localDate()))/864e5),need=cash(g.target_cents-g.saved_cents);
    if(days<0)out.push({key:'goal:'+g.id+':late',level:'warn',text:`Goal “${g.name}” passed its date with ${need} still to save.`});
    else if(days<=30)out.push({key:'goal:'+g.id+':soon',level:'warn',text:`Goal “${g.name}” is due in ${days} day${days===1?'':'s'}: ${need} still to save.`});
  }
  return out.sort((a,b)=>(a.level==='over'?0:1)-(b.level==='over'?0:1));
}
function alertsBox(s){if(demo)return '';const a=alertList(s);return a.length?`<section class="alerts" aria-label="Alerts">${a.map(x=>`<div class="alert ${x.level}"><span aria-hidden="true">${x.level==='over'?'🔴':'🟠'}</span> ${esc(x.text)}</div>`).join('')}</section>`:'';}
// One small line on the Overview instead of a big block. "Show details" opens the alerts and tips in place.
let statusOpen=false;
function statusStrip(s){
  if(demo)return '';const a=alertList(s),tips=coachTips(s);if(!a.length&&!tips.length)return '';
  const over=a.filter(x=>x.level==='over').length,near=a.length-over,mine=tips.find(t=>t.person===who);
  const parts=[over?`🔴 ${over} budget${over===1?' is':'s are'} over`:'',near?`🟠 ${near} close to the limit`:'',!a.length?'✅ All budgets on track':'',tips.length?`💬 ${tips.length} tip${tips.length===1?'':'s'}${mine?' for you':''}`:''].filter(Boolean);
  return `<section class="statusstrip${statusOpen?' open':''}"><div class="statusline"><span>${parts.join('<span class="sep">·</span>')}</span><button class="textbtn" data-action="toggleStatus" aria-expanded="${statusOpen}">${statusOpen?'Hide details':'Show details'}</button></div>${statusOpen?`<div class="statusbody">${alertsBox(s)}${coach(s)}</div>`:''}</section>`;}
function notifyAlerts(s){
  if(demo||!notifyOn()||!('Notification' in window)||Notification.permission!=='granted'||!inPeriod(localDate(),month))return;
  let sent={};try{sent=JSON.parse(lsGet('tandem-notified','{}'))||{};}catch{}
  for(const x of alertList(s)){
    const key=month+'|'+x.key;if(sent[key])continue;sent[key]=Date.now();
    const show=()=>{try{new Notification('Tandem',{body:x.text,icon:'/icon-192.png',tag:key});}catch{}};
    if(navigator.serviceWorker)navigator.serviceWorker.getRegistration().then(r=>r?r.showNotification('Tandem',{body:x.text,icon:'/icon-192.png',tag:key}):show()).catch(show);else show();
  }
  lsSet('tandem-notified',JSON.stringify(sent));
}
// ---------- Savings goals ----------
const fullDate=d=>new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00Z'));
function goalCard(g){
  const pct=Math.min(100,Math.round(g.saved_cents/g.target_cents*100)),left=Math.max(0,g.target_cents-g.saved_cents);
  let plan='';
  if(g.deadline&&left){const days=(Date.parse(g.deadline)-Date.parse(localDate()))/864e5;plan=days<0?`The date ${fullDate(g.deadline)} has passed.`:`By ${fullDate(g.deadline)}: save about ${cash(Math.ceil(left/Math.max(1,Math.ceil(days/30.44))),false)} a month.`;}
  return `<article class="goal"><div class="cathead"><h3>${esc(g.name)}</h3><b class="big">${pct}%</b></div><div class="track"><div class="fill" style="--progress:${pct}%"></div></div><div class="small">${cash(g.saved_cents)} saved of ${cash(g.target_cents)}${left?` · ${cash(left)} to go`:' · Goal reached! 🎉'}</div>${plan?`<div class="small">${plan}</div>`:''}<div class="goalactions"><button data-action="goalMoney" data-id="${esc(g.id)}">${icon('plus')}Add money</button><button class="iconbtn" data-action="editGoal" data-id="${esc(g.id)}" title="Edit goal" aria-label="Edit ${esc(g.name)}">${icon('edit')}</button><button class="iconbtn" data-action="removeGoal" data-id="${esc(g.id)}" title="Delete goal" aria-label="Delete ${esc(g.name)}">${icon('trash')}</button></div></article>`;
}
function goalsSection(){const gs=data.goals||[];return `<section class="panel">${panelTitle('Savings goals','Money you put in a goal is not counted as spending.',btn('newGoal','New goal','plus','primary'))}${gs.length?`<div class="goalgrid">${gs.map(goalCard).join('')}</div>`:'<p class="empty">No goals yet. Add one, like “Trip to Iran” or “Emergency fund”.</p>'}</section>`;}
function goalForm(g=null){
  modal(g?'Edit goal':'New savings goal',`<form id="form" class="form">${field('Goal name',`<input name="name" maxlength="60" required value="${esc(g?.name)}" placeholder="Trip to Iran">`)}<div class="pair">${field('Target (CAD)',`<input name="target" type="number" min="1" step=".01" required value="${g?(g.target_cents/100).toFixed(2):''}">`)}${field('Target date (optional)',`<input name="deadline" type="date" min="2000-01-01" max="2199-12-31" value="${esc(g?.deadline||'')}">`)}</div>${errorBox}<button class="primary" type="submit">${g?'Save goal':'Create goal'}</button></form>`);
  bindSave(async(f,v)=>write('goalSave',{id:g?g.id:crypto.randomUUID(),create:!g,name:v.get('name').trim(),target_cents:cents(v.get('target')),deadline:v.get('deadline')||null}),g?'Goal updated.':'Goal created.');
}
function goalMoneyForm(g){
  modal('Add money to “'+g.name+'”',`<form id="form" class="form"><p class="muted">${cash(g.saved_cents)} saved of ${cash(g.target_cents)}</p>${field('Amount (CAD)','<input name="amount" type="number" min=".01" step=".01" inputmode="decimal" required>')}${field('What to do','<select name="dir"><option value="add">Add to the goal</option><option value="take">Take out of the goal</option></select>')}${errorBox}<button class="primary" type="submit">Save</button></form>`);
  bindSave(async(f,v)=>{const c=cents(v.get('amount'));await write('goalAdd',{id:g.id,cents:v.get('dir')==='take'?-c:c});},'Goal updated.');
}
function removeGoalForm(g){
  modal('Delete goal?',`<form id="form" class="form"><p><b>${esc(g.name)}</b> · ${cash(g.saved_cents)} saved of ${cash(g.target_cents)}</p><p class="muted">This only removes the goal. Your transactions do not change.</p>${errorBox}<div class="pair"><button type="button" data-action="close">Cancel</button><button class="primary danger" type="submit">Delete goal</button></div></form>`);
  bindSave(async()=>write('goalRemove',{id:g.id}),'Goal deleted.');
}
// ---------- Recurring bills & income ----------
const ordinal=n=>n+(n%10===1&&n!==11?'st':n%10===2&&n!==12?'nd':n%10===3&&n!==13?'rd':'th');
const nextDue=r=>{const today=localDate();let p=r.last_period?addMonths(r.last_period,1):r.start_period;for(let i=0;i<3;i++,p=addMonths(p,1)){const d=r.day>=25?addMonths(p,-1)+'-'+String(r.day).padStart(2,'0'):p+'-'+String(r.day).padStart(2,'0');if(d>=today||i===2)return d;}};
let suggestions=null;
async function loadSuggestions(){
  if(suggestions)return suggestions;
  const cur=periodOf(localDate()),from=periodRange(addMonths(cur,-4)).from,to=shiftDate(periodRange(addMonths(cur,-1)).end,-1);
  const rows=demo?demoDB().rows.filter(r=>r.date>=from&&r.date<=to):(await api('search',{from,to,kind:'All'})).rows;
  const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),have=new Set((data.recurring||[]).map(r=>norm(r.description)));
  const groups={};for(const r of rows){const k=r.kind+'|'+norm(r.description);(groups[k]??=[]).push(r);}
  const out=[];
  for(const list of Object.values(groups)){
    const periods=new Set(list.map(r=>periodOf(r.date)));if(periods.size<3||have.has(norm(list[0].description)))continue;
    const amounts=list.map(r=>r.cents).sort((a,b)=>a-b),med=amounts[Math.floor(amounts.length/2)];
    if(list.length>periods.size+1||amounts.some(a=>Math.abs(a-med)>med*.15))continue;
    const last=list.sort((a,b)=>b.date.localeCompare(a.date))[0];
    out.push({kind:last.kind,description:last.description,cents:med,category:last.category,subcategory:last.subcategory,owner:last.owner,person:last.person,months:periods.size});
  }
  return suggestions=out.sort((a,b)=>b.cents-a.cents).slice(0,8);
}
function recurringSection(){
  const rs=data.recurring||[];
  const rows=rs.map(r=>`<tr><td><b>${esc(r.description)}</b><small class="block">${r.kind==='income'?'Income · '+esc(r.person):esc(r.category)+' · '+esc(r.subcategory)}</small></td><td>${ordinal(r.day)}</td><td>${r.active?esc(dateLabel(nextDue(r))):'Paused'}</td><td>${r.kind==='income'?`<span class="pill tag${esc(r.person)}">${esc(r.person)}</span>`:`<span class="pill tag${esc(r.owner)}">${esc(r.owner)}</span>`}</td><td class="amount ${r.kind==='income'?'income':''}">${r.kind==='income'?'+':'−'}${cash(r.cents)}</td><td class="rowactions"><button class="iconbtn" data-action="editRecurring" data-id="${esc(r.id)}" title="Edit" aria-label="Edit ${esc(r.description)}">${icon('edit')}</button><button class="iconbtn" data-action="removeRecurring" data-id="${esc(r.id)}" title="Delete" aria-label="Delete ${esc(r.description)}">${icon('trash')}</button></td></tr>`).join('');
  return `<section class="panel">${panelTitle('Recurring bills & income','Added automatically every budget month on their day.',btn('newRecurring','New recurring','plus','primary'))}${rs.length?`<div class="scroll"><table class="table"><thead><tr><th>Item</th><th>Day</th><th>Next</th><th>Budget / person</th><th>Amount</th><th aria-label="Actions"></th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="empty">No recurring items yet.</p>'}<div id="suggestions"></div></section>`;
}
function drawSuggestions(list){
  if(!list.length)return '';
  return `<h3 class="pulseHead">Suggestions from your history</h3><p class="small">These repeat in at least 3 of your last 4 months.</p><div class="suggest">${list.map((x,i)=>`<div class="suggestrow"><span><b>${esc(x.description)}</b> <small>${x.kind==='income'?'income':esc(x.category)} · seen in ${x.months} months</small></span><span class="amount">${cash(x.cents)}</span><button data-action="useSuggestion" data-i="${i}">${icon('plus')}Add</button></div>`).join('')}</div>`;
}
function recurringForm(r=null,preset=null){
  const src=r||preset||{},edit=!!r,cur=periodOf(localDate());
  modal(edit?'Edit recurring item':'New recurring item',`<form id="form" class="form">${field('Type','<select name="kind"><option value="expense">Bill / expense</option><option value="income">Income</option></select>')}${field('Name',`<input name="description" maxlength="120" required value="${esc(src.description)}" placeholder="Rent">`)}<div class="pair">${field('Amount (CAD)',`<input name="amount" type="number" min=".01" step=".01" inputmode="decimal" required value="${src.cents?(src.cents/100).toFixed(2):''}">`)}${field('Day of the month',`<select name="day">${opts(Array.from({length:28},(_,i)=>String(i+1)))}</select>`)}</div>${field('<span id="personLabel">Paid by</span>',select('person',people))}<div id="expenseFields" class="form"><div class="pair">${field('Whose budget?',select('owner',['Shared',...people]))}</div><div class="pair">${field('Category','<select name="category" required></select>')}${field('Subcategory','<select name="subcategory" required></select>')}</div></div>${edit?field('Status','<select name="active"><option value="true">Active</option><option value="false">Paused</option></select>'):field('First one',`<select name="start"><option value="${cur}">This month (${esc(periodLabel(cur))})</option><option value="${addMonths(cur,1)}">Next month (${esc(periodLabel(addMonths(cur,1)))})</option></select>`)}<p class="small">Tip: if this month’s bill is already in your wallet, choose next month.</p>${errorBox}<button class="primary" type="submit">${edit?'Save changes':'Create'}</button></form>`);
  const n=el('form').elements;n.kind.value=src.kind||'expense';n.day.value=String(src.day||1);n.person.value=src.person||who||people[0];
  if(edit)n.active.value=String(r.active!==false);else n.start.value=preset?addMonths(cur,1):cur;
  const subs=v=>{const a=data.catalog.filter(c=>c.category===n.category.value).map(c=>c.subcategory);n.subcategory.innerHTML=opts(a);if(a.includes(v))n.subcategory.value=v;};
  const cats=(v,s)=>{const a=keys().filter(c=>people.every(p=>c!==p+'’s expenses'||p===n.owner.value));n.category.innerHTML=opts(a);if(a.includes(v))n.category.value=v;subs(s);};
  if(src.owner)n.owner.value=src.owner;cats(src.category||'Rent',src.subcategory);
  n.category.onchange=()=>subs();n.owner.onchange=()=>cats(n.owner.value==='Shared'?'Rent':n.owner.value+'’s expenses');
  const kind=()=>{const e=n.kind.value==='expense';el('expenseFields').hidden=!e;el('expenseFields').querySelectorAll('select').forEach(x=>x.disabled=!e);el('personLabel').textContent=e?'Paid by':'Earned by';};n.kind.onchange=kind;kind();
  bindSave(async(f,v)=>{const e=v.get('kind')==='expense';await write('recurringSave',{id:edit?r.id:crypto.randomUUID(),create:!edit,kind:v.get('kind'),description:v.get('description').trim(),cents:cents(v.get('amount')),day:Number(v.get('day')),person:v.get('person'),owner:e?v.get('owner'):null,category:e?v.get('category'):null,subcategory:e?v.get('subcategory'):null,start_period:edit?r.start_period:v.get('start'),active:edit?v.get('active')==='true':true});suggestions=null;},edit?'Recurring item updated.':'Recurring item created.');
}
function removeRecurringForm(r){
  modal('Delete recurring item?',`<form id="form" class="form"><p><b>${esc(r.description)}</b> · ${cash(r.cents)} on the ${ordinal(r.day)}</p><p class="muted">Future months will not get this item. Transactions already added stay in your wallet.</p>${errorBox}<div class="pair"><button type="button" data-action="close">Cancel</button><button class="primary danger" type="submit">Delete</button></div></form>`);
  bindSave(async()=>{await write('recurringRemove',{id:r.id});suggestions=null;},'Recurring item deleted.');
}
// ---------- Reports & export ----------
let report={from:'',to:'',kind:'All',category:'All',owner:'All',person:'All',text:''},reportRows=[],reportDone=false;
const knownRows=()=>{const m=new Map();for(const r of [...reportRows,...(data.flagged||[]),...data.rows])m.set(r.id,r);return [...m.values()];};
function setRange(k){
  const today=localDate(),cur=periodOf(today);
  if(k==='month'){const r=periodRange(month);report.from=r.from;report.to=shiftDate(r.end,-1);}
  if(k==='3m'){report.from=periodRange(addMonths(cur,-2)).from;report.to=today;}
  if(k==='year'){report.from=today.slice(0,4)+'-01-01';report.to=today;}
  if(k==='12m'){report.from=periodRange(addMonths(cur,-11)).from;report.to=today;}
  if(k==='all'){report.from='2000-01-01';report.to=today;}
}
function reportForm(){
  if(!report.from)setRange('month');
  const r=report,ranges={month:'This month','3m':'Last 3 months',year:'This year','12m':'Last 12 months',all:'Everything'};
  return `<section class="panel"><form id="reportForm" class="form"><div class="toolrow chips">${Object.entries(ranges).map(([k,l])=>`<button type="button" class="chip" data-action="range" data-range="${k}">${l}</button>`).join('')}</div><div class="rgrid">${field('From',`<input type="date" name="from" required min="1900-01-01" max="2199-12-31" value="${esc(r.from)}">`)}${field('To',`<input type="date" name="to" required min="1900-01-01" max="2199-12-31" value="${esc(r.to)}">`)}${field('Type',`<select name="kind">${opts(['All','Expense','Income'])}</select>`)}${field('Category',`<select name="category">${opts(['All',...keys()])}</select>`)}${field('Budget',`<select name="owner">${opts(['All','Shared',...people])}</select>`)}${field('Paid / earned by',`<select name="person">${opts(['All',...people])}</select>`)}${field('Name contains',`<input name="text" maxlength="60" value="${esc(r.text)}" placeholder="e.g. Costco">`)}</div><div><button class="primary" type="submit">Run report</button></div></form></section>`;
}
async function runReport(){
  if(!reportDone&&el('reportview'))el('reportview').innerHTML='<p class="empty">Loading…</p>';
  try{
    const r=report;let rows;
    if(demo)rows=demoDB().rows.filter(x=>x.date>=r.from&&x.date<=r.to&&(r.kind==='All'||x.kind===r.kind.toLowerCase())&&(r.category==='All'||x.category===r.category)&&(r.owner==='All'||x.owner===r.owner)&&(r.person==='All'||x.person===r.person)&&(!r.text||x.description.toLowerCase().includes(r.text.toLowerCase())));
    else rows=(await api('search',{from:r.from,to:r.to,kind:r.kind.toLowerCase(),category:r.category,owner:r.owner,person:r.person,text:r.text})).rows;
    reportRows=rows.filter(x=>x.kind!=='transfer').sort((a,b)=>b.date.localeCompare(a.date)||a.description.localeCompare(b.description));reportDone=true;
    if(page==='Reports'&&el('reportview'))el('reportview').innerHTML=drawReport();
  }catch(x){if(el('reportview'))el('reportview').innerHTML=`<p class="empty">${esc(x.message)}</p>`;}
}
function drawReport(){
  const rows=reportRows;if(!rows.length)return '<p class="empty">No transactions match this report.</p>';
  const exp=rows.filter(r=>r.kind==='expense'),inc=rows.filter(r=>r.kind==='income'),sum=a=>a.reduce((t,r)=>t+r.cents,0);
  const spent=sum(exp),income=sum(inc),net=income-spent,days=Math.round((Date.parse(report.to)-Date.parse(report.from))/864e5)+1;
  const group=(list,key)=>{const m={};for(const r of list){const k=key(r);const g=m[k]??={total:0,n:0,inc:0,exp:0};g.total+=r.cents;g.n++;r.kind==='income'?g.inc+=r.cents:g.exp+=r.cents;}return Object.entries(m);};
  const tile=(l,v,n='')=>`<article class="stat"><span>${l}</span><b>${v}</b>${n?`<small>${n}</small>`:''}</article>`;
  const tiles=`<div class="stats">${tile('Spending',cash(spent),`${exp.length} expense${exp.length===1?'':'s'}`)}${tile('Income',cash(income),`${inc.length} item${inc.length===1?'':'s'}`)}${tile(net>=0?'Net saved':'Net',`${net<0?'−':''}${cash(Math.abs(net))}`)}${tile('Per day',cash(Math.round(spent/days)),`spending over ${days} day${days===1?'':'s'}`)}</div>`;
  const cat=group(exp,r=>r.category).sort((a,b)=>b[1].total-a[1].total);
  const sub=group(exp,r=>r.category+' · '+r.subcategory).sort((a,b)=>b[1].total-a[1].total).slice(0,10);
  const own=group(exp,r=>r.owner).sort((a,b)=>b[1].total-a[1].total);
  const per=group(rows,r=>periodOf(r.date)).sort((a,b)=>b[0].localeCompare(a[0]));
  const shareRow=([k,g])=>`<tr><td>${esc(k)}</td><td>${cash(g.total)}</td><td>${spent?Math.round(g.total/spent*100):0}%</td><td>${g.n}</td><td>${cash(Math.round(g.total/g.n))}</td></tr>`;
  const t=(title,head,body)=>`<div><h3 class="chartTitle">${title}</h3><div class="scroll"><table class="table"><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div></div>`;
  const shown=rows.slice(0,300);
  return `${tiles}<section class="panel"><div class="panelhead"><h2>Report details</h2><div class="actions">${btn('csv','Download CSV','receipt')}</div></div><div class="rtables">${cat.length?t('By category',['Category','Total','Share','Items','Average'],cat.map(shareRow).join('')):''}${own.length?t('By budget',['Budget','Total','Share','Items','Average'],own.map(shareRow).join('')):''}${sub.length?t('Top subcategories',['Subcategory','Total','Share','Items','Average'],sub.map(shareRow).join('')):''}${t('By budget month',['Month','Income','Spending','Net'],per.map(([p,g])=>`<tr><td>${esc(periodLabel(p))}</td><td>${cash(g.inc)}</td><td>${cash(g.exp)}</td><td class="${g.inc-g.exp<0?'up':'down'}">${g.inc-g.exp<0?'−':''}${cash(Math.abs(g.inc-g.exp))}</td></tr>`).join(''))}</div></section><section class="panel">${panelTitle(`Transactions (${rows.length})`,rows.length>shown.length?`Showing the newest ${shown.length}. Download the CSV for all of them.`:'')}${table(shown)}</section>`;
}
function downloadCSV(rows,name){
  const q=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const head=['Date','Budget month','Type','Description','Amount (CAD)','Budget','Category','Subcategory','Paid / earned by','Need / want','Flag','Note'];
  const lines=[head,...rows.map(r=>[r.date,periodLabel(periodOf(r.date)),r.kind,r.description,(r.cents/100).toFixed(2),r.owner||'',r.category||'',r.subcategory||'',r.person,r.need||'',FLAGS[r.flag]||'',r.note||''])].map(r=>r.map(q).join(','));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
// ---------- Install ----------
let installEvt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;if(page==='Settings'&&ready)render();});
function members(s){return `<section class="panel gap">${panelTitle('Income by earner','Both partners’ earnings go into the same household total.')}<div class="pair">${people.map(p=>`<div class="memberCard"><h3>${p}</h3><div class="line"><span>Income</span><b>${cash(s.members[p].income)}</b></div></div>`).join('')}</div></section>`;}
const byFilter=r=>filter==='All'?true:filter==='Needs'?r.need==='need':filter==='Wants'?r.need==='want':filter==='Flagged'?Boolean(r.flag):r.kind===filter.toLowerCase();
function drawEntries(){el('entries').innerHTML=table(data.rows.filter(r=>byFilter(r)&&[r.description,r.category,r.subcategory,r.person,r.owner,r.note].filter(Boolean).join(' ').toLowerCase().includes(search.toLowerCase())));}
function navigate(p){if(!navs.includes(p))return;page=p;history.replaceState(null,'','#'+p.toLowerCase());render();window.scrollTo(0,0);}
function modal(title,html){
  el('modal').innerHTML=`<div class="panelhead"><h2>${esc(title)}</h2><button class="close" aria-label="Close" data-action="close">${icon('close')}</button></div>${html}`;
  if(!el('dialog').open)el('dialog').showModal();
}
const field=(caption,html)=>`<label>${caption}${html}</label>`;
const select=(name,choices)=>`<select name="${name}" required>${opts(choices)}</select>`;
const errorBox='<div class="error" id="formError" role="alert"></div>';
function bindSave(cb,message='Saved to your wallet.'){
  const f=el('form');f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;el('formError').textContent='';
    try{await cb(f,new FormData(f));tips=null;el('dialog').close();await refresh();toast(typeof message==='function'?message():message);}
    catch(x){if(el('dialog').open&&el('formError'))el('formError').textContent=x.message;else toast(x.message);}finally{button.disabled=false;}};
}
function entryForm(draft=null,image=null,note='',receiptId=null,payer=who,existing=null){
  const edit=existing!==null,review=!edit&&draft!==null,id=edit?existing.id:receiptId||crypto.randomUUID();
  let confirmed=false;
  if(edit){draft={...existing,amount:(existing.cents/100).toFixed(2)};payer=existing.person;}
  const today=localDate(),date=edit?existing.date:review?(draft.date||''):(inPeriod(today,month)?today:periodRange(month).from);
  modal(review?'Review receipt':edit?'Edit transaction':'Add transaction',`<form id="form" class="form">${image?.startsWith('data:image')?`<img class="receiptPreview" alt="Receipt under review" src="${image}">`:''}${review?`<div class="receiptNote">${esc(note||'Check the receipt details before recording this expense.')}</div>`:field('Transaction type','<select name="kind"><option value="expense">Expense</option><option value="income">Income</option></select>')}${field('Merchant or description',`<input name="description" maxlength="120" required value="${esc(draft?.description)}">`)}<div class="pair">${field('Amount (CAD)',`<input type="number" name="amount" min=".01" step=".01" max="99999999.99" inputmode="decimal" required value="${esc(draft?.amount)}">`)}${field('Date',`<input name="date" type="date" min="1900-01-01" max="2199-12-31" value="${esc(date)}" required>`)}</div>${field('<span id="personLabel">Recorded payer</span>',select('person',people))}<div class="form" id="expenseFields"><div class="pair">${field('Whose budget?',select('owner',['Shared',...people]))}</div><div class="pair">${field('Category','<select name="category" required></select>')}${field('Subcategory','<select name="subcategory" required></select>')}</div>${field('Need or want?','<select name="need"><option value="">Not set</option><option value="need">Need</option><option value="want">Want</option></select>')}</div><div class="pair">${field('Flag',`<select name="flag"><option value="">No flag</option>${Object.entries(FLAGS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>`)}</div>${field('Note','<textarea name="note" maxlength="500" rows="2" placeholder="For example: return by Dec 15, or ask work to pay back"></textarea>')}${errorBox}<button class="primary" type="submit">${review?'Confirm & record expense':edit?'Save changes':'Save transaction'}</button></form>`);
  const f=el('form'),n=f.elements;n.person.value=payer||people[0];
  function subs(value){const a=data.catalog.filter(r=>r.category===n.category.value).map(r=>r.subcategory);n.subcategory.innerHTML=opts(a);if(a.includes(value))n.subcategory.value=value;}
  function cats(value,sub){const a=keys().filter(c=>people.every(p=>c!==p+'’s expenses'||p===n.owner.value));n.category.innerHTML=(!value&&review?'<option value="">Choose category</option>':'')+opts(a);if(a.includes(value))n.category.value=value;subs(sub);}
  if(draft && people.includes(draft.owner))n.owner.value=draft.owner;
  if(draft?.category){const p=people.find(p=>draft.category===p+'’s expenses');if(p)n.owner.value=p;}
  cats(draft?.category||(!review?'Groceries':''),draft?.subcategory);n.category.onchange=()=>subs();n.owner.onchange=()=>cats(n.owner.value==='Shared'?'Groceries':n.owner.value+'’s expenses');
  if(n.kind)n.kind.onchange=()=>{const expense=n.kind.value==='expense';el('expenseFields').hidden=!expense;el('expenseFields').querySelectorAll('select').forEach(x=>x.disabled=!expense);el('personLabel').textContent=expense?'Recorded payer':n.kind.value==='income'?'Income received by':'Contributed by';};
  if(edit&&n.kind){n.kind.value=existing.kind;n.kind.onchange();}
  if(draft){n.need.value=draft.need||'';n.flag.value=draft.flag||'';n.note.value=draft.note&&edit?draft.note:'';}
  bindSave(async(f,v)=>{const kind=v.get('kind')||'expense',expense=kind==='expense';const b={id,kind,date:v.get('date'),person:v.get('person'),description:v.get('description').trim(),cents:cents(v.get('amount')),category:expense?v.get('category'):null,subcategory:expense?v.get('subcategory'):null,owner:expense?v.get('owner'):null,need:expense?v.get('need')||null:null,flag:v.get('flag')||null,note:v.get('note').trim()||null,...(edit&&existing.receipt&&expense?{receipt:existing.receipt}:{})};if(!b.description)throw Error('Enter a description.');if(!edit&&!confirmed){const d=await duplicates([b]);if(d.length){confirmed=true;throw Error(dupMessage(d));}}await write(edit?'update':'entry',b);month=periodOf(b.date);},edit?'Transaction updated.':'Saved to your wallet.');
}
async function idFor(base,key){
  const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(base+':'+key)));
  const x=Array.from(h.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
  return [x.slice(0,8),x.slice(8,12),'4'+x.slice(13,16),'8'+x.slice(17,20),x.slice(20)].join('-');
}
function receiptForm(draft,image,receiptId,payer,existing=null){
  modal(existing?'Edit receipt':draft.statement?'Review statement':'Review receipt',`<form id="form" class="form" novalidate>${image?.startsWith('data:image')?`<img class="receiptPreview" alt="Receipt under review" src="${image}">`:''}<div class="receiptNote">${esc(draft.note||'Check each item, then save.')}</div><div class="pair">${draft.statement?'':field('Date',`<input name="date" type="date" min="1900-01-01" max="2199-12-31" required value="${esc(draft.date)}">`)}${field('Recorded payer',select('person',people))}</div>${draft.statement?'':'<div id="dateWarn" class="datewarn" hidden></div>'}<div id="items" class="items"></div><button type="button" id="addItem">${icon('plus')}Add item</button><div class="itemtotal" id="itemTotal"></div>${errorBox}<button class="primary" type="submit" id="saveItems">Save expenses</button></form>`);
  const f=el('form'),box=el('items');f.elements.person.value=payer||people[0];
  let confirmed=false,savedNote='',savedCount=0;
  const total=()=>{const rows=[...box.children];const sum=rows.reduce((s,r)=>{const v=Number(r.querySelector('[name=amount]').value);return s+(v>0?Math.round(v*100):0);},0);el('itemTotal').textContent=`${rows.length} item${rows.length===1?'':'s'} · total ${cash(sum)}`+(draft.fx?` (receipt: ${draft.fx.currency} ${(draft.fx.original/100).toFixed(2)})`:'');el('saveItems').textContent=rows.length>1?`Save ${rows.length} expenses`:'Save expense';};
  function addRow(it={},key=crypto.randomUUID()){
    const d=document.createElement('div');d.className='itemrow';d.dataset.key=key;
    d.innerHTML=`<div class="itemhead"><input name="description" maxlength="120" required aria-label="Item description" value="${esc(it.description)}"><button type="button" class="iconbtn" data-remove aria-label="Remove item" title="Remove item">${icon('trash')}</button></div><div class="itemgrid">${draft.statement?field('Date',`<input name="date" type="date" min="1900-01-01" max="2199-12-31" required value="${esc(it.date||draft.date||'')}">`):''}${field('Amount (CAD)',`<input name="amount" type="number" min=".01" step=".01" max="99999999.99" inputmode="decimal" required value="${it.cents?(it.cents/100).toFixed(2):''}">`)}${field(it.owner?'Whose budget?':'<span class="over">Check budget</span>',select('owner',['Shared',...people]))}${field('Category','<select name="category" required></select>')}${field('Subcategory','<select name="subcategory" required></select>')}${field('Need or want?','<select name="need"><option value="">Not set</option><option value="need">Need</option><option value="want">Want</option></select>')}${field('Flag',`<select name="flag"><option value="">No flag</option>${Object.entries(FLAGS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>`)}</div><input name="note" class="itemnote" maxlength="500" aria-label="Note for this item" placeholder="Note (optional)" value="${esc(it.userNote||'')}">${it.note?`<div class="small">${esc(it.note)}</div>`:''}`;
    box.append(d);
    const q=n=>d.querySelector(`[name=${n}]`);
    const subs=v=>{const a=data.catalog.filter(r=>r.category===q('category').value).map(r=>r.subcategory);q('subcategory').innerHTML=opts(a);if(a.includes(v))q('subcategory').value=v;};
    const cats=(v,s)=>{const a=keys().filter(c=>people.every(p=>c!==p+'’s expenses'||p===q('owner').value));q('category').innerHTML=(a.includes(v)?'':'<option value="">Choose category</option>')+opts(a);if(a.includes(v))q('category').value=v;subs(s);};
    q('owner').value=it.owner||'Shared';cats(it.category,it.subcategory);q('need').value=it.need||'';q('flag').value=it.flag||'';
    q('category').onchange=()=>subs();
    q('owner').onchange=()=>cats(q('owner').value==='Shared'?'Groceries':q('owner').value+'’s expenses');
    q('amount').oninput=total;
    d.querySelector('[data-remove]').onclick=()=>{d.remove();total();};
  }
  (draft.items||[]).forEach((it,i)=>addRow(it,it.id||String(i)));
  // Items are saved in the budget month of the receipt date. Warn when that is not this month or last month.
  const checkDate=()=>{const w=el('dateWarn');if(!w)return;const v=f.elements.date.value,today=localDate();
    const far=v&&(v>today||(new Date(today)-new Date(v))/864e5>45);w.hidden=!far;
    if(far)w.innerHTML=`<b>Check the date.</b> ${v>today?'This date is in the future.':`This receipt is from ${dateLabel(v)}, ${v.slice(0,4)}.`} The items will go to the <b>${esc(periodLabel(periodOf(v)))}</b> budget month, not this month. <button type="button" id="useToday">Use today’s date</button>`;
    const u=el('useToday');if(u)u.onclick=()=>{f.elements.date.value=today;checkDate();};};
  if(!draft.statement){f.elements.date.oninput=checkDate;checkDate();}
  el('addItem').onclick=()=>{addRow({owner:'Shared',category:'Groceries',date:draft.date});total();};
  total();
  bindSave(async(f,v)=>{
    const rows=[...box.children];if(!rows.length)throw Error('Add at least one item.');
    const person=v.get('person');
    const list=[];
    rows.forEach(r=>r.classList.remove('bad'));
    // Explain exactly which item needs attention instead of letting the browser block Save silently.
    const bad=(r,msg)=>{r.classList.add('bad');r.scrollIntoView({block:'center',behavior:'smooth'});throw Error(msg);};
    if(!draft.statement&&!v.get('date'))throw Error('Enter the receipt date at the top.');
    for(const [i,r] of rows.entries()){
      const q=n=>r.querySelector(`[name=${n}]`),description=q('description').value.trim(),label=`Item ${i+1}${description?` (${description.replace(/^.*? · /,'')})`:''}`;
      if(!description)bad(r,`${label}: enter a name.`);
      let amount;try{amount=cents(q('amount').value);}catch{bad(r,`${label}: enter the amount in CAD.`);}
      if(!q('category').value||!q('subcategory').value)bad(r,`${label}: choose a category.`);
      const date=draft.statement?q('date').value:v.get('date');
      if(!date)bad(r,`${label}: enter the date.`);
      list.push({id:/^\d+$/.test(r.dataset.key)?await idFor(receiptId,r.dataset.key):r.dataset.key,kind:'expense',date,person,description,cents:amount,owner:q('owner').value,category:q('category').value,subcategory:q('subcategory').value,need:q('need').value||null,flag:q('flag').value||null,note:q('note').value.trim()||null,...(draft.statement?{}:{receipt:receiptId})});
    }
    if(!confirmed){const d=await duplicates(list);if(d.length){confirmed=true;throw Error(dupMessage(d));}}
    const known=new Set((existing||[]).map(r=>r.id));
    for(const b of list)await write(known.has(b.id)?'update':'entry',b);
    for(const id of known)if(!list.some(b=>b.id===id))await write('remove',{id});
    savedCount=list.length;
    month=periodOf(list.map(b=>b.date).sort().pop());
    if(month!==periodOf(localDate()))savedNote=` It is in the ${periodLabel(month)} budget month.`;
  },()=>(existing?'Receipt updated.':draft.statement?`${savedCount} transaction${savedCount===1?'':'s'} saved.`:'Receipt saved to your wallet.')+savedNote);
}
function removeReceiptForm(rows){
  const total=rows.reduce((s,r)=>s+r.cents,0);
  modal('Delete receipt?',`<form id="form" class="form"><p><b>${esc(storeOf(rows))}</b> · ${dateLabel(rows[0].date)} · ${rows.length} items · ${cash(total)}</p><p class="muted">This removes the receipt and all its items for both of you. You can’t undo this.</p>${errorBox}<div class="pair"><button type="button" data-action="close">Cancel</button><button class="primary danger" type="submit">Delete receipt</button></div></form>`);
  bindSave(async()=>write('remove',{receipt:rows[0].receipt}),'Receipt deleted.');
}
function removeForm(r){
  modal('Delete transaction?',`<form id="form" class="form"><p><b>${esc(r.description)}</b> · ${dateLabel(r.date)} · ${cash(r.cents)}</p><p class="muted">This removes it from the wallet for both of you. You can’t undo this.</p>${errorBox}<div class="pair"><button type="button" data-action="close">Cancel</button><button class="primary danger" type="submit">Delete</button></div></form>`);
  bindSave(async()=>write('remove',{id:r.id}),'Transaction deleted.');
}
function limitForm(){
  modal('Set a monthly limit',`<form id="form" class="form">${field('Apply to',`<select name="scope"><option value="default">Every month (default)</option><option value="month">Only ${esc(monthName())}</option></select>`)}${field('Limit type','<select name="level"><option value="owner">Shared or personal budget</option><option value="category">Expense category</option></select>')}${field('Budget','<select name="category" required></select>')}${field('Monthly limit (CAD)','<input name="amount" type="number" min=".01" step=".01" max="99999999.99" required>')}${errorBox}<button class="primary" type="submit">Save limit</button></form>`);
  const n=el('form').elements;
  const prior=()=>{const x=data.limits.find(l=>l.level===n.level.value&&l.category===n.category.value);n.amount.value=x?(x.cents/100).toFixed(2):'';};
  n.scope.onchange=prior;
  const targets=()=>{n.category.innerHTML=opts(n.level.value==='owner'?['Shared',...people]:keys());prior();};
  targets();n.level.onchange=targets;n.category.onchange=prior;
  bindSave(async(f,v)=>write('limit',{month,scope:v.get('scope'),category:v.get('category'),level:v.get('level'),cents:cents(v.get('amount'))}),'Budget limit saved.');
}
function categoryForm(){
  modal('Add category or subcategory',`<form id="form" class="form">${field('Category','<input name="category" list="existing" maxlength="64" required placeholder="Choose or type a category">')}<datalist id="existing">${opts(keys())}</datalist>${field('Subcategory','<input name="subcategory" maxlength="64" required>')}${errorBox}<button class="primary" type="submit">Save category</button></form>`);
  bindSave(async(f,v)=>{const category=v.get('category').trim(),subcategory=v.get('subcategory').trim();if(!category||!subcategory)throw Error('Enter both names.');await write('category',{category,subcategory});});
}
async function readPhoto(file){
  if(file&&(file.type==='application/pdf'||/\.pdf$/i.test(file.name))){
    if(file.size>3200000)throw Error('This PDF is larger than 3 MB. Download the statement again, or take screenshots instead.');
    const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>no(Error('This PDF could not be opened.'));r.readAsDataURL(file);});
    return 'data:application/pdf;base64,'+url.slice(url.indexOf(',')+1);
  }
  if(!file||file.size>25*1024*1024)throw Error('Choose a photo smaller than 25 MB.');
  const url=URL.createObjectURL(file),img=new Image();img.src=url;
  try{await img.decode();const scale=Math.min(1,2000/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);const photo=c.toDataURL('image/jpeg',.78);if(photo.length>3500000)throw Error('Photo is too large. Crop the receipt and try again.');return photo;}
  catch(x){throw Error(x.message.includes('too large')?x.message:'This photo could not be opened. Choose a JPEG, PNG or WebP image.');}finally{URL.revokeObjectURL(url);}
}
function scanForm(){
  const ai=!demo&&cfg.ai;
  modal('Scan a receipt',`<form id="scanForm" class="form"><p class="muted">${ai?'Each item becomes its own expense with a budget and category. Clear receipts save automatically; otherwise you review the items first.':'Choose a receipt photo and review it alongside your entry. Automatic reading requires a connected AI provider.'} Tandem stores the expense details only.</p>${field('Recorded payer',select('payer',people))}${field('Receipt photo, statement screenshot or statement PDF','<input name="photo" type="file" accept="image/*,application/pdf,.pdf" required>')}${ai?field('Note for the AI (optional)','<textarea name="hint" rows="2" maxlength="500" placeholder="Example: The shirt is for Mahnaz. Everything else is Shared."></textarea>')+`<p class="small">${data.rules?'Your saved rules are used too. ':''}Change the rules on the Settings page.</p>`:''}${errorBox}<button type="submit" class="primary">${icon('scan')}${ai?'Scan & save clear receipts':'Open for manual review'}</button></form>`);
  const f=el('scanForm');f.elements.payer.value=who||people[0];
  f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;b.textContent='Opening file…';let img;
    try{img=await readPhoto(f.elements.photo.files[0]);if(f!==el('scanForm')||!el('dialog').open)return;const payer=f.elements.payer.value;
      const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(img)));
      const hex=Array.from(bytes.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');
      const receiptId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
      let draft={},note='Enter the details from the photo before confirming.';
      if(ai){b.textContent=img.startsWith('data:application/pdf')?'Reading statement… (up to 2 minutes)':'Reading receipt…';try{draft=await api('receipt',{image:img,hint:f.elements.hint.value});note=draft.note||'Check the suggested fields and choose whose budget to use.';}catch(x){note=x.message+' You can enter the details below.';}}
      if(f!==el('scanForm')||!el('dialog').open)return;
      let dupNote='';
      // Never save an old or future receipt without review: it would land in another budget month.
      if(draft.autoSave&&draft.date&&(draft.date>localDate()||(new Date(localDate())-new Date(draft.date))/864e5>45))draft.autoSave=false;
      if(draft.autoSave){
        const list=[];for(const [i,it] of draft.items.entries())list.push({id:await idFor(receiptId,String(i)),kind:'expense',person:payer,owner:it.owner,date:draft.date,description:it.description,category:it.category,subcategory:it.subcategory,need:it.need||null,cents:it.cents,receipt:receiptId});
        const dup=await duplicates(list);
        if(dup.length)dupNote='Possible duplicate: '+dup.join('; ')+'. Check before saving. ';
        else{for(const b of list)await write('entry',b);
        const sum=draft.items.reduce((s,it)=>s+it.cents,0),n=draft.items.length;
        month=periodOf(draft.date);tips=null;el('dialog').close();await refresh();toast(`${n} expense${n===1?'':'s'} recorded from ${draft.merchant||'the receipt'} · ${cash(sum)}`);return;}
      }
      if(draft.items?.length){if(dupNote)draft.note=dupNote+(draft.note||'');receiptForm(draft,img,receiptId,payer);return;}
      entryForm({},img,note,receiptId,payer);
    }catch(x){if(el('formError'))el('formError').textContent=x.message;b.disabled=false;b.textContent='Try another photo';}};
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&moreOpen){moreOpen=false;render();}});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(moreOpen&&b?.dataset.action!=='toggleMore'){moreOpen=false;if(!b?.dataset.page)render();}
  if(!b)return;
  if(b.dataset.page){navigate(b.dataset.page);return;}
  try{switch(b.dataset.action){
    case 'close':el('dialog').close();break;
    case 'add':entryForm();break;
    case 'edit':{const r=knownRows().find(x=>x.id===b.dataset.id);if(r)entryForm(null,null,'',null,who,r);break;}
    case 'remove':{const r=knownRows().find(x=>x.id===b.dataset.id);if(r)removeForm(r);break;}
    case 'toggle':{const id=b.dataset.receipt;openReceipts.has(id)?openReceipts.delete(id):openReceipts.add(id);if(page==='Transactions')drawEntries();else render();break;}
    case 'editReceipt':{const rows=knownRows().filter(x=>x.receipt===b.dataset.receipt);if(rows.length)receiptForm({date:rows[0].date,note:'Change any item, add or remove items, then save.',items:rows.map(r=>({id:r.id,description:r.description,cents:r.cents,owner:r.owner,category:r.category,subcategory:r.subcategory,need:r.need,flag:r.flag,userNote:r.note}))},null,b.dataset.receipt,rows[0].person,rows);break;}
    case 'removeReceipt':{const rows=knownRows().filter(x=>x.receipt===b.dataset.receipt);if(rows.length)removeReceiptForm(rows);break;}
    case 'scan':scanForm();break;
    case 'limit':limitForm();break;
    case 'category':categoryForm();break;
    case 'transactions':navigate('Transactions');break;
    case 'newGoal':goalForm();break;
    case 'editGoal':{const g=(data.goals||[]).find(x=>x.id===b.dataset.id);if(g)goalForm(g);break;}
    case 'goalMoney':{const g=(data.goals||[]).find(x=>x.id===b.dataset.id);if(g)goalMoneyForm(g);break;}
    case 'removeGoal':{const g=(data.goals||[]).find(x=>x.id===b.dataset.id);if(g)removeGoalForm(g);break;}
    case 'newRecurring':recurringForm();break;
    case 'editRecurring':{const r=(data.recurring||[]).find(x=>x.id===b.dataset.id);if(r)recurringForm(r);break;}
    case 'removeRecurring':{const r=(data.recurring||[]).find(x=>x.id===b.dataset.id);if(r)removeRecurringForm(r);break;}
    case 'useSuggestion':{const x=suggestions?.[Number(b.dataset.i)];if(x)recurringForm(null,x);break;}
    case 'range':setRange(b.dataset.range);reportDone=false;render();await runReport();break;
    case 'csv':downloadCSV(reportRows,`tandem-report-${report.from}-to-${report.to}.csv`);break;
    case 'backup':{const rows=demo?demoDB().rows:(await api('search',{from:'1900-01-01',to:'2199-12-31',kind:'All'})).rows;downloadCSV(rows.sort((a,b)=>a.date.localeCompare(b.date)),`tandem-backup-${localDate()}.csv`);toast(`Downloaded ${rows.length} transactions.`);break;}
    case 'install':if(installEvt){installEvt.prompt();installEvt=null;render();}break;
    case 'gotoMonth':month=b.dataset.month;tips=null;await refresh();window.scrollTo(0,0);break;
    case 'catTx':search=b.dataset.cat;filter='Expense';navigate('Transactions');break;
    case 'budgets':navigate('Budgets');break;
    case 'saveRules':{const text=el('rulesText').value.trim();const out=await api('rules',{rules:text});data.rules=out.rules;toast('Receipt rules saved.');break;}
    case 'logout':await api('logout');ready=false;who='';tips=null;data={rows:[],catalog:[],limits:[]};login();break;
    case 'insights':navigate('Insights');break;
    case 'toggleMore':moreOpen=!moreOpen;render();break;
    case 'toggleStatus':statusOpen=!statusOpen;render();break;
    case 'flagDone':{const r=knownRows().find(x=>x.id===b.dataset.id);if(!r)break;await write('update',{...r,flag:null});await refresh();toast(`Done: ${r.description}`);break;}
    case 'markWant':{const r=knownRows().find(x=>x.id===b.dataset.id);if(!r)break;await write('update',{...r,need:'want'});await refresh();toast('Marked as want.');break;}
    case 'flagReturn':{const r=knownRows().find(x=>x.id===b.dataset.id);if(!r)break;await write('update',{...r,flag:'return'});await refresh();toast('Flagged to return. You’ll see it under Needs attention.');break;}
    case 'applyLabels':{const list=(needReview?.labels||[]).map(l=>({l,r:data.rows.find(x=>x.id===l.id)})).filter(x=>x.r&&!x.r.need);b.disabled=true;for(const {l,r} of list)await write('update',{...r,need:l.need});await refresh();toast(`${list.length} label${list.length===1?'':'s'} saved.`);break;}
    case 'checkNeeds':await runNeeds();break;
    // "Check with AI" on the Needs vs wants card: open Insights, scroll to the AI check and start it.
    case 'checkNeedsGo':{if(page!=='Insights')navigate('Insights');const go=()=>el('needReview')?.scrollIntoView({behavior:'smooth',block:'start'});go();if(!busyNeeds)await runNeeds();go();break;}
    case 'advise':{const forMonth=month;busyAI=true;render();try{const result=await api('insights',{month});if(month===forMonth)tips=result.tips;}finally{busyAI=false;render();}break;}
  }}catch(x){toast(x.message);}
});
el('dialog').addEventListener('close',()=>{if(!el('dialog').open)el('modal').replaceChildren();});
window.addEventListener('focus',()=>{if(ready&&!el('dialog').open)refresh().catch(x=>toast(x.message));});
window.addEventListener('storage',e=>{if(demo&&e.key===demoKey&&!el('dialog').open)refresh().catch(x=>toast(x.message));});
function passwordForm(token=null){
  el('nav').innerHTML='';
  el('app').innerHTML=`<section class="login"><div class="panel"><h2>${token?'Choose a new password':'Reset your password'}</h2><form id="passwordForm" class="form gap">${token?'<label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required></label><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" required></label>':'<label>Email<input name="email" type="email" autocomplete="username" required></label>'}<button class="primary" type="submit">${token?'Save new password':'Send reset email'}</button><button type="button" id="backToLogin" class="textbtn">Back to sign in</button><div id="passwordError" class="error" role="alert"></div></form></div></section>`;
  el('backToLogin').onclick=()=>login();
  el('passwordForm').onsubmit=async e=>{
    e.preventDefault();const f=e.target,b=f.querySelector('[type=submit]');b.disabled=true;
    try{
      if(token&&f.elements.password.value!==f.elements.confirm.value)throw Error('The passwords do not match.');
      const result=await api(token?'reset':'recover',token?{token,password:f.elements.password.value}:{email:f.elements.email.value});
      login(result.message);
    }catch(x){if(el('passwordError'))el('passwordError').textContent=x.message;}
    finally{b.disabled=false;}
  };
}
async function start(){try{const params=new URLSearchParams(location.hash.slice(1));
const recovery=params.get('type')==='recovery'?params.get('access_token'):null;
const authError=params.get('error_description');
if(params.has('access_token')||authError)history.replaceState(null,'',location.pathname);
cfg=await api('config');
if(recovery){passwordForm(recovery);return;}
if(authError){login('This email link has expired or was already used. Select Forgot password to request a fresh link.');return;}demo=!cfg.configured&&cfg.demoAllowed;if(!cfg.configured&&!demo){login();return;}await refresh(true);}catch(x){login(x.status===401?'':x.message);}}
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('/sw.js').catch(()=>{});
start();

