const assert=require('node:assert/strict'), C=require('../public/packing.js');
const item=(id,d)=>({id,d});
function validate(bag,items,r){
  assert.equal(r.placed.length+r.unplaced.length,items.length);
  assert.equal(new Set([...r.placed.map(x=>x.id),...r.unplaced]).size,items.length);
  for(const b of r.placed){
    const other=r.placed.filter(x=>x.id!==b.id);
    assert(C.fits(bag,b,other));assert(C.supported(b,other));
    assert(C.orientations(items.find(i=>i.id===b.id).d).some(d=>d.join()==b.d.join()));
  }
}
const a=[item('1',[5,5,5]),item('2',[5,5,5]),item('3',[5,5,5]),item('4',[5,5,5])];
let bag=[10,10,5],r=C.pack(bag,a);validate(bag,a,r);assert.equal(r.unplaced.length,0);
bag=[5,5,5];r=C.pack(bag,a);validate(bag,a,r);assert.equal(r.unplaced.length,3);
bag=[4,6,3];r=C.pack(bag,[item('r',[3,4,6])]);validate(bag,[item('r',[3,4,6])],r);assert.equal(r.unplaced.length,0);
assert.equal(C.manual([10,10,10],a[0],a[0].d,9,9,[]),null);
assert(C.manual([10,10,10],a[0],a[0].d,0,0,[]));
const example=[item('shirt1',[25,18,4]),item('shirt2',[25,18,4]),item('pants',[27,22,5]),item('pouch',[19,11,7]),item('shoe1',[27,10,10]),item('shoe2',[27,10,10]),item('book',[19,13,3])];
for(const spec of require('../public/data/specs.json')){
 r=C.pack(spec.dimensions,example);validate(spec.dimensions,example,r);
 console.log(spec.name,'packed',r.placed.length,'unpacked',r.unplaced.length,'remaining L',((C.vol(spec.dimensions)-r.placed.reduce((s,b)=>s+C.vol(b.d),0))/1000).toFixed(2));
 assert.equal(r.unplaced.length,0);
}
for(let n=1;n<=15;n++){
 const list=Array.from({length:n},(_,i)=>item('i'+i,[1+(i*7+n)%12,1+(i*11+n)%10,1+(i*13+n)%8]));
 bag=[20,20,15];r=C.pack(bag,list);validate(bag,list,r);
}
console.log('All packing checks passed: rotations, bounds, no overlap, support, missing counts.');
