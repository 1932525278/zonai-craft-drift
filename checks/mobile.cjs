const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:2});
 page.on('console',m=>console.log(m.type(),m.text().slice(0,500)));
 page.on('pageerror',e=>console.log(e.stack));
 page.setDefaultTimeout(4000);
 require('node:fs').mkdirSync('work/v3/controls',{recursive:true});
 const shot=async n=>{await page.waitForTimeout(240);await page.screenshot({path:'work/v3/controls/'+n+'.jpg',quality:92,scale:'css'})};
 const tap=act=>page.locator('[data-act="'+act+'"]:visible').first().tap();
 await page.goto(process.argv[2]||'http://127.0.0.1:8088/');
 await shot('mobile');await tap('build');await shot('build-mobile');
 const len=()=>page.evaluate(()=>JSON.parse(localStorage.savedBlueprint).length);
 await tap('pitch');await page.touchscreen.tap(200,365);
 console.log('tap',await len());
 await tap('undo');
 const session=await page.context().newCDPSession(page);
 async function touch(type,...points){
  await session.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
 }
 await touch('touchStart',[175,315],[215,375]);await touch('touchMove',[140,282],[238,410]);await touch('touchEnd');
 await shot('pinch');
 await page.setViewportSize({width:844,height:390});await page.reload();await tap('build');
 await shot('build-land');
 await tap('go');await shot('drive-land');
 const center=async code=>{
  const btn=await page.locator('[data-code="'+code+'"]').boundingBox();
  return [btn.x+btn.width/2,btn.y+btn.height/2];
 };
 await touch('touchStart',await center('KeyW'),await center('Space'));
 await page.waitForTimeout(1100);console.log(await page.innerText('#dials'),await page.textContent('#fuel'));
 assert.ok(Number(await page.textContent('#speed'))>10);
 assert.ok(parseInt(await page.textContent('#fuel'))<98);
 await touch('touchEnd');await page.setViewportSize({width:390,height:844});await shot('drive-mobile');
 await tap('pause');await shot('pause-mobile');await tap('build');
 await page.setViewportSize({width:640,height:360});await shot('small-land');
 }finally{await browser.close()}
})()