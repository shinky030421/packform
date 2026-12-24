"""Render all public data views from one current GenRank payload."""
import datetime as dt
import html, io, json, os, re, urllib.parse
from .genrank_service import DATA, read
ORIGIN=os.getenv('PACKFORM_ORIGIN','https://packformv26.vercel.app').rstrip('/')
CAT='https://www.genrank.com/ko-kr/c/products-fashion-luggage'
def h(x):return html.escape(str(x),quote=True)
def enc(x):return urllib.parse.quote(str(x),safe='')
def link(url,label):return f'<a href="{h(url)}" target="_blank" rel="noopener">{h(label)}</a>'
def qurl(q):return 'https://www.genrank.com/ko-kr/q/'+enc(q['slug'])
def eurl(c):return 'https://www.genrank.com/ko-kr/e/'+enc(c['slug'])
def purpose(q):return '/purposes/'+enc(q['slug'])+'.html'
def product(q,c):return '/products/'+enc(q['slug'])+'/'+enc(c['slug'])+'.html'
def source(q):return {'live':'최신 API 응답','stale':'직전 API 응답 (갱신 실패)'}.get(q.get('data_origin'),'API 수집본 (실시간 데이터 아님)')
def week(q):return q.get('week_start') or '미확인'
def measured(q):return '측정 주 '+week(q)+' · '+source(q)
def size(d):return ' × '.join(f'{n:g}' for n in d)+' cm'
def groups(p):return p['snapshot']['questions']+p['travel']['groups']
def is_travel(p,q):return any(g['slug']==q['slug'] for g in p['travel']['groups'])
def merge_specs(base,extra):
    merged={s['id']:s for s in read(base)}
    for s in extra or []:merged[s['id']]=s
    return list(merged.values())
def specs(p,q):
    return merge_specs('travel-specs.json',p.get('travel_specs')) if is_travel(p,q) else merge_specs('specs.json',p.get('specs'))
def spec_for(p,q,c):
    return next((s for s in specs(p,q) if (not s.get('purposes') or q['slug'] in s['purposes']) and (c['slug']==s['id'] or c['slug'] in s.get('aliases',[]))),None)
def kind(s):return {'interior':'제조사 내부 치수','estimated':'내부 치수 추정 모델','product':'제품 치수','package':'제품 포장 치수'}.get(s.get('kind'),'공개 치수')
def share(path):
    if path=='/':return '/share.png'
    if path=='/category/luggage.html':return '/catalog-share/category.png'
    return '/catalog-share'+path[:-5]+'.png'
def kst(value):
    if not value:return '미확인'
    try:return dt.datetime.fromisoformat(value).astimezone(dt.timezone(dt.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M:%S KST')
    except (ValueError,TypeError):return '미확인'
def status(p):
    return '<p class="note">'+h(p['message'])+' · API 확인 시각 '+h(kst(p.get('checked_at')))+' · 최근 성공한 API 조회 '+h(kst(p.get('last_successful_api_at')))+'</p>'
def app_link(p,q,c=None):
    if is_travel(p,q):return '/'
    return '/?purpose='+enc(q['slug'])+('&candidate='+enc(c['slug']) if c else '')
def ranking(p,q,c):
    s=p['snapshot']
    if is_travel(p,q) or q.get('week_start')!=s.get('week_start') or q.get('data_origin')!=p.get('rankings_origin'):return ''
    row=next((r for r in s.get('rankings',[]) if r.get('slug')==c['slug']),None)
    return ' · 카테고리 '+str(row['rank'])+'위' if row else ''
CSS='''body{background:#f5f4ef;color:#252823;font-family:system-ui,sans-serif;margin:0}main{max-width:820px;margin:auto;padding:30px 20px 60px}header{border-bottom:1px solid #dddcd2;padding:18px max(20px,calc((100% - 820px)/2));display:flex;align-items:center;justify-content:space-between;gap:16px}header a{color:#252823;font-weight:700;text-decoration:none}header strong{font-size:21px}h1{font-size:clamp(24px,5vw,36px);letter-spacing:-1px;line-height:1.35}h2{font-size:19px}p,li{line-height:1.75}a{color:#803a28;text-underline-offset:3px;overflow-wrap:anywhere}.cta{display:inline-block;padding:12px 16px;background:#a5422c;color:#fff;text-decoration:none;font-weight:700;border-radius:4px;margin:8px 0}article{border-top:1px solid #dcdcd2;padding:14px 0}small,.sub,.note{color:#61645e;font-size:13px}article strong{font-size:18px;display:block}footer{border-top:1px solid #dcdcd2;padding-top:16px;margin-top:24px;font-size:13px}dl{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:18px;background:#fff}dd{margin:0;font-weight:700}nav{margin:10px 0;line-height:1.8}'''
def page(path,title,desc,body):
    title+=' | Packform'
    return f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{h(title)}</title><meta name="description" content="{h(desc)}"><link rel="canonical" href="{h(ORIGIN+path)}"><meta property="og:type" content="website"><meta property="og:title" content="{h(title)}"><meta property="og:description" content="{h(desc)}"><meta property="og:image" content="{h(ORIGIN+share(path))}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><style>{CSS}</style></head><body><header><a href="/"><strong>packform.</strong></a>{link(CAT,"출처: GenRank.com")}</header><main>{body}<footer>출처: {link(CAT,"GenRank.com")} · 추정 치수는 실측값이 아니며 실제 수납을 보장하지 않습니다.</footer></main></body></html>'
def jsondata(obj):return json.dumps(obj,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
def home(p):
    template=(DATA/'home-template.txt').read_text(encoding='utf-8')
    rows=groups(p)
    # Replace the offline capture with the actual current server payload, including
    # all dimension evidence. Browser immediately runs the original packing algorithm.
    for id,obj in [('snapshot',p['snapshot']),('travelSnapshot',p['travel']),('specs',merge_specs('specs.json',p.get('specs'))),('travelSpecs',merge_specs('travel-specs.json',p.get('travel_specs')))]:
        pattern=r'(<script type="application/json" id="'+id+r'">).*?(</script>)'
        template=re.sub(pattern,lambda m:m[1]+jsondata(obj)+m[2],template,count=1,flags=re.S)
    marker='<script type="application/json" id="runtimeMeta">'+jsondata({'state':p['state'],'rankings_origin':p['rankings_origin'],'cache_seconds':p['cache_seconds'],'message':p['message'],'checked_at':p.get('checked_at'),'last_successful_api_at':p.get('last_successful_api_at'),'cache_expires_at':p.get('cache_expires_at'),'live':p.get('live',False)})+'</script>'
    template=template.replace('<script type="application/json" id="snapshot">',marker+'<script type="application/json" id="snapshot">',1)
    q=next((q for q in rows if q['slug']=='budget-friendly-suitcases-ko'),rows[0])
    cands=q.get('candidates',[])
    # Snapshot comparison proof is valid only for the original offline snapshot.
    # Render fresh candidates on the first HTML; JS computes the packing comparison.
    summary=measured(q)+' · '+str(len(cands))+'개 언급 대상'
    content='<p class="evidence-headline">'+h(q['text'])+'</p><p class="evidence-note">'+h(summary)+' · 겨울 여행 예시 짐으로 수납 비교</p>'+''.join('<p><a href="'+h(product(q,c))+'">'+h(c['name'])+'</a> · AI 응답 '+h(c['mentions'])+'개'+h(ranking(p,q,c))+' · '+link(eurl(c),'출처: GenRank.com')+'</p>' for c in cands[:3])+status(p)
    template=re.sub(r'(<span id="insightSummary"[^>]*>).*?</span>',lambda m:m[1]+h(summary)+'</span>',template,count=1,flags=re.S)
    template=re.sub(r'(<div id="insight"[^>]*>).*?(</div></div></details>)',lambda m:m[1]+content+m[2],template,count=1,flags=re.S)
    # No static question text in the navigation.
    template=re.sub(r'(<nav [^>]*class="detail-nav"[^>]*><h2>.*?</h2>).*?</nav>',lambda m:m[1]+'<a href="/category/luggage.html">캐리어 및 여행가방 카테고리</a>'+''.join('<a href="'+h(purpose(g))+'">'+h(g['text'])+'</a>' for g in rows)+'</nav>',template,count=1,flags=re.S)
    template=re.sub(r'(<span id="apiStatus"[^>]*>).*?</span>',lambda m:m[1]+h(measured(q))+'</span>',template,count=1,flags=re.S)
    template=re.sub(r'(<span id="apiState"[^>]*>).*?</span>',lambda m:m[1]+h(p['message'])+'</span>',template,count=1,flags=re.S)
    template=re.sub(r'(<span id="apiTiming"[^>]*>).*?</span>',lambda m:m[1]+h('최근 성공한 API 조회: '+kst(p.get('last_successful_api_at')))+' 통신 확인 중</span>',template,count=1,flags=re.S)
    # Ensure configured origin is used in the first HTML as well as detail views.
    template=re.sub(r'(<link rel="canonical" href=")[^"]*(")',lambda m:m[1]+h(ORIGIN+'/')+m[2],template,count=1)
    template=re.sub(r'(<meta property="og:image" content=")[^"]*(")',lambda m:m[1]+h(ORIGIN+'/share.png')+m[2],template,count=1)
    return template
def locate(path,p):
    raw=urllib.parse.unquote(path)
    for q in groups(p):
        if raw==urllib.parse.unquote(purpose(q)):return q,None
        for c in q.get('candidates',[]):
            if raw==urllib.parse.unquote(product(q,c)):return q,c
    return None,None
def card_info(path,p,q=None,c=None):
    if path=='/' or path=='/category/luggage.html':
        return ('캐리어 추천 및 수납 설계' if path=='/' else '캐리어 및 여행가방','GenRank · '+measured({'week_start':p['snapshot'].get('week_start'),'data_origin':p['rankings_origin']}),[(g['text'],str(len(g.get('candidates',[])))+'개 · '+week(g)) for g in p['snapshot']['questions']])
    if c:
        sp=spec_for(p,q,c)
        return (c['name'],measured(q),[('AI 응답 언급',str(c['mentions'])+'개'+ranking(p,q,c)),('치수 근거',size(sp['dimensions']) if sp else '미확인'),('질문',q['text'])])
    return (q['text'],measured(q),[(a['name'],'AI 응답 '+str(a['mentions'])+'개') for a in q.get('candidates',[])[:4]])
def png(info):
    from PIL import Image,ImageDraw,ImageFont
    im=Image.new('RGB',(1200,630),'#f5f4ef');d=ImageDraw.Draw(im)
    font=lambda n:ImageFont.truetype(str(DATA/'share-font.otf'),n)
    def draw(x,y,t,n,color,width=1080):
        f=font(n);t=str(t)
        if d.textlength(t,font=f)>width:
            while t and d.textlength(t+'…',font=f)>width:t=t[:-1]
            t+='…'
        d.text((x,y),t,font=f,fill=color)
    title,sub,rows=info
    draw(60,32,'packform.',30,'#a5422c');draw(60,96,title,44,'#252823');draw(60,166,sub,24,'#64645e')
    for i,(k,v) in enumerate(rows[:4]):
        y=230+i*81;d.line((60,y,1140,y),fill='#dcdcd2',width=2);draw(60,y+18,k,25,'#252823',650);draw(735,y+18,v,23,'#803a28',405)
    draw(60,585,'출처: GenRank.com · 수납 결과는 짐과 치수 모델에 따라 달라집니다.',19,'#64645e')
    out=io.BytesIO();im.save(out,format='PNG');return out.getvalue()
def render(path,p):
    # All routes, including social previews and sitemap, resolve against current data.
    if path=='/api/genrank':return 200,'application/json; charset=utf-8',jsondata(p).encode()
    if path=='/':return 200,'text/html; charset=utf-8',home(p).encode()
    if path=='/sitemap.xml':
        paths=['/','/category/luggage.html']+[purpose(q) for q in groups(p)]+[product(q,c) for q in groups(p) for c in q.get('candidates',[])]
        body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join('<url><loc>'+h(ORIGIN+x)+'</loc></url>' for x in dict.fromkeys(paths))+'</urlset>'
        return 200,'application/xml; charset=utf-8',body.encode()
    image=path=='/share.png' or path.startswith('/catalog-share/')
    target=('/' if path=='/share.png' else '/category/luggage.html' if path=='/catalog-share/category.png' else path[len('/catalog-share'):-4]+'.html') if image else path
    q,c=locate(target,p)
    if image:
        if target in ('/','/category/luggage.html') or q:return 200,'image/png',png(card_info(target,p,q,c))
        return 404,'text/plain; charset=utf-8','현재 데이터에 없는 공유 이미지입니다.'.encode()
    if target=='/category/luggage.html':
        title='캐리어 및 여행가방 — 목적별 추천 데이터'
        desc='GenRank 측정 주 '+str(p['snapshot'].get('week_start'))+' · 여행 목적별 추천과 수납 비교'
        body='<h1>'+h(title)+'</h1>'+status(p)+'<h2>여행 목적별 추천</h2>'+''.join('<article><a href="'+h(purpose(g))+'">'+h(g['text'])+'</a><p>'+h(measured(g))+' · '+str(len(g.get('candidates',[])))+'개 언급 대상 · '+link(qurl(g),'출처: GenRank.com')+'</p></article>' for g in p['snapshot']['questions'])+'<h2>여행용품 질문</h2>'+''.join('<p><a href="'+h(purpose(g))+'">'+h(g['text'])+'</a></p>' for g in p['travel']['groups'])+'<a class="cta" href="/">내 짐 수납 검증 시작</a>'
    elif q and c:
        sp=spec_for(p,q,c);title=c['name']+' · '+q['text'];desc=c['name']+' · '+measured(q)+' · AI 응답 '+str(c['mentions'])+'개'+ranking(p,q,c)
        body='<nav><a href="/category/luggage.html">카테고리</a> / <a href="'+h(purpose(q))+'">'+h(q['text'])+'</a></nav><h1>'+h(c['name'])+'</h1><p>'+h(desc)+'</p>'+status(p)+'<dl><dt>AI 응답 언급</dt><dd>'+str(c['mentions'])+'개</dd><dt>측정 주</dt><dd>'+h(week(q))+'</dd><dt>비교 모델</dt><dd>'+h(sp['name'] if sp else '미확인')+'</dd><dt>치수</dt><dd>'+h(size(sp['dimensions'])+' · '+kind(sp) if sp else '미확인 — 직접 측정 필요')+'</dd></dl>'
        if sp:body+='<p>'+h(sp.get('basis','공개 제품 치수 참고'))+' · '+link(sp['source'],'제품 치수 원문')+'</p>'
        body+='<p>'+link(eurl(c),'제품 출처: GenRank.com')+' · '+link(qurl(q),'질문 출처: GenRank.com')+'</p><a class="cta" href="'+h(app_link(p,q,c))+'">'+('내 짐으로 여행용품 추천 보기' if is_travel(p,q) else '이 후보로 수납 검증')+'</a>'
    elif q:
        title=q['text'];desc=title+' · '+measured(q)+' · '+str(len(q.get('candidates',[])))+'개 언급 대상'
        body='<nav><a href="/category/luggage.html">카테고리</a></nav><h1>'+h(title)+'</h1><p>'+h(desc)+' · '+link(qurl(q),'질문 출처: GenRank.com')+'</p>'+status(p)+'<a class="cta" href="'+h(app_link(p,q))+'">내 짐으로 추천 비교</a><h2>API 응답에 언급된 후보</h2>'
        if not q.get('candidates'):body+='<p>현재 측정 주에 추천 후보가 없습니다.</p>'
        for c2 in q.get('candidates',[]):
            sp=spec_for(p,q,c2)
            body+='<article><strong><a href="'+h(product(q,c2))+'">'+h(c2['name'])+'</a></strong><p>AI 응답 '+str(c2['mentions'])+'개'+h(ranking(p,q,c2))+' · '+h(measured(q))+' · '+h(size(sp['dimensions'])+' · '+kind(sp) if sp else '치수 미확인')+'</p><p>'+link(eurl(c2),'제품 출처: GenRank.com')+((' · '+link(sp['source'],'치수 출처')) if sp else '')+'</p></article>'
    else:
        body='<h1>현재 추천 데이터에 없는 후보입니다.</h1>'+status(p)+'<p>측정 주에 따라 후보가 달라질 수 있습니다.</p><a href="/category/luggage.html">현재 추천 후보 확인</a>'
        return 404,'text/html; charset=utf-8',page(target,'현재 추천 후보 없음','현재 API 응답에 존재하지 않는 페이지입니다.',body).encode()
    return 200,'text/html; charset=utf-8',page(target,title,desc,body).encode()

def route(uri):
    """Accept either the original public URL or Vercel's rewritten query."""
    u=urllib.parse.urlsplit(uri);path=u.path
    if path=='/api/genrank':
        args=urllib.parse.parse_qs(u.query);view=args.get('view',[''])[0];p=args.get('purpose',[''])[0];v=args.get('page',[''])[0]
        if view in ('home','category','sitemap','home_image','category_image'):return {'home':'/','category':'/category/luggage.html','sitemap':'/sitemap.xml','home_image':'/share.png','category_image':'/catalog-share/category.png'}[view]
        if view in ('purpose','product','purpose_image','product_image'):
            base='/purposes/' if view.startswith('purpose') else '/products/'+enc(p)+'/'
            return ('/catalog-share' if view.endswith('_image') else '')+base+enc(v)
    return path
