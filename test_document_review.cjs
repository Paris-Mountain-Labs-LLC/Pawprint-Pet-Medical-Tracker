const assert=require('node:assert/strict');
const {extract}=require('./document-suggestions.cjs');
const lines=[
  'Fictional sample; not a prescription',
  'Patient: Fern',
  'Clinic: Fictional Veterinary Clinic',
  'Phone: 555-555-0100',
  'Visit date: 2026-12-18',
  'Previous weight: 22.7 kg',
  'Weight: 22.4 kg',
  'Medication: FictionalMed 25 mg',
  'Directions: Give 1 tablet by mouth every 12 hours for 7 days.',
  'Follow-up: Recheck in two weeks.',
  'Next appointment scheduled: 2099-01-08 10:00 AM',
];
const pages=text=>[{page:1,text}];
const r=extract(pages(lines.join('\n')));
assert.deepEqual(r.suggestions.map(x=>x.kind),['vet','historicalVisit','weight','medication','appointment','reminder']);
const by=Object.fromEntries(r.suggestions.map(x=>[x.kind,x.fields]));
assert.deepEqual(by.weight.weight,{value:22.4,source:{page:1,text:'Weight: 22.4 kg'}});
assert.equal(by.weight.weightUnit.value,'kg');
assert.equal(by.weight.date.value,'2026-12-18');
assert.equal(by.medication.dose.value,'1 tablet');
assert.equal(by.medication.freq.value,'every 12 hours');
assert.equal(by.appointment.time.value,'10:00');
assert.equal(by.reminder.due,undefined);
const ambiguous=extract(pages('Previous weight: 22.7 kg\nWeight: 22.5\nMedication discussed: SampleMed\nFollow-up: Call to schedule.\nNext appointment scheduled: 2027-@1-08'));
assert.deepEqual(ambiguous.suggestions.map(x=>x.kind),['reminder']);
assert.ok(ambiguous.warnings.length>=2);
assert.equal(extract(pages('Patient: Fern\nWeight: 5 lb\nPatient: Maple')).suggestions.length,0);
assert.equal(extract(pages('Weight: 22 kg\nWeight: 25 kg')).suggestions.length,0);
assert.equal(extract(pages('Medication: Discontinued FictionalMed')).suggestions.length,0);
assert.equal(extract(pages('Medication: FictionalMed 25 mg')).suggestions[0].fields.dose,undefined);
assert.equal(extract(pages('Next appointment scheduled: 2027-02-30')).suggestions.length,0);
assert.equal(extract(pages('Next appointment scheduled: 2027-02-12 cancelled')).suggestions.length,0);
assert.equal(extract(pages('Next appointment scheduled: 2027-02-12 or 02/13/2027')).suggestions.length,0);
const header='Example Veterinary Hospital\nFern’s Exam Summary for 06/26/2024\nWeight: 58 lbs (26.31 kg)';
const realistic=extract(pages(header));
assert.equal(realistic.patient.value,'Fern');
const headerFields=Object.fromEntries(realistic.suggestions.map(x=>[x.kind,x.fields]));
assert.equal(headerFields.vet.name.value,'Example Veterinary Hospital');
assert.deepEqual(headerFields.weight.date,{value:'2024-06-26',source:{page:1,text:'Fern’s Exam Summary for 06/26/2024'}});
assert.equal(headerFields.weight.weight.value,58);
assert.equal(headerFields.weight.weightUnit.value,'lb');
assert.equal(extract(pages('Weight: 58 lbs (28 kg)')).suggestions.length,0);
const narrative=extract(pages('April 21, 2026\nPet’s Name: Fern\nHis weight today was 59 pounds, which shows change.\nWe successfully administered SampleMed injection today, giving him 1.7 mls.'));
assert.equal(narrative.patient.value,'Fern');
assert.deepEqual(narrative.suggestions.map(x=>x.kind),['weight']);
assert.equal(narrative.suggestions[0].fields.date.value,'2026-04-21');
assert.equal(extract(pages('April 21, 2026\nDecember 4, 2026\nHis weight today was 59 pounds.')).suggestions[0].fields.date,undefined);
assert.equal(extract(pages('April 21, 2026\nWeight: 59 lb')).suggestions[0].fields.date,undefined);
assert.equal(extract(pages('Medication: SampleMed\nWe successfully administered the injection today.')).suggestions.length,0);
assert.equal(extract(pages('Medication: FictionalMed\nPrescription expires: 2026-04-21'),{today:'2026-12-20'}).suggestions.length,0);
const monthly=extract(pages("Pet's Name: Fern\nMedication: FictionalMed\nInstructions: Give 1 tablet monthly for life."));
assert.equal(monthly.patient.value,'Fern');
assert.equal(monthly.suggestions[0].fields.freq.value,'monthly');
const rotatedLabel=extract(pages("= J Pet's Name: Fern\nWeight: 83.5 Ibs (37.87 kg)\nMedication: FictionalMed 51-100lb\nExpires: 06/05/25\nInstructions: Give 1 tablet monthly for life.\nDate: 02/17/2025"),{today:'2026-12-20'});
assert.equal(rotatedLabel.patient.value,'Fern');
assert.deepEqual(rotatedLabel.suggestions.map(x=>x.kind),['weight']);
assert.equal(rotatedLabel.suggestions[0].fields.weight.value,83.5);
assert.equal(rotatedLabel.suggestions[0].fields.weightUnit.value,'lb');
assert.equal(rotatedLabel.suggestions[0].fields.date,undefined);
assert.equal(extract(pages('Weight: 83.5 Ibs')).suggestions.length,0);
assert.equal(extract(pages('Weight: 83.5 Ibs (15 kg)')).suggestions.length,0);

const narrativeWithPrefix=extract(pages('Visit Summary\nApril 21, 2026\nVital signs. His weight today was 59 pounds, compared with 78 pounds last year.'));
assert.equal(narrativeWithPrefix.suggestions.find(x=>x.kind==='weight').fields.weight.value,59);
assert.equal(narrativeWithPrefix.suggestions.find(x=>x.kind==='weight').fields.date.value,'2026-04-21');
assert.equal(extract(pages('DOB: Weight: 9.3 LBS')).suggestions[0].fields.weight.value,9.3);
assert.equal(extract(pages('Medication: FictionalMed\nQuantity:\nRefills:\nOther:\nExpires:\nInstructions:\n06/05/25')).suggestions.length,0);
console.log('Document extraction: evidence, ambiguity, units, doses, and scheduled vs follow-up passed');

function pdf(source=lines) {
  const stream='BT /F1 14 Tf 45 750 Td 25 TL '+source.map(text=>'('+text+') Tj T*').join(' ')+' ET';
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
  ];
  let text='%PDF-1.4\n', offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(text.length);text+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  const end=text.length;
  text+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')
    +'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+end+'\n%%EOF\n';
  return Buffer.from(text);
}
async function browserTest(){
  const {chromium}=require('playwright');
  const {spawn}=require('node:child_process');
  const {once}=require('node:events');
  const {createInterface}=require('node:readline');
  const {mkdtempSync,rmSync}=require('node:fs');
  const {tmpdir}=require('node:os');
  const {join}=require('node:path');
  const data=mkdtempSync(join(tmpdir(),'paw-review-test-'));
  const auth='Basic '+Buffer.from('owner:fictional-test-only').toString('base64');
  const child=spawn('python3',['-Bu','-c',`
import server
server.init_db()
server.post_data('/api/pets',dict(name='Fern',species='Dog',weightUnit='lb'))
server.post_data('/api/pets',dict(name='Maple',species='Dog',weightUnit='kg'))
with server.connect() as conn:
    conn.execute("INSERT INTO first_setup VALUES(1,'fern',4,'done')")
app=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
print(app.server_port)
app.serve_forever()
`],{env:{...process.env,DEMO:'0',DATA_DIR:data,PET_TRACKER_USER:'owner',PET_TRACKER_PASSWORD:'fictional-test-only'},stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const [port]=await Promise.race([once(createInterface({input:child.stdout}),'line'),once(child,'exit')]);
    const origin='http://127.0.0.1:'+port;
    browser=await chromium.launch({channel:'chrome',headless:true});
    const context=await browser.newContext({ viewport:{width:430,height:860},hasTouch:true });
    let writes=[], unverifiedWeight=false;
    const errors=[];
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>errors.push(String(error)));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(route.request().method()==='POST')writes.push(url.pathname);
      const headers={...route.request().headers(),authorization:auth};
      if(unverifiedWeight&&url.pathname==='/api/weights'&&route.request().method()==='POST') {
        const response=await route.fetch({headers,maxRetries:0});
        assert.ok(response.ok());
        return route.abort();
      }
      return route.continue({headers});
    });
    const button=name=>page.getByRole('button',{name,exact:true});
    const headers={authorization:auth};
    const snapshot=async()=>(await page.request.get(origin+'/api/data',{headers})).json();
    const start=await snapshot();
    const shape=d=>JSON.stringify([d.weight,d.meds,d.vets,d.visits,d.reminders]);
    await page.goto(origin);
    await button('Open menu').click();
    await button('Documents').first().click();
    await button('Upload document').click();
    await page.locator('input[name="file"]').setInputFiles({name:'visit-summary.pdf',mimeType:'application/pdf',buffer:pdf()});
    await page.locator('dialog[open] select[name="petId"]').selectOption('fern');
    await page.locator('dialog[open] input[name="name"]').fill('Fictional visit');
    await button('Upload').click();
    await page.getByRole('heading',{name:'Review document details'}).waitFor();
    const confirm=button('Save selected');
    await confirm.waitFor();
    const choose=text=>page.getByRole('checkbox',{name:text});
    assert.equal(await confirm.isDisabled(),true);
    const choices=await page.getByRole('checkbox',{name:/^Keep /}).all();
    assert.equal(choices.length,6);
    for(const choice of choices)assert.equal(await choice.isChecked(),false);
    await choose(/^Keep weight/).check();
    assert.equal(await confirm.isDisabled(),false);
    assert.equal(await page.getByLabel('Unit (required)').inputValue(),'kg');
    await page.getByText('Page 1: Weight: 22.4 kg').first().waitFor();
    await choose(/^Keep weight/).uncheck();
    assert.equal(await confirm.isDisabled(),true);
    assert.equal(shape(await snapshot()),shape(start));
    await button('Done').click();
    let saved=await snapshot();
    assert.equal(saved.documents.fern.length,1);
    assert.equal(shape(saved),shape(start));
    const docid=saved.documents.fern[0].id;
    const denied=await page.request.post(origin+'/api/documents/recognize',{headers,data:{documentId:docid,petId:'maple'}});
    assert.equal(denied.status(),404);
    await page.getByRole('button',{name:/^Review details:/}).click();
    await choose(/^Keep weight/).check();
    await confirm.click();
    await page.getByRole('status').filter({hasText:/1 saved and verified\./}).waitFor();
    saved=await snapshot();
    assert.equal(saved.weight.fern.length,1);
    assert.equal(saved.weight.fern[0].v,49.38);
    assert.equal(saved.weight.maple,undefined);
    assert.deepEqual(saved.vets,start.vets);
    assert.deepEqual(saved.meds,start.meds);
    assert.deepEqual(saved.visits,start.visits);
    assert.deepEqual(saved.reminders,start.reminders);
    await button('Done').click();
    await page.getByRole('button',{name:/^Review details:/}).click();
    await choose(/^Keep weight/).check();
    await confirm.click();
    await page.getByRole('alert').filter({hasText:'A similar entry already exists'}).waitFor();
    assert.equal(writes.filter(p=>p==='/api/weights').length,1);
    assert.equal((await snapshot()).weight.fern.length,1);
    await button('Done').click();
    await page.getByRole('button',{name:/^Review details:/}).click();
    await choose(/^Keep vet contact/).check();
    await choose(/^Keep weight/).check();
    await choose(/^Keep medication/).check();
    await page.getByLabel('History date (required)',{exact:true}).fill('2026-12-17');
    await page.getByLabel('Weight (required)',{exact:true}).fill('21');
    unverifiedWeight=true;
    await confirm.click();
    await page.getByRole('status').filter({hasText:'Verified 1 saved. Stopped at an unverified save'}).waitFor();
    assert.equal(await confirm.count(),0);
    saved=await snapshot();
    assert.equal(saved.documents.fern.length,1);
    assert.equal(saved.vets.length,start.vets.length+1);
    assert.equal(saved.weight.fern.length,2);
    assert.equal(writes.filter(p=>p==='/api/weights').length,2);
    assert.deepEqual(saved.meds,start.meds);
    assert.equal(writes.filter(p=>p==='/api/medications').length,0);
    await button('Done').click();
    await page.reload();
    await button('Open menu').click();
    await button('Documents').first().click();
    await page.getByRole('button',{name:'Review details: Fictional visit'}).click();
    await page.getByRole('alert').filter({hasText:'A previous save could not be verified'}).waitFor();
    assert.equal(await confirm.count(),0);
    assert.equal(writes.filter(p=>p==='/api/weights').length,2);
    assert.equal(writes.filter(p=>p==='/api/medications').length,0);
    await button('Done').click();
    assert.deepEqual(errors,[]);
    console.log('Browser: unchecked defaults, original retained, selected-only save, duplicates and persisted no-replay lock passed');
  } finally {
    await browser?.close(); if(child.exitCode===null && child.signalCode===null){const stopped=once(child,'exit');child.kill();await stopped.catch(()=>{});} rmSync(data,{recursive:true,force:true});
  }
}
if (require.main===module&&process.argv.includes('--browser'))browserTest().catch(e=>{console.error(e);process.exitCode=1});
module.exports={pdf};
