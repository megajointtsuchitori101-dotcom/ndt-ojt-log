'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH, headless:true});
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1366,height:900}});
    page.setDefaultTimeout(3000);
    const errors = [], warnings = [];
    page.on('pageerror', e => errors.push(e.name));
    page.on('console', m => {
      if (m.type()==='error') errors.push(m.type());
      if (m.type()==='warning') warnings.push(m.text());
    });
    page.on('request', r => { if (!r.url().startsWith('file:')) errors.push('external request'); });
    page.on('requestfailed', r => errors.push('failed ' + r.resourceType()));
    const $ = sel => page.locator(sel);
    const read = sel => $(sel).textContent();
    const click = sel => $(sel).click();
    const fit = async name => {
      for (const width of [320,390,768,1024,1440]) {
        await page.setViewportSize({width,height:900});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow<=1, name+' at '+width+' overflows by '+overflow);
      }
    };
    const stableHover = async selector => {
      const color = () => $(selector).evaluate(el => getComputedStyle(el).backgroundColor);
      await page.mouse.move(1,1);
      await page.waitForTimeout(220);
      const before = await color();
      await $(selector).hover();
      await page.waitForTimeout(220);
      assert.equal(await color(),before,selector+' should stay selected on hover');
    };
    const pages = async format => {
      const pdf = await page.pdf({format, printBackground:true});
      return (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length;
    };
    await page.goto(pathToFileURL(path.resolve(__dirname,'..','index.html')).href);
    const rows = () => $('#records .record').count();
    const counts = method => $('.method[data-method="'+method+'"] .counts b').allTextContents();
    const accept = () => page.once('dialog',d=>d.accept());
    const fill = (id,val) => $(id).fill(val);
    assert.equal(await rows(),0);
    await fit('blank log');
    for (const format of ['A4','Letter']) assert.equal(await pages(format),1,format+' blank sheet');
    const capturePrint = () => page.evaluate(() => {
      window.print = () => {
        window.dispatchEvent(new Event('beforeprint'));
        window.printed = document.querySelector('#paper').textContent;
        window.dispatchEvent(new Event('afterprint'));
      };
    });
    await capturePrint();
    await click('#example');
    assert.equal(await rows(),4);
    assert.match(await read('#notice'),/2 to review/);
    assert.equal((await counts('UT'))[0],'4 h');
    await fit('fictional log');
    assert.ok(await $('#save').isDisabled(),'new entries must stay separate from the sample');
    await click('[aria-label="Exclude for row 4"]');
    assert.match(await read('#notice'),/0 to review/);
    assert.equal((await counts('MT'))[1],'1 h');
    await click('[aria-label="Restore for row 4"]');
    await page.setViewportSize({width:390,height:740});
    await click('[aria-label="Edit for row 4"]');
    assert.ok(await $('#date').evaluate(el=>document.activeElement===el &&
      el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight),
      'editing a sample must focus the enabled date on a phone');
    assert.ok(await $('#print').isDisabled());
    await fill('#start','10:00');
    await fill('#end','11:30');
    await click('#save');
    assert.equal((await counts('MT'))[1],'2.5 h');
    await fill('[aria-label="UT total on log in hours"]','3');
    assert.match(await read('#totals'),/Totals differ/);
    await click('#print');
    assert.match(await page.evaluate(()=>window.printed),/Fictional example.*Check total/);
    await click('#blank');
    assert.doesNotMatch(await page.evaluate(()=>window.printed),/Fictional|Thickness practice/);
    assert.equal(await read('#paper'),'');
    page.once('dialog',d=>d.dismiss());
    await click('#reset');
    assert.equal(await rows(),4);
    accept();
    await click('#reset');
    assert.ok(await $('#save').isEnabled());
    await click('#batch');
    const csv = require('node:fs').readFileSync(path.resolve(__dirname,'..','examples','fictional-log.csv'),'utf8');
    await fill('#raw',csv);
    await click('#import');
    assert.match(await read('#notice'),/Fictional example/);
    assert.ok(await $('#save').isDisabled());
    accept();
    await click('#reset');
    await fill('#date','04/05/2026');
    await fill('#duration','1.5');
    await fill('#activity','<b>Practice</b>');
    await $('#status').selectOption('confirmed');
    await click('#save');
    await click('#records .choices button:first-child');
    assert.equal((await counts('UT'))[0],'1.5 h');
    assert.match(await read('#records'),/2026-04-05/);
    assert.match(await read('#records'),/<b>Practice<\/b>/);
    assert.equal(await $('#records b').count(),0);
    await click('#batch');
    await fill('#raw','2026-03-16,UT,08:00,10:30,,=PRIVATE,confirmed');
    await click('#import');
    assert.ok(await read('#error'));
    assert.equal(await rows(),1);
    assert.deepEqual(warnings,['[ndt-ojt] stage=entry code=FORMULA']);
    const input = '2026-03-16,UT,08:00,10:30,,Practice,confirmed\n2026-03-16,MT,09:00,10:00,,Checks,confirmed';
    await fill('#raw',input);
    accept();
    await click('#import');
    assert.match(await read('#notice'),/2 to review/);
    assert.match(await read('#records'),/overlap/i);
    assert.equal((await counts('UT'))[2],'2.5 h');
    await fit('flagged entries');
    for (const format of ['A4','Letter']) assert.equal(await pages(format),1,format+' review');
    await page.reload();
    assert.equal(await rows(),0);
    assert.equal(await $('#raw').inputValue(),'');
    await stableHover('#single');
    await capturePrint();
    await click('#batch');
    const repeated='2026-03-16,UT,08:00,10:30,,Thickness practice,confirmed';
    await fill('#raw',Array(100).fill(repeated).join('\n'));
    await click('#import');
    assert.equal(await rows(),100);
    assert.match(await read('#notice'),/100 to review/);
    await click('#print');
    const sheet=await page.evaluate(()=>window.printed);
    assert.equal(sheet.split('Thickness practice').length-1,100);
    assert.ok(sheet.includes('#1–#49, #51–#100'),'show all related rows in compact ranges');
    assert.ok(sheet.includes('#2–#100'));
    for (const format of ['A4','Letter']) {
      const count=await pages(format);
      assert.ok(count>=2 && count<=12,format+' page count '+count);
    }
    // Separated conflicts must retain all their row numbers in a printed review.
    await click('#batch');
    const alternating=Array.from({length:12},(_,i)=>i%2 ? repeated.replace('03-16','03-17') : repeated);
    await fill('#raw',alternating.join('\n'));
    accept();
    await click('#import');
    await click('#print');
    assert.ok(await page.evaluate(()=>window.printed.includes('#3, #5, #7, #9, #11')),
      'retain separate row numbers when printing');
    await click('#batch');
    const ordinary=Array.from({length:100},(_,i)=>
      new Date(Date.UTC(2026,1,i+1)).toISOString().slice(0,10)+',VT,10:00,10:30,,Test,pending');
    await fill('#raw',ordinary.join('\n'));
    accept();
    await click('#import');
    assert.equal((await counts('VT'))[1],'50 h');
    for (const format of ['A4','Letter']) {
      const count=await pages(format);
      assert.ok(count>=2 && count<=5,format+' ordinary page count '+count);
    }
    assert.deepEqual(errors,[]);
    console.log('Offline Chromium checks passed');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
