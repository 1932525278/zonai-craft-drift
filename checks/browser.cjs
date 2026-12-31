const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('console',m=>console.log(m.type(),m.text().slice(0,400)));
 page.on('pageerror',e=>console.log('ERROR',e.stack));
 page.on('response',r=>console.log(r.status(),r.url()));
 page.setDefaultTimeout(5000);
 require('node:fs').mkdirSync('checks/screens',{recursive:true});
 const shot=async n=>{await page.waitForTimeout(350);await page.screenshot({path:'checks/screens/'+n+'.jpg',quality:93})};
 await page.goto(process.argv[2]||'http://127.0.0.1:8088/');
 await shot('title');
 if(process.argv[3]==='title')return;
 await page.click('[data-act=build]');
 await shot('build');
 await page.click('[data-act=go]');
 await shot('drive');
 await page.keyboard.down('w');await page.waitForTimeout(2500);await shot('jump');await page.keyboard.up('w');
 await page.keyboard.press('p');await shot('pause');
 await page.click('#pause [data-act=home]');
 await page.setViewportSize({width:390,height:844});await shot('mobile');
 await page.click('#title [data-act=build]');await shot('build-mobile');
 await page.click('[data-act=go]');await page.click('[data-act=touch]');await shot('drive-mobile');
 }finally{await browser.close()}
})()