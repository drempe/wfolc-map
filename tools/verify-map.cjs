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
      await page.goto(base+'terlingua.html?view=lidar&verify=geology2',{waitUntil:'domcontentloaded'});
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
      assert(!/The source scale|even at close zoom/.test(await page.locator('#geology-key').textContent()));
      // Non-interactive images can hide clickable polygons. Sample the visible Qf fill too.
      const clip={x:Math.round(polygon.x+polygon.width*.52)-2,
        y:Math.round(polygon.y+polygon.height*.55)-2,width:5,height:5};
      async function renderedColor(value) {
        await page.locator('#opacity').evaluate((el,v)=>{
          el.value=v;
          el.dispatchEvent(new Event('input',{bubbles:true}));
        },value);
        const png=await page.screenshot({clip,animations:'disabled'});
        return page.evaluate(async source=>{
          const im=new Image();
          im.src=source;
          await im.decode();
          const context=document.createElement('canvas').getContext('2d');
          context.drawImage(im,0,0);
          return Array.from(context.getImageData(2,2,1,1).data).slice(0,3);
        },'data:image/png;base64,'+png.toString('base64'));
      }
      const baseRGB=await renderedColor(0);
      const geologyRGB=await renderedColor(100);
      assert(geologyRGB.every((c,i)=>Math.abs(c-[255,187,83][i])<6),JSON.stringify(geologyRGB));
      assert(geologyRGB.some((c,i)=>Math.abs(c-baseRGB[i])>20));
      const blended=await renderedColor(65);
      assert(blended.every((c,i)=>Math.abs(c-(.35*baseRGB[i]+.65*geologyRGB[i]))<6));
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
