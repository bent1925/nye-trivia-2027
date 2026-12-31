import json,os,tempfile,subprocess,time,urllib.request,urllib.error,http.cookiejar,unittest
from pathlib import Path
bank=json.loads(Path('bank.json').read_text())
class Game(unittest.TestCase):
 def test_end_to_end(self):
  with tempfile.TemporaryDirectory() as d:
   env=dict(os.environ,SQLITE_PATH=d+'/game.sqlite',PORT='8769',HOST_PASSWORD='test-pass')
   def start():
    p=subprocess.Popen(['python','server.py'],env=env,stdout=subprocess.DEVNULL)
    for _ in range(60):
     try:urllib.request.urlopen('http://127.0.0.1:8769/healthz');return p
     except:time.sleep(.08)
    raise RuntimeError('not started')
   p=start()
   def client():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
   a,b,h=client(),client(),client()
   def req(c,path,data=None,status=200):
    r=urllib.request.Request('http://127.0.0.1:8769/api/'+path,data=json.dumps(data).encode() if data is not None else None,headers={'Content-Type':'application/json'})
    try:res=c.open(r)
    except urllib.error.HTTPError as e:res=e
    self.assertEqual(res.status,status)
    return json.load(res)
   try:
    st=req(a,'state');self.assertEqual(len(st['questions']),21);self.assertNotIn('correct',st['questions'][0]);self.assertNotIn('source',st['questions'][0])
    req(a,'results',status=403);req(a,'host',status=401)
    req(a,'join',{'name':'Alice'});req(b,'join',{'name':'alice'},409);req(b,'join',{'name':'Bob'})
    req(a,'submit',{},400);req(a,'answer',{'id':1,'answer':bank[0]['correct']})
    p.terminate();p.wait();p=start()
    self.assertEqual(req(a,'state')['player']['answers']['1'],bank[0]['correct'])
    for q in bank:
     req(a,'answer',{'id':q['id'],'answer':q['correct']})
     req(b,'answer',{'id':q['id'],'answer':q['correct']})
    req(a,'submit',{});req(a,'answer',{'id':1,'answer':0},409);req(a,'submit',{},409);req(b,'submit',{})
    req(h,'host/login',{'password':'wrong'},401);req(h,'host/login',{'password':'test-pass'})
    self.assertEqual(req(h,'host')['leaderboard'][0]['score'],21)
    req(a,'results',status=403);req(h,'host/close',{})
    r=req(a,'results');self.assertEqual([x['rank'] for x in r['leaderboard']],[1,1]);self.assertEqual(r['leaderboard'][0]['score'],21);self.assertIn('source',r['questions'][0])
    req(client(),'join',{'name':'Late'},409)
   finally:p.terminate();p.wait()
if __name__=='__main__':unittest.main()
