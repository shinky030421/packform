"""Build the offline preview and the runtime home template.
Run python build.py after changing source or captured data (Node.js, Pillow and Noto Sans CJK fonts are required).
"""
import datetime, html, json, os, subprocess, urllib.parse
from pathlib import Path

ROOT=Path(__file__).resolve().parent
PUB=ROOT/'public'
SRC=ROOT/'src'
ORIGIN=os.getenv('PACKFORM_ORIGIN','https://packform-public.vercel.app').rstrip('/')
DATA=PUB/'data'
def read(n):return json.loads((DATA/n).read_text(encoding='utf-8'))
def h(x):return html.escape(str(x),quote=True)
def urlslug(x):return urllib.parse.quote(str(x),safe='')
def qlink(slug):return 'https://www.genrank.com/ko-kr/q/'+urlslug(slug)
def elink(slug):return 'https://www.genrank.com/ko-kr/e/'+urlslug(slug)
def slink(url,label):return f'<a href="{h(url)}" target="_blank" rel="noopener">{h(label)}</a>'
def write(path,s):path.parent.mkdir(parents=True,exist_ok=True);path.write_text(s,encoding='utf-8')
def jsdata(obj):return json.dumps(obj,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
def size(d):return ' × '.join(f'{x:g}' for x in d)
def litre(n):return f'{n/1000:.2f}'
def measured(q):return f"측정 주 {q.get('week_start','미확인')} · API 수집본"
def spec_name(r):return r.get('spec',{}).get('name') or r['c']['name']
def kind(sp):return '제조사 내부 치수' if sp.get('kind')=='interior' else '내부 치수 추정 모델'
snapshot=read('genrank-snapshot.json');specs=read('specs.json');travel=read('travel-snapshot.json')
js="""const A=require('./src/analysis'),s=require('./public/data/genrank-snapshot.json'),sp=require('./public/data/specs.json'),items=A.expandExample('winter'); const q=s.questions.find(q=>q.slug===A.purposes.budget);const rows=A.rankRows(A.eligible(q,sp),items,s.rankings);const ce=A.counterexample(rows);console.log(JSON.stringify({purposes:A.purposes,rows,ce,items,scenario:A.resizeScenario(ce.high.d,items,ce.high.standaloneBlocked)}));"""
calc=json.loads(subprocess.check_output(['node','-e',js],cwd=ROOT,text=True))
slugs=list(calc['purposes'].values())
qs=[q for q in snapshot['questions'] if q['slug'] in slugs]
snapshot['questions']=qs
q=next(x for x in qs if x['slug']==calc['purposes']['budget'])
hi,lo=calc['ce']['high'],calc['ce']['low']
def option(r,success):
 c=r['c']; n=len(r['r']['placed']); t=r['total']; msg=f'{n}/{t}개 수납 확인' if success else f'{n}/{t}개 수납 · {t-n}개 미수납'
 return f'<article class="evidence-option"><small>GenRank 언급 대상: {h(c["name"])} · AI 응답 {c["mentions"]}개</small><strong>비교 모델: {h(spec_name(r))}</strong><div class="outcome {"good-text" if success else "bad-text"}">{msg}</div><p class="evidence-note">{size(r["d"])} cm · {h(kind(r["spec"]))}</p><a href="?purpose={urlslug(q["slug"])}&amp;candidate={urlslug(c["slug"])}">이 캐리어로 배치</a> · {slink(elink(c["slug"]),"GenRank.com")}</article>'
demo=f'<p class="evidence-headline">AI 추천이 높아도 내 짐에는 다른 답이 나옵니다.</p><p class="evidence-note">{h(q["text"])} · {h(measured(q))} · 겨울 여행 예시 7개</p><div class="evidence-compare">{option(hi,False)}{option(lo,True)}</div><p class="evidence-proof"><strong>차이가 난 이유:</strong> 겨울 외투 수납팩(32 × 42 × 22 cm)의 가장 짧은 변은 22 cm인 반면, {h(spec_name(hi))}의 내부 높이 모델은 {hi["d"][2]:g} cm입니다. 직각 회전으로도 넣을 수 없습니다. 가장 짧은 변을 {calc["scenario"]["value"]:g} cm로 가정하면 7개 모두 수납됩니다. 실제 압축 가능 여부는 직접 측정해야 합니다. {slink(qlink(q["slug"]),"질문 출처: GenRank.com")} · {slink(hi["spec"]["source"],"후보 A 치수 근거")} · {slink(lo["spec"]["source"],"후보 B 치수 근거")}</p>'
CSS=(SRC/'style.css').read_text()
nav=['<a href="./category/luggage.html">캐리어 및 여행가방 카테고리</a>']+['<a href="./purposes/'+urlslug(q['slug'])+'.html">'+h(q['text'])+'</a>' for q in qs+travel['groups']]
template=(SRC/'index.template.html').read_text()
for token,val in {'__ORIGIN__':ORIGIN,'/*__CSS__*/':CSS,'<!--__DEMO__-->':demo,'<!--__DEMO_SUMMARY__-->':f'AI 언급 {hi["c"]["mentions"]}회 → {lo["c"]["mentions"]}회 · 수납 {len(hi["r"]["placed"])}/{hi["total"]} → {len(lo["r"]["placed"])}/{lo["total"]}개','<!--__DIRECTORY__-->':''.join(nav),'/*__SNAPSHOT__*/':jsdata(snapshot),'/*__TRAVEL__*/':jsdata(travel),'/*__TRAVEL_SPECS__*/':jsdata(read('travel-specs.json')),'/*__SPECS__*/':jsdata(specs),'/*__PACKING__*/':(SRC/'packing.js').read_text(),'/*__ANALYSIS__*/':(SRC/'analysis.js').read_text(),'/*__APP__*/':(SRC/'app.js').read_text()}.items():template=template.replace(token,val)
# The HTML file is a local offline preview, NOT a deployed static homepage.
write(PUB/'data'/'home-template.txt',template)
write(ROOT/'preview.html',template)
write(PUB/'robots.txt',f'User-agent: *\nAllow: /\nSitemap: {ORIGIN}/sitemap.xml\n')
# Remove obsolete static pages so every public data URL reaches the runtime.
import shutil
for name in ('category','purposes','products','share'):
    path=PUB/name
    if path.is_dir():shutil.rmtree(path)
(PUB/'data'/'home-template.html').unlink(missing_ok=True)
for name in ('index.html','sitemap.xml','share.png'):
    (PUB/name).unlink(missing_ok=True)
print('Generated offline preview and runtime homepage template.')
