const assert=require('node:assert/strict');
const {extract}=require('./document-suggestions.cjs');
const {readFileSync,mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {createInterface}=require('node:readline');
const {pdf}=require('./test_document_review.cjs');
const lines=[
  'VETERINARY RECEIPT',
  'Pebble & Pine Example Veterinary Clinic',
  '100 SAMPLE RD','EXAMPLE, SC 29000','Tel: 803-555-0106',
  'Invoice Number: DEMO-014',
  'Date: 04/12/2025     Payment Entry Date: 04/13/2025',
  'Patient: Pip',
  'Pip    DemoMed tablets    04/11/2025    1   $12.00   $0.00   $12.00',
  'Pip    Wellness blood panel    04/11/2025    1  $28.00   $0.00   $28.00',
  'Invoice Total $40.00',
];
const fixture=process.env.PAWPRINT_RECEIPT_PDF?
  readFileSync(process.env.PAWPRINT_RECEIPT_PDF):pdf(lines);
const candidates=extract([{page:1,text:lines.join('\n')}]).suggestions;
assert.deepEqual(candidates.map(d=>d.kind),['vet','historicalVisit','receiptMedication','test']);
assert.equal(candidates[1].fields.date.value,'2025-04-11');
assert.equal(candidates[1].fields.reason,undefined);
assert.equal(candidates[2].fields.dose,undefined);
assert.equal(candidates[2].fields.freq,undefined);
assert.equal(extract([{page:1,text:'Veterinary receipt\nDate: 04/12/2025\nPayment Entry Date: 04/13/2025'}]).suggestions.length,0);

async function verify() {
  const {chromium}=require('playwright');
  const data=mkdtempSync(join(tmpdir(),'paw-receipt-test-'));
  const auth='Basic '+Buffer.from('owner:synthetic-receipt-test').toString('base64');
  const external=process.env.PAWPRINT_TEST_ORIGIN;
  const child=external?null:spawn('python3',['-Bu','-c',`
import server
server.init_db()
server.post_data('/api/pets',dict(name='Pip',species='Dog',weightUnit='lb'))
server.post_data('/api/pets',dict(name='Other',species='Dog',weightUnit='lb'))
with server.connect() as conn:
    conn.execute("INSERT INTO first_setup VALUES(1,'pip',4,'done')")
app=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
print(app.server_port)
app.serve_forever()
`],{env:{...process.env,DEMO:'0',DATA_DIR:data,PET_TRACKER_USER:'owner',PET_TRACKER_PASSWORD:'synthetic-receipt-test'},stdio:['ignore','pipe','inherit']});
  let context;
  try {
    const origin=external||'http://127.0.0.1:'+(await Promise.race([once(createInterface({input:child.stdout}),'line'),once(child,'exit')]))[0];
    let page;
    const writes=[], errors=[];
    const startBrowser=async()=>{
      context=await chromium.launchPersistentContext(join(data,'browser-profile'),{channel:'chrome',headless:true,viewport:{width:1080,height:950}});
      page=context.pages()[0]||await context.newPage();
      page.setDefaultTimeout(12000);
      page.on('pageerror',error=>errors.push(String(error)));
      await page.route('**/*',route=>{
        const u=new URL(route.request().url());
        if(u.origin!==origin)return route.abort();
        if(['POST','PUT','DELETE'].includes(route.request().method()))writes.push(u.pathname);
        return route.continue({headers:{...route.request().headers(),authorization:auth}});
      });
    };
    await startBrowser();
    const button=name=>page.getByRole('button',{name,exact:true});
    const choose=name=>page.getByRole('checkbox',{name}).check();
    const status=message=>page.getByRole('status').filter({hasText:message}).waitFor();
    const headings=()=>page.getByRole('heading',{name:'Review document details'}).waitFor();
    const request=path=>page.request.get(origin+path,{headers:{authorization:auth}});
    const snapshot=async()=>(await request('/api/data')).json();
    const open=async()=>{await page.getByRole('button',{name:'Review details: Synthetic vet receipt'}).click();await headings();};
    const baseline=await snapshot();
    const medicalWrites=()=>writes.filter(url=>/^\/api\/(records|visits|vets|reminders|weights|medications)$/.test(url));
    await page.goto(origin);
    await button('Documents').first().click();
    await button('Upload document').click();
    await page.locator('dialog[open] input[name="file"]').setInputFiles({name:'fictional-receipt.pdf',mimeType:'application/pdf',buffer:fixture});
    await page.locator('dialog[open] select[name="petId"]').selectOption('pip');
    await page.locator('dialog[open] input[name="name"]').fill('Synthetic vet receipt');
    await button('Upload').click();
    await headings();
    await button('Save selected').waitFor();
    const rows=await page.getByRole('checkbox',{name:/^Keep /}).all();
    assert.equal(rows.length,4);
    for(const row of rows)assert.equal(await row.isChecked(),false);
    const uploaded=await snapshot(), doc=uploaded.documents.pip[0];
    assert.ok(!doc.reviewedAt);
    assert.deepEqual(uploaded.records,baseline.records);
    assert.deepEqual(uploaded.meds,baseline.meds);
    const original=page.getByRole('link',{name:/^View original: Synthetic vet receipt/});
    assert.deepEqual(await (await request(await original.getAttribute('href'))).body(),fixture);
    await button('Read extracted text').click();
    assert.match(await page.locator('.scan-source-text pre').first().innerText(),/DemoMed/);
    await page.waitForFunction(()=>document.activeElement.textContent==='Extracted text');
    await page.getByRole('button',{name:'Hide extracted text',exact:true}).last().click();
    await choose(/^Keep completed visit/);
    await page.getByLabel('Reason for visit',{exact:true}).fill('First draft, not saved');
    await choose(/^Keep test/);
    assert.deepEqual((await snapshot()).records,baseline.records);
    const stored=await page.evaluate(()=>Object.entries(localStorage).find(([key])=>key.startsWith('pawprint:receipt-review:'))?.[1]);
    assert.match(stored,/First draft, not saved/);
    assert.doesNotMatch(stored,/DemoMed|Pebble|Wellness blood panel|2025-04-11/);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.waitForFunction(expected=>document.activeElement.dataset.documentReview===expected,String(doc.id));
    await open();
    assert.ok(await page.getByRole('checkbox',{name:/^Keep test/}).isChecked());
    assert.equal(await page.getByLabel('Reason for visit',{exact:true}).inputValue(),'First draft, not saved');
    await context.close(); // Shut down Chromium, not just the current page.
    await startBrowser();
    await page.goto(origin);
    await button('Documents').first().click();
    await open();
    assert.equal(await page.getByLabel('Reason for visit',{exact:true}).inputValue(),'First draft, not saved');
    await button('Discard changes').click();
    await page.waitForFunction(()=>document.activeElement.textContent==='Keep editing');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.textContent==='Discard changes');
    await button('Discard changes').click();
    await button('Discard draft').click();
    await status('Unsaved review changes discarded');
    assert.equal(await page.getByRole('checkbox',{name:/^Keep test/}).isChecked(),false);
    assert.deepEqual((await snapshot()).records,baseline.records);
    assert.deepEqual(medicalWrites(),[]);
    await choose(/^Keep completed visit/);
    await page.getByLabel('Reason for visit',{exact:true}).fill('Owner-confirmed wellness check');
    await choose(/^Keep test/);
    await page.setViewportSize({width:320,height:578});
    const footerSpace=await page.locator('.scan-review-actions').boundingBox();
    assert.ok(footerSpace.y>=0&&footerSpace.y+footerSpace.height<=578,'visible confirmation footer at 320 CSS px');
    await page.evaluate(()=>{
      document.documentElement.style.setProperty('--native-text-scale','3.117');
      if(parseFloat(getComputedStyle(document.documentElement).fontSize)<40)document.documentElement.style.fontSize='49.872px';
    });
    const layout=await page.locator('.scan-review').evaluate(body=>{
      const footer=body.nextElementSibling, heading=body.querySelector('h3');
      const boxes=[heading,...footer.querySelectorAll('button')].map(e=>e.getBoundingClientRect().toJSON());
      const bounds=body.getBoundingClientRect();
      const overflowing=Array.from(body.querySelectorAll('*')).filter(el=>el.getBoundingClientRect().right>bounds.left+body.clientWidth+1)
        .map(el=>[el.tagName,el.className,el.getBoundingClientRect().width]).slice(0,12);
      return {height:body.clientHeight,over:body.scrollWidth-body.clientWidth,boxes,font:getComputedStyle(document.documentElement).fontSize,overflowing};
    });
    assert.ok(parseFloat(layout.font)>=49,'large-type geometry is measured with the root around 50 CSS px');
    assert.ok(layout.height>=200,'receipt review retains a usable scroll area even at 3.117× typography');
    assert.ok(layout.over<=1,'no sideways scrolling when reading receipt details at 320 CSS px: '+[layout.over,JSON.stringify(layout.overflowing)]);
    assert.ok(layout.boxes.slice(1).every(box=>box.left>=0&&box.right<=320&&box.top>=0&&box.bottom<=578),'both actions fit and stay on screen');
    await button('Save selected').click();
    await status('2 saved and verified.');
    await page.evaluate(()=>{document.documentElement.style.removeProperty('--native-text-scale');document.documentElement.style.removeProperty('font-size');});
    await page.setViewportSize({width:1080,height:950});
    let saved=await snapshot();
    assert.equal(saved.records.pip.length,2);
    const visit=saved.records.pip.find(r=>r.type==='Wellness');
    assert.equal(visit.date,'2025-04-11');
    assert.equal(visit.note,'Owner-confirmed wellness check');
    assert.match(saved.records.pip.find(r=>r.type==='Lab').note,/no result/);
    for(const record of saved.records.pip)assert.deepEqual(record.documentIds,[doc.id]);
    assert.equal(saved.visits.length,0);
    assert.deepEqual(saved.meds,baseline.meds);
    assert.deepEqual(saved.vets,baseline.vets);
    const reviewedAt=saved.documents.pip[0].reviewedAt;
    assert.ok(reviewedAt);
    assert.deepEqual(saved.documents.pip[0].reviewedEntries.map(r=>r.label),['Vet visit','Wellness blood panel']);
    assert.deepEqual(await (await request('/api/documents/'+doc.id+'/file')).body(),fixture);
    const denied=await page.request.put(origin+'/api/documents/'+doc.id+'/review',{headers:{authorization:auth},data:{petId:'other'}});
    assert.equal(denied.status(),404);
    await button('Done').click();
    await page.waitForFunction(expected=>document.activeElement.dataset.documentReview===expected,String(doc.id));
    await page.reload();
    await button('Documents').first().click();
    await page.getByText('Reviewed',{exact:true}).waitFor();
    await open();
    const receipt=page.getByRole('region',{name:'Saved review receipt'});
    await receipt.getByText('Completed visits (1)',{exact:true}).waitFor();
    await receipt.getByText('Wellness blood panel',{exact:true}).waitFor();
    await choose(/^Keep completed visit/);
    await choose(/^Keep test/);
    await choose(/^Keep vet contact/);
    await choose(/^Keep medication/);
    assert.equal(await page.getByLabel('Record medication as').inputValue(),'history');
    await button('Save selected').click();
    await status('2 saved and verified; 2 not saved');
    saved=await snapshot();
    const historical=saved.records.pip.find(r=>r.type==='Medication');
    assert.equal(historical.date,'2025-04-11');
    assert.equal(historical.title,'DemoMed tablets');
    assert.deepEqual(historical.documentIds,[doc.id]);
    assert.equal(saved.records.pip.length,3);
    assert.ok(!saved.pets[0].vetId);
    assert.equal(saved.vets.length,1);
    assert.deepEqual(saved.meds,baseline.meds);
    assert.equal(saved.documents.pip[0].reviewedAt,reviewedAt);
    await button('Done').click();
    await open();
    await choose(/^Keep medication/);
    await page.getByLabel('Record medication as').selectOption('ongoing');
    const beforeMedication=writes.filter(x=>x==='/api/medications').length;
    await button('Save selected').click();
    assert.equal(writes.filter(x=>x==='/api/medications').length,beforeMedication);
    await page.getByLabel('Dose (required)',{exact:true}).fill('1 tablet');
    await page.getByLabel('Frequency (required)',{exact:true}).fill('Monthly');
    await page.getByLabel('Next dose date').fill('2099-04-12');
    await page.getByLabel('Refill date').fill('2099-05-12');
    const prescription=()=>page.getByRole('checkbox',{name:/^I verified the ongoing/});
    await prescription().check();
    await button('Done').click();
    await open();
    assert.equal(await page.getByLabel('Record medication as').inputValue(),'ongoing');
    assert.equal(await page.getByLabel('Dose (required)').inputValue(),'1 tablet');
    assert.equal(await prescription().isChecked(),false,'confirmation is always a fresh decision');
    await prescription().check();
    await button('Save selected').click();
    await status('1 saved and verified.');
    saved=await snapshot();
    assert.equal(saved.meds.pip.length,1);
    const med=saved.meds.pip[0];
    assert.equal(med.dose,'1 tablet');
    assert.equal(med.freq,'Monthly');
    assert.equal(med.next,'2099-04-12');
    assert.equal(med.refill,'2099-05-12');
    assert.equal(med.dateAlerts,0);
    assert.equal(saved.care.filter(row=>row.title.startsWith('DemoMed')).length,0);
    assert.deepEqual(saved.reminders,baseline.reminders);
    assert.equal(saved.records.pip.length,3);
    assert.equal(saved.documents.pip[0].reviewedEntries.length,5);
    assert.ok(saved.documents.pip[0].reviewedEntries.some(row=>row.kind==='medication'&&row.label==='DemoMed tablets'));
    await button('Done').click();
    await open();
    await choose(/^Keep medication/);
    await button('Save selected').click();
    await status('0 saved and verified; 1 not saved');
    assert.equal((await snapshot()).records.pip.length,3);
    await button('Done').click();
    const blank=pdf([]);
    await button('Upload document').click();
    await page.locator('dialog[open] input[name="file"]').setInputFiles({name:'blank.pdf',mimeType:'application/pdf',buffer:blank});
    await page.locator('dialog[open] select[name="petId"]').selectOption('pip');
    await page.locator('dialog[open] input[name="name"]').fill('Blank receipt');
    await button('Upload').click();
    await button('Retry reading document').waitFor();
    await button('Retry reading document').click();
    await button('Retry reading document').waitFor();
    const manual=()=>page.getByLabel('Enter a detail manually',{exact:true});
    await manual().selectOption('weight');
    await button('Add to review').click();
    await page.getByLabel('Weight (required)').fill('30.4');
    await page.getByLabel('Unit (required)').selectOption('lb');
    await page.getByLabel('Measurement date (required)').fill('2025-04-11');
    assert.equal((await snapshot()).weight.pip,undefined);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Review details: Blank receipt'}).click();
    assert.equal(await page.getByLabel('Weight (required)').inputValue(),'30.4');
    await button('Save selected').click();
    await status('1 saved and verified.');
    const manualResult=await snapshot();
    assert.equal(manualResult.weight.pip[0].v,30.4);
    assert.deepEqual(await (await request('/api/documents/'+manualResult.documents.pip.find(d=>d.name==='Blank receipt').id+'/file')).body(),blank);
    assert.deepEqual(errors,[]);
    console.log('Receipt browser: source access, restart-safe edits, discard/Escape focus, mobile footer, blank-PDF retry/manual recovery, verified receipt/history, and duplicate guards passed');
  } finally {
    await context?.close();
    if(child&&child.exitCode===null&&child.signalCode===null){const stopped=once(child,'exit');child.kill();await stopped;}
    rmSync(data,{recursive:true,force:true});
  }
}
if(process.argv.includes('--browser'))verify().catch(e=>{console.error(e);process.exitCode=1});
