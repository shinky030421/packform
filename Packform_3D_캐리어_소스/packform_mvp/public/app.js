'use strict';
(() => {
const $=id=>document.getElementById(id), core=window.PackCore;
let snapshot=JSON.parse($('snapshot').textContent), travel=JSON.parse($('travelSnapshot').textContent), specs=JSON.parse($('specs').textContent), travelSpecs=JSON.parse($('travelSpecs').textContent);
let bag=null, selectedCandidate='manual', items=[], placed=[], selected=null, rotation=0, mode='manual', nextId=1, resultState='idle', ghost=null, hasCompared=false, entered={}, lastTravel=false, editingId=null, bagKind='interior';
const palette=['#9bafa0','#d4a27d','#889bb6','#c7b783','#af8da0','#899992','#d49e9a','#a3a7c6','#c8c3a9'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n.toFixed(2)).toLocaleString('ko-KR',{maximumFractionDigits:2});
const size=d=>d.map(fmt).join(' × ');
const litres=n=>fmt(n/1000)+' L';
const itemBy=id=>items.find(x=>x.id===id);
const specBy=slug=>specs.find(s=>(!s.purposes||s.purposes.includes($('purpose').value))&&(s.id===slug||s.aliases?.includes(slug)));
const specLabel=s=>s?.kind==='estimated'?'내부 치수 추정 모델':'제조사 내부 치수';
const specName=(c,s)=>s?.name||c.name;
const eligibleCandidates=()=>{
 const seen=new Set();return (getQuestion()?.candidates||[]).filter(c=>{
  const s=specBy(c.slug),k=s?.model_key||c.slug;
  if(!getDims(c.slug)||seen.has(k))return false;seen.add(k);return true;
 });
};
const safeUrl=v=>typeof v==='string'&&v.startsWith('https://')?v:'';
const sourceLink=(s,label='치수 출처')=>safeUrl(s?.source)?'<a href="'+esc(s.source)+'" target="_blank" rel="noopener">'+label+' ↗</a>':'';

const getQuestion=()=>snapshot.questions.find(q=>q.slug===$('purpose').value);
const getCandidate=slug=>getQuestion()?.candidates.find(c=>c.slug===slug);
const productUrl=slug=>'https://www.genrank.com/ko-kr/e/'+encodeURIComponent(slug);
const rankFor=slug=>snapshot.rankings.find(x=>x.slug===slug)?.rank;
const dimsFrom=(prefix)=>['W','L','H'].map(k=>Number($(prefix+k).value));
const isPlaced=id=>placed.some(p=>p.id===id);
const getDims=slug=>entered[slug]?.d||specBy(slug)?.dimensions||null;
let feedbackTimeout;
function clearFeedback(){clearTimeout(feedbackTimeout);const box=$('feedback');box.className='feedback';box.textContent='';}
function flash(ok){const box=$('feedback');box.className='feedback '+(ok?'good':'bad');box.textContent=ok?'O':'X';void box.offsetWidth;box.classList.add('show');clearTimeout(feedbackTimeout);feedbackTimeout=setTimeout(()=>{box.classList.remove('show');box.textContent=''},1800);}
function status(t){$('status').textContent=t;}
function setFields(d){['W','L','H'].forEach((k,i)=>{$('bag'+k).value=d?Number(d[i].toFixed(6)):'';});}
function setBag(d,source){clearFeedback();bag=d?d.slice():null;placed=[];selected=null;rotation=0;resultState='idle';ghost=null;lastTravel=false;$('travelRecs').innerHTML='';$('bagSource').innerHTML=source||'';$('bagSizeText').textContent=d?size(d)+' cm':'내부 치수 필요';refresh();}
function populateCandidates(chooseDefault=false){
 const q=getQuestion();const candidates=eligibleCandidates();
 $('bagSelect').innerHTML='<option value="manual">직접 입력 · 내가 가진 가방</option>'+candidates.map(c=>'<option value="'+esc(c.slug)+'">'+esc(specName(c,specBy(c.slug)))+' · '+(specBy(c.slug)?.kind==='estimated'?'치수 모델':'치수 확인')+'</option>').join('');
 if(chooseDefault){const known=candidates.find(c=>specBy(c.slug)?.kind==='interior')||candidates[0];$('bagSelect').value=known?.slug||'manual';chooseCandidate();}
 else if(candidates.some(c=>c.slug===selectedCandidate))$('bagSelect').value=selectedCandidate;
 else $('bagSelect').value=selectedCandidate==='manual'?'manual':(candidates.find(c=>specBy(c.slug)?.kind==='interior')||candidates[0])?.slug||'manual';
 $('apiStatus').textContent=(snapshot.live?'API 연결 · ':'API 실제 데이터 저장본 · ')+(q?.week_start||snapshot.week_start||'측정 주 미확인');
}
function chooseCandidate(){
 selectedCandidate=$('bagSelect').value;bagKind=selectedCandidate==='manual'||entered[selectedCandidate]?'manual':specBy(selectedCandidate)?.kind||'unknown';
 if(selectedCandidate==='manual'){
  const d=entered.manual?.d||null;setFields(d);setBag(d,'직접 측정한 내부 치수를 입력하세요.');status('가방 내부 치수를 입력하고 적용하세요.');
 }else{
  const spec=specBy(selectedCandidate), d=getDims(selectedCandidate), c=getCandidate(selectedCandidate);
  setFields(d);
  const source=entered[selectedCandidate]?'사용자 입력 내부 치수 · 실제 측정값인지 확인하세요.':spec?esc(specLabel(spec))+' · '+sourceLink(spec)+(spec.kind==='estimated'?'<div class="source-note">공개 치수 '+size(spec.original_dimensions||spec.dimensions)+' cm'+(spec.capacity_l?' · 용량 '+fmt(spec.capacity_l)+' L':'')+'</div>':''):'내부 치수 미확인 · 직접 입력해야 합니다.';
  setBag(d,source);
  $('bagSource').innerHTML=source+'<br><a href="'+esc(productUrl(selectedCandidate))+'" target="_blank" rel="noopener">GenRank.com 추천 데이터 ↗</a>'+(c?' · '+c.mentions+'개 응답에서 언급':'');
  status(d?'짐을 추가하거나 자동 배치를 실행하세요.':'확인되지 않은 제품 치수는 입력 후 적용해야 합니다.');
 }
}
function applyBag(){
 const d=dimsFrom('bag');
 if(!core.validDims(d)||d.some(x=>x>300||x<.1)){status('가로·세로·높이를 0.1~300cm 사이로 입력하세요.');return;}
 entered[selectedCandidate]={d};bagKind='manual';
 setBag(d,'사용자가 입력한 내부 치수 · 실제 측정값 기준.'+(selectedCandidate!=='manual'?'<br><a href="'+esc(productUrl(selectedCandidate))+'" target="_blank" rel="noopener">GenRank.com ↗</a>':''));
 populateCandidates(false);status('가방 치수를 적용했습니다. 이전 배치는 해제되었습니다.');if(hasCompared)compare(false);
}
$('purpose').addEventListener('change',()=>{hasCompared=false;$('recommendations').innerHTML='';populateCandidates(true);});
$('bagSelect').addEventListener('change',chooseCandidate);
$('applyBag').addEventListener('click',applyBag);
function addItem(name,d,count,example=false){
 clearFeedback();
 const color=palette[(nextId-1)%palette.length], group=nextId;
 for(let i=0;i<count;i++)items.push({id:'item-'+nextId++,name,d:d.slice(),color,group,index:i+1,total:count,example});
 resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();if(hasCompared)compare(false);
}
function resetItemForm(){
 editingId=null;$('itemForm').reset();$('itemQty').value=1;
 $('itemSubmit').textContent='＋ 목록에 추가';$('editCancel').hidden=true;
}
function editItem(id){
 const item=itemBy(id);if(!item)return;
 clearFeedback();editingId=id;$('itemName').value=item.name;
 ['W','L','H'].forEach((k,i)=>{$('item'+k).value=item.d[i]});
 $('itemQty').value=1;$('itemSubmit').textContent='변경사항 적용';$('editCancel').hidden=false;
 $('itemName').focus();status(item.name+'의 이름·크기·수량을 수정하세요.');
}
$('editCancel').addEventListener('click',()=>{resetItemForm();status('짐 수정을 취소했습니다.');});
$('itemForm').addEventListener('submit',e=>{
 e.preventDefault();const name=$('itemName').value.trim(),d=dimsFrom('item'),qty=Number($('itemQty').value),old=itemBy(editingId);
 if(!name||!core.validDims(d)||d.some(x=>x>300||x<.1)||!Number.isInteger(qty)||qty<1||qty+items.length-(old?1:0)>36){status('짐 이름과 올바른 치수·수량을 입력하세요. 최대 36개입니다.');return;}
 if(old){
  const id=old.id;items=items.filter(i=>i.id!==id);placed=cascadeSupport(placed.filter(b=>b.id!==id));
  if(selected===id)selected=null;ghost=null;addItem(name,d,qty);status(name+' '+qty+'개로 수정했습니다.');
 }else{addItem(name,d,qty);status(name+' '+qty+'개를 가방 밖에 추가했습니다.');}
 resetItemForm();$('itemName').focus();
});
function cascadeSupport(list){let prev;do{prev=list.length;list=list.filter(p=>core.supported(p,list.filter(q=>q.id!==p.id)));}while(prev!==list.length);return list;}
function removeItem(id){clearFeedback();if(editingId===id)resetItemForm();items=items.filter(x=>x.id!==id);placed=cascadeSupport(placed.filter(b=>b.id!==id));if(selected===id)selected=null;ghost=null;resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();if(hasCompared)compare(false);}
function selectItem(id,top=true){const item=itemBy(id);if(!item)return;selected=id;rotation=0;const p=placed.find(b=>b.id===id);if(p){const os=core.orientations(item.d);const i=os.findIndex(d=>d.every((v,j)=>Math.abs(v-p.d[j])<1e-6));if(i>=0)rotation=i;}setMode('manual');if(top)setView('top');refresh();status('상단 보기에서 원하는 위치를 클릭하거나 짐을 끌어 옮기세요.');}
function renderInventory(){
 $('itemCount').textContent=items.length;const examples=items.filter(i=>i.example).length;$('sampleNotice').hidden=!examples;$('sampleNotice').textContent=examples?'예시 짐 '+examples+'개 · 수정 또는 삭제 가능':'';
 if(!items.length){$('inventoryList').innerHTML='<div class="empty-inv">짐의 크기와 수량을 입력하면 가방 밖에 나열됩니다.</div>';return;}
 $('inventoryList').innerHTML=items.map(item=>{
 const done=isPlaced(item.id),label=item.name+(item.total>1?' #'+item.index:'');
 return '<div class="inventory-row '+(item.id===selected?'selected':'')+'" draggable="true" data-id="'+item.id+'" tabindex="0" role="button" aria-label="'+esc(label)+' 선택"><span class="item-chip" style="background:'+item.color+'"></span><span class="item-info"><strong>'+esc(label)+'</strong><small>'+size(item.d)+' cm</small></span><span class="item-state '+(done?'done':'')+'">'+(done?'수납':'밖')+'</span><button class="edit-item" data-edit="'+item.id+'" aria-label="'+esc(label)+' 수정">수정</button><button class="trash" data-delete="'+item.id+'" aria-label="'+esc(label)+' 삭제">×</button></div>';
 }).join('');
 $('inventoryList').querySelectorAll('.inventory-row').forEach(row=>{
 row.addEventListener('click',e=>{if(!e.target.closest('button'))selectItem(row.dataset.id);});
 row.addEventListener('keydown',e=>{if(e.target===row&&['Enter',' '].includes(e.key)){e.preventDefault();selectItem(row.dataset.id)}});
 row.addEventListener('dragstart',e=>{selected=row.dataset.id;rotation=0;setMode('manual');setView('top');e.dataTransfer.setData('text/plain',row.dataset.id);e.dataTransfer.effectAllowed='move';refresh(false);});
 });
 $('inventoryList').querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();editItem(b.dataset.edit);}));
 $('inventoryList').querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',e=>{e.stopPropagation();removeItem(b.dataset.delete);}));
}
function setMode(m){if(m==='manual')clearFeedback();mode=m;$('manualMode').setAttribute('aria-pressed',String(m==='manual'));$('autoMode').setAttribute('aria-pressed',String(m==='auto'));if(m==='auto'){selected=null;ghost=null;}$('manualTools').hidden=m==='auto';updateManual();render();}
$('manualMode').addEventListener('click',()=>{setMode('manual');status('목록 또는 가방 밖의 짐을 선택하여 배치하세요.');});
$('autoMode').addEventListener('click',()=>{setMode('auto');status('자동 배치 실행 버튼을 누르면 모든 짐을 한 번에 검사합니다.');});
function updateManual(){
 const item=itemBy(selected),d=item?core.orientations(item.d)[rotation%core.orientations(item.d).length]:null;
 $('selectedText').textContent=item?item.name+(item.total>1?' #'+item.index:''):'짐을 선택하세요';
 $('selectedHelp').textContent=item?'현재 방향 '+size(d)+' cm · 상단 보기에서 위치 지정':'목록 또는 가방 밖 짐을 선택한 뒤 원하는 위치를 지정하세요.';
 $('rotateBtn').disabled=!item;$('removePlaced').disabled=!item||!isPlaced(item.id);
 canvas.classList.toggle('placing',!!item&&mode==='manual'&&viewName==='top');
 $('stageHelp').textContent=viewName==='top'&&item&&mode==='manual'?'선택한 짐을 클릭 또는 드래그하여 배치 · 다른 시점은 3D 버튼': '마우스 드래그로 시점 회전 · 휠로 확대/축소';
}
$('rotateBtn').addEventListener('click',()=>{const item=itemBy(selected);if(!item)return;rotation=(rotation+1)%core.orientations(item.d).length;ghost=null;setView('top');updateManual();render()});
$('removePlaced').addEventListener('click',()=>{if(!selected)return;const before=placed.length;placed=cascadeSupport(placed.filter(x=>x.id!==selected));resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();status(before-placed.length>1?'선택한 짐을 해제했고 지지면이 없어진 짐도 목록으로 돌렸습니다.':'선택한 짐을 가방 밖으로 이동했습니다.')});
function autoPack(){
 if(!bag){status('가방 내부 치수를 먼저 적용하세요.');return;}
 if(!items.length){status('짐을 먼저 추가하세요.');return;}
 setMode('auto');const result=core.pack(bag,items);placed=result.placed;resultState=result.unplaced.length?'partial':'success';lastTravel=resultState==='success';ghost=null;setView('iso');refresh();
 status(resultState==='success'?'자동 배치에서 모든 짐의 수납을 확인했습니다.':'이번 자동 배치에서 '+result.unplaced.length+'개가 미수납입니다. 다른 배치 가능성은 남아 있습니다.');
 compare(false);renderTravel();flash(lastTravel);
}
$('calculateBtn').addEventListener('click',autoPack);
function renderResults(){
 const used=placed.reduce((s,b)=>s+core.vol(b.d),0),cap=bag?core.vol(bag):null, pct=cap?Math.round(100*used/cap):0;
 $('percent').textContent=cap?pct:'—';$('meterFill').style.width=Math.max(0,Math.min(100,pct))+'%';$('litreText').textContent=litres(used)+' / '+(cap?litres(cap):'—');$('capacity').textContent=cap?litres(cap):'—';$('freeVolume').textContent=cap?litres(Math.max(0,cap-used)):'—';
 $('placedCount').textContent=placed.length+'개';$('unplacedCount').textContent=(items.length-placed.length)+'개';
 const message=$('resultMessage');message.className='result-message';
 if(!bag){$('resultFlag').textContent='치수 필요';message.textContent='이 제품의 내부 치수를 확인해 입력하면 계산할 수 있습니다.';}
 else if(!items.length){$('resultFlag').textContent='대기 중';message.textContent='짐을 추가하고 직접 배치하거나 자동 배치를 실행하세요.';}
 else if(placed.length===items.length){$('resultFlag').textContent='수납 확인';message.classList.add('good');message.textContent=(bagKind==='estimated'?'전부 수납 가능 (치수 모델 기준)':'전부 수납 가능')+' · 겹치지 않는 배치를 확인했습니다.';}
 else if(resultState==='partial'){$('resultFlag').textContent='일부 미수납';message.classList.add('warn');message.textContent='이번 자동 배치에서 일부 미수납. 알고리즘이 배치를 찾지 못했어도 다른 배치가 가능할 수 있습니다.';}
 else {$('resultFlag').textContent='배치 중';message.textContent='미배치 짐이 '+(items.length-placed.length)+'개 있습니다. 직접 배치하거나 자동 배치를 실행하세요.';}
 const groups=new Map();for(const i of items.filter(i=>!isPlaced(i.id)))groups.set(i.name,(groups.get(i.name)||0)+1);
 $('missingList').innerHTML=groups.size?'<strong>'+ (resultState==='partial'?'이번 자동 배치 미수납':'미배치 목록')+' · '+groups.size+'종 / '+(items.length-placed.length)+'개</strong>'+[...groups].map(([name,n])=>'<div><span>'+esc(name)+'</span><span>'+n+'개</span></div>').join(''):'';
}
function compare(showAll=true){
 if(!items.length){$('recommendations').innerHTML='';if(showAll)status('비교할 짐부터 추가하세요.');return;}
 hasCompared=true;const q=getQuestion();if(!q)return;
 const pool=eligibleCandidates(), excluded=q.candidates.length-pool.length;
 const rows=pool.map(c=>{
  const d=getDims(c.slug),spec=specBy(c.slug),r=core.pack(d,items),used=r.placed.reduce((sum,b)=>sum+core.vol(b.d),0),free=core.vol(d)-used;
  return {c,d,spec,r,free};
 }).sort((a,b)=>a.r.unplaced.length-b.r.unplaced.length||a.free-b.free||b.c.mentions-a.c.mentions);
 $('recommendations').innerHTML='<div class="small muted" style="margin-top:8px">'+pool.length+'개 비교 · '+excluded+'개 제외 (미확인·중복)</div>'+(rows.length?'<div class="recommendations-scroll">'+rows.map(({c,d,spec,r,free},i)=>{
 const rank=rankFor(c.slug),best=i===0&&!r.unplaced.length;
 const kind=entered[c.slug]?'사용자 치수':specLabel(spec);
 return '<div class="rec-option '+(best?'rec-best':'')+'"><strong>'+esc(specName(c,spec))+(best?' · 맞춤 추천':'')+'</strong><div class="small muted">GenRank '+c.mentions+'개 응답 언급'+(rank?' · 전체 '+rank+'위':'')+'</div><div>'+size(d)+' cm</div><div class="rec-dim-label">'+esc(kind)+'</div><div class="rec-fit '+(r.unplaced.length?'rec-unfit':'')+'">'+(r.unplaced.length?'이번 배치 '+r.unplaced.length+'개 미수납':'전부 수납 가능')+'</div><div>남은 부피 '+litres(free)+'</div><div class="rec-meta"><a href="'+esc(productUrl(c.slug))+'" target="_blank" rel="noopener">GenRank ↗</a>'+sourceLink(spec)+'</div><button class="secondary" data-choose="'+esc(c.slug)+'">이 가방으로 보기</button></div>';
 }).join('')+'</div>':'<div class="small muted">현재 치수 근거가 있는 추천 제품이 없습니다. 내 가방 치수를 직접 입력할 수 있습니다.</div>');
 $('recommendations').querySelectorAll('[data-choose]').forEach(b=>b.addEventListener('click',()=>{$('bagSelect').value=b.dataset.choose;chooseCandidate();if(bag)autoPack();}));
 if(showAll)status(pool.length+'개 추천 후보를 같은 짐으로 비교했습니다.');
}
$('compareBtn').addEventListener('click',()=>compare(true));
function renderTravel(){
 if(!lastTravel||!items.length||placed.length!==items.length||!bag){$('travelRecs').innerHTML='';return;}
 const names=items.map(x=>x.name.toLowerCase()).join(' '),groups=(travel.groups||[]).filter(g=>!(g.keywords||[]).some(w=>names.includes(w.toLowerCase())));
 const remaining=core.vol(bag)-placed.reduce((sum,b)=>sum+core.vol(b.d),0);
 const rows=[];
 for(const g of groups){
  if(items.length>=36)break;
  for(const c of g.candidates||[]){
   const spec=travelSpecs.find(s=>s.id===c.slug||s.aliases?.includes(c.slug));
   if(!spec||!safeUrl(spec.source)||!core.validDims(spec.dimensions)||core.vol(spec.dimensions)>remaining+1e-7)continue;
   const r=core.pack(bag,[...items,{id:'__travel_check__',d:spec.dimensions}]);
   if(r.unplaced.length)continue;
   rows.push({g,c,spec,free:remaining-core.vol(spec.dimensions)});break;
  }
 }
 $('travelRecs').innerHTML=rows.length?'<div class="small muted travel-free">남은 '+litres(remaining)+' · 각 후보는 개별 추가 기준</div>'+rows.map(({g,c,spec,free},i)=>'<div class="travel-option"><strong>'+esc(g.label)+'</strong><span>'+esc(spec.name||c.name)+'</span><div><b>'+size(spec.dimensions)+' cm</b></div><small>'+esc(spec.basis)+'</small><div class="travel-fit">추가 수납 가능 · 남은 '+litres(free)+'</div><div class="travel-meta"><a href="'+esc(productUrl(c.slug))+'" target="_blank" rel="noopener">GenRank ↗</a>'+sourceLink(spec)+'</div><button class="secondary" data-travel-add="'+i+'">짐에 추가</button></div>').join(''):'<div class="small muted">'+(groups.length?'치수와 추가 배치 근거를 모두 충족하는 추천 여행용품이 없습니다.':'확인한 여행용품 종류는 모두 목록에 있습니다.')+'</div>';
 $('travelRecs').querySelectorAll('[data-travel-add]').forEach(b=>b.addEventListener('click',()=>{const row=rows[Number(b.dataset.travelAdd)];if(!row||items.length>=36)return;addItem(row.g.label+' · '+row.spec.name,row.spec.dimensions,1);status('여행용품을 목록에 추가했습니다. 자동 배치를 실행하세요.');}));
}
function loadSample(){
 clearFeedback();resetItemForm();items=[];placed=[];nextId=1;selected=null;rotation=0;ghost=null;resultState='idle';hasCompared=false;lastTravel=false;$('recommendations').innerHTML='';$('travelRecs').innerHTML='';
 $('purpose').value='carry-suitcases-frequent-flyers-ko';populateCandidates(true);
 // Clearly labelled demonstration input — not manufacturer product dimensions.
 [['접은 셔츠',[25,18,4],2],['바지',[27,22,5],1],['세면 파우치',[19,11,7],1],['운동화',[27,10,10],2],['책',[19,13,3],1]].forEach(([n,d,q])=>addItem(n,d,q,true));
 setMode('manual');setView('iso');refresh();status('예시 짐 7개를 가방 밖에 나열했습니다. 자동 배치를 눌러 보세요.');
}
$('sampleBtn').addEventListener('click',loadSample);
$('clearBtn').addEventListener('click',()=>{clearFeedback();resetItemForm();items=[];placed=[];selected=null;ghost=null;nextId=1;resultState='idle';hasCompared=false;lastTravel=false;$('recommendations').innerHTML='';$('travelRecs').innerHTML='';setMode('manual');setView('iso');refresh();status('짐 목록과 배치를 초기화했습니다.');});
function refresh(inventory=true){if(inventory)renderInventory();renderResults();updateManual();render();}

// Technical 3D projection. Camera orbits a fixed point at the case centre.
const canvas=$('canvas'), ctx=canvas.getContext('2d');let cw=600,ch=480,ratio=1, az=.65, el=.56, zoom=1, viewName='iso', proj=null, presented=[],pointer=null, frame=null;
const PI=Math.PI, ORBIT_SENSITIVITY=.0022;
function setView(v){viewName=v;zoom=1;frame=null;if(v==='top'){az=0;el=PI/2;}else if(v==='bottom'){az=0;el=-PI/2;}else{az=.65;el=.56;viewName='iso';}ghost=null;updateManual();render();}
$('viewIso').addEventListener('click',()=>setView('iso'));$('viewTop').addEventListener('click',()=>setView('top'));$('viewBottom').addEventListener('click',()=>setView('bottom'));$('viewReset').addEventListener('click',()=>setView('iso'));$('showFree').addEventListener('change',render);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
function getScene(){
 const hasBag=!!bag, B=bag||[35,50,19], outside=items.filter(x=>!isPlaced(x.id)), tray=[];
 // Two shelves flank the stationary bag; the suitcase centre never changes with inventory.
 const gap=Math.max(4,B[0]*.13),shelves=[{edge:B[0]+gap,y:0,w:0,dir:1},{edge:-gap,y:0,w:0,dir:-1}];
 for(let i=0;i<outside.length;i++){const item=outside[i],d=item.d,s=shelves[i%2],g=.7;if(s.y+d[1]>Math.max(B[1],d[1])&&s.y>0){s.edge+=s.dir*(s.w+g);s.w=0;s.y=0;}tray.push({id:item.id,p:[s.dir>0?s.edge:s.edge-d[0],s.y,0],d:d.slice(),outside:true});s.y+=d[1]+g;s.w=Math.max(s.w,d[0]);}
 return {B,hasBag,tray};
}
function corners(p,d){return [[p[0],p[1],p[2]],[p[0]+d[0],p[1],p[2]],[p[0]+d[0],p[1]+d[1],p[2]],[p[0],p[1]+d[1],p[2]],[p[0],p[1],p[2]+d[2]],[p[0]+d[0],p[1],p[2]+d[2]],[p[0]+d[0],p[1]+d[1],p[2]+d[2]],[p[0],p[1]+d[1],p[2]+d[2]]]}
const facesDef=[{i:[0,3,2,1],n:[0,0,-1],shade:.76},{i:[4,5,6,7],n:[0,0,1],shade:1.15},{i:[0,1,5,4],n:[0,-1,0],shade:.88},{i:[1,2,6,5],n:[1,0,0],shade:.97},{i:[2,3,7,6],n:[0,1,0],shade:.85},{i:[3,0,4,7],n:[-1,0,0],shade:1.04}];
const edgeDef=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
function shade(hex,k){return '#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k)).toString(16).padStart(2,'0')).join('')}
function polygon(points,fill,stroke,width=1,dash=[]){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);}}
function line(a,b,color,w=1,dash=[]){ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);}
function boxEdges(box,color,dash=[],w=1){const cs=corners(box.p,box.d).map(proj.project);for(const [a,b] of edgeDef)line(cs[a],cs[b],color,w,dash);}
function freeBoxes(B,boxes){let spaces=[{p:[0,0,0],d:B.slice()}];for(const b of boxes){let next=[];for(const s of spaces){const a=s.p,e=s.p.map((v,i)=>v+s.d[i]),c=b.p,f=b.p.map((v,i)=>v+b.d[i]);const lo=a.map((v,i)=>Math.max(v,c[i])),hi=e.map((v,i)=>Math.min(v,f[i]));if(hi.some((v,i)=>v<=lo[i]+1e-7)){next.push(s);continue;}const emit=(l,h)=>{const d=h.map((v,i)=>v-l[i]);if(d.every(v=>v>1e-7))next.push({p:l,d})};
 emit(a,[lo[0],e[1],e[2]]);emit([hi[0],a[1],a[2]],e);
 emit([lo[0],a[1],a[2]],[hi[0],lo[1],e[2]]);emit([lo[0],hi[1],a[2]],[hi[0],e[1],e[2]]);
 emit([lo[0],lo[1],a[2]],[hi[0],hi[1],lo[2]]);emit([lo[0],lo[1],hi[2]],[hi[0],hi[1],e[2]]);
 }spaces=next;}return spaces;}
function resize(){const r=canvas.getBoundingClientRect();cw=r.width||600;ch=r.height||480;ratio=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(cw*ratio);canvas.height=Math.round(ch*ratio);frame=null;render();}
function render(){
 if(!ctx||!cw||!ch)return;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,cw,ch);
 // Static field keeps the object centre visually anchored; no camera panning.
 ctx.fillStyle='#edede6';ctx.fillRect(0,0,cw,ch);ctx.strokeStyle='#dfe0d6';ctx.lineWidth=.5;
 for(let i=0;i<cw;i+=24){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,ch);ctx.stroke()}for(let i=0;i<ch;i+=24){ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(cw,i);ctx.stroke()}
 const {B,hasBag,tray}=getScene();
 const pivot=B.map(x=>x/2),direction=[Math.sin(az)*Math.cos(el),Math.cos(az)*Math.cos(el),Math.sin(el)], right=[Math.cos(az),-Math.sin(az),0],up=[-Math.sin(az)*Math.sin(el),-Math.cos(az)*Math.sin(el),Math.cos(el)];
 const rel=p=>p.map((v,i)=>v-pivot[i]);const raw=p=>{let v=rel(p);return[dot(v,right),-dot(v,up),dot(v,direction)]};
 const points=[...corners([0,0,0],B),...tray.flatMap(b=>corners(b.p,b.d))].map(raw);
 const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
 const visualW=Math.max(80,cw-72),visualH=Math.max(80,ch-105);
 const frameKey=B.join(',')+'|'+tray.map(b=>b.id).join(',');
 if(!frame||frame.key!==frameKey){const base=Math.max(.02,Math.min(visualW/(2*Math.max(.5,Math.abs(minX),Math.abs(maxX))),visualH/(2*Math.max(.5,Math.abs(minY),Math.abs(maxY)))));frame={key:frameKey,base,cx:cw/2,cy:ch/2};}
 const sc=frame.base*zoom,cx=frame.cx,cy=frame.cy;
 proj={project:p=>{const a=raw(p);return[cx+a[0]*sc,cy+a[1]*sc,a[2]]},sc,cx,cy,pivot};
 const bottom=el<-.06;$('xrayLabel').hidden=!bottom;$('viewLabel').textContent=bottom?'하단 보기':viewName==='top'?'상단 평면':viewName==='iso'?'3D 시점':'자유 시점';
 const sceneFaces=[];presented=[];
 function addBox(box,hex,alpha=1,kind='item'){
  const verts=corners(box.p,box.d).map(proj.project);
  for(const f of facesDef){if(dot(f.n,direction)<-1e-7)continue;const pts=f.i.map(i=>verts[i]);const depth=pts.reduce((s,p)=>s+p[2],0)/4;sceneFaces.push({pts,depth,fill:shade(hex,f.shade),alpha,kind,id:box.id,box});}
 }
 function addPlane(points,fill,alpha,kind='shell'){const pts=points.map(proj.project);sceneFaces.push({pts,depth:pts.reduce((s,p)=>s+p[2],0)/pts.length,fill,alpha,kind});}
 if(hasBag){
  // open shell body, bottom and four sides rendered translucently, especially from below
  const [w,l,h]=B;
  addPlane([[0,0,0],[w,0,0],[w,l,0],[0,l,0]],'#a9ada2',bottom?.13:.62,'floor');
  for(const plane of [[[0,0,0],[w,0,0],[w,0,h],[0,0,h]],[[w,0,0],[w,l,0],[w,l,h],[w,0,h]],[[w,l,0],[0,l,0],[0,l,h],[w,l,h]],[[0,l,0],[0,0,0],[0,0,h],[0,l,h]]])addPlane(plane,'#676d61',bottom?.055:.105);
  // handle and wheel marks, outside capacity; simple design sketch.
  const handleWidth=w*.38, hx=(w-handleWidth)/2;
  addBox({p:[hx,-1.5,h*.3],d:[handleWidth,1.4,1]},'#555e54',.88,'shell');
  for(const x of [0,w-2])for(const y of [0,l-2])addBox({p:[x,y,-1.3],d:[2,2,1.3]},'#515a50',.84,'shell');
 }
 for(const b of placed){const i=itemBy(b.id);if(i)addBox(b,i.color,bottom?.36:1,'item');}
 for(const b of tray){const i=itemBy(b.id);if(i)addBox(b,i.color,1,'outside');}
 sceneFaces.sort((a,b)=>a.depth-b.depth);for(const f of sceneFaces){ctx.globalAlpha=f.alpha;polygon(f.pts,f.fill,f.kind==='item'||f.kind==='outside'?'#3b443b60':'#50594b55',.65);ctx.globalAlpha=1;if(f.id)presented.push(f);}
 if(hasBag){boxEdges({p:[0,0,0],d:B},bottom?'#66726688':'#505b50bd',[],1.5);
 const topPts=corners([0,0,0],B).map(proj.project);
 polygon([topPts[4],topPts[5],topPts[6],topPts[7]],null,bottom?'#6f7b6c65':'#37443b',bottom?.9:2);
 if(bottom){for(const b of placed)boxEdges(b,'#394c3d',[5,4],1.15);}
 if($('showFree').checked&&placed.length){const spaces=freeBoxes(B,placed).sort((a,b)=>core.vol(b.d)-core.vol(a.d)).slice(0,9);
 for(const b of spaces){const v=corners(b.p,b.d).map(proj.project);const f=facesDef[1];polygon(f.i.map(i=>v[i]),'#85aeb317',null);boxEdges(b,'#447d88a0',[3,4],.8);}}
 }
 if(ghost){boxEdges(ghost,'#b94e36', [5,4],1.8);}
 const sbox=[...placed,...tray].find(b=>b.id===selected);if(sbox)boxEdges(sbox,'#b94e36',[],1.8);
 // Small spatial labels: not a decorative metrics chart.
 ctx.font='10px system-ui, sans-serif';ctx.fillStyle='#505a50';ctx.textAlign='center';ctx.textBaseline='middle';
 if(hasBag){const p=proj.project([B[0]/2,0,0]);const q=proj.project([B[0]/2,B[1],0]);const pos=(p[1]>q[1]?p:q);ctx.fillText('캐리어 · '+fmt(B[0])+' × '+fmt(B[1])+' × '+fmt(B[2])+' cm',Math.min(cw-85,Math.max(85,pos[0])),Math.min(ch-55,pos[1]+17));}
 if(tray.length){const b=tray[0],p=proj.project([b.p[0]+b.d[0]/2,b.p[1],b.d[2]]);ctx.fillStyle='#666b62';ctx.fillText('가방 밖 '+tray.length+'개',Math.min(cw-45,Math.max(45,p[0])),Math.max(35,p[1]-14));}
 // label placed items where there is room, omit long names for tiny projected faces
 for(const b of [...placed,...tray]){const i=itemBy(b.id);if(!i)continue;const cp=proj.project([b.p[0]+b.d[0]/2,b.p[1]+b.d[1]/2,b.p[2]+b.d[2]]);if(sc*Math.min(b.d[0],b.d[1])>25){ctx.fillStyle='#303a31';ctx.font='10px system-ui, sans-serif';ctx.fillText(i.name.slice(0,9)+(i.total>1?' '+i.index:''),cp[0],cp[1]);}}
 if(!hasBag){ctx.fillStyle='#50584d';ctx.font='600 14px system-ui, sans-serif';ctx.fillText('캐리어 내부 치수를 입력하세요',cw/2,ch*.46);ctx.font='11px system-ui, sans-serif';ctx.fillStyle='#747c70';ctx.fillText('실제 제품의 치수를 임의로 설정하지 않습니다.',cw/2,ch*.46+22);}
}
function pointInPoly(pt,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){let a=poly[i],b=poly[j];if(((a[1]>pt[1])!==(b[1]>pt[1]))&&pt[0]<(b[0]-a[0])*(pt[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
const local=e=>{const r=canvas.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
function hit(pt){for(let i=presented.length-1;i>=0;i--){const f=presented[i];if(pointInPoly(pt,f.pts))return f.id;}return null;}
function candidateAt(pt){
 if(!bag||!selected||viewName!=='top'||!proj)return null;const item=itemBy(selected);if(!item)return null;
 const os=core.orientations(item.d),d=os[rotation%os.length];
 let x=(pt[0]-proj.cx)/proj.sc+bag[0]/2-d[0]/2,y=(pt[1]-proj.cy)/proj.sc+bag[1]/2-d[1]/2;
 if(x>-.5&&x<0)x=0;if(y>-.5&&y<0)y=0;
 if(x+d[0]>bag[0]&&x+d[0]-bag[0]<.5)x=bag[0]-d[0];if(y+d[1]>bag[1]&&y+d[1]-bag[1]<.5)y=bag[1]-d[1];
 const found=core.manual(bag,item,d,x,y,placed);
 if(found){const next=[...placed.filter(b=>b.id!==selected),found];if(next.every(b=>core.supported(b,next.filter(q=>q.id!==b.id))))return found;}
 return null;
}
function placeAt(pt){clearFeedback();const b=candidateAt(pt);ghost=null;if(b){placed=[...placed.filter(x=>x.id!==selected),b];resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();status(itemBy(selected).name+'을(를) 배치했습니다.');if(placed.length===items.length){lastTravel=true;renderTravel();}}else{status('해당 위치에 배치할 수 없습니다. 다른 위치나 방향을 선택하세요.');render();}}
canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.button!==2)return;const p=local(e),id=hit(p);let dragItem=false;
 if(mode==='manual'&&viewName==='top'&&e.button===0){if(id){selected=id;rotation=0;const pp=placed.find(x=>x.id===id);if(pp){const k=core.orientations(itemBy(id).d).findIndex(d=>d.every((v,i)=>Math.abs(v-pp.d[i])<1e-7));rotation=Math.max(k,0);}dragItem=true;refresh();}else if(selected)dragItem=true;}
 pointer={p,last:p,dist:0,id,dragItem,wasSelected:!!id};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{const p=local(e);if(!pointer){if(mode==='manual'&&viewName==='top'&&selected){ghost=candidateAt(p);render();}return;}
 const dx=p[0]-pointer.last[0],dy=p[1]-pointer.last[1];pointer.dist+=Math.hypot(dx,dy);pointer.last=p;
 if(pointer.dragItem){ghost=candidateAt(p);render();}else if(pointer.dist>3){az-=dx*ORBIT_SENSITIVITY;el=Math.max(-PI/2,Math.min(PI/2,el+dy*ORBIT_SENSITIVITY));viewName='free';ghost=null;updateManual();render();}
});
canvas.addEventListener('pointerup',e=>{if(!pointer)return;const p=local(e),old=pointer;pointer=null;
 if(old.dragItem&&(old.dist>4||!old.wasSelected)){placeAt(p);}
 else if(old.dist<=4&&old.id&&mode==='manual'){selectItem(old.id,true);}
 ghost=null;render();
});
canvas.addEventListener('pointercancel',()=>{pointer=null;ghost=null;render();});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.55,Math.min(2.5,zoom*Math.exp(-e.deltaY*.0015)));render();},{passive:false});
canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')az-=.15;if(e.key==='ArrowRight')az+=.15;if(e.key==='ArrowUp')el=Math.min(PI/2,el+.15);if(e.key==='ArrowDown')el=Math.max(-PI/2,el-.15);viewName='free';updateManual();render();});
canvas.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';if(viewName!=='top')setView('top');ghost=candidateAt(local(e));render();});
canvas.addEventListener('drop',e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain');if(itemBy(id)){selected=id;placeAt(local(e));}});
new ResizeObserver(resize).observe(canvas);
loadSample();resize();refresh();
if(location.protocol==='http:'||location.protocol==='https:'){
 fetch('/api/genrank',{signal:AbortSignal.timeout(12000)}).then(r=>{if(!r.ok)throw Error('unavailable');return r.json()}).then(data=>{
  if(data.snapshot?.questions?.length){snapshot=data.snapshot;snapshot.live=data.live===true;if(data.travel?.groups)travel=data.travel;if(Array.isArray(data.specs))for(const sp of data.specs)if(!specs.some(s=>s.id===sp.id)&&core.validDims(sp.dimensions))specs.push(sp);populateCandidates(false);if($('bagSelect').value!==selectedCandidate)chooseCandidate();if(hasCompared)compare(false);if(lastTravel)renderTravel();}
   if(data.live){
   fetch('/api/specs',{signal:AbortSignal.timeout(15000)}).then(r=>r.ok?r.json():null).then(extra=>{
    if(!Array.isArray(extra?.specs))return;
    for(const sp of extra.specs)if(!specs.some(s=>s.id===sp.id)&&core.validDims(sp.dimensions))specs.push(sp);
    populateCandidates(false);if(hasCompared)compare(false);
   }).catch(()=>{});
  }
 }).catch(()=>{});
}
})();
