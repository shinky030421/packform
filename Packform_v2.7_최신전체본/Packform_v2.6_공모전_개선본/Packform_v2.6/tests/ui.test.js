/* Executes the actual app in a minimal DOM/canvas event harness.
   This verifies event logic and displayed strings, not browser layout. */
const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'../preview.html'),'utf8');
const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
const nodes=new Map(),store=new Map(),docEvents={};
const fakeContext=new Proxy({}, {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
class El{
 constructor(tag,attrs={}){
  this.tagName=tag.toUpperCase();this.attrs=attrs;this.dataset={};Object.keys(attrs).filter(k=>k.startsWith('data-')).forEach(k=>this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=attrs[k]);this.events={};this.style={};this.hidden='hidden' in attrs;this.disabled='disabled' in attrs;this.value=attrs.value||'';this.checked='checked' in attrs;this.className=attrs.class||'';this.classList={toggle:(k,v)=>{},add:k=>{this.className+=' '+k},remove:k=>{this.className=this.className.replace(k,'')}};this._html='';this._text='';this.children=[];
 }
 addEventListener(k,f){(this.events[k]??=[]).push(f)}
 dispatch(k,p={}){for(const f of this.events[k]||[])f({target:this,preventDefault(){},stopPropagation(){},...p})}
 click(){this.dispatch('click')}
 setAttribute(k,v){this.attrs[k]=v}
 getAttribute(k){return this.attrs[k]}
 set textContent(t){this._text=String(t);this._html='';this.children=[]}
 get textContent(){return this._text||decode(this._html.replace(/<[^>]+>/g,''))}
 set innerHTML(s){for(const c of this.children)if(c.attrs.id)nodes.delete(c.attrs.id);this._html=s;this._text='';this.children=parse(s);if(this.tagName==='SELECT'){let options=this.children.filter(x=>x.tagName==='OPTION');this.value=options[0]?.value||''}}
 get innerHTML(){return this._html}
 querySelectorAll(sel){if(sel.startsWith('.'))return this.children.filter(x=>x.className.split(/\s+/).includes(sel.slice(1)));if(sel.startsWith('[')){return this.children.filter(x=>sel.slice(1,-1) in x.attrs)}return this.children.filter(x=>x.tagName.toLowerCase()===sel)}
 closest(){return dataStrip}
 getBoundingClientRect(){return {width:600,height:480,left:0,top:0}}
 getContext(){return fakeContext}
 appendChild(x){this.children.push(x);this._html+=x.innerHTML;return x}
 get offsetWidth(){return 100}
 setPointerCapture(){}
 scrollIntoView(){}
 focus(){}
 reset(){for(const id of ['itemName','itemW','itemL','itemH'])nodes.get(id).value='';nodes.get('itemQty').value='1'}
}
function parse(s){
 const out=[];for(const m of s.matchAll(/<([a-z][a-z0-9-]*)(\s[^<>]*?)?\s*\/?>/gi)){
  const attrs={};for(const v of (m[2]||'').matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)'|=([^\s>]+))?/g))attrs[v[1]]=decode(v[2]??v[3]??v[4]??'');
  const el=new El(m[1],attrs);if(attrs.id)nodes.set(attrs.id,el);out.push(el);
 }return out;
}
const dataStrip=new El('div');
function buildDOM(){nodes.clear();parse(html.split('<script')[0]);
for(const m of html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)){const e=new El('script',{id:m[1]});e._text=m[2];nodes.set(m[1],e)}
}
buildDOM();
const $=id=>nodes.get(id)||null;
const document={getElementById:$,addEventListener:(k,f)=>docEvents[k]=f,createElement:t=>new El(t)};
const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
const c={console,document,localStorage:storage,location:{protocol:'file:',search:''},URLSearchParams,ResizeObserver:class{observe(){}},setTimeout:()=>1,clearTimeout(){},window:null,URL,Blob,AbortController};c.window=c;c.globalThis=c;c.devicePixelRatio=1;
vm.createContext(c);for(const n of ['packing.js','analysis.js','app.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',n),'utf8'),c,{filename:n});
assert.equal($('evidenceFold').tagName,'DETAILS'); assert.match($('insightSummary').textContent,/수납 6\/7 → 7\/7개/);
assert.equal($('compare-section').tagName,'DETAILS'); assert.equal($('change-section').tagName,'SECTION'); assert.equal($('travel-section').tagName,'SECTION'); assert.equal($('compare-section').attrs.open,undefined); $('compareJump').click(); assert.equal($('compare-section').open,true);
assert.equal($('placedCount').textContent,'7개');assert.equal($('unplacedCount').textContent,'0개');assert.match($('insight').textContent,/AI 추천이 높아도/);assert.match($('apiState').textContent,/수집본 사용/);
assert.equal($('nextResultLink').hidden,false);assert.match($('nextResultLink').getAttribute('href'),/^https:\/\//);assert.equal($('nextResultAction').hidden,true);
const selected=$('bagSelect').value;
assert.equal($('panelDesign').hidden,false);assert.equal($('panelImprove').hidden,true);assert.equal($('panelTrip').hidden,true);
$('improveBtn').click();assert.equal($('panelImprove').hidden,false);assert.equal($('panelDesign').hidden,true);assert.match($('improveSummary').textContent,/7\/7개 배치/);
$('tabTrip').click();assert.equal($('panelTrip').hidden,false);assert.equal($('panelImprove').hidden,true);
$('tripToDesign').click();assert.equal($('panelDesign').hidden,false);assert.equal($('placedCount').textContent,'7개');assert.equal($('bagSelect').value,selected);
$('tabDesign').dispatch('keydown',{key:'ArrowRight'});assert.equal($('panelImprove').hidden,false);$('backToDesign').click();assert.equal($('panelDesign').hidden,false);
$('calculateBtn').click();assert.equal($('feedback').textContent,'O');
$('insight').querySelectorAll('[data-show-bag]')[0].click();assert.equal($('placedCount').textContent,'6개');assert.equal($('unplacedCount').textContent,'1개');assert.equal($('feedback').textContent,'');
$('calculateBtn').click();assert.equal($('feedback').textContent,'X');assert.match($('missingList').textContent,/겨울 외투 수납팩/);
assert.equal($('nextResultAction').hidden,false);assert.match($('nextResultAction').textContent,/전부 수납하는 후보로 변경/);assert.match($('nextResultText').textContent,/7\/7개/);
$('nextResultAction').click();assert.equal($('placedCount').textContent,'7개');assert.equal($('panelDesign').hidden,false);assert.equal($('nextResultLink').hidden,false);
$('insight').querySelectorAll('[data-show-bag]')[0].click();assert.equal($('placedCount').textContent,'6개');

$('improveBtn').click();assert.match($('improveSummary').textContent,/6\/7개 배치/);assert($('applyPlan'));$('applyPlan').click();assert.equal($('panelDesign').hidden,false);assert.equal($('placedCount').textContent,'6개');assert.equal($('unplacedCount').textContent,'0개');
$('undoPlan').click();assert.equal($('itemCount').textContent,'7');assert.equal($('unplacedCount').textContent,'1개');
$('tripName').value='검증 여행';$('saveBtn').click();assert.equal($('panelTrip').hidden,false);assert.match($('savedStatus').textContent,/검증 여행/);const id=JSON.parse(store.get('packform.trips.v2'))[0].id;
assert.equal($('packingChecklist').hidden,false);
assert.match($('checkProgress').textContent,/0\/7개 확인/);
let checks=$('checkItems').querySelectorAll('[data-check-key]');assert.equal(checks.length,7);checks[0].checked=true;checks[0].dispatch('change');
checks=$('checkItems').querySelectorAll('[data-check-key]');checks[1].checked=true;checks[1].dispatch('change');
assert.match($('checkProgress').textContent,/2\/7개 확인/);
assert.match($('resumePacking').textContent,/2\/7/);
$('checkReturn').click();checks=$('checkItems').querySelectorAll('[data-check-key]');assert.equal(checks.length,2);
checks[0].checked=true;checks[0].dispatch('change');assert.match($('checkProgress').textContent,/1\/2개 확인/);
const savedChecks=JSON.parse(store.get('packform.trips.v2'))[0].checks;
assert.equal(savedChecks.out.length,2);assert.equal(savedChecks.back.length,1);
buildDOM();vm.runInContext(fs.readFileSync(path.join(__dirname,'../src','app.js'),'utf8'),c,{filename:'app-reopen.js'});
assert.match($('resumePacking').textContent,/2\/7/);$('resumePacking').click();assert.equal($('panelTrip').hidden,false);assert.match($('checkProgress').textContent,/2\/7개 확인/);
$('checkReturn').click();assert.match($('checkProgress').textContent,/1\/2개 확인/);
$('checkOutbound').click();checks=$('checkItems').querySelectorAll('[data-check-key]');checks[0].checked=false;checks[0].dispatch('change');
$('checkReturn').click();assert.match($('checkProgress').textContent,/0\/1개 확인/);
console.log('Physical packing checklist: outbound/return separate, actual check state persists after fresh DOM reboot, unchecking outbound removes return eligibility.');
$('tripToDesign').click();$('clearBtn').click();assert.equal($('itemCount').textContent,'0');assert.equal($('nextResultAction').textContent,'짐 입력하기');$('nextResultAction').click();$('tabTrip').click();$('savedTrips').value=id;$('loadTrip').click();assert.equal($('panelDesign').hidden,false);assert.equal($('itemCount').textContent,'7');assert.equal($('unplacedCount').textContent,'1개');
$('viewBottom').click();assert.equal($('xrayLabel').hidden,false);$('viewIso').click();assert.equal($('xrayLabel').hidden,true);
$('bagSelect').value='manual';$('bagSelect').dispatch('change');$('bagW').value='40';$('bagL').value='50';$('bagH').value='30';$('applyBag').click();$('calculateBtn').click();assert.equal($('placedCount').textContent,'7개');assert.match($('decision').textContent,/새 캐리어를 살 필요는 없습니다/);assert.equal($('nextResultAction').textContent,'여행 저장 · 실제 짐 체크');assert.equal($('nextResultLink').hidden,true);
$('itemName').value='추가 시험 짐';$('itemW').value='1';$('itemL').value='1';$('itemH').value='1';$('itemQty').value='2';$('itemForm').dispatch('submit');assert.equal($('itemCount').textContent,'9');$('calculateBtn').click();assert.equal($('placedCount').textContent,'9개');
// Large item cannot fit any candidate; verify the direct route to a verified remedy.
$('itemName').value='매우 큰 검증 짐';$('itemW').value='150';$('itemL').value='150';$('itemH').value='150';$('itemQty').value='1';$('itemForm').dispatch('submit');$('calculateBtn').click();
assert.equal($('unplacedCount').textContent,'1개');
assert.equal($('nextResultAction').textContent,'미수납 해결안 확인');
assert.match($('nextResultText').textContent,/매우 큰 검증 짐/);
$('nextResultAction').click();assert.equal($('panelImprove').hidden,false);
$('applyPlan').click();assert.equal($('panelDesign').hidden,false);assert.equal($('unplacedCount').textContent,'0개');assert.equal($('itemCount').textContent,'9');
console.log('Next result action: source link, one-click fitting candidate, empty-input entry, manual success checklist, verified exclusion remedy and return to design passed.');
console.log('UI event harness: three tabs, selection preserved, applied improvement and loaded trip return to design, default demo, O/X only explicit auto, candidate switch, missing list, plan apply/undo, save/load, bottom view, own bag, quantity/add passed.');
(async()=>{
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const s=JSON.parse($('snapshot').textContent),tr=JSON.parse($('travelSnapshot').textContent);
 // Transport fixtures deliberately change the returned candidate counts; verify
 // the actual visible comparison follows those API values, not static constants.
 s.questions.forEach(q=>{q.data_origin='live';q.week_start='2026-12-27'});
 tr.groups.forEach(q=>{q.data_origin='live';q.week_start='2026-12-27'});
 s.week_start='2026-12-27';
 const q=s.questions.find(q=>q.slug==='budget-friendly-suitcases-ko');
 const high=q.candidates.find(x=>x.slug==='스위스밀리터리');assert(high);high.mentions=19;
 c.location.protocol='https:';
 let resolveFetch,slowCb;
 c.setTimeout=(f,ms)=>{if(ms===3000)slowCb=f;return 1};
 c.fetch=()=>new Promise(resolve=>resolveFetch=resolve);
 $('apiRefresh').click();slowCb();assert.match($('apiState').textContent,/응답이 느립니다/);
 resolveFetch({ok:true,json:async()=>({snapshot:s,travel:tr,state:'live',rankings_origin:'live',cache_seconds:3600,specs:[]})});await flush();
 assert.match($('apiState').textContent,/API 연결 확인/);
 assert.match($('recommendations').textContent,/19개/);
 assert.match($('apiStatus').textContent,/2026-12-27/);
 // New candidate and travel item are introduced by the next API response.
 const newBag={slug:'dynamic-bag-2027',name:'Dynamic bag 2027',mentions:25};
 const newTravel={slug:'dynamic-power-2027',name:'Dynamic power 2027',mentions:21};
 q.candidates=[newBag];tr.groups[0].candidates=[newTravel];
 const liveSpecs=[{id:newBag.slug,name:newBag.name,dimensions:[45,60,30],kind:'interior',basis:'fixture dimension',source:'https://example.test/bag'}];
 const liveTravelSpecs=[{id:newTravel.slug,name:newTravel.name,dimensions:[2,3,1],kind:'product',basis:'fixture dimension',source:'https://example.test/item'}];
 c.fetch=async()=>({ok:true,json:async()=>({snapshot:s,travel:tr,state:'live',rankings_origin:'live',cache_seconds:3600,specs:liveSpecs,travel_specs:liveTravelSpecs})});
 $('apiRefresh').click();await flush();
 assert.match($('recommendations').innerHTML,/products\/budget-friendly-suitcases-ko\/dynamic-bag-2027.html/);
 $('bagSelect').value=newBag.slug;$('bagSelect').dispatch('change');assert.match($('bagSource').textContent,/25개 응답/);
 assert.match($('travelRecs').innerHTML,/dynamic-power-2027/);
 newBag.mentions=31;liveSpecs[0].dimensions=[46,60,30];
 $('apiRefresh').click();await flush();
 assert.match($('bagSource').textContent,/31개 응답/);
 assert.equal(Number($('bagW').value),46);
 console.log('Dynamic new candidate, travel product, product link, updated selected-bag dimensions and mention count passed.');
 const empty=JSON.parse(JSON.stringify(s));empty.questions.find(q=>q.slug==='budget-friendly-suitcases-ko').candidates=[];
 c.fetch=async()=>({ok:true,json:async()=>({snapshot:empty,travel:tr,state:'partial',rankings_origin:'live',cache_seconds:3600,specs:[]})});
 $('apiRefresh').click();await flush();assert.match($('insight').textContent,/치수 근거가 있는 추천 후보가 없습니다/);assert.match($('apiStatus').textContent,/추천 결과 없음/);
 c.fetch=async()=>{throw Error('test network')};$('apiRefresh').click();await flush();assert.match($('apiState').textContent,/연결하지 못했습니다/);assert.match($('apiState').textContent,/직전 API 응답 유지/);
 // Run a new DOM with a controlled clock and a cached API record from 11:00 KST.
 buildDOM();c.location.protocol='https:';let clock=Date.parse('2026-12-24T02:10:00Z'),tick,requests=0;
 c.Date=class extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}};
 c.setInterval=(fn)=>{tick=fn;return 1;};
 c.fetch=async()=>{
  requests++;const initial=requests===1;
  return {ok:true,json:async()=>({snapshot:s,travel:tr,state:'live',live:true,rankings_origin:'live',cache_seconds:3600,specs:liveSpecs,travel_specs:liveTravelSpecs,
   last_successful_api_at: initial?'2026-12-24T02:00:00Z':new Date(clock).toISOString(),
   cache_expires_at: initial?'2026-12-24T03:00:00Z':new Date(clock+3600000).toISOString()})};
 };
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8'),c,{filename:'app.js'});await flush();
 assert.equal(requests,1);assert.equal($('apiRefresh').disabled,true);
 assert.match($('apiRefresh').textContent,/00:50:00/);
 assert.match($('apiTiming').textContent,/11:00:00 KST/);assert.match($('apiTiming').textContent,/11:10:00 KST/);
 $('apiRefresh').click();await flush();assert.equal(requests,1);
 clock=Date.parse('2026-12-24T02:59:59Z');tick();assert.match($('apiRefresh').textContent,/00:00:01/);assert.equal($('apiRefresh').disabled,true);
 clock=Date.parse('2026-12-24T03:00:00Z');tick();assert.equal($('apiRefresh').disabled,false);assert.equal($('apiRefresh').textContent,'최신 데이터 갱신');
 $('apiRefresh').click();await flush();assert.equal(requests,2);assert.match($('apiTiming').textContent,/12:00:00 KST/);assert.match($('apiRefresh').textContent,/01:00:00/);
 clock=Date.parse('2026-12-24T04:01:00Z');tick();await flush();assert.equal(requests,3);assert.match($('apiTiming').textContent,/13:01:00 KST/);
 console.log('Clock test passed: countdown of original cached response, no API request before expiry, button activates at expiry, new time after manual refresh, automatic refresh after one minute.');
 console.log('UI transport fixtures: slow, live changed API counts/week, empty candidate response and failed fetch visible.');
})().catch(e=>{console.error(e);process.exitCode=1});
