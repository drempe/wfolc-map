const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    for (const [width,height] of [[1366,800],[390,844],[320,568]].filter(([w])=>w===Number(process.argv[2]))) {
      const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
      page.setDefaultTimeout(18000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      const base='https://drempe.github.io/wfolc-map/';
      await page.goto(base+'terlingua.html?view=lidar&verify=20261225',{waitUntil:'domcontentloaded'});
      await page.waitForSelector('img[src*="terlingua-terrain.webp"]');
      await page.waitForFunction(()=>[...document.querySelectorAll('.leaflet-image-layer')].every(im=>im.complete&&im.naturalWidth));
      await page.waitForSelector('path.property-line');
      await page.waitForFunction(()=>document.querySelectorAll('.leaflet-overlay-pane path').length>100);
      assert.equal(await page.locator('#contours').isChecked(),true);
      await page.locator('#contours').uncheck();
      await page.locator('[data-basemap=aerial]').click();
      assert.equal(await page.locator('.leaflet-image-layer').count(),1);
      await page.locator('#contours').check();
      await page.locator('[data-basemap=topo]').click();
      assert.equal(await page.locator('.leaflet-image-layer').count(),0);
      await page.locator('[data-basemap=lidar]').click();
      assert.equal(await page.locator('.leaflet-image-layer').count(),2);
      await page.locator('[data-basemap=geology]').click();
      await page.waitForFunction(()=>document.querySelectorAll('[class*=geologicUnits] path').length>=175);
      assert(await page.locator('#opacity').isVisible());
      assert.equal(await page.locator('#unit-key>div').count(),12);
      const polygon=await page.locator('path.property-line').boundingBox();
      assert(polygon && polygon.width>90);
      await page.mouse.click(polygon.x+polygon.width*0.52,polygon.y+polygon.height*0.55);
      await page.waitForSelector('.geology-popup');
      assert((await page.locator('.geology-popup').innerText()).includes('Qf'));
      const box=await page.locator('.topbar').evaluate(el=>[el.scrollWidth,el.clientWidth]);
      assert(box[0]<=box[1]+1,JSON.stringify(box));
      await page.goto(base+'terlingua-data.html?verify=1225',{waitUntil:'domcontentloaded'});
      const links=await page.locator('a[download]').evaluateAll(as=>as.map(a=>a.href));
      assert(links.length>=4);
      if(width===1366)for(const link of links){const head=await page.request.head(link);assert(head.ok(),link);}
      assert.deepEqual(errors,[]);
      console.log('Passed at width '+width);
      await page.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
