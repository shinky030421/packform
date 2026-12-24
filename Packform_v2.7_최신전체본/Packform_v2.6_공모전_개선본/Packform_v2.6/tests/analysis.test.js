const assert=require('node:assert/strict'), C=require('../src/packing'), A=require('../src/analysis');
const s=require('../public/data/genrank-snapshot.json'), specs=require('../public/data/specs.json'), travel=require('../public/data/travel-snapshot.json'), ts=require('../public/data/travel-specs.json');
const q=s.questions.find(q=>q.slug===A.purposes.budget), items=A.expandExample('winter'), rows=A.rankRows(A.eligible(q,specs),items,s.rankings), ce=A.counterexample(rows);
assert.equal(rows.length,3);assert.equal(ce.basis,'mentions');assert.equal(ce.high.c.mentions,2);assert.equal(ce.low.c.mentions,1);assert.equal(ce.high.r.placed.length,6);assert.equal(ce.low.r.placed.length,7);
assert.equal(ce.high.standaloneBlocked[0].name,'겨울 외투 수납팩');
assert.equal(ce.low.free,7787);
for(const r of rows)for(const p of r.r.placed){const others=r.r.placed.filter(x=>x.id!==p.id);assert(C.fits(r.d,p,others));assert(C.supported(p,others));}
const plan=A.minimumChange(ce.high.d,items);assert(plan.exactLowerBound);assert.equal(plan.removed.length,1);assert.equal(plan.remain.length,6);assert.equal(plan.result.placed.length,6);
const scenario=A.resizeScenario(ce.high.d,items,ce.high.standaloneBlocked);assert.equal(scenario.value,20.5);assert.equal(scenario.delta,1.5);assert.equal(scenario.result.placed.length,7);
assert.equal(A.counterexample(rows.map(r=>({...r,c:{...r.c,mentions:1},rank:null}))),null);
const fake={slug:'fake',candidates:[{slug:'unknown',name:'Unknown',mentions:99}]};
assert.deepEqual(A.eligible(fake,specs),[]);
const b=[10,10,5],it=[{id:'p',name:'보조배터리',d:[20,10,5]}];
const rep=A.replacementOptions(b,it,['p'],travel,ts);assert(rep.length>0);assert.equal(rep[0].r.unplaced.length,0);
assert.equal(A.replacementOptions(b,[{...it[0],name:'알 수 없는 짐'}],['p'],travel,ts).length,0);
const changed=A.rankRows(A.eligible(q,specs),items.filter(i=>i.name!=='겨울 외투 수납팩'),s.rankings);assert(changed.every(r=>r.r.unplaced.length===0));
console.log('Analysis: actual capture counterexample 2 vs 1, 6/7 vs 7/7; exact 1-item minimum, replacements, no unsupported products, tie handling, changed input passed.');
const many=Array.from({length:36},(_,i)=>({id:'m'+i,d:[1+i%7,2+i%6,1+i%5]}));console.time('36 items / sample 3 candidates');A.rankRows(A.eligible(q,specs),many);console.timeEnd('36 items / sample 3 candidates');
