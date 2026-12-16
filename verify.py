"""Disposable Docker smoke test. Uses no host volumes, personal credentials or published ports."""
import subprocess as sp
import uuid

name = "paw-test-"+uuid.uuid4().hex[:12]
ids = []


def docker(*args):
    return sp.check_output(["docker",*args],text=True).strip()


def start():
    cid = docker("run","-d","--network","none",name)
    ids.append(cid)
    return cid


probe = """
from pathlib import Path
import base64,json,os,sys,time,urllib.request as u,urllib.error as errors
assert os.getuid()!=0
assert set(os.listdir('/app')) == {'server.py','backup.py','care.py','sync.py','bundle.js','styles.css','NOTICE.txt','index.html','illustration.png'}
assert not any(k.startswith(('GOOGLE_','HA_','PET_TRACKER_')) for k in os.environ)
key=Path('/data/login-password')
for _ in range(100):
    if key.exists() and key.stat().st_size:
        try:
            u.urlopen('http://127.0.0.1:8080/',timeout=1)
        except errors.HTTPError as e:
            if e.code==401: break
        except OSError: pass
    time.sleep(.1)
else: raise AssertionError('Authenticated service did not start')
def fetch(path, expected=200, password=None, body=None, origin=None):
    h={'Content-Type':'application/json'}
    if password:
        h['Authorization']='Basic '+base64.b64encode(('owner:'+password).encode()).decode()
    if origin: h['Origin']=origin
    try:
        result=u.urlopen(u.Request('http://127.0.0.1:8080'+path,data=body,headers=h),timeout=5)
    except errors.HTTPError as exc: result=exc
    assert result.code==expected,(path,result.code)
    return result.read()
password=key.read_text().strip()
assert len(password)>=24
for path in ['/api/data','/api/export/json','/api/export/sqlite','/bundle.js','/api/documents/1/file']:
    fetch(path,401)
for path in ['/private.env','/data/login-password','/server.py','/.git/config']:
    fetch(path,404,password)
fetch('/api/data',401,'wrong')
fetch('/api/pets',403,password,b'{}','https://example.invalid')
assert b'bundle.js' in fetch('/',200,password)
d=json.loads(fetch('/api/data',200,password))
if sys.argv[1]=='persist':
    assert [p['name'] for p in d['pets']]==['TestPet']
else:
    assert not d['demo'] and not any(d[k] for k in ['pets','records','documents','care','log','meds','vets','visits','vaccines','weight','food','reminders'])
    assert not Path('/data/uploads').exists()
    if sys.argv[1]=='create':
        fetch('/api/pets',200,password,b'{"name":"TestPet"}')
"""


if __name__=="__main__":
    try:
        sp.run(["docker","build","-t",name,"."],check=True)
        first = start()
        docker("exec",first,"python","-c",probe,"create")
        docker("restart","-t","1",first)
        docker("exec",first,"python","-c",probe,"persist")
        second = start()
        docker("exec",second,"python","-c",probe,"clean")
        assert docker("exec",first,"cat","/data/login-password") != docker("exec",second,"cat","/data/login-password")
        print("PASS: clean image, authentication, restart, separate data and unique logins")
    finally:
        for cid in ids:
            docker("rm","-f",cid)
        sp.run(["docker","image","rm",name],check=False)
