import os,json,sqlite3,secrets,hmac,hashlib,time,threading,io
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from http.cookies import SimpleCookie
from urllib.parse import urlsplit
ROOT=Path(__file__).parent
BANK=json.loads(os.environ.get('QUESTION_BANK') or (ROOT/'bank.json').read_text())
assert len(BANK)==28 and len({q['id'] for q in BANK})==28
QUIZ_VERSION='nye-2027-28-v1'
KEY=os.environ.get('HOST_PASSWORD') or 'local-test-only'
if os.environ.get('RENDER') and (KEY=='local-test-only' or not os.environ.get('DATABASE_URL')):raise RuntimeError('Set HOST_PASSWORD and DATABASE_URL')
DB=os.environ.get('DATABASE_URL')
LOCAL=os.environ.get('SQLITE_PATH','game.sqlite')
SECURE=bool(os.environ.get('RENDER') or os.environ.get('SECURE_COOKIE'))
def connect():
 if DB:
  import psycopg
  return psycopg.connect(DB)
 return sqlite3.connect(LOCAL,timeout=20)
def sql(c,s,args=()):
 return c.execute(s.replace('?', '%s') if DB else s,args)
def init():
 with connect() as c:
  sql(c,'CREATE TABLE IF NOT EXISTS quiz_state (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
  initial={'closed':False,'players':{},'quiz_version':QUIZ_VERSION}
  sql(c,'INSERT INTO quiz_state (id,data) VALUES (1,?) ON CONFLICT (id) DO NOTHING',(json.dumps(initial),))
  row=sql(c,'SELECT data FROM quiz_state WHERE id=1'+(' FOR UPDATE' if DB else '')).fetchone()
  previous=json.loads(row[0])
  if previous.get('quiz_version')!=QUIZ_VERSION:
   # Preserve prior game entries privately rather than deleting them.
   saved=previous.get('archived_quizzes',[])
   saved.append({k:v for k,v in previous.items() if k!='archived_quizzes'})
   initial['archived_quizzes']=saved
   sql(c,'UPDATE quiz_state SET data=? WHERE id=1',(json.dumps(initial),))
init()
def state(fn,write=False):
 with connect() as c:
  if not DB and write:sql(c,'BEGIN IMMEDIATE')
  row=sql(c,'SELECT data FROM quiz_state WHERE id=1'+(' FOR UPDATE' if DB and write else '')).fetchone()
  s=json.loads(row[0]); result=fn(s)
  if write:sql(c,'UPDATE quiz_state SET data=? WHERE id=1',(json.dumps(s),))
  return result
def points(p):return sum(p['answers'].get(str(q['id']))==q['correct'] for q in BANK)
def player_view(p):
 return {**p,'score':points(p)} if p and p['submitted'] else p
def leaderboard(s):
 rows=sorted([{'name':p['name'],'score':points(p)} for p in s['players'].values() if p['submitted']],key=lambda p:(-p['score'],p['name'].casefold()))
 for i,r in enumerate(rows):r['rank']=i+1 if i==0 or r['score']!=rows[i-1]['score'] else rows[i-1]['rank']
 return rows
PUB=[{k:q[k] for k in ('id','category','text','options')} for q in BANK]
def signature():return hmac.new(KEY.encode(),b'host-session-v1',hashlib.sha256).hexdigest()
class Problem(Exception):
 def __init__(self,status,msg):self.status=status;self.msg=msg
def require(cond,msg,status=400):
 if not cond:raise Problem(status,msg)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def reply(self,status,content,kind='application/json',cookie=None):
  if kind=='application/json':content=json.dumps(content,ensure_ascii=False).encode()
  elif isinstance(content,str):content=content.encode()
  self.send_response(status);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(content)))
  self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
  self.send_header('Referrer-Policy','no-referrer')
  self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  if cookie:self.send_header('Set-Cookie',cookie+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+('; Secure' if SECURE else ''))
  self.end_headers();self.wfile.write(content)
 def cookies(self):
  c=SimpleCookie()
  try:c.load(self.headers.get('Cookie',''))
  except:pass
  return {k:v.value for k,v in c.items()}
 def body(self):
  n=int(self.headers.get('Content-Length','0'));require(0<=n<=65536,'Invalid request')
  try:return json.loads(self.rfile.read(n) or b'{}')
  except:raise Problem(400,'Invalid JSON')
 def host(self):return hmac.compare_digest(self.cookies().get('host',''),signature())
 def player(self,s):
  p=s['players'].get(self.cookies().get('player',''));require(p is not None,'Please join first.',401);return p
 def do_GET(self):self.handle_route('GET')
 def do_POST(self):self.handle_route('POST')
 def handle_route(self,method):
  path=urlsplit(self.path).path
  try:
   if method=='GET' and path in ('/','/host','/results','/leaderboard'):
    return self.reply(200,(ROOT/'public/index.html').read_bytes(),'text/html; charset=utf-8')
   if method=='GET' and path=='/chewy.woff2':
    return self.reply(200,(ROOT/'public/chewy.woff2').read_bytes(),'font/woff2')
   if method=='GET' and path in ('/app.js','/style.css'):
    return self.reply(200,(ROOT/'public'/path[1:]).read_bytes(), 'application/javascript' if path.endswith('js') else 'text/css')
   if method=='GET' and path=='/healthz':
    return self.reply(200,state(lambda s:{'ok':True}))
   if method=='GET' and path=='/qr':
    require(self.host(),'Host login required',401)
    import qrcode
    import qrcode.image.svg
    url=os.environ.get('PUBLIC_URL') or ('https://' if SECURE else 'http://')+self.headers['Host']
    img=qrcode.make(url,image_factory=qrcode.image.svg.SvgPathImage);buf=io.BytesIO();img.save(buf)
    return self.reply(200,buf.getvalue(),'image/svg+xml')
   if method=='GET' and path=='/api/state':
    def get(s):
     p=s['players'].get(self.cookies().get('player',''))
     return {'closed':s['closed'],'player':player_view(p),'questions':PUB}
    return self.reply(200,state(get))
   if method=='GET' and path=='/api/results':
    def result(s):
     result={'closed':s['closed'],'leaderboard':leaderboard(s)}
     p=s['players'].get(self.cookies().get('player',''))
     if p and p['submitted']:result['your_score']=points(p)
     if s['closed']:result['questions']=BANK
     return result
    return self.reply(200,state(result))
   if method=='GET' and path=='/api/host':
    require(self.host(),'Host login required',401)
    def host_state(s):
     return {'closed':s['closed'],'players':[{'name':p['name'],'answered':len(p['answers']),'submitted':p['submitted'],'score':points(p) if p['submitted'] else None,**({'answers':p['answers']} if p['submitted'] else {})} for p in s['players'].values()],'leaderboard':leaderboard(s),'questions':BANK}
    return self.reply(200,state(host_state))
   if method=='POST':
    require(self.headers.get('Content-Type','').split(';')[0]=='application/json','JSON required',415)
    b=self.body();require(isinstance(b,dict),'Invalid request')
    if path=='/api/host/login':
     require(hmac.compare_digest(str(b.get('password','')),KEY),'Wrong password.',401)
     return self.reply(200,{'ok':True},cookie='host='+signature())
    if path=='/api/host/remove':
     require(self.host(),'Host login required',401)
     name=b.get('name');require(isinstance(name,str) and bool(name),'Player name required.')
     def remove(s):
      require(not s['closed'],'The quiz is closed.',409)
      token=next((k for k,p in s['players'].items() if p['name']==name),None)
      require(token is not None,'Player not found.',404)
      del s['players'][token]
      return {'ok':True}
     return self.reply(200,state(remove,True))
    if path=='/api/host/close':
     require(self.host(),'Host login required',401)
     return self.reply(200,state(lambda s:(s.update(closed=True) or {'closed':True}),True))
    if path=='/api/join':
     name=str(b.get('name','')).strip();require(1<=len(name)<=28 and all(ord(c)>=32 for c in name),'Enter a nickname (1–28 characters).')
     token=secrets.token_urlsafe(32)
     def join(s):
      require(not s['closed'],'The quiz is closed.',409)
      old=self.cookies().get('player','')
      if old in s['players']:return old
      require(not any(p['name'].casefold()==name.casefold() for p in s['players'].values()),'That nickname is taken. Pick another.',409)
      require(len(s['players'])<100,'The quiz is full.',409)
      s['players'][token]={'name':name,'answers':{},'submitted':False};return token
     token=state(join,True)
     return self.reply(200,{'ok':True},cookie='player='+token)
    if path in ('/api/answer','/api/submit'):
     def update(s):
      p=self.player(s)
      require(not s['closed'],'The quiz is closed.',409)
      require(not p['submitted'],'Your submission is locked.',409)
      if path.endswith('answer'):
       qid=b.get('id');i=b.get('answer')
       require(type(qid)==int and type(i)==int and any(q['id']==qid and 0<=i<len(q['options']) for q in BANK),'Invalid answer.')
       p['answers'][str(qid)]=i
      else:
       require(len(p['answers'])==len(BANK),'Finish all 28 questions first.')
       p['submitted']=True
      return {'player':player_view(p)}
     return self.reply(200,state(update,True))
   raise Problem(404,'Not found')
  except Problem as e:self.reply(e.status,{'error':e.msg})
  except Exception as e:
   print(type(e).__name__,flush=True);self.reply(500,{'error':'Something went wrong. Please try again.'})
if __name__=='__main__':ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT',8000))),Handler).serve_forever()
