import test from 'node:test';
import assert from 'node:assert/strict';
import { cents, validDate, sample, summary, periodOf, periodRange, periodLabel, inPeriod } from '../public/model.js';
import handler, {entryFields} from '../api/wallet.js';
import {receipt,insights,necessity} from '../server/ai.js';
const item={id:'2d5a8412-4467-4a72-8e2b-a159ef01ccca',date:'2026-11-29',kind:'expense',person:'Mahnaz',owner:'Shared',funding:'direct',category:'Groceries',subcategory:'Food',description:'Shared groceries',cents:8000};
test('Who pays never changes whose budget bears a purchase',()=>{
  for(const person of ['Mahnaz','Khashayar']) for(const funding of ['direct','pot']){
    const s=summary([{...item,person,funding}],[]);
    assert.deepEqual(s.byOwner,{Shared:8000,Mahnaz:0,Khashayar:0});
    assert.equal(s.spent,8000);
  }
});
test('Personal spending belongs to its assigned budget even when the other partner pays',()=>{
  const s=summary([{...item,owner:'Khashayar'}],[]);assert.equal(s.byOwner.Khashayar,8000);assert.equal(s.byOwner.Mahnaz,0);
});
test('Both earnings pool while legacy transfers do not affect net income',()=>{
  const s=summary([{...item,kind:'income',cents:100000},{...item,kind:'transfer',cents:50000},item],[]);
  assert.equal(s.income,100000);assert.equal(s.net,92000);assert.equal(s.members.Mahnaz.income,100000);assert.throws(()=>entryFields({...item,kind:'transfer'}));
});
test('Category limits can overlap pool limits without inflating the total',()=>{
  const s=summary([item],[{category:'Shared',level:'owner',cents:10000},{category:'Groceries',level:'category',cents:5000}]);
  assert.equal(s.budget,10000);assert.equal(s.budgetedSpent,8000);
});
test('Amounts and dates are validated before recording',()=>{
  assert.equal(cents('0.29'),29);for(const s of ['0','-1','1.222','1e3'])assert.throws(()=>cents(s));
  assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('2024-02-29'),true);
  assert.throws(()=>entryFields({...item,owner:'Shared',category:'Mahnaz’s expenses'}));
  for(const r of sample('2026-11').rows)assert.ok(entryFields(r));
  const {funding,...withoutAccount}=item;assert.deepEqual(entryFields(withoutAccount),{...withoutAccount,need:null,flag:null,note:null});
});
async function call(body,headers={}){
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(v){this.value=JSON.parse(v);}};
  await handler({method:'POST',headers:{'content-type':'application/json',host:'example.com',...headers},body},res);
  return res;
}
test('Cloud state and AI require a session; foreign origins are denied',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected remote access');});
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  assert.equal((await call({action:'state',month:'2026-11'})).statusCode,401);
  assert.equal((await call({action:'receipt',image:'data'})).statusCode,401);
  assert.equal((await call({action:'entry',...item},{origin:'https://elsewhere.test'})).statusCode,403);
});
test('Receipt AI splits items, spreads tax and blanks unknown categories',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Shop',date:'2026-11-20',currency:'CAD',subtotal:'15.00',tax:'1.50',total:'16.50',clear:true,note:'',items:[{raw:'ORG OIL',name:'Organic olive oil',amount:'10.00',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},{raw:'TOWEL',name:'Paper towels',amount:'5.00',category:'Groceries',subcategory:'Household supplies',owner:'Shared',note:''}]})}]}]});});
  const catalog=[{category:'Groceries',subcategory:'Food'},{category:'Groceries',subcategory:'Household supplies'}];
  const r=await receipt('data:image/jpeg;base64,AAAA',catalog);
  assert.deepEqual(r.items.map(i=>i.cents),[1100,550]);assert.equal(r.items[0].description,'Shop · Organic olive oil');assert.equal(r.autoSave,true);
  assert.deepEqual(urls,['https://api.openai.com/v1/responses']);
});
test('Foreign receipts are converted to CAD and opened for review',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);
    if(url.includes('frankfurter'))return Response.json({date:'2025-12-11',rates:{CAD:1.4}});
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Costco',date:'2025-12-11',currency:'USD',subtotal:'20.00',tax:'0.00',total:'20.00',clear:true,note:'',items:[{raw:'A',name:'Almond butter',amount:'10.00',category:'Unknown',subcategory:'Unknown',owner:'Shared',note:''},{raw:'B',name:'Socks',amount:'10.00',category:'Groceries',subcategory:'Food',owner:'Unknown',note:''}]})}]}]});});
  const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.deepEqual(r.items.map(i=>i.cents),[1400,1400]);assert.equal(r.items[0].category,'Groceries');assert.match(r.items[0].note,/not clear/);assert.equal(r.items[1].owner,'');
  assert.equal(r.autoSave,false);assert.match(r.note,/USD 20\.00/);assert.ok(urls.some(u=>u.includes('2025-12-11?base=USD')));
  t.mock.method(globalThis,'fetch',async url=>url.includes('frankfurter')?new Response('',{status:500}):Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'X',date:'2025-02-31',currency:'USD',subtotal:'',tax:'',total:'',clear:true,note:'',items:[{raw:'A',name:'Thing',amount:'5.00',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]}));
  const s=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.equal(s.items[0].cents,null);assert.equal(s.date,'');assert.match(s.note,/CAD/);assert.equal(s.autoSave,false);
});
test('Advice sends aggregates without merchant descriptions or receipt photos',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  t.mock.method(globalThis,'fetch',async (url,options)=>{const a=JSON.parse(options.body);assert.equal(a.store,false);assert.ok(!options.body.includes(item.description));assert.ok(!options.body.includes('input_image'));return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"tips":["Shared spending is $80.00."]}'}]}]});});
  assert.equal((await insights([item],[],'2026-11')).tips.length,1);
});
test('Editing and deleting change only the chosen entry',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,o={})=>{calls.push({url,method:o.method||'GET',body:o.body});
    if(url.includes('wallet_members'))return Response.json([{person:'Mahnaz'}]);
    if(o.method==='PATCH')return Response.json([{id:item.id}]);
    if(o.method==='DELETE')return Response.json([]);
    throw Error('Unexpected remote access');});
  assert.equal((await call({action:'update',...item,cents:9000})).statusCode,401);
  assert.equal((await call({action:'update',...item,cents:9000},{cookie:'tw_access=t'})).statusCode,200);
  const patch=calls.find(c=>c.method==='PATCH');
  assert.ok(patch.url.endsWith('/rest/v1/wallet_entries?id=eq.'+item.id));
  const sent=JSON.parse(patch.body);assert.equal(sent.cents,9000);assert.equal('id' in sent,false);assert.equal('funding' in sent,false);
  assert.equal((await call({action:'update',...item,owner:'Shared',category:'Mahnaz’s expenses'},{cookie:'tw_access=t'})).statusCode,400);
  assert.equal((await call({action:'remove',id:item.id},{cookie:'tw_access=t'})).statusCode,404);
  assert.ok(calls.some(c=>c.method==='DELETE'&&c.url.endsWith('id=eq.'+item.id)));
  assert.equal((await call({action:'remove',id:'1 or 1=1'},{cookie:'tw_access=t'})).statusCode,400);
  const receipt='9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';
  await call({action:'remove',receipt},{cookie:'tw_access=t'});
  assert.ok(calls.some(c=>c.method==='DELETE'&&c.url.endsWith('receipt=eq.'+receipt)));
  assert.equal((await call({action:'remove',receipt:'x'},{cookie:'tw_access=t'})).statusCode,400);
  assert.equal(entryFields({...item,receipt}).receipt,receipt);
  assert.equal('receipt' in entryFields(item),false);
  assert.throws(()=>entryFields({...item,receipt:'bad'}));
});
test('Receipt prices with currency symbols are still read',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  t.mock.method(globalThis,'fetch',async url=>url.includes('frankfurter')?Response.json({date:'2025-12-11',rates:{CAD:1.3799}}):Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Costco',date:'2025-12-11',currency:'USD',subtotal:'$58.46',tax:'$0.00',total:'$58.46',clear:true,note:'',items:[
    {raw:'E ORG OLIVE OIL 2PK 491052',name:'Organic olive oil, 2-pack',amount:'$24.99',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'E ROTISSERIE CHKN 287461',name:'Rotisserie chicken',amount:'USD 4.99',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'E PAPER TOWEL 12PK 583920',name:'Paper towels, 12-pack',amount:'18.49',category:'Groceries',subcategory:'Household supplies',owner:'Shared',note:''},
    {raw:'E ALMOND BUTTER 739284',name:'Almond butter',amount:'$9.99',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]}));
  const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'},{category:'Groceries',subcategory:'Household supplies'}]);
  assert.equal(r.items.length,4);
  assert.equal(r.items.reduce((s,i)=>s+i.cents,0),Math.round(5846*1.3799));
  assert.equal(r.fx.original,5846);assert.equal(r.items[2].description,'Costco · Paper towels, 12-pack');
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Shop',date:'2026-11-20',currency:'CAD',subtotal:'',tax:'',total:'',clear:true,note:'',items:[{raw:'X',name:'Soap',amount:'??',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]}));
  const s=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.equal(s.items.length,1);assert.equal(s.items[0].cents,null);assert.equal(s.autoSave,false);
});
test('Discount lines are subtracted from the item above them',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Costco',date:'2026-11-20',currency:'CAD',subtotal:'',tax:'0.00',total:'20.00',clear:true,note:'',items:[
    {raw:'BERRIES',name:'Mixed berries',amount:'12.99',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'TPD/BERRIES',name:'Fruit discount',amount:'-3.00',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'BREAD',name:'Bread',amount:'$8.01',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'COUPON',name:'Coupon',amount:'3.00',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'MILK',name:'Milk',amount:'5.00',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]}));
  const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.deepEqual(r.items.map(i=>i.description),['Costco · Mixed berries','Costco · Bread','Costco · Milk']);
  assert.deepEqual(r.items.map(i=>i.cents),[999,501,500]);
  assert.match(r.items[0].note,/3\.00 discount/);
  assert.equal(r.autoSave,true);
});
test('A database permission error does not sign the user out',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  t.mock.method(globalThis,'fetch',async(url,o={})=>url.includes('wallet_members')?Response.json([{person:'Mahnaz'}]):new Response('{"code":"42501"}',{status:403}));
  const res=await call({action:'remove',id:'2d5a8412-4467-4a72-8e2b-a159ef01ccca'},{cookie:'tw_access=t'});
  assert.equal(res.statusCode,403);assert.match(res.value.error,/update\.sql/);
});
test('Receipt AI gets the note, rules and past choices, and fills gaps from history',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  let sent;
  t.mock.method(globalThis,'fetch',async(url,o)=>{sent=JSON.parse(o.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({merchant:'Costco',date:'2026-11-20',currency:'CAD',subtotal:'',tax:'',total:'12.00',clear:true,note:'',items:[{raw:'KIRKLAND COFFEE',name:'Coffee beans',amount:'12.00',category:'Unknown',subcategory:'',owner:'Unknown',note:''}]})}]}]});});
  const catalog=[{category:'Groceries',subcategory:'Food'},{category:'Dining',subcategory:'Coffee'}];
  const history=[{description:'Costco · Coffee beans',category:'Dining',subcategory:'Coffee',owner:'Khashayar'},{description:'Coffee beans',category:'Groceries',subcategory:'Food',owner:'Shared'}];
  const r=await receipt('data:image/jpeg;base64,AAAA',catalog,{hint:'Coffee is for Khashayar',rules:'Milk -> Groceries / Food',history});
  const text=sent.input[0].content.filter(c=>c.type==='input_text').map(c=>c.text).join('\n');
  assert.match(text,/HOUSEHOLD RULES:\nMilk/);assert.match(text,/NOTE FOR THIS RECEIPT:\nCoffee is for Khashayar/);
  assert.match(text,/Coffee beans -> Dining \/ Coffee \/ Khashayar/);assert.doesNotMatch(text,/Groceries \/ Food \/ Shared/);
  assert.equal(r.items[0].category,'Dining');assert.equal(r.items[0].owner,'Khashayar');
});
test('Card statements keep each transaction date and skip payments',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({document:'statement',merchant:'CIBC Visa',date:'2024-04-22',currency:'CAD',subtotal:'',tax:'',total:'',clear:true,note:'',items:[
    {raw:'H-MART TORONTO, ON',name:'H-Mart, Toronto',date:'2024-04-22',type:'purchase',amount:'-$180.34',category:'Groceries',subcategory:'Food',owner:'Shared',note:''},
    {raw:'PRESTO DUNDAS STN',name:'Presto transit, Dundas station',date:'2024-04-21',type:'purchase',amount:'-6.60',category:'Transport',subcategory:'Transit',owner:'Unknown',note:''},
    {raw:'PAYMENT THANK YOU',name:'Card payment',date:'2024-04-21',type:'payment',amount:'500.00',category:'Other',subcategory:'General',owner:'Shared',note:''},
    {raw:'SOBEYS',name:'Sobeys, Richmond Hill',date:'2024-04-20',type:'purchase',amount:'-$39.17',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]}));
  const catalog=[{category:'Groceries',subcategory:'Food'},{category:'Transport',subcategory:'Transit'},{category:'Other',subcategory:'General'}];
  const r=await receipt('data:image/jpeg;base64,AAAA',catalog);
  assert.equal(r.statement,true);assert.equal(r.autoSave,false);
  assert.deepEqual(r.items.map(i=>[i.description,i.date,i.cents]),[['H-Mart, Toronto','2024-04-22',18034],['Presto transit, Dundas station','2024-04-21',660],['Sobeys, Richmond Hill','2024-04-20',3917]]);
  assert.match(r.note,/1 card payment or cash back line was left out/);
});
test('Statement PDFs are sent as a file, and returns cancel their purchase',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  let sent;
  t.mock.method(globalThis,'fetch',async(url,o)=>{sent=JSON.parse(o.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({document:'statement',merchant:'Sample Bank Visa',date:'2026-12-24',currency:'CAD',subtotal:'',tax:'',total:'',clear:true,note:'',items:[
    {raw:'SHOE SHOP RIVERSIDE',name:'Shoe Shop, Riverside',date:'2026-11-28',type:'purchase',amount:'50.00',category:'Other',subcategory:'General',owner:'Unknown',need:'want',note:''},
    {raw:'MAPLE MARKET LAKESIDE',name:'Maple Market, Lakeside',date:'2026-12-20',type:'purchase',amount:'12.40',category:'Other',subcategory:'General',owner:'Shared',need:'need',note:''},
    {raw:'SHOE SHOP RIVERSIDE',name:'Shoe Shop, Riverside',date:'2026-12-15',type:'refund',amount:'-50.00',category:'Other',subcategory:'General',owner:'Unknown',need:'want',note:''},
    {raw:'CASHBACK/REMISE EN ARGENT',name:'Cash back',date:'2026-12-21',type:'payment',amount:'-10.00',category:'Other',subcategory:'General',owner:'Shared',need:'need',note:''}]})}]}]});});
  const r=await receipt('data:application/pdf;base64,JVBERi0=',[{category:'Other',subcategory:'General'}]);
  const file=sent.input[0].content.find(c=>c.type==='input_file');
  assert.equal(file.file_data,'data:application/pdf;base64,JVBERi0=');
  assert.equal(sent.max_output_tokens,32000);
  assert.deepEqual(r.items.map(i=>[i.description,i.cents]),[['Maple Market, Lakeside',1240]]);
  assert.match(r.note,/1 return on this statement was taken off its purchase/);
});
test('Statement totals that do not match the lines are flagged',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({document:'statement',statement_purchases:'90.00',statement_credits:'',merchant:'Sample Bank Visa',date:'2026-12-20',currency:'CAD',subtotal:'',tax:'',total:'',clear:true,note:'',items:[
    {raw:'MAPLE MARKET',name:'Maple Market, Lakeside',date:'2026-12-20',type:'purchase',amount:'40.00',category:'Other',subcategory:'General',owner:'Shared',need:'need',note:''}]})}]}]}));
  const r=await receipt('data:application/pdf;base64,JVBERi0=',[{category:'Other',subcategory:'General'}]);
  assert.match(r.note,/Purchases add up to \$40\.00, but the statement says \$90\.00/);
});
test('Advice compares with previous months without sending descriptions',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  let sent;
  t.mock.method(globalThis,'fetch',async(url,o)=>{sent=JSON.parse(o.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"tips":["Groceries are higher than usual."]}'}]}]});});
  const prev=[{...item,date:'2026-09-10',cents:4000},{...item,date:'2026-10-30',cents:6000}];
  await insights([item],[],'2026-12',{previous:prev,today:'2026-12-09'});
  const a=JSON.parse(sent.input[0].content[0].text);
  assert.equal(a.previousMonths.length,2);assert.equal(a.monthInProgress,true);assert.equal(a.daysSoFar,15);assert.equal(a.daysInMonth,30);
  assert.deepEqual(a.categoryComparison,[{category:'Groceries',thisMonth:'$80.00',averageOfPreviousMonths:'$50.00'}]);
  assert.ok(!JSON.stringify(sent).includes(item.description));
});
test('Nearby lookup for duplicates needs valid dates',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return Response.json(url.includes('wallet_members')?[{person:'Mahnaz'}]:[]);});
  assert.equal((await call({action:'nearby',from:'2026-11-01',to:'bad'},{cookie:'tw_access=t'})).statusCode,400);
  assert.equal((await call({action:'nearby',from:'2026-11-01',to:'2026-11-07'},{cookie:'tw_access=t'})).statusCode,200);
  assert.ok(urls.some(u=>u.includes('date=gte.2026-11-01&date=lte.2026-11-07')));
});
test('Budget months run from the 25th to the 24th',async t=>{
  assert.equal(periodOf('2026-11-24'),'2026-11');assert.equal(periodOf('2026-11-25'),'2026-12');assert.equal(periodOf('2026-12-30'),'2027-01');
  assert.deepEqual(periodRange('2027-01'),{from:'2026-12-25',end:'2027-01-25'});
  assert.equal(periodLabel('2026-12'),'Nov 25 – Dec 24, 2026');
  assert.ok(inPeriod('2026-12-24','2026-12'));assert.ok(!inPeriod('2026-12-25','2026-12'));
  for(const r of sample('2026-11').rows)assert.ok(inPeriod(r.date,'2026-11'));
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return Response.json(url.includes('wallet_members')?[{person:'Mahnaz'}]:[]);});
  assert.equal((await call({action:'state',month:'2026-12'},{cookie:'tw_access=t'})).statusCode,200);
  assert.ok(urls.some(u=>u.includes('date=gte.2026-11-25&date=lt.2026-12-25')));
});
test('Default limits apply to every month unless a month has its own',async t=>{
  const {mergeLimits,DEFAULT_MONTH}=await import('../public/model.js');
  const list=[{month:DEFAULT_MONTH,level:'owner',category:'Mahnaz',cents:50000},{month:DEFAULT_MONTH,level:'category',category:'Groceries',cents:80000},{month:'2026-12',level:'category',category:'Groceries',cents:90000}];
  const m=mergeLimits(list,'2026-12');
  assert.deepEqual(m.map(l=>[l.category,l.cents,l.isDefault]),[['Mahnaz',50000,true],['Groceries',90000,false]]);
  assert.deepEqual(mergeLimits(list,'2026-11').map(l=>l.cents),[50000,80000]);
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,o={})=>{calls.push({url,method:o.method||'GET',body:o.body});return Response.json(url.includes('wallet_members')?[{person:'Mahnaz'}]:url.includes('wallet_categories')?[{category:'Groceries',subcategory:'Food'}]:[]);});
  assert.equal((await call({action:'limit',scope:'default',category:'Groceries',level:'category',cents:80000},{cookie:'tw_access=t'})).statusCode,200);
  assert.equal(JSON.parse(calls.find(c=>c.method==='POST').body).month,DEFAULT_MONTH);
  await call({action:'state',month:'2026-12'},{cookie:'tw_access=t'});
  assert.ok(calls.some(c=>c.url.includes('month=in.(2026-12,0000-01)')));
});
test('Category trends are grouped by budget month',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);
    if(url.includes('wallet_members'))return Response.json([{person:'Mahnaz'}]);
    return Response.json([{date:'2026-11-26',category:'Groceries',subcategory:'Food',owner:'Shared',cents:1000},{date:'2026-11-30',category:'Groceries',subcategory:'Food',owner:'Shared',cents:500},{date:'2026-11-20',category:'Groceries',subcategory:'Food',owner:'Shared',cents:700}]);});
  const res=await call({action:'trends',month:'2026-12'},{cookie:'tw_access=t'});
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.value.months,['2026-07','2026-08','2026-09','2026-10','2026-11','2026-12']);
  assert.deepEqual(res.value.rows.map(r=>[r.period,r.cents]).sort(),[['2026-11',700],['2026-12',1500]]);
  assert.ok(urls.some(u=>u.includes('date=gte.2026-06-25&date=lt.2026-12-25')));
});
test('History gives 12 budget months of income, spending and categories',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('wallet_members')?[{person:'Mahnaz'}]:[{date:'2026-11-26',kind:'expense',category:'Groceries',cents:1000},{date:'2026-11-26',kind:'income',category:null,cents:5000},{date:'2026-01-10',kind:'expense',category:'Dining',cents:300}]));
  const res=await call({action:'history',month:'2026-12'},{cookie:'tw_access=t'});
  assert.equal(res.statusCode,200);assert.equal(res.value.months.length,12);
  assert.equal(res.value.months[0].period,'2026-01');
  assert.deepEqual(res.value.months.at(-1),{period:'2026-12',income:5000,spent:1000,byCategory:{Groceries:1000},byOwner:{Shared:0,Mahnaz:0,Khashayar:0}});
  assert.equal(res.value.months[0].byCategory.Dining,300);
});
test('Recurring items are added once per budget month on their day',async t=>{
  const {occurrence,materialize}=await import('../api/wallet.js');
  assert.equal(occurrence('2026-12',1),'2026-12-01');assert.equal(occurrence('2026-12',27),'2026-11-27');
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,o={})=>{calls.push({url,method:o.method||'GET',body:o.body});
    if(url.includes('wallet_recurring')&&(o.method||'GET')==='GET')return Response.json([{id:'2d5a8412-4467-4a72-8e2b-a159ef01cccb',kind:'expense',description:'Rent',cents:177500,person:'Khashayar',day:1,category:'Rent',subcategory:'Monthly rent',owner:'Shared',start_period:'2026-11',last_period:null,active:true}]);
    return new Response('',{status:201});});
  await materialize('t','2026-11-29');
  const post=calls.find(c=>c.method==='POST'&&c.url.includes('wallet_entries'));
  const rows=JSON.parse(post.body);
  assert.deepEqual(rows.map(r=>r.date),['2026-11-01']);
  const patch=calls.find(c=>c.method==='PATCH');assert.equal(JSON.parse(patch.body).last_period,'2026-11');
  calls.length=0;await materialize('t','2026-11-29');
  assert.equal(JSON.parse(calls.find(c=>c.method==='POST').body)[0].id,rows[0].id);
});
test('Goals, recurring items and search validate their input',async t=>{
  process.env.SUPABASE_PUBLISHABLE_KEY='sample';process.env.SUPABASE_URL='https://example.test';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,o={})=>{calls.push({url,method:o.method||'GET',body:o.body});
    if(url.includes('wallet_members'))return Response.json([{person:'Mahnaz'}]);
    if(url.includes('wallet_goals')&&(o.method||'GET')==='GET')return Response.json([{saved_cents:1000}]);
    if(url.includes('wallet_categories'))return Response.json([{category:'Rent',subcategory:'Monthly rent'}]);
    if(url.includes('wallet_recurring')&&(o.method||'GET')==='GET')return Response.json([]);
    return Response.json([]);});
  const c=b=>call(b,{cookie:'tw_access=t'});
  const id='9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';
  assert.equal((await c({action:'goalSave',id,create:true,name:'Trip',target_cents:300000,deadline:'2027-06-01'})).statusCode,200);
  assert.equal((await c({action:'goalSave',id,create:true,name:'',target_cents:300000})).statusCode,400);
  assert.equal((await c({action:'goalAdd',id,cents:-5000})).statusCode,200);
  assert.equal(JSON.parse(calls.filter(x=>x.method==='PATCH').at(-1).body).saved_cents,0);
  assert.equal((await c({action:'recurringSave',id,create:true,kind:'expense',description:'Rent',cents:177500,day:1,person:'Khashayar',owner:'Shared',category:'Rent',subcategory:'Monthly rent',start_period:'2026-12'})).statusCode,200);
  assert.equal((await c({action:'recurringSave',id,create:true,kind:'expense',description:'Rent',cents:177500,day:31,person:'Khashayar',owner:'Shared',category:'Rent',subcategory:'Monthly rent',start_period:'2026-12'})).statusCode,400);
  assert.equal((await c({action:'search',from:'2026-12-01',to:'2026-11-01'})).statusCode,400);
  calls.length=0;
  assert.equal((await c({action:'search',from:'2025-01-01',to:'2026-11-29',kind:'expense',category:'Mahnaz’s expenses',owner:'Mahnaz',text:'Cost*co)'})).statusCode,200);
  const u=calls.find(x=>x.url.includes('wallet_entries')).url;
  assert.ok(u.includes('kind=eq.expense')&&u.includes('owner=eq.Mahnaz')&&u.includes('category=eq.'+encodeURIComponent('Mahnaz’s expenses'))&&u.includes('description=ilike.'+encodeURIComponent('*Costco*')));
});
test('Unclear currency and card statements are read as CAD, not blanked or converted',async t=>{
  process.env.OPENAI_API_KEY='test-key';
  for(const [document,currency] of [['receipt','unknown'],['receipt',''],['statement','USD']]){
    let fx=false;
    t.mock.method(globalThis,'fetch',async url=>{if(String(url).includes('frankfurter'))fx=true;return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({document,merchant:'Shop',date:'2026-11-20',currency,subtotal:'',tax:'',total:'12.50',clear:true,note:'',items:[{raw:'X',name:'Soap',date:'2026-11-20',type:'purchase',amount:'$12.50',category:'Groceries',subcategory:'Food',owner:'Shared',note:''}]})}]}]});});
    const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
    assert.equal(r.currency,'CAD');assert.equal(r.items[0].cents,1250);assert.equal(r.fx,null);assert.equal(fx,false);
    t.mock.restoreAll();
  }
});

test('Need/want, flags and notes are validated',()=>{
  const {funding,...base}=item;
  const f=entryFields({...base,need:'want',flag:'return',note:'  Wrong size, return by Dec 15 '});
  assert.equal(f.need,'want');assert.equal(f.flag,'return');assert.equal(f.note,'Wrong size, return by Dec 15');
  assert.equal(entryFields({...base,need:'',flag:'',note:''}).flag,null);
  assert.throws(()=>entryFields({...base,need:'maybe'}));
  assert.throws(()=>entryFields({...base,flag:'lost'}));
  assert.throws(()=>entryFields({...base,note:'x'.repeat(501)}));
  assert.throws(()=>entryFields({...base,kind:'income',category:null,subcategory:null,owner:null,need:'need'}));
  assert.equal(entryFields({...base,kind:'income',category:null,subcategory:null,owner:null,flag:'follow_up'}).flag,'follow_up');
});
test('Receipt items carry a need or want label',async t=>{
  process.env.OPENAI_API_KEY='test-key';
  t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({document:'receipt',merchant:'Shop',date:'2026-11-20',currency:'CAD',subtotal:'',tax:'',total:'7.50',clear:true,note:'',items:[{raw:'MILK',name:'Milk',date:'',type:'purchase',amount:'4.00',category:'Groceries',subcategory:'Food',owner:'Shared',need:'need',note:''},{raw:'CHIPS',name:'Chips',date:'',type:'purchase',amount:'3.50',category:'Groceries',subcategory:'Food',owner:'Shared',need:'want',note:''}]})}]}]}));
  const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.deepEqual(r.items.map(i=>i.need),['need','want']);
});
test('Necessity review maps refs to real items and ignores bad refs',async t=>{
  process.env.OPENAI_API_KEY='test-key';
  const rows=[{id:'a1',kind:'expense',description:'Rent',cents:150000,category:'Rent',subcategory:'Rent',owner:'Shared',date:'2026-11-25',need:'need'},
    {id:'b2',kind:'expense',description:'Coffee shop',cents:650,category:'Dining',subcategory:'Coffee',owner:'Shared',date:'2026-11-26',need:null},
    {id:'c3',kind:'income',description:'Pay',cents:500000,date:'2026-11-26'}];
  let sent;
  t.mock.method(globalThis,'fetch',async(u,o)=>{sent=JSON.parse(o.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({summary:'Mostly needs.',review:[{ref:1,necessary:'maybe',reason:'Coffee out often.',advice:'Make coffee at home.'},{ref:7,necessary:'no',reason:'x',advice:'y'},{ref:1,necessary:'no',reason:'dup',advice:'dup'}],labels:[{ref:1,need:'want'},{ref:0,need:'want'}],buy:[{title:'Coffee beans',detail:'Save about $40 a month.'}]})}]}]});});
  const r=await necessity(rows,{month:'2026-12'});
  assert.equal(r.review.length,1);assert.equal(r.review[0].id,'b2');assert.equal(r.review[0].necessary,'maybe');
  assert.deepEqual(r.labels,[{id:'b2',need:'want'}]);assert.equal(r.buy[0].title,'Coffee beans');
  assert.ok(!JSON.stringify(sent).includes('"Pay"'));
  await assert.rejects(()=>necessity([],{month:'2026-12'}));
});
