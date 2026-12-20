// Exercise the setup wizard against disposable self-hosted storage.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const {mkdtempSync,rmSync}=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {pdf}=require('./test_document_review.cjs');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2QAAAAASUVORK5CYII=','base64');

async function server(root) {
  const child=spawn('python3',['-Bu','-c',`
import json, sys
from pathlib import Path
import server
root=Path(sys.argv[1])
import base64, threading
root.mkdir(parents=True,exist_ok=True)
server.DATA_DIR=root
server.DB_PATH=root / 'pawprint.sqlite3'
server.UPLOAD_DIR=root/'uploads'
server.DEMO=False
server.AUTH_USER='owner'
server.AUTH_PASSWORD='temporary-fictional-fixture'
server.init_db()
app=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
threading.Thread(target=app.serve_forever,daemon=True).start()
auth='Basic '+base64.b64encode(b'owner:temporary-fictional-fixture').decode()
print(json.dumps(['http://127.0.0.1:'+str(app.server_port),auth]))
sys.stdin.readline()
app.shutdown()
app.server_close()
`,root],{stdio:['pipe','pipe','inherit']});
  const [line]=await Promise.race([once(createInterface({input:child.stdout}),'line'),once(child,'exit')]);
  const [origin,auth]=JSON.parse(line);
  return {origin,auth,stop:async()=>{const stopped=once(child,'exit');child.stdin.end();await stopped}};
}
async function exercise(browser,root){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  let app=await server(root);
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==app.origin)return route.abort();
    return route.continue({headers:{...route.request().headers(),...(app.auth?{authorization:app.auth}:{})}});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const title=name=>page.getByRole('heading',{name,exact:true}).waitFor();
  try {
    await page.goto(app.origin);
    await title('Add your pet');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await page.getByLabel('Pet name (required)').fill('Maple Test Pet');
    await page.locator('input[name="photoFile"]').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:PNG});
    const preview=page.getByAltText('Selected pet photo preview');
    await preview.waitFor();
    await page.waitForFunction(()=>document.querySelector('[alt="Selected pet photo preview"]')?.naturalWidth>0);
    await button('Save pet').click();
    await title('Add a document');
    await page.getByText('Step 2 of 4',{exact:true}).waitFor();
    await button('Finish later').click();
    await button('Finish setup').waitFor();
    await app.stop();app=await server(root); // Different port and process; preferences must survive.
    await page.goto(app.origin);
    await button('Finish setup').click();
    await title('Add a document');
    await page.locator('input[name="file"]').setInputFiles({name:'rabies.png',mimeType:'image/png',buffer:PNG});
    await button('Save and add another').click();
    await title('Review document details');
    await button('Done').click();
    await page.getByText('Already saved: rabies.png',{exact:false}).waitFor();
    await page.locator('input[name="file"]').setInputFiles({name:'fictional-visit.pdf',mimeType:'application/pdf',
      buffer:pdf(['Patient: Maple Test Pet','Clinic: Maple Fictional Animal Clinic','Phone: 864-555-0100','Next appointment scheduled: 2099-03-09 10:00 AM'])});
    await button('Save document').click();
    await title('Review document details');
    await page.getByRole('checkbox',{name:/^Keep vet contact/}).check();
    await page.getByRole('checkbox',{name:/^Keep booked appointment/}).check();
    await button('Save selected').click();
    await page.getByRole('status').filter({hasText:'2 saved and verified.'}).waitFor();
    const snapshot=async()=>await (await page.request.get(app.origin+'/api/data',{headers:{authorization:app.auth}})).json();
    const reviewed=await snapshot();
    assert.ok(!reviewed.pets[0].vetId,'confirmation saves contact but must not assign it automatically');
    assert.equal(reviewed.vets.length,1);
    assert.equal(reviewed.visits.length,1);
    await button('Done').click();
    await title('Add your vet');
    await page.getByText('Step 3 of 4',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Use an existing clinic').inputValue(),reviewed.vets[0].id);
    assert.equal(await page.getByLabel('Clinic name (required)').count(),0);
    await button('Set as primary vet').click();
    await title('You’re ready to go'); // A confirmed future appointment already fills the date step.
    assert.ok((await page.locator('.setup-summary').innerText()).includes('Maple Fictional Animal Clinic'));
    await button('Preview boarding report').click();
    await page.getByRole('dialog',{name:'Export vet records'}).waitFor();
    await page.getByRole('link',{name:'Download PDF'}).waitFor();
    await button('Close').click();
    await button('Go to dashboard').click();
    await title('Health Dashboard');
    await page.reload();
    await title('Health Dashboard');
    assert.equal(await button('Finish setup').count(),0);
    // Previous versions stored clinic=1 even though it appeared before Document;
    // reopening an old paused checkpoint still lands on that same phase.
    const pet=(await snapshot()).pets[0];
    const legacy=await page.request.put(app.origin+'/api/first-setup',{headers:{authorization:app.auth},data:{step:1,pet:pet.id,status:'paused'}});
    assert.ok(legacy.ok());
    await page.reload();
    await button('Finish setup').click();
    await title('Add your vet');
    await page.getByText('Step 3 of 4',{exact:true}).waitFor();
    await button('Keep and continue').click();
    await title('You’re ready to go');
    await button('Go to dashboard').click();
    await title('Health Dashboard');
      const res=await page.request.get(app.origin+'/api/data',{headers:{authorization:app.auth}});
      const d=await res.json(), p=d.pets[0];
      assert.equal(d.pets.length,1);assert.equal(d.vets.length,1);assert.equal(p.vetId,d.vets[0].id);
      assert.equal(d.documents[p.id].length,2);
      assert.equal(d.visits.length,1);
      assert.ok(p.photo.startsWith('/api/uploads/'));
      const denied=await page.request.put(app.origin+'/api/first-setup',{data:{step:0,pet:'',status:'paused'}});
      assert.ok(denied.status()===401||denied.status()===403);
    assert.deepEqual(errors,[]);
    console.log('hosted: pet first, document next, confirmed clinic/date reused, original preserved, legacy checkpoint and PDF passed');
  } finally {await context.close();await app.stop()}
}
(async()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'paw-setup-fixture-'));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {await exercise(browser,path.join(temp,'hosted'))}
  finally {await browser.close();rmSync(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
