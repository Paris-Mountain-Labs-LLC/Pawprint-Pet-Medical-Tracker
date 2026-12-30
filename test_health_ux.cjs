// Regression: the health view must not present unlabeled vaccine dates on phones.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');
const {mkdtempSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

async function verify() {
  const data=mkdtempSync(join(tmpdir(),'paw-health-ux-'));
  const external=process.env.PAWPRINT_TEST_ORIGIN;
  const auth='Basic '+Buffer.from('owner:synthetic-test-only').toString('base64');
  const child=external?null:spawn('python3',['-Bu','-c',`
import server
server.init_db()
app=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
print(app.server_port)
app.serve_forever()
`],{env:{...process.env,DEMO:'0',DATA_DIR:data,PET_TRACKER_USER:'owner',PET_TRACKER_PASSWORD:'synthetic-test-only'},stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    // An externally supplied origin is strictly a disposable blank fixture,
    // never an existing household. Refuse a nonempty response before UI writes.
    const origin=external || 'http://127.0.0.1:'+(await Promise.race([once(createInterface({input:child.stdout}),'line'),once(child,'exit')]))[0];
    browser=await chromium.launch({channel:'chrome',headless:true});
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    await page.route('**/*',route=>{
      if(new URL(route.request().url()).origin!==origin)return route.abort();
      return route.continue({headers:{...route.request().headers(),authorization:auth}});
    });
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    const snapshot=async()=>{
      const r=await page.request.get(origin+'/api/data',{headers:{authorization:auth}});
      assert.ok(r.ok(),'fixture must provide isolated test credentials');
      return r.json();
    };
    assert.equal((await snapshot()).pets.length,0,'health UX requires a blank synthetic fixture');
    const button=name=>page.getByRole('button',{name,exact:true});
    const nav=async name=>{
      if(await button('Open menu').isVisible())await button('Open menu').click();
      await page.locator('aside').getByRole('button',{name,exact:true}).click();
    };
    await page.goto(origin);
    await page.getByRole('heading',{name:'Add your pet'}).waitFor();
    await page.getByLabel('Pet name (required)').fill('Synthetic Maple');
    await button('Save pet').click();
    await page.getByRole('heading',{name:'Add a document'}).waitFor();
    await button('Finish later').click();
    await page.getByRole('heading',{name:'Health Dashboard'}).waitFor();
    const menu=button('Open menu');
    await menu.focus();
    await page.keyboard.press('Enter');
    await page.locator('aside.open').waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('aside.open button'),'close menu receives focus');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open menu'&&document.activeElement.getAttribute('aria-expanded')==='false');
    await nav('Synthetic Maple');
    await button('Vaccines & meds').click();
    await page.getByText('No vaccinations recorded.',{exact:true}).waitFor();
    await button('Add vaccine').click();
    const dialog=page.locator('dialog[open]');
    await dialog.locator('input[name=name]').fill('Synthetic rabies vaccine');
    await dialog.locator('input[name=given]').fill('2026-09-01');
    await dialog.locator('input[name=due]').fill('2027-09-01');
    await button('Save vaccine').click();
    await page.getByRole('status').filter({hasText:'Saved'}).waitFor();
    await dialog.waitFor({state:'hidden'});
    const row=page.locator('.vrow').first();
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:600});
      await row.scrollIntoViewIfNeeded();
      const layout=await row.evaluate(e=>{
        const name=e.querySelector('.vrow-name').getBoundingClientRect();
        const [given,due]=[...e.querySelectorAll('.vrow-date')].map(x=>x.getBoundingClientRect());
        const labels=[...e.querySelectorAll('.vrow-date-label')].map(x=>({text:x.textContent.trim(),height:x.getBoundingClientRect().height}));
        const status=e.querySelector('.vrow-status').getBoundingClientRect();
        return {name:{top:name.top,bottom:name.bottom},given:{top:given.top,bottom:given.bottom},due:{top:due.top,bottom:due.bottom},status:{top:status.top},labels,overflow:document.querySelector('.main').scrollWidth-document.querySelector('.main').clientWidth};
      });
      assert.deepEqual(layout.labels.map(x=>x.text),['Last given:','Next due:']);
      assert.ok(layout.labels.every(x=>x.height>8),'mobile date labels visible');
      assert.ok(layout.name.bottom<=layout.given.top&&Math.abs(layout.given.top-layout.due.top)<1,'name separate, dates side by side');
      assert.ok(Math.max(layout.given.bottom,layout.due.bottom)<=layout.status.top,'status/actions separate from date row');
      assert.ok(layout.overflow<=1,'no main content horizontal scroll');
    }
    await page.setViewportSize({width:1280,height:900});
    assert.ok(await page.locator('.vhead').isVisible());
    const desktop=await row.locator('.vrow-date-label').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height));
    assert.ok(desktop.every(x=>x<=1),'desktop column headings avoid duplicate visible labels');
    assert.equal((await snapshot()).vaccines['synthetic-maple'].length,1);
    assert.deepEqual(errors,[]);
    console.log('PASS: health UX, 390 and 320 px labeled date grouping, desktop headers, navigation keyboard recovery and persistence.');
  }finally{
    await browser?.close();
    if(child&&child.exitCode===null&&child.signalCode===null){const stopped=once(child,'exit');child.kill();await stopped;}
    rmSync(data,{recursive:true,force:true});
  }
}
verify().catch(e=>{console.error(e);process.exitCode=1});
