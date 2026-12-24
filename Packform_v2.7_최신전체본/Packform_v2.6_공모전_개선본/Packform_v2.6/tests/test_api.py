"""Mocks external HTTP only; actual GenRank API quota/key is not used."""
import copy, os, unittest, urllib.error
from unittest.mock import patch
from lib import genrank_service as S

class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.snapshot=S.read('genrank-snapshot.json')
        self.travel=S.read('travel-snapshot.json')
        self.slugs=list(S.PURPOSES)+[g['slug'] for g in self.travel['groups']]
        self.ent={'id':'fixture-1','slug':'fixture-model','name':'fixture model'}
        self.fixture={'results':[{'question':{'slug':slug,'text':'test question'},'week_start':'2026-12-27','responses':[
            {'status':'ok','entities':[self.ent,self.ent]}, {'status':'ok','entities':[self.ent]}, {'status':'failed','entities':[self.ent]}
        ]} for slug in self.slugs]}
        self.rankings={'week_start':'2026-12-27','rankings':[]}
    def http(self,path,params,key):
        self.assertEqual(key,'test-only')
        if path=='/questions/results':
            self.assertEqual(set(params['slugs'].split(',')),set(self.slugs))
            return copy.deepcopy(self.fixture)
        return copy.deepcopy(self.rankings)
    @patch.dict(os.environ,{'GENRANK_API_KEY':''})
    def test_missing_key(self):
        result=S.refresh()
        self.assertEqual(result['state'],'unconfigured')
        self.assertTrue(all(q['data_origin']=='snapshot' for q in result['snapshot']['questions']))
    @patch.dict(os.environ,{'GENRANK_API_KEY':'test-only'})
    def test_live_dedup_and_refresh(self):
        with patch.object(S,'get',side_effect=self.http),patch.object(S,'enrich',return_value=[]):
            result=S.refresh()
        self.assertEqual(result['state'],'live')
        self.assertEqual(result['last_successful_api_at'],result['checked_at'])
        self.assertEqual(result['snapshot']['questions'][0]['candidates'][0]['mentions'],2)
        self.assertEqual(result['snapshot']['questions'][0]['week_start'],'2026-12-27')
        self.assertNotIn('test-only',str(result))
    @patch.dict(os.environ,{'GENRANK_API_KEY':'test-only'})
    def test_empty_and_missing(self):
        missing=self.fixture['results'].pop()['question']['slug']
        empty=self.fixture['results'][0]['question']['slug']
        self.fixture['results'][0]['responses']=[]
        with patch.object(S,'get',side_effect=self.http),patch.object(S,'enrich',return_value=[]):
            result=S.refresh()
        self.assertEqual(result['state'],'partial');self.assertIn(missing,result['missing_questions']);self.assertIn(empty,result['empty_questions'])
        lookup={q['slug']:q for q in result['snapshot']['questions']+result['travel']['groups']}
        self.assertEqual(lookup[empty]['candidates'],[])
        self.assertEqual(lookup[empty]['data_origin'],'live')
        self.assertEqual(lookup[missing]['data_origin'],'snapshot')
    @patch.dict(os.environ,{'GENRANK_API_KEY':'test-only'})
    def test_http_failures(self):
        for code,state in [(401,'auth'),(403,'auth'),(429,'quota'),(503,'upstream_error')]:
            with patch.object(S,'get',side_effect=urllib.error.HTTPError('https://example.test',code,'',{},None)):
                self.assertEqual(S.refresh()['state'],state)
        with patch.object(S,'get',side_effect=TimeoutError()):
            self.assertEqual(S.refresh()['state'],'network_error')
    def test_cache(self):
        v=S.fallback_payload('unconfigured','test')
        with patch.object(S,'cached',None),patch.object(S,'cached_at',0),patch.object(S,'cached_ttl',0),patch.object(S,'refresh',return_value=v) as mock:
            a=S.get_data();self.assertFalse(a['server_cache'])
            b=S.get_data();self.assertTrue(b['server_cache']);self.assertEqual(a['cache_expires_at'],b['cache_expires_at']);self.assertIsNone(b['last_successful_api_at'])
            self.assertEqual(mock.call_count,1)
    @patch.dict(os.environ,{'GENRANK_API_KEY':'test-only'})
    def test_cache_expiry_updates_public_results(self):
        from lib.catalog import render,product
        from datetime import datetime,timezone
        with patch.object(S,'cached',None),patch.object(S,'cached_at',0),patch.object(S,'cached_ttl',0),patch.object(S,'get',side_effect=self.http) as call,patch.object(S,'enrich',return_value=[]),patch.object(S,'ttl_seconds',return_value=3600),patch.object(S.time,'monotonic',return_value=10000) as clock:
            first=S.get_data();q=first['snapshot']['questions'][0];old=q['candidates'][0];path=product(q,old)
            self.assertIn('2개',render(path,first)[2].decode());self.assertEqual(call.call_count,2)
            for r in self.fixture['results']:
                r['week_start']='2027-01-03';r['responses']=[{'status':'ok','entities':[{'id':'fixture-2','slug':'new-candidate','name':'new candidate'}]}]
            self.rankings={'week_start':'2027-01-03','rankings':[{'slug':'new-candidate','rank':2}]}
            clock.return_value=13599
            self.assertTrue(S.get_data()['server_cache']);self.assertEqual(call.call_count,2)
            clock.return_value=13600
            second=S.get_data();self.assertEqual(call.call_count,4)
            self.assertEqual(render(path,second)[0],404)
            q2=second['snapshot']['questions'][0];new_path=product(q2,q2['candidates'][0])
            self.assertIn('2027-01-03',render(new_path,second)[2].decode())
            self.assertIn('카테고리 2위',render(new_path,second)[2].decode())
            call.side_effect=TimeoutError()
            clock.return_value=17200
            failed=S.get_data()
            self.assertEqual(failed['state'],'network_error');self.assertEqual(failed['snapshot']['questions'][0]['data_origin'],'stale')
            self.assertIn('갱신 실패',render(new_path,failed)[2].decode())
    def test_korea_sunday_policy(self):
        import datetime as dt
        sun,mon=dt.datetime(2027,1,3,12,0),dt.datetime(2027,1,4,12,0)
        with patch.object(S.dt,'datetime') as clock:
            clock.now.return_value=sun
            self.assertEqual(S.ttl_seconds(),10800)
            clock.now.return_value=mon
            self.assertEqual(S.ttl_seconds(),3600)
    def test_invalid_payload(self):
        with patch.dict(os.environ,{'GENRANK_API_KEY':'test-only'}),patch.object(S,'get',return_value={}):
            self.assertEqual(S.refresh()['state'],'upstream_error')
if __name__=='__main__':unittest.main()
