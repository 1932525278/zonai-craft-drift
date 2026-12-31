const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('console',m=>console.log(m.type(),m.text().slice(0,240)));
 page.on('pageerror',e=>console.log(e.stack));
 await page.route('**/src/main.js',async route=>{
  const r=await route.fetch();
  await route.fulfill({response:r,body:await r.text()+'\nwindow.measure=()=>[renderer.info.memory,renderer.info.render];'});
 });
 await page.goto(process.argv[2]||'http://127.0.0.1:8088/');
 const fps=()=>page.evaluate(async()=>{
   const ts=[];
   for(let i=0;i<=72;i++)ts.push(await new Promise(requestAnimationFrame));
   const gl=document.querySelector('canvas').getContext('webgl2');
   return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),72000/(ts.at(-1)-ts[0]),window.measure()];
 });
 console.log(await fps());
 await page.click('[data-act=build]');await page.click('[data-act=preset][data-value="4"]');console.log(await fps());
 for(let i=0;i<10;i++){
   await page.click('[data-act=preset][data-value="1"]');await page.click('[data-act=preset][data-value="4"]');
 }
 console.log(await fps());
 await page.click('[data-act=go]');await page.keyboard.down('w');console.log(await fps());await page.waitForSelector('#flight:visible');console.log(await fps());
 }finally{await browser.close()}
})()