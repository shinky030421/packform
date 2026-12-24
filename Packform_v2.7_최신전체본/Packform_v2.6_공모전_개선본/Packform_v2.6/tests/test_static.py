"""Dynamic public routing regression: mock two different API measurement cycles."""
import copy,json,os,re,struct,subprocess,time,unittest,urllib.request,urllib.parse
from pathlib import Path
from html.parser import HTMLParser
from unittest.mock import patch
from xml.etree import ElementTree
from lib import genrank_service as S
from lib.catalog import render,route,product,purpose,share
ROOT=Path(__file__).resolve().parents[1];PUB=ROOT/'public'
class Page(HTMLParser):
    def __init__(self):super().__init__();self.meta={};self.title='';self.in_title=False
    def handle_starttag(self,t,a):
        a=dict(a)
        if t=='meta' and ('name' in a or 'property' in a):self.meta[a.get('name',a.get('property'))]=a.get('content','')
        if t=='title':self.in_title=True
    def handle_endtag(self,t):
        if t=='title':self.in_title=False
    def handle_data(self,d):
        if self.in_title:self.title+=d
class DynamicTest(unittest.TestCase):
    def setUp(self):
        self.p=S.fallback_payload('unconfigured','fixture')
        self.q=self.p['snapshot']['questions'][0];self.g=self.p['travel']['groups'][0]
        self.old=self.q['candidates'][0]
        self.p['state']='live';self.p['live']=True;self.p['rankings_origin']='live';self.p['snapshot']['week_start']='2027-01-03'
        for q in self.p['snapshot']['questions']+self.p['travel']['groups']:q.update(week_start='2027-01-03',data_origin='live')
        self.new={'slug':'새-모델-2027','name':'새 캐리어 모델 2027','mentions':18}
        self.newtravel={'slug':'새-충전기-2027','name':'새 보조배터리 2027','mentions':12}
        self.q['candidates']=[self.old,self.new];self.g['candidates']=[self.newtravel]
        self.p['snapshot']['rankings']=[{'slug':self.new['slug'],'rank':1}]
        self.p['travel_specs']=[{'id':self.newtravel['slug'],'name':self.newtravel['name'],'dimensions':[4,8,2],'source':'https://example.com/spec','kind':'product'}]
    def html(self,path,p=None):
        st,ct,b=render(path,p or self.p);self.assertEqual(st,200);self.assertIn('text/html',ct);return b.decode()
    def test_dynamic_new_and_removed(self):
        path=product(self.q,self.new)
        self.assertIn('18개',self.html(path));self.assertIn('카테고리 1위',self.html(path));self.assertIn('치수',self.html(path))
        self.assertIn('치수 미확인',self.html(purpose(self.q)));self.assertIn('새 보조배터리',self.html(product(self.g,self.newtravel)));self.assertIn('4 × 8 × 2 cm',self.html(product(self.g,self.newtravel)))
        self.assertIn('2027-01-03',self.html('/'));self.assertIn('새 캐리어 모델 2027',self.html('/'));self.assertIn('2027-01-03',self.html('/category/luggage.html'))
        self.assertIn(path,render('/sitemap.xml',self.p)[2].decode())
        img1=render(share(path),self.p)[2];self.assertEqual(struct.unpack('>II',img1[16:24]),(1200,630))
        p2=copy.deepcopy(self.p);q2=p2['snapshot']['questions'][0];q2['week_start']='2027-01-10';q2['candidates']=[dict(self.new,mentions=3)];p2['snapshot']['week_start']='2027-01-10';p2['snapshot']['rankings']=[{'slug':self.new['slug'],'rank':8}]
        self.assertIn('3개',self.html(path,p2));self.assertIn('카테고리 8위',self.html(path,p2));self.assertIn('2027-01-10',self.html(path,p2))
        self.assertNotEqual(img1,render(share(path),p2)[2])
        self.assertEqual(render(product(self.q,self.old),p2)[0],404)
        self.assertEqual(render(share(product(self.q,self.old)),p2)[0],404)
        self.assertNotIn(product(self.q,self.old),render('/sitemap.xml',p2)[2].decode())
        self.assertNotIn(self.old['name']+' · AI 응답',self.html(purpose(q2),p2))
        self.assertNotIn('public/products',str(list(PUB.glob('products'))))
    def test_meta_and_routes(self):
        paths=['/','/category/luggage.html',purpose(self.q),product(self.q,self.new),purpose(self.g),product(self.g,self.newtravel)]
        titles=set();images=set()
        for path in paths:
            html=self.html(path);p=Page();p.feed(html);self.assertTrue(p.title);self.assertTrue(p.meta['description']);self.assertEqual(p.title,p.meta['og:title']);self.assertEqual(p.meta['description'],p.meta['og:description'])
            url=urllib.parse.urlsplit(p.meta['og:image']);self.assertEqual(url.scheme,'https')
            st,ct,img=render(url.path,self.p);self.assertEqual((st,ct),(200,'image/png'));self.assertEqual(struct.unpack('>II',img[16:24]),(1200,630));titles.add(p.title);images.add(img)
        self.assertEqual(len(titles),len(paths));self.assertEqual(len(images),len(paths))
        self.assertEqual(route('/api/genrank?view=product&purpose='+self.q['slug']+'&page='+urllib.parse.quote(self.new['slug']+'.html')),product(self.q,self.new))
        self.assertEqual(route('/api/genrank?view=home'),'/')
        self.assertEqual(route('/api/genrank?view=sitemap'),'/sitemap.xml')
        self.assertEqual(route('/api/genrank?view=product_image&purpose='+self.q['slug']+'&page='+urllib.parse.quote(self.new['slug']+'.png')),share(product(self.q,self.new)))
    def test_secrets_and_no_frozen_pages(self):
        for name in ('index.html','products','purposes','category','share','share.png','sitemap.xml'):self.assertFalse((PUB/name).exists(),name)
        for p in [*ROOT.glob('*.py'),*ROOT.glob('*.json'),*ROOT.glob('*.md'),*ROOT.glob('src/*'),*ROOT.glob('api/*.py'),*ROOT.glob('lib/*.py'),*PUB.rglob('*.txt')]:
            self.assertFalse(re.search(r'grk_[0-9a-fA-F]{32,}',p.read_text()),p)
    def test_local_http(self):
        port=18766;proc=subprocess.Popen(['python','preview.py'],cwd=ROOT,env={**os.environ,'PACKFORM_PORT':str(port),'GENRANK_API_KEY':''},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            time.sleep(.5)
            for r in ('/','/category/luggage.html','/share.png','/robots.txt','/sitemap.xml','/api/genrank'):
                with urllib.request.urlopen(f'http://127.0.0.1:{port}'+r,timeout=10) as res:
                    self.assertEqual(res.status,200)
                    if r=='/api/genrank':self.assertEqual(json.load(res)['state'],'unconfigured')
        finally:proc.terminate();proc.wait(timeout=5)
if __name__=='__main__':unittest.main()
