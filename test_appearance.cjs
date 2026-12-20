const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { rmSync, mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { chromium } = require('playwright');

(async () => {
  const data = mkdtempSync(join(tmpdir(), 'paw-appearance-'));
  const password = 'synthetic-appearance-check';
  const auth = 'Basic ' + Buffer.from('owner:' + password).toString('base64');
  const child = spawn('python3', ['-Bu', '-c', `
import server
server.init_db()
app=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
print(app.server_port)
app.serve_forever()
`], { env: { ...process.env, DEMO:'0', DATA_DIR:data, PET_TRACKER_USER:'owner',
              PET_TRACKER_PASSWORD:password },
        stdio:['ignore','pipe','inherit'] });
  let browser;
  try {
    const [port] = await Promise.race([once(createInterface({ input: child.stdout }), 'line'), once(child, 'exit')]);
    const origin = 'http://127.0.0.1:' + port;
    browser = await chromium.launch({ channel:'chrome', headless:true });
    const context = await browser.newContext({ viewport:{ width:320,height:680 },colorScheme:'light' });
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ?
      route.continue({ headers:{ ...route.request().headers(),authorization:auth }}) : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const screenshot = process.env.PAW_THEME_SCREENSHOTS;
    const colors = () => page.evaluate(() => ({
      scheme:getComputedStyle(document.documentElement).colorScheme,
      foreground:getComputedStyle(document.body).color,
      background:getComputedStyle(document.body).backgroundColor,
    }));
    const light = 'rgb(251, 246, 238)', dark = 'rgb(33, 27, 23)';
    await page.goto(origin);
    const name = page.getByLabel('Pet name (required)');
    await name.waitFor();
    const readPixels = e => e.evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
    const normalLabel = await readPixels(page.locator('label[for]').filter({hasText:'Pet name'}).first());
    const normalInput = await readPixels(name);
    assert.equal((await colors()).background,light);
    assert.equal(normalInput,16);
    const contrast = (rgb1,rgb2) => {
      const L = str => str.match(/[\d.]+/g).map(Number).slice(0,3).reduce((sum,raw,i)=>{
        const c=raw/255;
        return sum + (c <= .04045 ? c / 12.92 : ((c+.055)/1.055)**2.4)*[.2126,.7152,.0722][i];
      },0);
      const c=[L(rgb1),L(rgb2)].sort((a,b)=>b-a);
      return (c[0]+.05)/(c[1]+.05);
    };
    const fieldAndAction = async () => {
      const [border,fill] = await name.evaluate(e=>{const c=getComputedStyle(e);return [c.borderTopColor,c.backgroundColor]});
      assert.ok(contrast(border,fill) >= 3, 'field perimeter '+border+' / '+fill);
      const [ink,bg] = await page.getByRole('button',{name:'Save pet'}).evaluate(e=>{
        const c=getComputedStyle(e);return [c.color,c.backgroundColor];
      });
      assert.ok(contrast(ink,bg) >= 4.5, 'primary action '+ink+' / '+bg);
    };
    await fieldAndAction();
    await page.evaluate(()=>document.documentElement.style.setProperty('--native-text-scale','2'));
    assert.ok(await readPixels(name)>=normalInput*1.999);
    assert.ok(await readPixels(page.locator('label[for]').filter({hasText:'Pet name'}).first())>=normalLabel*1.999);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    assert.equal((await colors()).background,dark);
    await fieldAndAction();
    if(screenshot)await page.screenshot({path:join(screenshot,'setup-320-dark-200.png'),fullPage:true});
    await page.evaluate(()=>document.documentElement.style.removeProperty('--native-text-scale'));
    await name.fill('Pip');
    await page.getByRole('button',{name:'Save pet'}).click();
    await page.getByRole('heading',{name:'Add a document'}).waitFor();
    await page.getByRole('button',{name:'Finish later'}).click();
    await page.getByRole('button',{name:'Open menu'}).click();
    const settings = () => page.getByRole('button',{name:'Settings',exact:true}).click();
    await settings();
    const select = page.getByRole('combobox',{name:'Theme'});
    await select.selectOption('light');
    assert.equal((await colors()).background,light);
    await page.reload();
    await page.getByRole('button',{name:'Open menu'}).click();
    await settings();
    assert.equal(await select.inputValue(),'light','manual choice persists after reload');
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
    await select.selectOption('dark');
    assert.equal((await colors()).background,dark);
    await select.selectOption('system');
    assert.equal((await colors()).background,light);
    await page.emulateMedia({contrast:'more',colorScheme:'light',reducedMotion:'reduce'});
    const stronger = await select.evaluate(e=>{
      const style = getComputedStyle(e);
      return [style.borderTopColor,style.color];
    });
    assert.equal(stronger[0],stronger[1], 'increased contrast uses a clear ink outline');
    await page.emulateMedia({contrast:'no-preference',forcedColors:'active',colorScheme:'light',reducedMotion:'reduce'});
    await select.focus();
    assert.equal(await select.evaluate(e=>getComputedStyle(e).outlineWidth),'3px');
    if(screenshot)await page.screenshot({path:join(screenshot,'settings-320-forced.png'),fullPage:true});
    console.log('Appearance passed: system light/dark, explicit persistent overrides, 3:1 field edges, 4.5:1 primary text, 200% type, 320 CSS px reflow, and forced-color visible focus.');
  } finally {
    if(browser)await browser.close();
    child.kill();
    rmSync(data,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
