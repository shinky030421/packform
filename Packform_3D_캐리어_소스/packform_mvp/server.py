"""Local prototype server. API key is read only from environment; no public exposure."""
import json, os, time, threading, urllib.request, urllib.parse
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from build import build
from spec_resolver import enrich
ROOT=Path(__file__).resolve().parent
PUB=ROOT/'public'
API='https://www.genrank.com/api/v2'
KEY=os.environ.get('GENRANK_API_KEY','')
lock=threading.Lock()
cache=None
cache_time=0
raw_results=[]
spec_cache=[]
spec_cache_stamp=0
spec_lock=threading.Lock()
def read(name):return json.loads((PUB/'data'/name).read_text(encoding='utf-8'))
def get(path,params):
    url=API+path+'?'+urllib.parse.urlencode({'language':'ko',**params})
    req=urllib.request.Request(url,headers={'Authorization':'Bearer '+KEY,'Accept':'application/json','User-Agent':'Packform-preview/0.1'})
    with urllib.request.urlopen(req,timeout=9) as r:return json.load(r)
def candidates(d):
    counts={}
    for response in d.get('responses',[]):
        if response.get('status')!='ok':continue
        for e in response.get('entities',[]):
            c=counts.setdefault(e['id'],{'id':e['id'],'name':e['name'],'slug':e['slug'],'mentions':0})
            c['mentions']+=1
    return sorted(counts.values(),key=lambda x:(-x['mentions'],x['name']))
def data():
    global cache,cache_time,raw_results
    with lock:
        if cache and time.time()-cache_time<1800:return cache
        snap=read('genrank-snapshot.json');travel=read('travel-snapshot.json')
        result={'snapshot':snap,'travel':travel,'live':False};raw_results=[]
        if KEY:
            try:
                ranking=get('/categories/products-fashion-luggage/rankings',{'limit':50})
                slugs=[q['slug'] for q in snap['questions']]+[g['slug'] for g in travel['groups']]
                bulk=get('/questions/results',{'slugs':','.join(slugs)})
                lookup={d['question']['slug']:d for d in bulk['results']}
                # Keep snapshot if any required response is missing instead of labelling stale data live.
                if not all(q in lookup for q in slugs):raise ValueError('incomplete results')
                for q in snap['questions']:
                    d=lookup[q['slug']];q.update(text=d['question']['text'],week_start=d['week_start'],candidates=candidates(d))
                for g in travel['groups']:
                    d=lookup[g['slug']];g.update(text=d['question']['text'],week_start=d['week_start'],candidates=candidates(d)[:8])
                snap.update(week_start=ranking['week_start'],rankings=ranking['rankings'])
                result['live']=True;raw_results=bulk['results']
            except Exception:
                result={'snapshot':read('genrank-snapshot.json'),'travel':read('travel-snapshot.json'),'live':False}
        cache=result;cache_time=time.time();return result
def additional_specs():
    global spec_cache,spec_cache_stamp
    with spec_lock:
        if spec_cache_stamp==cache_time:return spec_cache
        stamp=cache_time
        catalogue=read('specs.json')
        known={r['id'] for r in catalogue}|{a for r in catalogue for a in r.get('aliases',[])}
        result=enrich(raw_results,known) if raw_results else []
        spec_cache=result;spec_cache_stamp=stamp
        return result
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(PUB),**kw)
    def do_GET(self):
        if urllib.parse.urlsplit(self.path).path=='/api/genrank':
            b=json.dumps(data(),ensure_ascii=False).encode()
            self.send_response(200);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        elif urllib.parse.urlsplit(self.path).path=='/api/specs':
            b=json.dumps({'specs':additional_specs()},ensure_ascii=False).encode()
            self.send_response(200);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        else:super().do_GET()
if __name__=='__main__':
    build()
    print('Packform: http://127.0.0.1:8000')
    ThreadingHTTPServer(('127.0.0.1',8000),Handler).serve_forever()
