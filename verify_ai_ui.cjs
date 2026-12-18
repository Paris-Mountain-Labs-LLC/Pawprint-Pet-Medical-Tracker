/* Run with verify_ai_ui.py against an isolated demo household. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const baseURL=process.env.DEMO_URL;
  assert.match(baseURL,/^http:\/\/127\.0\.0\.1:\d+$/);
  const browser=await chromium.launch(process.env.CI ? {channel:'chrome'} : {});
  try {
    const page=await browser.newPage({baseURL,viewport:{width:1440,height:1400},httpCredentials:{username:'sample',password:'fixture'}});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.goto('/');
    await page.getByText('Integrations',{exact:true}).first().click();
    const panel=page.locator('.ai-panel');
    const click=name=>panel.getByRole('button',{name,exact:true}).click();
    await panel.getByLabel('Assistant name').fill('Sample assistant');
    await click('Create key');
    const token=await panel.getByLabel('New assistant key').inputValue();
    assert.match(token,/^paw_/);
    await click('Hide key');
    const tool=()=>page.request.post('/api/ai/tool',{headers:{Authorization:'Bearer '+token},
      data:{tool:'add_vet_visit',args:{pet_id:'pip',day:new Date(Date.now()-86400000).toISOString().slice(0,10),title:'Routine visit',place:'Example Clinic'}}});
    assert.equal((await tool()).status(),403);
    await panel.getByLabel('Access for Sample assistant').selectOption('review');
    await click('Save access');
    await panel.getByText('Access saved.').waitFor();
    assert.equal((await (await tool()).json()).status,'pending');
    await click('Refresh');
    await panel.getByText('Waiting for review (1)').waitFor();
    if(process.env.PAW_DEMO_CAPTURE) {
      assert.equal(await panel.getByLabel('New assistant key').count(),0);
      await panel.screenshot({path:process.env.PAW_DEMO_CAPTURE,animations:'disabled'});
    }
    await page.setViewportSize({width:375,height:812});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('Approve');
    await panel.getByText('Change saved.').waitFor();
    await panel.getByText(/Change history/).click();
    await click('Undo');
    await panel.getByText('Change undone.').waitFor();
    await click('Revoke key');
    await panel.getByText('Key revoked.').waitFor();
    assert.equal((await tool()).status(),403);
    assert.deepEqual(errors,[]);
    console.log('PASS browser setup, mobile layout, approval, undo, revocation');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
