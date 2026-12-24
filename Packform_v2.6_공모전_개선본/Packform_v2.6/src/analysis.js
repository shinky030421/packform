(function(root,factory){const a=factory(typeof module!=='undefined'&&module.exports?require('./packing.js'):root.PackCore);if(typeof module!=='undefined'&&module.exports)module.exports=a;else root.PackAnalysis=a})(globalThis,function(C){
'use strict';
const purposes={
 budget:'budget-friendly-suitcases-ko',business:'carry-suitcases-frequent-flyers-ko',
 long:'fashion-luggage-best-size-capacity',mid:'fashion-luggage-transactional-size-capacity'
};
const examples={
 winter:{title:'겨울 여행 · 기내용 캐리어 고민',purpose:purposes.budget,items:[['겨울 외투 수납팩',[32,42,22],1],['접은 티셔츠',[20,16,3],2],['세면 키트',[13,8,5],1],['충전기',[7,5,3],1],['여권',[10,14,1],1],['양말',[10,7,4],1]]},
 business:{title:'출장 · 2박 3일',purpose:purposes.business,items:[['접은 셔츠',[25,18,4],2],['바지',[27,22,5],1],['세면 파우치',[19,11,7],1],['운동화',[27,10,10],2],['책',[19,13,3],1]]}
};
const expandExample=k=>examples[k].items.flatMap(([name,d,q],i)=>Array.from({length:q},(_,j)=>({id:'example-'+i+'-'+j,name,d:d.slice(),example:true})));
const matches=(s,c,purpose)=>(!s.purposes||s.purposes.includes(purpose))&&(s.id===c.slug||s.aliases?.includes(c.slug));
function eligible(q,specs,entered={}){
 if(!q)return [];
 const seen=new Set();
 // Keep the strongest mention record when aliases identify the same physical model.
 return (q.candidates||[]).slice().sort((a,b)=>(b.mentions||0)-(a.mentions||0)||String(a.slug).localeCompare(String(b.slug))).map(c=>{
  const spec=specs.find(s=>matches(s,c,q.slug)), d=entered[c.slug]?.d||spec?.dimensions;
  return {c,spec,d,key:spec?.model_key||c.slug,manual:!!entered[c.slug]};
 }).filter(r=>C.validDims(r.d)&&!seen.has(r.key)&&(seen.add(r.key),true));
}
function rankRows(pool,items,rankings=[]){
 const total=items.length, itemVol=items.reduce((n,i)=>n+C.vol(i.d),0);
 let rows=pool.map(x=>{
  const r=C.pack(x.d,items), used=r.placed.reduce((n,i)=>n+C.vol(i.d),0);
  const rank=rankings.find(r=>r.slug===x.c.slug)?.rank??null;
  const standaloneBlocked=items.filter(i=>!fitsAlone(x.d,i.d));
  return {...x,r,rank,used,free:Math.max(0,C.vol(x.d)-used),volume:C.vol(x.d),total,itemVol,standaloneBlocked};
 });
 // Comparison prioritizes actually validated full packing, then the largest count,
 // then smallest internal rectangular model. Mention count is a tie-break only.
 rows.sort((a,b)=>a.r.unplaced.length-b.r.unplaced.length||a.volume-b.volume||b.c.mentions-a.c.mentions||a.c.slug.localeCompare(b.c.slug));
 rows.forEach((r,i)=>r.fitRank=i+1);
 return rows;
}
function fitsAlone(bag,d){return C.orientations(d).some(o=>o.every((v,i)=>v<=bag[i]+1e-7));}
function counterexample(rows){
 const successes=rows.filter(x=>x.total>0&&!x.r.unplaced.length);
 const failures=rows.filter(x=>x.r.unplaced.length).sort((a,b)=>b.c.mentions-a.c.mentions||a.r.unplaced.length-b.r.unplaced.length);
 for(const high of failures){
  const low=successes.filter(x=>x.c.mentions<high.c.mentions).sort((a,b)=>b.c.mentions-a.c.mentions||a.volume-b.volume)[0];
  if(low)return {high,low,basis:'mentions'};
 }
 // Category ranks are a different source; only compare rank values both present.
 for(const high of failures.filter(x=>Number.isInteger(x.rank)).sort((a,b)=>a.rank-b.rank)){
  const low=successes.filter(x=>Number.isInteger(x.rank)&&x.rank>high.rank).sort((a,b)=>a.rank-b.rank)[0];
  if(low)return {high,low,basis:'category'};
 }
 return null;
}
function groupNames(items){const m=new Map();for(const i of items)m.set(i.name,(m.get(i.name)||0)+1);return [...m.entries()].map(([name,count])=>({name,count}));}
function minimumChange(bag,items,{maxTrials=54}={}){
 if(!C.validDims(bag)||!items.length)return null;
 let trials=0;
 const mandatory=items.filter(i=>!fitsAlone(bag,i.d));
 const mandatoryIds=new Set(mandatory.map(i=>i.id));
 const others=items.filter(i=>!mandatoryIds.has(i.id));
 const test=removed=>{
  if(trials>=maxTrials)return null;
  trials++;
  const ids=new Set(removed.map(i=>i.id));
  const remain=items.filter(i=>!ids.has(i.id));
  const result=C.pack(bag,remain);
  if(result.unplaced.length)return null;
  return {removed,remain,result,trials,exactLowerBound:removed.length===mandatory.length,mandatory:mandatory.slice()};
 };
 const base=test(mandatory);
 if(base)return base;
 // Test 1 then 2 extra removals, bounded. Largest volume first only orders tests.
 const ordered=others.slice().sort((a,b)=>C.vol(b.d)-C.vol(a.d));
 for(let i=0;i<ordered.length&&trials<maxTrials-1;i++){const r=test([...mandatory,ordered[i]]);if(r)return r;}
 for(let i=0;i<ordered.length&&trials<maxTrials-1;i++){
  for(let j=i+1;j<ordered.length&&trials<maxTrials-1;j++){const r=test([...mandatory,ordered[i],ordered[j]]);if(r)return r;}
 }
 // A verified subset produced by the packer gives a constructive, not optimal, plan.
 const r=C.pack(bag,items), ids=new Set(r.unplaced);
 if(!ids.size)return {removed:[],remain:items.slice(),result:r,trials,exactLowerBound:true,mandatory};
 // Keep the original successful placement of every retained item as a witness;
 // removing unplaced items cannot invalidate their coordinates.
 const removed=items.filter(i=>ids.has(i.id));
 return {removed,remain:items.filter(i=>!ids.has(i.id)),result:{placed:r.placed,unplaced:[]},trials,exactLowerBound:removed.length===mandatory.length,mandatory};
}
// A dimension what-if, not a claim that an object can physically compress.
function resizeScenario(bag,items,blocked,{step=.5,maxTrials=24}={}){
 if(!C.validDims(bag)||items.length>18||blocked.length!==1)return null;
 const it=blocked[0];
 if(!/(외투|의류|셔츠|바지|양말|수납팩|패딩|수건|의복|파우치)/.test(it.name))return null;
 const axis=it.d.indexOf(Math.min(...it.d)), old=it.d[axis], min=Math.max(.5,old*.6);
 let v=Math.floor((old-1e-6)/step)*step;
 for(let trials=0;v>=min-1e-7&&trials<maxTrials;trials++,v=Number((v-step).toFixed(4))){
  const d=it.d.slice();d[axis]=v;
  const changed=items.map(i=>i.id===it.id?{...i,d:d.slice()}:i);
  const r=C.pack(bag,changed);
  if(!r.unplaced.length)return {item:it,d,axis,old,value:v,delta:Number((old-v).toFixed(4)),items:changed,result:r,step};
 }
 return null;
}
function replacementOptions(bag,items,unplaced,travel,travelSpecs,{limit=4,maxTrials=20}={}){
 if(!C.validDims(bag)||!Array.isArray(unplaced))return [];
 let trials=0;const rows=[];
 for(const item of items.filter(i=>unplaced.includes(i.id))){
  const lower=item.name.toLowerCase();
  for(const g of travel.groups||[]){
   if(!(g.keywords||[]).some(w=>lower.includes(String(w).toLowerCase())))continue;
   for(const c of g.candidates||[]){
    const sp=travelSpecs.find(s=>s.id===c.slug||s.aliases?.includes(c.slug));
    if(!sp||!C.validDims(sp.dimensions)||!/^https:\/\//.test(sp.source||'')||C.vol(sp.dimensions)>=C.vol(item.d)||sp.name===item.name)continue;
    if(trials++>=maxTrials)return rows;
    const replacement={...item,name:g.label+' · '+sp.name,d:sp.dimensions.slice(),example:false};
    const r=C.pack(bag,items.map(i=>i.id===item.id?replacement:i));
    if(!r.unplaced.length){rows.push({item,replacement,c,g,sp,r});break;}
   }
   if(rows.length>=limit)return rows;
  }
 }
 return rows;
}
return {purposes,examples,expandExample,matches,eligible,rankRows,fitsAlone,counterexample,minimumChange,groupNames,resizeScenario,replacementOptions};
});
