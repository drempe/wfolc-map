const {chromium}=require('playwright-core');
const fs=require('fs'),assert=require('node:assert/strict');
const live=true;
const base=live?'https://drempe.github.io':'http://127.0.0.1:8765';
const stamp='?verify=texas01';
const overview=base+'/jsg-field-stations/';
const old=base+'/wfolc-map/';
const checks={live};
fs.mkdirSync('review',{recursive:true});
function write(){fs.writeFileSync('review/results.json',JSON.stringify(checks,null,2))}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 await Promise.all([[1366,800],[390,844],[320,568],[1024,768],[855,650],[1281,790]].map(async ([width,height])=>{
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
   const errors=[];
   const results=checks[width]={errors};
   page.setDefaultTimeout(24000);
   page.on('pageerror',err=>errors.push(err.message));
   const test=async name=>{
     results[name]=await page.evaluate(()=>{
       const box=e=>e.getBoundingClientRect();
       const elements=[...document.querySelectorAll('.tag,.town,.stations a,.basemap-switch button,.topbar .button')].filter(e=>e.offsetWidth);
       const faults=[];
       for(let i=0;i<elements.length;i++){
         const a=box(elements[i]);
         if(a.left<0||a.right>innerWidth) faults.push('edge '+elements[i].textContent);
         for(const b of elements.slice(i+1).map(box)) if(a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom) faults.push('collision '+elements[i].textContent);
       }
       if(document.documentElement.scrollWidth>innerWidth) faults.push('overflow');
       return faults;
     });
     if(results[name].length)errors.push(name);
     if((width===1366||width===390||width===320)&&['state','central'].includes(name))
       await page.screenshot({path:'review/'+name+width+'.jpg',quality:86,fullPage:width!==320});
   };
   try{
     await page.goto(overview+stamp,{waitUntil:'domcontentloaded'});
     await page.locator('#terrain').evaluate(img=>img.decode());
     assert.equal(await page.locator('.tag').count(),5);
     assert.equal(await page.locator('.others a[href^="https://fieldstations.utexas.edu/"]').count(),6);
     await test('state');
     await page.locator('header img').evaluate(img=>img.decode());
     const matched=await page.evaluate(()=>[...document.querySelectorAll('.tag[href]')].every(el=>el.href===document.getElementById(el.dataset.site).href));
     assert(matched);
     results.directory=true;
     await page.locator('.tag[data-site=cluster]').click();
     await page.locator('#terrain').evaluate(img=>img.decode());
     assert.equal(await page.locator('.tag').count(),5);
     await test('central');
     assert(await page.evaluate(()=>[...document.querySelectorAll('.tag[href]')].every(el=>el.href===document.getElementById(el.dataset.site).href)));
     await page.locator('.tag[data-site=white]').click();
     await page.waitForSelector('.leaflet-image-layer');
     await page.locator('.stations a').first().click();
     await page.waitForSelector('.tag');
     results.whiteFromOverview=true;
     await page.locator('[data-view=texas]').click();
     await page.locator('.tag[data-site=terlingua]').click();
     await page.waitForSelector('path.property-line');
     await test('terlingua');
     await page.locator('[data-basemap=geology]').click();
     await page.waitForFunction(()=>document.querySelectorAll('[class*=geologicUnits] path').length>=175);
     results.geology=true;
     await page.locator('.stations a[href="wfolc.html"]').click();
     await page.waitForSelector('.leaflet-image-layer');
     await test('white');
     assert.equal(await page.locator('.stations a').first().getAttribute('href'),'https://drempe.github.io/jsg-field-stations/');
     if(live){
       await page.locator('.stations a').first().click();
       await page.waitForSelector('.tag');
       await page.goto(old+stamp);
       await page.waitForSelector('.tag');
       results.redirect=page.url();
     }
     await page.goto(old+stamp+'#asset=R01',{waitUntil:'domcontentloaded'});
     await page.waitForSelector('#equipment-panel');
     results.equipment=await page.locator('#equipment-title').innerText();
     assert(/TxSON/.test(results.equipment));
   } catch(e){errors.push(String(e).slice(0,400))}
   if(errors.length)process.exitCode=1;
   write();
   await page.close();
 }));
 await browser.close();
})().catch(err=>{checks.fatal=String(err);write();process.exit(1)});
