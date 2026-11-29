import test from 'node:test';
import assert from 'node:assert/strict';
import { cents, validDate, sample, summary } from '../public/model.js';
import handler, {entryFields} from '../api/wallet.js';
import {receipt,insights} from '../server/ai.js';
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
  const {funding,...withoutAccount}=item;assert.deepEqual(entryFields(withoutAccount),withoutAccount);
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
test('Receipt AI generates only a draft and blanks uncertain currency/date/category',async t=>{
  process.env.OPENAI_API_KEY='test-only';
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({description:'Shop',amount:'20.00',currency:'USD',date:'2026-02-31',category:'Unknown',subcategory:'Unknown',note:''})}]}]});});
  const r=await receipt('data:image/jpeg;base64,AAAA',[{category:'Groceries',subcategory:'Food'}]);
  assert.equal(r.amount,'');assert.equal(r.date,'');assert.equal(r.category,'');assert.match(r.note,/CAD/);assert.deepEqual(urls,['https://api.openai.com/v1/responses']);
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
});
