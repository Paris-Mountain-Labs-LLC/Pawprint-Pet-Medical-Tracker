"""Disposable Docker smoke test. Uses no host volumes, personal credentials or published ports."""
import subprocess as sp
import sys
import uuid

name = "paw-test-"+uuid.uuid4().hex[:12]
ids = []


def docker(*args):
    return sp.check_output(["docker",*args],text=True).strip()


def check_container(cid, phase):
    result = sp.run(["docker","exec",cid,"python","-c",probe,phase])
    if result.returncode:
        print("Failed clean installation check:", phase, file=sys.stderr)
        sp.run(["docker","inspect","--format","state={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}",cid])
        sp.run(["docker","logs","--tail","30",cid])
        raise SystemExit(result.returncode)


def start():
    cid = docker("run","-d","--network","none",name)
    ids.append(cid)
    return cid


probe = """
from pathlib import Path
import base64,json,os,sys,time,urllib.request as u,urllib.error as errors
assert os.getuid()!=0
assert set(os.listdir('/app')) == {'server.py','document_ocr.py','ai.py','backup.py','care.py','sync.py','bundle.js','vet-pdf.js','styles.css','NOTICE.txt','index.html','illustration.png'}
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
for path in ['/api/ai','/api/integrations','/api/data','/api/export/json','/api/export/sqlite','/bundle.js','/vet-pdf.js','/api/documents/1/file']:
    fetch(path,401)
for path in ['/private.env','/data/login-password','/server.py','/document_ocr.py','/ai.py','/.git/config']:
    fetch(path,404,password)
fetch('/api/data',401,'wrong')
fetch('/api/pets',403,password,b'{}','https://example.invalid')
fetch('/api/documents/recognize',401,None,b'{}')
assert b'bundle.js' in fetch('/',200,password)
assert b'generate' in fetch('/vet-pdf.js',200,password)
assert json.loads(fetch('/api/integrations',200,password))=={'google':'off','home':'off'}
for service in ('google','home'):
    body=json.dumps({'service':service}).encode()
    fetch('/api/integrations/test',401,None,body)
    fetch('/api/integrations/test',403,password,body,'https://example.invalid')
    assert not json.loads(fetch('/api/integrations/test',400,password,body))['ok']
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
        check_container(first,"create")
        docker("restart","-t","1",first)
        check_container(first,"persist")
        second = start()
        check_container(second,"clean")
        assert docker("exec",first,"cat","/data/login-password") != docker("exec",second,"cat","/data/login-password")
        print("PASS: clean image, authentication, restart, separate data and unique logins")
    finally:
        for cid in ids:
            docker("rm","-f",cid)
        sp.run(["docker","image","rm",name],check=False)
