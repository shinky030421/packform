(function(root,factory){const core=factory();if(typeof module!=='undefined'&&module.exports)module.exports=core;else root.PackCore=core})(globalThis,function(){
const EPS=1e-7;
const vol=a=>a[0]*a[1]*a[2];
const orientations=d=>[d,[d[0],d[2],d[1]],[d[1],d[0],d[2]],[d[1],d[2],d[0]],[d[2],d[0],d[1]],[d[2],d[1],d[0]]].map(q=>q.slice()).filter((q,i,a)=>a.findIndex(k=>k.join(',')===q.join(','))===i);
const validDims=d=>Array.isArray(d)&&d.length===3&&d.every(v=>Number.isFinite(v)&&v>0);
const overlap=(a,b)=>[0,1,2].every(i=>a.p[i]<b.p[i]+b.d[i]-EPS&&a.p[i]+a.d[i]>b.p[i]+EPS);
function fits(bag,box,placed){return validDims(bag)&&validDims(box.d)&&box.p.every((v,i)=>v>=-EPS&&v+box.d[i]<=bag[i]+EPS)&&!placed.some(a=>overlap(a,box));}
function intersection(a,b,i){return Math.max(0,Math.min(a.p[i]+a.d[i],b.p[i]+b.d[i])-Math.max(a.p[i],b.p[i]));}
function supported(box,placed){if(box.p[2]<EPS)return true;let area=0;for(const b of placed)if(Math.abs(b.p[2]+b.d[2]-box.p[2])<EPS)area+=intersection(box,b,0)*intersection(box,b,1);return area>=box.d[0]*box.d[1]-EPS;}
function positions(placed){let xs=new Set([0]),ys=new Set([0]),zs=new Set([0]);for(const b of placed){xs.add(b.p[0]+b.d[0]);ys.add(b.p[1]+b.d[1]);zs.add(b.p[2]+b.d[2]);}const out=[];for(const z of [...zs].sort((a,b)=>a-b))for(const y of [...ys].sort((a,b)=>a-b))for(const x of [...xs].sort((a,b)=>a-b))out.push([x,y,z]);return out;}
function attempt(bag,items){const placed=[],unplaced=[];for(const item of items){let found;const os=orientations(item.d).sort((a,b)=>a[2]-b[2]||b[0]-a[0]);const ps=positions(placed);outer:for(const p of ps)for(const d of os){const box={id:item.id,p,d};if(fits(bag,box,placed)&&supported(box,placed)){found=box;break outer;}}if(found)placed.push(found);else unplaced.push(item.id);}return {placed,unplaced};}
function pack(bag,items){
 if(!validDims(bag)||items.some(i=>!validDims(i.d)))return {placed:[],unplaced:items.map(i=>i.id)};
 const orders=[items.slice().sort((a,b)=>vol(b.d)-vol(a.d)),items.slice().sort((a,b)=>Math.max(...b.d)-Math.max(...a.d)||vol(b.d)-vol(a.d)),items.slice().sort((a,b)=>b.d.slice().sort((x,y)=>y-x)[0]*b.d.slice().sort((x,y)=>y-x)[1]-a.d.slice().sort((x,y)=>y-x)[0]*a.d.slice().sort((x,y)=>y-x)[1]),items.slice()];
 let best=null;for(const order of orders){const r=attempt(bag,order);if(!best||r.placed.length>best.placed.length||(r.placed.length===best.placed.length&&r.placed.reduce((s,x)=>s+vol(x.d),0)>best.placed.reduce((s,x)=>s+vol(x.d),0)))best=r;if(!r.unplaced.length)break;}return best;
}
function manual(bag,item,d,x,y,placed){const other=placed.filter(b=>b.id!==item.id);const pxy=[Math.round(x*10)/10,Math.round(y*10)/10];const zs=[0,...other.map(b=>b.p[2]+b.d[2])].sort((a,b)=>a-b);for(const z of zs){let box={id:item.id,p:[...pxy,z],d:d.slice()};if(fits(bag,box,other)&&supported(box,other))return box;}return null;}
return {vol,orientations,validDims,overlap,fits,supported,pack,manual};
});
