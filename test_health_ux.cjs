// Regression: responsive health, keyboard recovery, truthful empty/one-reading
// profiles and usable native-select/report controls in a fictional household.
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
      await page.locator('aside').getByRole('button',{name:new RegExp('^'+name+'(?: |$)')}).click();
    };
    await page.goto(origin);
    await page.getByRole('heading',{name:'Add your pet'}).waitFor();
    const select=page.getByLabel('Species',{exact:true});
    assert.ok((await select.boundingBox()).height>=44,'first setup select hit region');
    await select.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await select.selectOption('Dog');
    assert.equal(await select.inputValue(),'Dog');
    await page.getByLabel('Pet name (required)').fill('Synthetic Maple');
    await button('Save pet').click();
    await page.getByRole('heading',{name:'Add a document'}).waitFor();
    await button('Finish later').click();
    await page.getByRole('heading',{name:'Health Dashboard'}).waitFor();
    const petCard=page.locator('button.card').filter({hasText:'WEIGHT HISTORY'});
    assert.match(await petCard.innerText(),/Dog/);
    assert.match(await petCard.innerText(),/Not recorded/);
    assert.match(await petCard.innerText(),/No readings/);
    assert.doesNotMatch(await petCard.innerText(),/▲ 0\.0|▼ 0\.0|null/);
    const menu=button('Open menu');
    await menu.focus();
    await page.keyboard.press('Enter');
    await page.locator('aside.open').waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector('aside.open button'),'close menu receives focus');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open menu'&&document.activeElement.getAttribute('aria-expanded')==='false');
    await nav('Synthetic Maple');
    assert.equal((await page.locator('.topbar .sub').innerText()).trim(),'Dog');
    assert.match(await page.locator('.pethero-stats > div').first().innerText(),/Not recorded/);
    const chips=await page.locator('.pethero-chips .pill').allTextContents();
    assert.ok(chips.every(c=>c.trim()&&c.trim()!=='·'&&!c.includes('null')));
    assert.match(await page.locator('.card').filter({has:page.getByRole('heading',{name:'Weight',exact:true})}).innerText(),/Not recorded/);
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
    await button('Weight').click();
    await page.getByText('No weight readings yet.',{exact:true}).waitFor();
    async function addReading(value,date){
      await button('Add reading').click();
      await dialog.locator('input[name=weight]').fill(String(value));
      await dialog.locator('input[name=date]').fill(date);
      assert.ok((await dialog.locator('select[name=weightUnit]').boundingBox()).height>=44,'weight units hit region');
      await button('Save reading').click();
      await page.getByRole('status').filter({hasText:'Saved'}).waitFor();
      await dialog.waitFor({state:'hidden'});
    }
    await addReading(22,'2026-09-01');
    await page.getByText('One reading',{exact:true}).waitFor();
    assert.doesNotMatch(await page.locator('.weight-summary').innerText(),/No change|since/);
    await nav('Dashboard');
    assert.match(await petCard.innerText(),/One reading/);
    assert.doesNotMatch(await petCard.innerText(),/▲ 0\.0|▼ 0\.0/);
    await nav('Synthetic Maple'); await button('Weight').click();
    await addReading(22,'2026-10-01');
    await page.getByText('No change',{exact:true}).waitFor();
    assert.match(await page.locator('.weight-summary').innerText(),/No change since/);
    assert.equal((await snapshot()).weight['synthetic-maple'].length,2);
    await button('Export vet records').click();
    await page.getByRole('link',{name:'Download PDF'}).waitFor();
    const preview=page.locator('.vx-nav');
    for(const width of [1280,390,320]){
      await page.setViewportSize({width,height:740});
      await preview.scrollIntoViewIfNeeded();
      const layout=await preview.evaluate(e=>({
        client:e.clientWidth,scroll:e.scrollWidth,
        select:e.querySelector('select').getBoundingClientRect().height,
        verbs:[...e.querySelectorAll('button')].map(b=>({text:b.textContent,height:b.getBoundingClientRect().height,wrap:getComputedStyle(b).whiteSpace}))
      }));
      assert.ok(layout.scroll-layout.client<=1,'report controls fit at '+width);
      assert.ok(layout.select>=44,'report select size at '+width);
      assert.ok(layout.verbs.every(x=>x.height>=44&&x.wrap==='nowrap'),'report verbs not wrapped at '+width);
    }
    await button('Close').click();

    assert.deepEqual(errors,[]);
    console.log('PASS: health UX, 390 and 320 px labeled date grouping, desktop headers, navigation keyboard recovery, truthful missing/one/equal readings, report controls and persistence.');
  }finally{
    await browser?.close();
    if(child&&child.exitCode===null&&child.signalCode===null){const stopped=once(child,'exit');child.kill();await stopped;}
    rmSync(data,{recursive:true,force:true});
  }
}
verify().catch(e=>{console.error(e);process.exitCode=1});
