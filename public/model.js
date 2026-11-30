export const people = ['Mahnaz', 'Khashayar'];
export const starter = {
  Rent: ['Monthly rent', 'Parking'],
  Utilities: ['Electricity', 'Heating', 'Water', 'Internet', 'Phone'],
  Groceries: ['Food', 'Household supplies'],
  Transport: ['Transit', 'Fuel', 'Car maintenance'],
  Dining: ['Restaurants', 'Coffee'],
  "Mahnaz’s expenses": ['Clothing', 'Health', 'Hobbies', 'Other'],
  "Khashayar’s expenses": ['Clothing', 'Health', 'Hobbies', 'Other'],
  Other: ['General']
};
export const colors = ['#244d40','#adc69a','#dfae89','#8daea9','#c2accc','#d9bc69','#a6b7d2','#a09480'];
export const cash = (c, decimals=true) => new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD', minimumFractionDigits: decimals?2:0, maximumFractionDigits:decimals?2:0}).format(c/100);
export function localDate(d=new Date()) {
  return new Intl.DateTimeFormat('fr-CA',{timeZone:'America/Edmonton',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
export function validMonth(m) { return typeof m==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && +m.slice(0,4)>=1900 && +m.slice(0,4)<=2199; }
export function validDate(s) {
  if(typeof s!=='string'||!validMonth(s.slice(0,7))||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d=new Date(s+'T12:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
}
export function cents(value) {
  const s=String(value).trim();
  if(!/^\d{1,8}(\.\d{1,2})?$/.test(s)) throw Error('Enter a CAD amount with up to two decimal places.');
  const [d,f='']=s.split('.');
  const n=Number(d)*100+Number(f.padEnd(2,'0'));
  if(n<1) throw Error('Enter an amount above zero.');
  return n;
}
export function summary(rows,limits) {
  const s={income:0,spent:0,net:0,byCategory:Object.create(null),byOwner:{Shared:0,Mahnaz:0,Khashayar:0},members:Object.fromEntries(people.map(p=>[p,{income:0}]))};
  for(const r of rows){
    const a=Number(r.cents), m=s.members[r.person];
    if(r.kind==='income'){ s.income+=a; m.income+=a; }
    if(r.kind==='expense'){
      s.spent+=a; s.byCategory[r.category]=(s.byCategory[r.category]||0)+a;
      s.byOwner[r.owner]+=a;
    }
  }
  s.net=s.income-s.spent;
  const pools=limits.filter(l=>l.level==='owner');
  s.budget=pools.reduce((v,l)=>v+Number(l.cents),0);
  s.budgetedSpent=pools.reduce((v,l)=>v+s.byOwner[l.category],0);
  s.unbudgeted=s.spent-s.budgetedSpent;
  return s;
}
export function sample(month) {
  const catalog=Object.entries(starter).flatMap(([category,subs])=>subs.map(subcategory=>({category,subcategory})));
  const items=[
    [1,'income','Khashayar','Monthly pay',350000],[1,'income','Mahnaz','Monthly pay',320000],
    [3,'expense','Mahnaz','November rent',165000,'Rent','Monthly rent'],
    [7,'expense','Khashayar','ENMAX',14620,'Utilities','Electricity'],
    [11,'expense','Mahnaz','Calgary Co-op',14185,'Groceries','Food'],
    [14,'expense','Khashayar','Calgary Transit',7800,'Transport','Transit'],
    [17,'expense','Mahnaz','Analog Coffee',1875,'Dining','Coffee'],
    [20,'expense','Khashayar','Costco Wholesale',17642,'Groceries','Food'],
    [22,'expense','Mahnaz','Indigo',3495,'Mahnaz’s expenses','Hobbies'],
    [23,'expense','Khashayar','MEC',6400,'Khashayar’s expenses','Hobbies'],
    [25,'expense','Mahnaz','Safeway',8249,'Groceries','Food']];
  return {catalog,rows:items.map(([day,kind,person,description,cents,category=null,subcategory=null])=>({id:crypto.randomUUID(),date:new Date(Date.parse(periodRange(month).from+'T12:00:00Z')+(day-1)*864e5).toISOString().slice(0,10),kind,person,description:description==='November rent'?'Monthly rent':description,cents,category,subcategory,owner:kind==='expense'?(category===person+'’s expenses'?person:'Shared'):null})),limits:Object.entries({Rent:165000,Utilities:25000,Groceries:65000,Transport:20000,Dining:15000,'Mahnaz’s expenses':18000,'Khashayar’s expenses':18000}).map(([category,cents])=>({month,category,cents,level:'category'})).concat(Object.entries({Shared:290000,Mahnaz:18000,Khashayar:18000}).map(([category,cents])=>({month,category,cents,level:'owner'})))};
}
// Budget months run from the 25th to the 24th and are named by the month they end in.
// The period "2026-12" (December) is Nov 25 – Dec 24, 2026.
export const startDay=25;
export function addMonths(m,n){return new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7)-1+n,1)).toISOString().slice(0,7);}
export function periodRange(m){const day=String(startDay).padStart(2,'0');return {from:addMonths(m,-1)+'-'+day,end:m+'-'+day};}
export function periodOf(date){const m=date.slice(0,7);return +date.slice(8,10)>=startDay?addMonths(m,1):m;}
export function inPeriod(date,m){const {from,end}=periodRange(m);return date>=from&&date<end;}
const dayMs=d=>Date.parse(d+'T12:00:00Z');
export function periodDays(m){const {from,end}=periodRange(m);return Math.round((dayMs(end)-dayMs(from))/864e5);}
export function periodLabel(m){
  const {from,end}=periodRange(m),last=new Date(dayMs(end)-864e5);
  const f=d=>new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'}).format(d);
  return `${f(new Date(dayMs(from)))} – ${f(last)}, ${last.getUTCFullYear()}`;
}
// Limits saved under this month apply to every month that has no limit of its own.
export const DEFAULT_MONTH='0000-01';
export function mergeLimits(list,month){
  const own=new Set(list.filter(l=>l.month===month).map(l=>l.level+'|'+l.category));
  return list.filter(l=>l.month===month||(l.month===DEFAULT_MONTH&&!own.has(l.level+'|'+l.category))).map(l=>({...l,isDefault:l.month===DEFAULT_MONTH}));
}
