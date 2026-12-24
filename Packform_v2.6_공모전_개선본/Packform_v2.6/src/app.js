'use strict';
(() => {
const $=id=>document.getElementById(id), core=window.PackCore, A=window.PackAnalysis;
let snapshot=JSON.parse($('snapshot').textContent), travel=JSON.parse($('travelSnapshot').textContent), specs=JSON.parse($('specs').textContent), travelSpecs=JSON.parse($('travelSpecs').textContent);
let bag=null, selectedCandidate='manual', items=[], placed=[], selected=null, rotation=0, mode='manual', nextId=1, resultState='idle', ghost=null, hasCompared=false, entered={}, lastTravel=false, editingId=null, bagKind='interior';
let lastRows=[], planUndo=null, apiBusy=false, apiMeta=null, firstDemo=true, revision=0;
let activeTab='design', nextAction=()=>{}, currentFix=null;
const baseSpecs=JSON.parse($('baseSpecs')?.textContent||$('specs').textContent), baseTravelSpecs=JSON.parse($('baseTravelSpecs')?.textContent||$('travelSpecs').textContent);
try{apiMeta=JSON.parse($('runtimeMeta')?.textContent||'null');}catch{}
const palette=['#9bafa0','#d4a27d','#889bb6','#c7b783','#af8da0','#899992','#d49e9a','#a3a7c6','#c8c3a9'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n.toFixed(2)).toLocaleString('ko-KR',{maximumFractionDigits:2});
const size=d=>d.map(fmt).join(' × ');
const litres=n=>fmt(n/1000)+' L';
const itemBy=id=>items.find(x=>x.id===id);
const specBy=slug=>specs.find(s=>(!s.purposes||s.purposes.includes($('purpose').value))&&(s.id===slug||s.aliases?.includes(slug)));
const specLabel=s=>s?.kind==='estimated'?'내부 치수 추정 모델':'제조사 내부 치수';
const specName=(c,s)=>s?.name||c.name;
const eligibleCandidates=()=>A.eligible(getQuestion(),specs,entered).map(x=>x.c);
const safeUrl=v=>typeof v==='string'&&v.startsWith('https://')?v:'';
const sourceLink=(s,label='치수 출처')=>safeUrl(s?.source)?'<a href="'+esc(s.source)+'" target="_blank" rel="noopener">'+label+' ↗</a>':'';

const getQuestion=()=>snapshot.questions.find(q=>q.slug===$('purpose').value);
const getCandidate=slug=>getQuestion()?.candidates.find(c=>c.slug===slug);
const productUrl=slug=>'https://www.genrank.com/ko-kr/e/'+encodeURIComponent(slug);
const questionUrl=slug=>'https://www.genrank.com/ko-kr/q/'+encodeURIComponent(slug);
const weekText=q=>q?.week_start?'측정 주 '+q.week_start:'측정 주 미확인';
const dataText=q=>q?.data_origin==='live'?'API 응답':q?.data_origin==='stale'?'직전 API 응답 · 갱신 실패':'API 수집본';
const questionLink=q=>q?'<a href="'+esc(questionUrl(q.slug))+'" target="_blank" rel="noopener">질문 출처: GenRank.com</a>':'';
const detailPath=(q,c)=>'/products/'+encodeURIComponent(q.slug)+'/'+encodeURIComponent(c.slug)+'.html';
const comparableRankings=q=>q?.week_start===snapshot.week_start&&(q?.data_origin||'snapshot')===(apiMeta?.rankings_origin||'snapshot')?(snapshot.rankings||[]):[];
const rankFor=slug=>(snapshot.rankings||[]).find(x=>x.slug===slug)?.rank;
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
 const q=getQuestion();const candidates=eligibleCandidates();const selectable=[...candidates,...(q?.candidates||[]).filter(c=>!candidates.some(x=>x.slug===c.slug))];
 $('bagSelect').innerHTML='<option value="manual">직접 입력 · 내가 가진 가방</option>'+selectable.map(c=>'<option value="'+esc(c.slug)+'">'+esc(specName(c,specBy(c.slug)))+' · '+(!getDims(c.slug)?'치수 입력 필요':specBy(c.slug)?.kind==='estimated'?'치수 모델':'치수 확인')+'</option>').join('');
 if(chooseDefault){const known=candidates.find(c=>specBy(c.slug)?.kind==='interior')||candidates[0];$('bagSelect').value=known?.slug||'manual';chooseCandidate();}
 else if(selectable.some(c=>c.slug===selectedCandidate))$('bagSelect').value=selectedCandidate;
 else $('bagSelect').value=selectedCandidate==='manual'?'manual':(candidates.find(c=>specBy(c.slug)?.kind==='interior')||candidates[0])?.slug||'manual';
 $('apiStatus').textContent=dataText(q)+' · '+weekText(q)+(q?.data_origin==='live'&&!q.candidates?.length?' · 응답에 추천 결과 없음':'');
 $('sourceQuestion').href=q?questionUrl(q.slug):'https://www.genrank.com/ko-kr/c/products-fashion-luggage';$('rankSource').href=q?questionUrl(q.slug):'https://www.genrank.com/ko-kr/c/products-fashion-luggage';$('rankSource').textContent='질문 원문 · 출처: GenRank.com';
}
function candidateSource(){
 const spec=specBy(selectedCandidate), c=getCandidate(selectedCandidate);
 const source=entered[selectedCandidate]?'사용자 입력 내부 치수 · 실제 측정값인지 확인하세요.':spec?esc(specLabel(spec))+' · '+sourceLink(spec)+(spec.kind==='estimated'?'<div class="source-note">공개 치수 '+size(spec.original_dimensions||spec.dimensions)+' cm'+(spec.capacity_l?' · 용량 '+fmt(spec.capacity_l)+' L':'')+'</div>':''):'내부 치수 미확인 · 직접 입력해야 합니다.';
 return source+'<br><a href="'+esc(productUrl(selectedCandidate))+'" target="_blank" rel="noopener">GenRank.com 추천 데이터 ↗</a>'+(c?' · '+esc(c.name)+' · '+c.mentions+'개 응답에서 언급 · '+esc(dataText(getQuestion()))+' · '+esc(weekText(getQuestion())):'');
}
function chooseCandidate(){
 selectedCandidate=$('bagSelect').value;bagKind=selectedCandidate==='manual'||entered[selectedCandidate]?'manual':specBy(selectedCandidate)?.kind||'unknown';
 if(selectedCandidate==='manual'){
  const d=entered.manual?.d||null;setFields(d);setBag(d,'직접 측정한 내부 치수를 입력하세요.');status('가방 내부 치수를 입력하고 적용하세요.');
 }else{
  const d=getDims(selectedCandidate);
  setFields(d);
  setBag(d,candidateSource());
  status(d?'짐을 추가하거나 자동 배치를 실행하세요.':'확인되지 않은 제품 치수는 입력 후 적용해야 합니다.');
 }
}
function applyBag(){
 firstDemo=false;revision++;const d=dimsFrom('bag');
 if(!core.validDims(d)||d.some(x=>x>300||x<.1)){status('가로·세로·높이를 0.1~300cm 사이로 입력하세요.');return;}
 entered[selectedCandidate]={d};bagKind='manual';
 setBag(d,'사용자가 입력한 내부 치수 · 실제 측정값 기준.'+(selectedCandidate!=='manual'?'<br><a href="'+esc(productUrl(selectedCandidate))+'" target="_blank" rel="noopener">GenRank.com ↗</a>':''));
 populateCandidates(false);if(selectedCandidate!=='manual')$('bagSource').innerHTML=candidateSource();status('가방 치수를 적용했습니다. 이전 배치는 해제되었습니다.');if(hasCompared)compare(false);
}
$('purpose').addEventListener('change',()=>{firstDemo=false;revision++;hasCompared=false;populateCandidates(true);if(bag&&items.length)autoPack(false);else compare(false);});
$('bagSelect').addEventListener('change',()=>{firstDemo=false;revision++;chooseCandidate();if(bag&&items.length)autoPack(false);else compare(false);});
$('applyBag').addEventListener('click',applyBag);
function addItem(name,d,count,example=false){
 if(!example){firstDemo=false;revision++;}clearFeedback();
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
function removeItem(id){firstDemo=false;revision++;clearFeedback();if(editingId===id)resetItemForm();items=items.filter(x=>x.id!==id);placed=cascadeSupport(placed.filter(b=>b.id!==id));if(selected===id)selected=null;ghost=null;resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();if(hasCompared)compare(false);}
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
function autoPack(showFlash=true){
 if(!bag){status('가방 내부 치수를 먼저 적용하세요.');return;}
 if(!items.length){status('짐을 먼저 추가하세요.');return;}
 setMode('auto');const result=core.pack(bag,items);placed=result.placed;resultState=result.unplaced.length?'partial':'success';lastTravel=resultState==='success';ghost=null;setView('iso');refresh();
 status(resultState==='success'?'자동 배치에서 모든 짐의 수납을 확인했습니다.':'이번 자동 배치에서 '+result.unplaced.length+'개가 미수납입니다. 다른 배치 가능성은 남아 있습니다.');
 compare(false);renderTravel();renderReplacement();renderTabContext();if(showFlash)flash(resultState==='success');
}
$('calculateBtn').addEventListener('click',()=>{firstDemo=false;autoPack(true);});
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
 renderNextAction();
}
function renderNextAction(rows=[],fix=null){
 const note=$('nextResultText'),button=$('nextResultAction'),link=$('nextResultLink');
 link.hidden=true;link.removeAttribute?.('href');link.setAttribute('href','');button.hidden=false;button.disabled=false;
 $('saveBtn').hidden=!items.length;$('improveBtn').hidden=!bag||!items.length;
 const set=(label,description,fn)=>{button.textContent=label;note.textContent=description;nextAction=fn;};
 const focusField=id=>{showTab('design');$(id).scrollIntoView({block:'center'});$(id).focus();};
 if(!bag){set('가방 내부 치수 입력','내부 치수가 있어야 수납 여부를 확인할 수 있습니다.',()=>focusField('bagW'));return;}
 if(!items.length){set('짐 입력하기','짐의 크기와 수량을 넣으면 수납을 계산합니다.',()=>focusField('itemName'));return;}
 if(placed.length===items.length){
  const sp=specBy(selectedCandidate),url=selectedCandidate!=='manual'?safeUrl(sp?.source):'';
  const sample=items.some(i=>i.example);
  if(url){
   note.textContent=(sample?'예시 짐 기준입니다. ':'')+(bagKind==='estimated'?'수납 모델이 맞습니다. 구매 전 실제 내부 치수를 확인하세요.':'배치를 확인했습니다. 구매 전 제품 정보를 확인하세요.');
   link.setAttribute('href',url);link.hidden=false;button.hidden=true;
  }else{
   set('여행 저장 · 실제 짐 체크',(sample?'예시 배치를 확인했습니다. 실제 짐은 수정할 수 있습니다.':'현재 짐의 배치를 확인했습니다. 실제로 넣을 물건을 체크하세요.'),()=>{saveTrip();showTab('trip');});
   $('saveBtn').hidden=true;
  }
  return;
 }
 if(resultState!=='partial'){set('전체 짐 자동 배치','입력한 짐의 회전과 배치 위치를 계산합니다.',()=>{firstDemo=false;autoPack(true);});return;}
 const alt=rows.find(r=>!r.r.unplaced.length&&r.c.slug!==selectedCandidate);
 if(alt){set('전부 수납하는 후보로 변경',rowName(alt)+'에서 '+items.length+'/'+items.length+'개 배치를 확인했습니다.',()=>activateBag(alt.c.slug));return;}
 if(fix?.removed?.length&&fix.remain?.length){
  set('미수납 해결안 확인',namesText(fix.removed)+' 제외 후 '+fix.remain.length+'/'+fix.remain.length+'개 배치를 확인했습니다.',()=>showTab('improve'));
  $('improveBtn').hidden=true;return;
 }
 const missing=items.find(i=>!isPlaced(i.id));
 if(missing){set('미수납 짐 수정',missing.name+'의 크기 또는 수량을 바꾸어 다시 계산하세요.',()=>{showTab('design');editItem(missing.id);$('my-items').scrollIntoView({block:'start'});});return;}
 set('짐 수정하기','가방·짐 치수를 확인하고 다시 계산하세요.',()=>focusField('itemName'));
}
$('nextResultAction').addEventListener('click',()=>nextAction());
function rowName(r){return specName(r.c,r.spec);}
function namesText(xs){return A.groupNames(xs).map(x=>x.name+(x.count>1?' '+x.count+'개':'')).join(', ');}
function makeRowButton(r){return '<button class="secondary" data-show-bag="'+esc(r.c.slug)+'">이 캐리어로 배치</button>';}
function activateBag(slug){
 if(!eligibleCandidates().some(c=>c.slug===slug))return;
 firstDemo=false;revision++;$('bagSelect').value=slug;chooseCandidate();autoPack(false);showTab('design');
}
function renderInsight(rows,q){
 const container=$('insight'), summary=$('insightSummary');
 if(!items.length){summary.textContent='짐을 추가하면 추천 검증 결과가 표시됩니다.';container.innerHTML='<p class="evidence-headline">내 짐으로 AI 추천을 검증하세요.</p><p class="evidence-note">짐 목록에 크기와 수량을 입력하거나 위에서 여행 예시를 불러오세요.</p><a href="#my-items">짐 입력하기</a>';return;}
 if(!rows.length){summary.textContent='치수 근거가 있는 추천 후보 없음';container.innerHTML='<p class="evidence-headline">치수 근거가 있는 추천 후보가 없습니다.</p><p class="evidence-note">질문의 최신 응답이 없거나 크기 정보를 확인하지 못한 후보입니다. 내 가방 내부 치수를 직접 입력해 배치할 수 있습니다.</p>'+questionLink(q);return;}
 const pass=rows.filter(r=>!r.r.unplaced.length), total=items.length, ce=A.counterexample(rows), sampleInfo=items.some(i=>i.example)?' · 예시 짐 포함 '+total+'개':' · 내 짐 '+total+'개';
 if(ce){
  const {high,low,basis}=ce, evidence=(r)=>'GenRank 언급 대상: '+r.c.name+' · '+(basis==='mentions'?'AI 응답 '+r.c.mentions+'개':'카테고리 '+r.rank+'위');
  summary.textContent=(basis==='mentions'?'AI 언급 '+high.c.mentions+'회 → '+low.c.mentions+'회':'AI 카테고리 '+high.rank+'위 → '+low.rank+'위')+' · 수납 '+high.r.placed.length+'/'+total+' → '+low.r.placed.length+'/'+total+'개';
  const block=high.standaloneBlocked.length?namesText(high.standaloneBlocked)+'은(는) 어떤 직각 방향으로도 '+rowName(high)+'의 내부 치수에 맞지 않습니다.':'더 많이 추천된 후보에서도 이번 탐색은 모든 짐의 배치를 찾지 못했습니다.';
  const sc=A.resizeScenario(high.d,items,high.standaloneBlocked);const proof=high.standaloneBlocked.length?'내부 치수 모델과 짐의 6방향 회전 검사로 확인했습니다.'+(sc?' '+sc.item.name+'의 가장 짧은 변을 '+fmt(sc.old)+' → '+fmt(sc.value)+' cm로 가정하면 '+total+'/'+total+'개가 배치됩니다.':''):'같은 짐과 동일한 배치 알고리즘으로 비교했습니다.';
  container.innerHTML='<p class="evidence-headline">AI 추천이 높아도 내 짐에는 다른 답이 나옵니다.</p><p class="evidence-note">'+esc(q.text)+' · '+esc(dataText(q))+' · '+esc(weekText(q))+' · '+rows.length+'개 치수 모델 비교'+sampleInfo+'</p><div class="evidence-compare"><article class="evidence-option"><small>'+esc(evidence(high))+'</small><strong>'+'비교 모델: '+esc(rowName(high))+'</strong><div class="outcome bad-text">'+high.r.placed.length+'/'+total+'개 수납 · '+high.r.unplaced.length+'개 미수납</div><p class="evidence-note">'+size(high.d)+' cm · '+esc(high.manual?'사용자 치수':specLabel(high.spec))+'</p><div class="evidence-actions">'+makeRowButton(high)+' <a href="'+esc(productUrl(high.c.slug))+'" target="_blank" rel="noopener">GenRank.com</a></div></article><article class="evidence-option"><small>'+esc(evidence(low))+'</small><strong>'+'비교 모델: '+esc(rowName(low))+'</strong><div class="outcome good-text">'+total+'/'+total+'개 수납 확인</div><p class="evidence-note">'+size(low.d)+' cm · '+esc(low.manual?'사용자 치수':specLabel(low.spec))+' · '+litres(low.free)+' 여유</p><div class="evidence-actions">'+makeRowButton(low)+' <a href="'+esc(productUrl(low.c.slug))+'" target="_blank" rel="noopener">GenRank.com</a></div></article></div><p class="evidence-proof"><strong>차이가 난 이유:</strong> '+esc(block)+' '+esc(proof)+' '+questionLink(q)+' · '+sourceLink(high.spec,'후보 A 치수 근거')+' · '+sourceLink(low.spec,'후보 B 치수 근거')+'</p>';
 }else{
  const best=rows[0],most=rows.slice().sort((a,b)=>b.c.mentions-a.c.mentions||a.c.slug.localeCompare(b.c.slug))[0];
  summary.textContent=pass.length?'전부 수납 가능한 후보 '+pass.length+'개 · 적합도 1위 '+best.r.placed.length+'/'+total+'개':'미수납 · 최선 탐색 결과 '+best.r.placed.length+'/'+total+'개';
  const extra=pass.length?pass.length+'개 후보에서 모두 수납하는 배치를 찾았습니다.':'이번 탐색에서 모든 짐을 수납한 후보가 없습니다.';
  const same=most.c.mentions===best.c.mentions?'언급 횟수가 같아 AI 언급 순위 역전으로 해석하지 않습니다.':!pass.length?'수납 가능한 대안을 확정할 수 없습니다.':'개인 수납 적합도와 AI의 언급 횟수는 기준이 다릅니다.';
  container.innerHTML='<p class="evidence-headline">'+(pass.length?'비교 후보 중 내 짐에 맞는 작은 캐리어를 확인했습니다.':'짐이나 캐리어 치수를 바꿔 다시 검증하세요.')+'</p><p class="evidence-note">'+esc(q.text)+' · '+esc(dataText(q))+' · '+esc(weekText(q))+sampleInfo+'</p><div class="evidence-compare"><article class="evidence-option"><small>AI 최다 언급 대상 중 하나: '+esc(most.c.name)+' · '+most.c.mentions+'개 응답</small><strong>'+esc(rowName(most))+'</strong><div class="outcome">'+most.r.placed.length+'/'+total+'개 수납</div><a href="'+esc(productUrl(most.c.slug))+'" target="_blank" rel="noopener">GenRank.com</a></article><article class="evidence-option"><small>내 짐 수납 적합도 1위</small><strong>'+esc(rowName(best))+'</strong><div class="outcome '+(pass.length?'good-text':'bad-text')+'">'+best.r.placed.length+'/'+total+'개 수납 · '+litres(best.volume)+'</div><div class="evidence-actions">'+makeRowButton(best)+' <a href="'+esc(productUrl(best.c.slug))+'" target="_blank" rel="noopener">GenRank.com</a></div></article></div><p class="evidence-proof">'+esc(extra+' '+same)+' '+questionLink(q)+'</p>';
 }
 container.querySelectorAll('[data-show-bag]').forEach(b=>b.addEventListener('click',()=>{activateBag(b.dataset.showBag);$('stage').scrollIntoView({block:'center',behavior:'smooth'});}));
}
function renderDecision(rows){
 const area=$('decision'), change=$('minChange'), q=getQuestion();currentFix=null;
 if(!items.length||!bag){area.innerHTML='';change.innerHTML='';return;}
 const current=core.pack(bag,items), own=selectedCandidate==='manual';
 const full=rows.find(x=>!x.r.unplaced.length);
 const tested=current.unplaced.length===0;
 let action=own?(tested?'내 가방에서 모든 짐의 배치를 확인했습니다. 이 수납 조건만 보면 새 캐리어를 살 필요는 없습니다.':'내 가방에서 일부 짐의 배치를 찾지 못했습니다. 짐 변경 또는 다른 후보와 비교할 수 있습니다.'):(tested?'선택한 캐리어에서 모든 짐의 배치가 확인됩니다. 치수 근거와 제품 정보를 확인한 뒤 결정하세요.':'선택한 캐리어에서 '+current.unplaced.length+'개 미수납입니다. 아래 대안이나 짐 변경을 검증하세요.');
 area.innerHTML='<strong>다음에 할 일</strong><div>'+esc(action)+'</div><div class="next-actions">'+(full&&full.c.slug!==selectedCandidate?'<button class="secondary" id="useBest">전부 수납하는 후보 보기</button>':'')+(selectedCandidate!=='manual'&&safeUrl(specBy(selectedCandidate)?.source)?'<a href="'+esc(specBy(selectedCandidate).source)+'" target="_blank" rel="noopener">제품 정보·치수 확인</a>':'')+'<a id="editFromImprove" href="#my-items">내 가방·짐 수정</a></div>';
 $('useBest')?.addEventListener('click',()=>activateBag(full.c.slug));
 $('editFromImprove')?.addEventListener('click',e=>{e.preventDefault();showTab('design');$('my-items').scrollIntoView({block:'start'});});
 const ce=A.counterexample(rows);
 const target=!tested?{d:bag,slug:selectedCandidate,name:own?'내 가방':rowName(rows.find(x=>x.c.slug===selectedCandidate)||{c:{name:'선택한 캐리어'}})}:ce?{d:ce.high.d,slug:ce.high.c.slug,name:rowName(ce.high)}:null;
 if(!target){change.innerHTML='';return;}
 const plan=A.minimumChange(target.d,items,{maxTrials:items.length>20?16:36});
 const scenario=A.resizeScenario(target.d,items,items.filter(i=>!A.fitsAlone(target.d,i.d)));
 if(!plan||!plan.removed.length||!plan.remain.length){change.innerHTML='';return;}
 if(!tested)currentFix=plan;
 const exact=plan.exactLowerBound?'개별 회전 검사에서 반드시 제외해야 하는 짐만 제거했습니다. 이 직육면체 모델에서 제거 개수의 하한과 일치합니다.':'검증된 배치를 찾기 위해 탐색한 제외 조합 중 하나입니다. 수학적인 전역 최소는 보장하지 않습니다.';
 change.innerHTML='<h3>짐을 최소한으로 변경하는 방법</h3><p><strong>'+esc(target.name)+'</strong>에 넣으려면 다음 '+plan.removed.length+'개를 제외하는 배치를 확인했습니다.</p><ul>'+A.groupNames(plan.removed).map(x=>'<li>'+esc(x.name)+' · '+x.count+'개</li>').join('')+'</ul><p class="good-text">제외 후 '+plan.remain.length+'/'+plan.remain.length+'개 수납 확인</p><p class="small muted">'+esc(exact)+'</p><button type="button" id="applyPlan" class="secondary full">이 제외 조건으로 배치</button>';
 $('applyPlan').addEventListener('click',()=>applyChange(target.slug,plan));
 if(scenario){
  const div=document.createElement('div');div.className='resize-scenario';
  div.innerHTML='<h3>짐을 빼지 않고 치수만 바꾸면?</h3><p><strong>'+esc(scenario.item.name)+'</strong> '+size(scenario.item.d)+' → '+size(scenario.d)+' cm</p><p class="good-text">'+fmt(scenario.delta)+' cm 줄이는 가상 조건에서 '+items.length+'/'+items.length+'개 수납 확인</p><p class="small muted">0.5 cm 단위로 탐색한 치수 변경 시나리오입니다. 실제 압축 가능 여부는 직접 측정하세요.</p><button class="secondary full" id="applyResize">이 치수로 가상 배치</button>';
  change.appendChild(div);
  $('applyResize')?.addEventListener('click',()=>{planUndo=makeTrip();items=scenario.items.map(i=>({...i,example:false}));placed=[];if(target.slug!=='manual'){ $('bagSelect').value=target.slug;chooseCandidate(); } firstDemo=false;revision++;autoPack(false);$('undoPlan').hidden=false;status('치수 변경 시나리오를 적용했습니다. 실제 측정 전에는 가상 조건으로만 사용하세요.');showTab('design');});
 }

}
function compare(showAll=true){
 if(!items.length){lastRows=[];$('recommendations').innerHTML='';renderInsight([],getQuestion());renderDecision([]);renderNextAction();renderTabContext();if(showAll)status('비교할 짐부터 추가하세요.');return;}
 hasCompared=true;const q=getQuestion();if(!q)return;
 const pool=A.eligible(q,specs,entered), excluded=q.candidates.length-pool.length;
 const rows=A.rankRows(pool,items,comparableRankings(q));lastRows=rows;
 $('recommendations').innerHTML='<div class="small muted" style="margin-top:8px">'+pool.length+'개 비교 · '+excluded+'개 제외 (치수 미확인·중복)</div>'+(rows.length?'<div class="recommendations-scroll">'+rows.map((r,i)=>{
 const {c,d,spec,rank,free}=r,best=i===0&&!r.r.unplaced.length;
 const kind=entered[c.slug]?'사용자 치수':specLabel(spec);
 const rejected=items.filter(x=>r.r.unplaced.includes(x.id));
 return '<article class="rec-option '+(best?'rec-best':'')+'"><strong>'+esc(rowName(r))+(best?' · 수납 기준 추천':'')+'</strong><div class="small muted">수납 적합도 '+r.fitRank+' · GenRank 언급 대상: '+esc(c.name)+' · AI 응답 '+c.mentions+'개'+(rank?' · 카테고리 '+rank+'위 ('+esc(snapshot.week_start||'측정 주 미확인')+')':'')+'</div><div class="small muted">'+esc(dataText(q))+' · '+esc(weekText(q))+'</div><div>'+size(d)+' cm · '+litres(r.volume)+'</div><div class="rec-dim-label">'+esc(kind)+'</div><div class="rec-fit '+(r.r.unplaced.length?'rec-unfit':'')+'">'+(r.r.unplaced.length?'이번 배치 '+r.r.unplaced.length+'개 미수납':'전부 수납 가능')+' · '+r.r.placed.length+'/'+items.length+'개</div>'+(rejected.length?'<div class="small muted">'+esc(namesText(rejected))+'</div>':'')+'<div>남은 부피 '+litres(free)+'</div><div class="rec-meta"><a href="'+esc(productUrl(c.slug))+'" target="_blank" rel="noopener">제품 출처: GenRank.com</a>'+questionLink(q)+sourceLink(spec)+'<a href="'+esc(detailPath(q,c))+'">제품 상세 비교</a></div><button class="secondary" data-choose="'+esc(c.slug)+'">이 가방으로 보기</button></article>';
 }).join('')+'</div>':'<div class="small muted">현재 치수 근거가 있는 추천 제품이 없습니다. 내 가방 치수를 직접 입력할 수 있습니다.</div>');
 $('recommendations').querySelectorAll('[data-choose]').forEach(b=>b.addEventListener('click',()=>activateBag(b.dataset.choose)));
 renderInsight(rows,q);renderDecision(rows);renderNextAction(rows,currentFix);renderTabContext();
 if(showAll)status(pool.length+'개 추천 후보를 같은 짐으로 비교했습니다.');
}
$('compareBtn').addEventListener('click',()=>compare(true));
$('compareJump').addEventListener('click',()=>{$('compare-section').open=true;});
function applyChange(slug,plan){
 planUndo=makeTrip();
 const ids=new Set(plan.removed.map(x=>x.id));
 items=items.filter(x=>!ids.has(x.id));selected=null;ghost=null;placed=[];
 if(slug!=='manual'&&eligibleCandidates().some(c=>c.slug===slug)){$('bagSelect').value=slug;chooseCandidate();}
 firstDemo=false;revision++;autoPack(false);$('undoPlan').hidden=false;status('제외 조건을 적용했습니다. 원래 짐을 복원할 수 있습니다.');showTab('design');
}
function renderReplacement(){
 const area=$('replaceRecs');
 if(!bag||!items.length||placed.length===items.length||resultState!=='partial'){area.innerHTML='';return;}
 const rows=A.replacementOptions(bag,items,items.filter(i=>!isPlaced(i.id)).map(i=>i.id),travel,travelSpecs);
 area.innerHTML='<h3>미수납 여행용품 대체 검증</h3>'+(rows.length?rows.map((x,i)=>'<div class="replace-card"><strong>'+esc(x.item.name)+' → '+esc(x.sp.name)+'</strong><div>'+size(x.item.d)+' → '+size(x.sp.dimensions)+' cm</div><div class="good-text">교체 후 '+items.length+'/'+items.length+'개 배치 확인</div><div class="small muted">'+esc(dataText(x.g))+' · '+esc(weekText(x.g))+' · '+esc(x.sp.basis)+'</div>'+questionLink(x.g)+' · <a href="'+esc(productUrl(x.c.slug))+'" target="_blank" rel="noopener">제품 출처: GenRank.com</a> · '+sourceLink(x.sp)+' · <a href="'+esc(detailPath(x.g,x.c))+'">제품 상세</a><button class="secondary" data-replace="'+i+'">이 제품으로 교체해 배치</button></div>').join(''):'<p class="small muted">미수납 짐과 같은 종류이며 치수 근거와 전체 수납을 확인할 수 있는 대체 제품이 없습니다.</p>');
 area.querySelectorAll('[data-replace]').forEach(b=>b.addEventListener('click',()=>{const x=rows[Number(b.dataset.replace)];if(!x)return;planUndo=makeTrip();items=items.map(i=>i.id===x.item.id?x.replacement:i);$('undoPlan').hidden=false;firstDemo=false;revision++;autoPack(false);showTab('design');}));
}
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
 $('travelRecs').innerHTML=rows.length?'<div class="small muted travel-free">남은 '+litres(remaining)+' · 각 후보는 개별 추가 기준</div>'+rows.map(({g,c,spec,free},i)=>'<div class="travel-option"><strong>'+esc(g.label)+'</strong><span>'+esc(spec.name||c.name)+'</span><div><b>'+size(spec.dimensions)+' cm</b></div><small>'+esc(spec.basis)+' · '+esc(dataText(g))+' · '+esc(weekText(g))+'</small><div class="travel-fit">추가 수납 가능 · 남은 '+litres(free)+'</div><div class="travel-meta"><a href="'+esc(productUrl(c.slug))+'" target="_blank" rel="noopener">제품 출처: GenRank.com</a>'+questionLink(g)+sourceLink(spec)+'<a href="'+esc(detailPath(g,c))+'">제품 상세</a></div><button class="secondary" data-travel-add="'+i+'">짐에 추가</button></div>').join(''):'<div class="small muted">'+(groups.length?'치수와 추가 배치 근거를 모두 충족하는 추천 여행용품이 없습니다.':'확인한 여행용품 종류는 모두 목록에 있습니다.')+'</div>';
 $('travelRecs').querySelectorAll('[data-travel-add]').forEach(b=>b.addEventListener('click',()=>{const row=rows[Number(b.dataset.travelAdd)];if(!row||items.length>=36)return;addItem(row.g.label+' · '+row.spec.name,row.spec.dimensions,1);autoPack(false);status('여행용품을 추가해 모든 짐의 수납을 다시 검증했습니다.');showTab('design');}));
}
function loadSample(key=$('sampleSelect').value){
 const ex=A.examples[key]||A.examples.winter;planUndo=null;$('undoPlan').hidden=true;
 clearFeedback();resetItemForm();items=[];placed=[];nextId=1;selected=null;rotation=0;ghost=null;resultState='idle';hasCompared=false;lastTravel=false;entered={};$('recommendations').innerHTML='';$('travelRecs').innerHTML='';$('replaceRecs').innerHTML='';$('tripName').value=ex.title.split(' · ')[0];$('purpose').value=ex.purpose;populateCandidates(true);
 ex.items.forEach(([n,d,q])=>addItem(n,d,q,true));
 const rows=A.rankRows(A.eligible(getQuestion(),specs,entered),items,comparableRankings(getQuestion()));
 if(rows[0]){$('bagSelect').value=rows[0].c.slug;chooseCandidate();}
 if(bag)autoPack(false);else compare(false);
 status(ex.title+' · 예시 짐 '+items.length+'개로 자동 배치한 결과입니다. 원하는 치수·수량으로 바꿔 보세요.');
}
$('sampleBtn').addEventListener('click',()=>{firstDemo=false;revision++;loadSample();});
$('clearBtn').addEventListener('click',()=>{firstDemo=false;revision++;planUndo=null;$('undoPlan').hidden=true;clearFeedback();resetItemForm();items=[];placed=[];selected=null;ghost=null;nextId=1;resultState='idle';hasCompared=false;lastTravel=false;$('recommendations').innerHTML='';$('travelRecs').innerHTML='';$('replaceRecs').innerHTML='';setMode('manual');setView('iso');refresh();compare(false);status('짐 목록과 배치를 초기화했습니다. 내 가방과 짐을 입력하세요.');$('my-items').scrollIntoView({block:'start'});});
const STORAGE='packform.trips.v2';
let checklistId=null,checklistPhase='out';
const itemSignature=i=>JSON.stringify([i.id,i.name,i.d]);
function validChecks(trip){
 const saved=trip?.checks||{}, keys=new Set((trip?.items||[]).map(itemSignature));
 const out=(Array.isArray(saved.out)?saved.out:[]).filter((k,i,a)=>keys.has(k)&&a.indexOf(k)===i);
 const back=(Array.isArray(saved.back)?saved.back:[]).filter((k,i,a)=>out.includes(k)&&a.indexOf(k)===i);
 return {out,back};
}
function renderResume(){
 const all=getTrips(), t=all.find(x=>x.id===checklistId)||all[0], b=$('resumePacking');
 b.hidden=!t;
 if(!t)return;
 const checks=validChecks(t), total=t.items?.length||0, back=checks.out.length>0&&checks.out.length===total;
 b.textContent=back?'돌아올 짐 '+checks.back.length+'/'+checks.out.length+' 확인':'짐 체크 '+checks.out.length+'/'+total+' 이어가기';
}
function renderChecklist(){
 const trip=getTrips().find(t=>t.id===checklistId), panel=$('packingChecklist');
 panel.hidden=!trip;renderResume();if(!trip)return;
 const checks=validChecks(trip), back=checklistPhase==='back', all=trip.items||[];
 const list=back?all.filter(i=>checks.out.includes(itemSignature(i))):all;
 const selected=back?checks.back:checks.out;
 $('checklistTitle').textContent=trip.name+' · 실제 짐 체크';
 $('checkOutbound').setAttribute('aria-pressed',String(!back));$('checkReturn').setAttribute('aria-pressed',String(back));
 $('checklistNote').textContent=back?'출발할 때 실제로 넣었다고 확인한 짐을 여행지에서 다시 챙겼는지 확인하세요.':'3D 배치와 별개입니다. 실제로 가방에 넣은 물건만 체크하세요.';
 $('checkProgress').textContent=selected.length+'/'+list.length+'개 확인 · '+(list.length-selected.length)+'개 남음'+(list.length&&selected.length===list.length?' · 확인 완료':'');
 $('checkItems').innerHTML=list.length?list.map(i=>{
  const k=itemSignature(i), name=i.name, count=all.slice(0,all.indexOf(i)+1).filter(x=>x.name===name).length;
  const label=all.filter(x=>x.name===name).length>1?name+' #'+count:name;
  return '<label class="check-item"><input type="checkbox" data-check-key="'+esc(k)+'" '+(selected.includes(k)?'checked':'')+'><span><strong>'+esc(label)+'</strong><small>'+size(i.d)+' cm</small></span></label>';
 }).join(''):'<p class="small muted">출발 짐 싸기에서 먼저 실제로 넣은 짐을 체크하세요.</p>';
 $('checkItems').querySelectorAll('[data-check-key]').forEach(input=>input.addEventListener('change',()=>{
  try{
   const trips=getTrips(),t=trips.find(t=>t.id===checklistId);if(!t)return;
   const c=validChecks(t), k=input.dataset.checkKey;
   if(!t.items.some(i=>itemSignature(i)===k)||(back&&!c.out.includes(k)))return;
   const field=back?'back':'out';c[field]=input.checked?[...new Set([...c[field],k])]:c[field].filter(x=>x!==k);
   if(!back&&!input.checked)c.back=c.back.filter(x=>x!==k);
   t.checks=c;localStorage.setItem(STORAGE,JSON.stringify(trips));
   $('checkSaveStatus').textContent='실제 짐 체크 상태를 저장했습니다.';renderChecklist();[...$('checkItems').querySelectorAll('[data-check-key]')].find(x=>x.dataset.checkKey===k)?.focus();
  }catch{
   $('checkSaveStatus').textContent='체크 상태를 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.';renderChecklist();
  }
 }));
}
function openChecklist(id,phase='out',scroll=false){
 checklistId=id;checklistPhase=phase;renderChecklist();
 if(scroll&&!$('packingChecklist').hidden){showTab('trip');$('packingChecklist').scrollIntoView({block:'start',behavior:'smooth'});}
}
$('checkOutbound').addEventListener('click',()=>{checklistPhase='out';renderChecklist();});
$('checkReturn').addEventListener('click',()=>{checklistPhase='back';renderChecklist();});
$('resumePacking').addEventListener('click',()=>{
 const t=getTrips().find(t=>t.id===checklistId)||getTrips()[0];if(!t)return;
 const c=validChecks(t);openChecklist(t.id,c.out.length&&c.out.length===t.items.length?'back':'out',true);
});
function makeTrip(){
 return {name:$('tripName').value.trim()||'내 여행',purpose:$('purpose').value,candidate:selectedCandidate,bag:bag?.slice()||null,bagKind,entered:JSON.parse(JSON.stringify(entered)),items:items.map(i=>({...i,d:i.d.slice()})),placed:placed.map(x=>({id:x.id,d:x.d.slice(),p:x.p.slice()})),resultState,savedAt:new Date().toISOString()};
}
function getTrips(){
 try{const v=JSON.parse(localStorage.getItem(STORAGE)||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'):[];}catch{return [];}
}
function loadTripOptions(selectedId){
 const all=getTrips();$('savedTrips').innerHTML='<option value="">'+(all.length?'저장한 여행 선택':'저장한 여행 없음')+'</option>'+all.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.savedAt?.substring(0,10)||'')+'</option>').join('');
 if(all.some(x=>x.id===selectedId))$('savedTrips').value=selectedId;
 $('loadTrip').disabled=$('deleteTrip').disabled=!$('savedTrips').value;renderResume();
}
function saveTrip(){
 if(!items.length){$('savedStatus').textContent='저장할 짐을 먼저 입력하세요.';return false;}
 try{
  const trip=makeTrip(),all=getTrips(),existing=all.find(x=>x.name===trip.name),id=existing?.id||'trip-'+Date.now();trip.id=id;trip.checks=validChecks({...trip,checks:existing?.checks});
  const updated=[trip,...all.filter(x=>x.id!==id)].slice(0,20);localStorage.setItem(STORAGE,JSON.stringify(updated));loadTripOptions(id);openChecklist(id);
  $('savedStatus').textContent=trip.name+' · '+items.length+'개 짐과 현재 '+placed.length+'개 배치를 저장했습니다. 이름이 같은 여행은 최신 내용으로 갱신됩니다.';
  status('현재 여행을 이 브라우저에 저장했습니다.');return true;
 }catch{$('savedStatus').textContent='이 브라우저에서 저장 공간을 사용할 수 없습니다. 계획을 파일로 내보내세요.';return false;}
}
function restoreTrip(trip){
 const valid=d=>core.validDims(d)&&d.every(x=>x>=.1&&x<=300);
 if(!trip||!Array.isArray(trip.items)||trip.items.length>36||trip.items.some(x=>!valid(x.d)||typeof x.name!=='string'||typeof x.id!=='string')||new Set(trip.items.map(x=>x.id)).size!==trip.items.length){$('savedStatus').textContent='저장 데이터가 올바르지 않습니다.';return false;}
 firstDemo=false;revision++;resetItemForm();clearFeedback();entered={};
 for(const [k,v] of Object.entries(trip.entered||{}))if(valid(v?.d))entered[k]={d:v.d.slice()};
 items=trip.items.map((x,i)=>({id:x.id,name:x.name.slice(0,80),d:x.d.slice(),color:palette[i%palette.length],group:i+1,index:1,total:1,example:!!x.example}));nextId=Math.max(0,...items.map(x=>Number(x.id.split('-').pop())||0))+1;
 $('purpose').value=Object.values(A.purposes).includes(trip.purpose)?trip.purpose:A.purposes.business;
 populateCandidates(false);let slug=eligibleCandidates().some(x=>x.slug===trip.candidate)?trip.candidate:'manual';
 if(valid(trip.bag)){if(slug==='manual'||!getDims(slug)||getDims(slug).some((x,i)=>Math.abs(x-trip.bag[i])>1e-6))entered[slug]={d:trip.bag.slice()};}
 $('bagSelect').value=slug;chooseCandidate();
 let accepted=[];
 if(bag&&Array.isArray(trip.placed)){
  for(const x of trip.placed){const item=itemBy(x.id);if(!item||accepted.some(p=>p.id===x.id)||!valid(x.d)||!Array.isArray(x.p)||x.p.length!==3||!x.p.every(Number.isFinite)||!core.orientations(item.d).some(o=>o.every((v,i)=>Math.abs(v-x.d[i])<1e-7)))continue;const b={id:x.id,d:x.d.slice(),p:x.p.slice()};if(core.fits(bag,b,accepted))accepted.push(b);}
  if(!accepted.every(x=>core.supported(x,accepted.filter(y=>y.id!==x.id))))accepted=[];
 }
 placed=accepted;resultState=placed.length===items.length&&items.length?'success':trip.resultState==='partial'?'partial':'idle';lastTravel=resultState==='success';$('tripName').value=String(trip.name||'내 여행').slice(0,50);setMode('auto');setView('iso');refresh();compare(false);renderTravel();renderReplacement();renderTabContext();return true;
}
$('saveTrip').addEventListener('click',saveTrip);$('saveBtn').addEventListener('click',()=>{saveTrip();showTab('trip');});
$('savedTrips').addEventListener('change',()=>{$('loadTrip').disabled=$('deleteTrip').disabled=!$('savedTrips').value;});
$('loadTrip').addEventListener('click',()=>{const trip=getTrips().find(x=>x.id===$('savedTrips').value);if(restoreTrip(trip)){ $('savedStatus').textContent=trip.name+'을 불러왔습니다. 저장했던 배치와 현재 후보 비교 결과를 확인할 수 있습니다.';status('저장한 여행을 불러왔습니다.');openChecklist(trip.id);showTab('design');}});
$('deleteTrip').addEventListener('click',()=>{try{localStorage.setItem(STORAGE,JSON.stringify(getTrips().filter(x=>x.id!==$('savedTrips').value)));loadTripOptions();if(!getTrips().some(t=>t.id===checklistId))checklistId=null;renderChecklist();$('savedStatus').textContent='선택한 여행을 저장함에서 삭제했습니다.';}catch{$('savedStatus').textContent='삭제하지 못했습니다.';}});
$('undoPlan').addEventListener('click',()=>{if(planUndo&&restoreTrip(planUndo)){planUndo=null;$('undoPlan').hidden=true;status('원래 짐과 배치를 복원했습니다.');}});
$('exportTrip').addEventListener('click',()=>{
 if(!bag||!items.length){$('savedStatus').textContent='내보낼 수납 계획이 없습니다.';return;}
 const t=makeTrip(), rows=lastRows, text=['Packform — '+t.name,'데이터 출처: GenRank.com',weekText(getQuestion()),'질문: '+questionUrl(getQuestion().slug),'가방: '+(selectedCandidate==='manual'?'내 가방':specName(getCandidate(selectedCandidate)||{name:selectedCandidate},specBy(selectedCandidate)))+' / '+size(bag)+' cm','배치 완료: '+placed.length+'/'+items.length,'남은 부피: '+litres(core.vol(bag)-placed.reduce((n,x)=>n+core.vol(x.d),0)),'','짐 목록:',...items.map(i=>'- '+i.name+' / '+size(i.d)+' cm / '+(isPlaced(i.id)?'수납':'미수납')),'','후보 비교:',...rows.map(r=>'- '+rowName(r)+' / '+r.r.placed.length+'/'+items.length+'개 / '+litres(r.volume)+' / '+productUrl(r.c.slug)),'','치수 모델·자동 배치 결과는 실제 제품의 실측 또는 수납 보증이 아닙니다.'].join('\n');
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.href=url;a.download='Packform-수납계획.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('savedStatus').textContent='현재 짐 목록과 배치·비교 결과를 텍스트 파일로 내보냈습니다.';
});
function renderTabContext(){
 const name=bag?(selectedCandidate==='manual'?'내 가방':specName(getCandidate(selectedCandidate)||{name:selectedCandidate},specBy(selectedCandidate))):'가방 치수 미입력';
 const free=bag?litres(Math.max(0,core.vol(bag)-placed.reduce((sum,b)=>sum+core.vol(b.d),0))):'—';
 const context=items.length?name+' · '+placed.length+'/'+items.length+'개 배치 · 남은 '+free:'수납 설계에서 짐을 입력하세요.';
 $('improveSummary').textContent=context;$('tripSummary').textContent=context;
 $('changeEmpty').hidden=!!$('minChange').innerHTML||!!$('decision').innerHTML;
 $('travelEmpty').hidden=!!$('travelRecs').innerHTML||!!$('replaceRecs').innerHTML;
}
function showTab(tab){
 const panels={design:['tabDesign','panelDesign'],improve:['tabImprove','panelImprove'],trip:['tabTrip','panelTrip']};
 if(!panels[tab])return;
 const changed=activeTab!==tab;activeTab=tab;
 for(const [key,[button,panel]] of Object.entries(panels)){
  const on=key===tab;$(button).setAttribute('aria-selected',String(on));$(button).setAttribute('tabindex',on?'0':'-1');$(panel).hidden=!on;
 }
 renderTabContext();
 if(changed){$('workspaceTabs').scrollIntoView({block:'start'});if(tab==='design'){fitWorkbench();resize();}}
}
function refresh(inventory=true){if(inventory)renderInventory();renderResults();updateManual();render();if(resultState!=='partial')$('replaceRecs').innerHTML='';renderTabContext();}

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
function placeAt(pt){clearFeedback();const b=candidateAt(pt);ghost=null;if(b){placed=[...placed.filter(x=>x.id!==selected),b];resultState='idle';lastTravel=false;$('travelRecs').innerHTML='';refresh();status(itemBy(selected).name+'을(를) 배치했습니다.');if(placed.length===items.length){lastTravel=true;renderTravel();}renderDecision(lastRows);renderNextAction(lastRows,currentFix);}else{status('해당 위치에 배치할 수 없습니다. 다른 위치나 방향을 선택하세요.');render();}}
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
function fitWorkbench(){
 if(activeTab!=='design')return;
 if(!Number.isFinite(window.innerHeight)||!window.matchMedia?.('(min-width: 931px)').matches)return;
 const top=$('workbench').getBoundingClientRect().top+(window.scrollY||0);
 $('workbench').style.setProperty('--workspace-height',Math.max(465,Math.min(750,Math.floor(window.innerHeight-top-12)))+'px');
}
if(window.matchMedia){
 new ResizeObserver(fitWorkbench).observe($('workbenchIntro'));
 new ResizeObserver(fitWorkbench).observe($('workspaceTabs'));
 window.addEventListener('resize',fitWorkbench);
 fitWorkbench();
}
const tabs=['design','improve','trip'],tabIds=['tabDesign','tabImprove','tabTrip'];
tabIds.forEach((id,i)=>{
 $(id).addEventListener('click',()=>showTab(tabs[i]));
 $(id).addEventListener('keydown',e=>{let n;if(e.key==='ArrowRight')n=(i+1)%3;else if(e.key==='ArrowLeft')n=(i+2)%3;else if(e.key==='Home')n=0;else if(e.key==='End')n=2;else return;e.preventDefault();showTab(tabs[n]);$(tabIds[n]).focus();});
});
$('improveBtn').addEventListener('click',()=>showTab('improve'));
$('backToDesign').addEventListener('click',()=>showTab('design'));
$('tripToDesign').addEventListener('click',()=>showTab('design'));
loadTripOptions();
const latestTrip=getTrips()[0];if(latestTrip){checklistId=latestTrip.id;const c=validChecks(latestTrip);checklistPhase=c.out.length&&c.out.length===latestTrip.items.length?'back':'out';renderChecklist();}
loadSample('winter');resize();refresh();
// Direct entry from dynamic comparison pages preserves the selected purpose/model.
const params=new URLSearchParams(location.search);
const routePurpose=params.get('purpose'), routeCandidate=params.get('candidate');
if(routePurpose&&Object.values(A.purposes).includes(routePurpose)){
 firstDemo=false;$('purpose').value=routePurpose;populateCandidates(true);
 if(getCandidate(routeCandidate)){$('bagSelect').value=routeCandidate;chooseCandidate();}else if(routeCandidate){$('bagSelect').value='manual';chooseCandidate();status('현재 추천 후보에서 제품을 확인 중입니다.');}
 if(bag)autoPack(false);else compare(false);
}
let pendingRoute=routeCandidate&&routePurpose?{slug:routeCandidate,purpose:routePurpose,revision}:null;
document.addEventListener('input',()=>{firstDemo=false;pendingRoute=null;});
let lastBrowserCheck=null, cacheExpiry=0, lastSuccessfulApi=apiMeta?.last_successful_api_at||null;
const kstTime=v=>{
 if(!v)return '미확인';
 const d=new Date(v);if(!Number.isFinite(d.getTime()))return '미확인';
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(d)+' KST';
};
function updateCacheControl(){
 const button=$('apiRefresh'), timing=$('apiTiming'), measurement=$('apiWeek');
 if(measurement)measurement.textContent='· '+weekText(getQuestion());
 const now=Date.now(), remaining=Math.max(0,Math.ceil((cacheExpiry-now)/1000));
 if(timing)timing.textContent='최근 성공 API 조회: '+kstTime(lastSuccessfulApi)+' · 내 확인: '+kstTime(lastBrowserCheck);
 button.setAttribute('aria-busy',String(apiBusy));
 if(apiBusy){button.disabled=true;button.textContent='API 확인 중';return;}
 if(!['http:','https:'].includes(location.protocol)){button.disabled=true;button.textContent='오프라인 수집본';return;}
 if(remaining){
  const pad=n=>String(n).padStart(2,'0');
  button.disabled=true;button.textContent='다음 갱신 '+pad(Math.floor(remaining/3600))+':'+pad(Math.floor(remaining%3600/60))+':'+pad(remaining%60);
 }else{button.disabled=false;button.textContent='최신 데이터 갱신';}
}
function setApiState(t,state='idle'){const el=$('apiState');el.textContent=t;el.closest('.data-strip').dataset.state=state;}
function refreshApi(){
 if(apiBusy)return;
 if(!['http:','https:'].includes(location.protocol)){setApiState('로컬 파일 모드 · '+weekText(getQuestion())+' API 수집본 사용. 실시간 API는 서버에서 실행됩니다.','error');updateCacheControl();return;}
 apiBusy=true;updateCacheControl();setApiState('GenRank 최신 API 응답 확인 중 · '+dataText(getQuestion())+'으로 먼저 계산합니다.');
 const slow=setTimeout(()=>setApiState('GenRank 응답이 느립니다. 기다리는 동안 저장된 측정 데이터로 계산할 수 있습니다.','error'),3000);
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),26000);
 fetch('/api/genrank',{signal:controller.signal,headers:{Accept:'application/json'}}).then(async r=>{
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=await r.json();
  if(!Array.isArray(data.snapshot?.questions)||!Array.isArray(data.travel?.groups))throw Error('invalid data');
  const keep=bag?.slice(), before=selectedCandidate, oldState=resultState, oldMode=mode;
  // If a different server instance returns only its bundled fallback, preserve
  // the browser's previously confirmed API data, but label it stale.
  const prior=new Map([...snapshot.questions,...travel.groups].map(q=>[q.slug,q]));
  let retained=false;
  for(const q of [...data.snapshot.questions,...data.travel.groups]){
   const old=prior.get(q.slug);if(q.data_origin==='snapshot'&&['live','stale'].includes(old?.data_origin)){Object.assign(q,old,{data_origin:'stale'});retained=true;}
  }
  if(data.rankings_origin==='snapshot'&&['live','stale'].includes(apiMeta?.rankings_origin)){
   data.snapshot.rankings=snapshot.rankings;data.snapshot.week_start=snapshot.week_start;data.rankings_origin='stale';retained=true;
  }
  if(retained){data.specs=[...specs,...(data.specs||[])];data.travel_specs=[...travelSpecs,...(data.travel_specs||[])];}
  // The expiry comes from the server as an absolute timestamp; a CDN hit must
  // not reset the full one- or three-hour countdown.
  lastBrowserCheck=new Date().toISOString();
  if(data.last_successful_api_at)lastSuccessfulApi=data.last_successful_api_at;
  else if(data.live===true&&data.checked_at)lastSuccessfulApi=data.checked_at;
  const serverExpiry=Date.parse(data.cache_expires_at||'');
  cacheExpiry=Number.isFinite(serverExpiry)?serverExpiry:0;
  apiMeta=data;snapshot=data.snapshot;travel=data.travel||travel;
  const merge=(base,extra)=>{const m=new Map(base.map(sp=>[sp.id,sp]));for(const sp of extra||[])if(core.validDims(sp.dimensions)&&safeUrl(sp.source))m.set(sp.id,sp);return [...m.values()];};
  specs=merge(baseSpecs,data.specs);travelSpecs=merge(baseTravelSpecs,data.travel_specs);
  populateCandidates(false);
  if(pendingRoute&&revision===pendingRoute.revision&&$('purpose').value===pendingRoute.purpose){
   const target=getCandidate(pendingRoute.slug);pendingRoute=null;
   if(target){$('bagSelect').value=target.slug;chooseCandidate();if(bag&&items.length)autoPack(false);else compare(false);}
   else{$('bagSelect').value='manual';chooseCandidate();compare(false);status('현재 추천 데이터에 해당 후보가 없습니다. 다른 후보를 선택하세요.');}
  }else if(firstDemo&&items.length){
   const rows=A.rankRows(A.eligible(getQuestion(),specs,entered),items,comparableRankings(getQuestion()));
   if(rows[0]){$('bagSelect').value=rows[0].c.slug;chooseCandidate();autoPack(false);}
   else if(keep){entered.manual={d:keep};$('bagSelect').value='manual';chooseCandidate();autoPack(false);}
  }else if(before!=='manual'&&!getCandidate(before)){
   if(keep)entered.manual={d:keep};$('bagSelect').value='manual';chooseCandidate();if(bag&&items.length)autoPack(false);else compare(false);status('이전 후보가 현재 추천 목록에서 제외되어 직접 입력 가방으로 전환했습니다.');
  }else{
   if(before!=='manual'&&getCandidate(before)&&!entered[before]&&JSON.stringify(keep||null)!==JSON.stringify(getDims(before)||null)){$('bagSelect').value=before;chooseCandidate();}
   if(oldState==='success'||oldState==='partial'||oldMode==='auto'){if(bag&&items.length)autoPack(false);else compare(false);}
   else{compare(false);if(lastTravel)renderTravel();}
  }
  if(selectedCandidate!=='manual'&&getCandidate(selectedCandidate))$('bagSource').innerHTML=candidateSource();
  const directory=$('detailDirectory');if(directory)directory.innerHTML='<h2>여행 목적별 캐리어 데이터</h2><a href="/category/luggage.html">캐리어 및 여행가방 카테고리</a>'+[...snapshot.questions,...travel.groups].map(q=>'<a href="/purposes/'+encodeURIComponent(q.slug)+'.html">'+esc(q.text)+'</a>').join('');
  if(data.state==='live'){setApiState('GenRank API 연결 확인 · 서버 캐시 '+Math.round((data.cache_seconds||3600)/60)+'분','live');}
  else if(data.state==='partial'){setApiState('GenRank API 일부 갱신 · 빈 응답 또는 수집본은 후보별로 표시합니다.','error');}
  else setApiState((data.message||'GenRank API 연결 실패')+' · '+dataText(getQuestion())+' 사용','error');
 }).catch(e=>{
  lastBrowserCheck=new Date().toISOString();
  setApiState((e.name==='AbortError'?'GenRank API 응답 시간 초과':'GenRank API에 연결하지 못했습니다.')+' · '+(['live','stale'].includes(getQuestion()?.data_origin)?'직전 API 응답 유지':'수집본 사용')+'','error');
 }).finally(()=>{clearTimeout(slow);clearTimeout(timeout);apiBusy=false;updateCacheControl();});
}
$('apiRefresh').addEventListener('click',()=>{if(!apiBusy&&Date.now()>=cacheExpiry)refreshApi();});refreshApi();
if(typeof setInterval==='function'&&['http:','https:'].includes(location.protocol)){
 setInterval(()=>{
  updateCacheControl();
  // At expiry the button becomes available immediately. Keep the page fresh
  // automatically after one minute if the visitor does not manually check.
  const now=Date.now(), checked=Date.parse(lastBrowserCheck||'')||now;
  if(!apiBusy&&cacheExpiry&&now>=cacheExpiry+60000&&now>=checked+60000)refreshApi();
 },1000);
}
})();
