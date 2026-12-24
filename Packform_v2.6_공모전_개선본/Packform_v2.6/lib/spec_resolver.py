"""Conservative manufacturer-page dimension enrichment from GenRank citations.
The core catalogue remains available offline. This parser only accepts an explicit
dimension label on a matching manufacturer's product page, otherwise no recommendation.
"""
import math, re, html, urllib.request, urllib.parse, datetime
from html.parser import HTMLParser
from concurrent.futures import ThreadPoolExecutor
HOSTS=('samsonite.com','samsonite.co.kr','americantourister.co.kr','americantourister.com','awaytravel.com','travelpro.com','briggs-riley.com','rimowa.com','delsey.co.kr','delsey.com','swissmilitary-travel.com','retoo.co.kr','boton.kr','bamkel.com','anker.com','apple.com','samsung.com','philips.com','roundlab.com','cio.co.jp','belkin.com','sony.com','bose.com','oralb.com')
def safe(url):
    try:
        u=urllib.parse.urlsplit(url);h=(u.hostname or '').lower()
        return u.scheme=='https' and u.port in (None,443) and not u.username and not u.password and any(h==d or h.endswith('.'+d) for d in HOSTS)
    except (ValueError,TypeError):return False
class StrictRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if not safe(newurl):raise ValueError('redirect outside manufacturer domains')
        return super().redirect_request(req,fp,code,msg,headers,newurl)
opener=urllib.request.build_opener(StrictRedirect())
class Page(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.skip=0;self.in_title=False;self.title=[];self.words=[]
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style','noscript'):self.skip+=1
        if tag=='title':self.in_title=True
    def handle_endtag(self,tag):
        if tag in ('script','style','noscript') and self.skip:self.skip-=1
        if tag=='title':self.in_title=False
    def handle_data(self,data):
        if self.skip:return
        if self.in_title:self.title.append(data)
        if data.strip():self.words.append(data.strip())
def normal(s):return re.sub(r'[^a-z0-9가-힣]','',str(s).lower())
def exact_model(name,title,url):
    # A candidate must identify a model rather than merely a brand.
    # Full normalized entity name in page title is safest. For English brand in
    # the host, tolerate the omitted brand but require several significant tokens.
    nn=normal(name);tt=normal(title)
    if len(nn)<9 or nn in {'americantourister','아메리칸투어리스트','아메리칸투어리스터','스위스밀리터리','swissmilitary','samsonite','샘소나이트','쌤소나이트','briggsriley','travelpro','rimowa','델시','delsey','브라이튼'}:return False
    if nn in tt:return True
    tokens=[t for t in re.findall(r'[a-zA-Z0-9가-힣]+',name.lower()) if len(t)>=2 and t not in ('carry','on','spinner','캐리어','expandable','exp','tsa','inch')]
    h=normal(urllib.parse.urlsplit(url).hostname or '')
    if len(tokens)<3:return False
    return all(normal(t) in tt or normal(t) in h for t in tokens)
NUM=r'(\d{1,3}(?:\.\d{1,3})?)'
UNIT=r'(cm|mm|inches|inch|in\.?|")'
TRIPLE=re.compile(NUM+r'\s*(?:'+UNIT+r')?\s*[x×*]\s*'+NUM+r'\s*(?:'+UNIT+r')?\s*[x×*]\s*'+NUM+r'\s*'+UNIT,re.I)
LABELS=[('interior',r'(?:internal|interior|inside)\s+(?:dimensions|size)|내부\s*(?:치수|사이즈|크기)'),('estimated_body',r'(?:case dimensions|packing body dimensions|dimensions\s*\(case\)|본체\s*(?:치수|크기|사이즈))'),('product',r'(?:product|body|physical|item|device|case|charging case)\s+(?:dimensions|size)|제품\s*(?:치수|사이즈|크기)|충전\s*케이스\s*(?:치수|사이즈|크기)'),('estimated_external',r'(?:overall|external|exterior)\s+(?:dimensions|size)|dimensions\s*\(exterior\)|외부\s*(?:치수|사이즈|크기)')]
def labeled_dimensions(text,kind,travel=False):
    pat=next(v for k,v in LABELS if k==kind);found=set()
    for m in re.finditer(pat,text,re.I):
        snippet=text[m.end():m.end()+125]
        # Prevent catching dimensions from a different label or an injected unrelated value.
        hit=TRIPLE.search(snippet)
        if not hit or hit.start()>45:continue
        if re.search(r'\d',snippet[:hit.start()]):continue
        a,u1,b,u2,c,u3=hit.groups();units=[u1 or u3,u2 or u3,u3]
        dims=[float(x)*(2.54 if u.lower().startswith('in') or u=='"' else .1 if u.lower()=='mm' else 1) for x,u in zip([a,b,c],units)]
        if not all((0.3 if travel else 8)<=x<=130 for x in dims):continue
        lo,mid,hi=sorted(dims);found.add((round(mid,3),round(hi,3),round(lo,3)))
    return list(next(iter(found))) if len(found)==1 else None
def product_spec(candidate,url,travel=False):
    if not safe(url):return None
    try:
        request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 Packform product-dimensions'})
        with opener.open(request,timeout=3) as response:
            if not safe(response.geturl()) or 'html' not in response.headers.get('Content-Type','').lower():return None
            raw=response.read(900000).decode(response.headers.get_content_charset() or 'utf-8',errors='replace')
        page=Page();page.feed(raw)
        title=' '.join(page.title)
        if not exact_model(candidate['name'],title,url):return None
        text=' '.join(page.words)
        for kind,_ in LABELS:
            if travel and kind not in ('product',):continue
            if not travel and kind=='product':continue
            original=labeled_dimensions(text,kind,travel)
            if not original:continue
            if travel or kind=='interior':d=original
            else:d=[math.floor((v-m)*10+1e-8)/10 for v,m in zip(original,[2,2 if kind=='estimated_body' else 7,2])]
            if not all(x>0 for x in d):continue
            return dict(id=candidate['slug'],name=candidate['name'],model_key=candidate['slug'],kind='product' if travel else 'interior' if kind=='interior' else 'estimated',dimensions=d,original_dimensions=original,source=url,source_type='제조사 제품 페이지',basis='제조사 명시 제품 치수' if travel else '명시된 내부 치수' if kind=='interior' else '공개 치수에 수납 여유 및 바퀴 보정 적용',source_date=datetime.date.today().isoformat())
    except Exception:return None
def enrich(bulk,known,travel=False):
    # Use the recommendation answer's own cited sources, not arbitrary search
    # results. Skip generic brands, unmatched models, and ambiguous sizes.
    jobs=[];seen=set()
    for result in bulk:
        if not travel and 'luggage' not in result.get('question',{}).get('slug','') and 'suitcase' not in result.get('question',{}).get('slug',''):continue
        for answer in result.get('responses',[]):
            if answer.get('status')!='ok':continue
            for c in answer.get('entities',[]):
                if c.get('slug') in known or not c.get('name') or not c.get('slug'):continue
                for cite in answer.get('citations',[]):
                    if not isinstance(cite,dict):continue
                    url=cite.get('url') or cite.get('link') or ''
                    title=cite.get('title') or cite.get('name') or ''
                    if not safe(url) or not exact_model(c['name'],str(title)+' '+urllib.parse.unquote(urllib.parse.urlsplit(url).path),url):continue
                    k=(c['slug'],url)
                    if k not in seen:seen.add(k);jobs.append((c,url))
    # Stay bounded; avoid a cascade of external requests.
    jobs=jobs[:5]
    with ThreadPoolExecutor(max_workers=5) as pool:
        rows=list(pool.map(lambda j:product_spec(*j,travel=travel),jobs))
    out={}
    for r in rows:
        if r:out.setdefault(r['id'],r)
    return list(out.values())
