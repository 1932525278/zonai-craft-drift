const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 page.setDefaultTimeout(5000);
 const errors=[],req=[];
 page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')errors.push(m.text())});
 page.on('pageerror',e=>errors.push(e.stack));
 page.on('response',r=>req.push([r.status(),r.url()]));
 const url=process.argv[2]||'http://127.0.0.1:8088/';
 require('node:fs').mkdirSync('work/v3/controls',{recursive:true});
 const shot=async n=>{await page.waitForTimeout(170);await page.screenshot({path:'work/v3/controls/'+n+'.jpg',quality:92})};
 const click=act=>page.locator('[data-act="'+act+'"]:visible').first().click();
 const press=k=>page.keyboard.press(k);
 const plan=()=>page.evaluate(()=>JSON.parse(localStorage.savedBlueprint));
 await page.goto(url);await click('mute');await click('help');await click('close');await click('build');
 await click('clear');
 assert.equal((await plan()).length,1);
 await page.mouse.click(683,380,{button:'right'});assert.equal((await plan()).length,1);
 console.log('seat guard',await page.textContent('#toast'));
 await page.mouse.move(683,380);
 await press('4');await press('q');await press('f');await shot('ghost');
 await page.mouse.click(683,380);let p=await plan();
 console.log('snap',p);
 assert.equal(p.length,2);assert.equal(p[1].rot,3);assert.equal(p[1].pitch,1);
 await press('Control+z');assert.equal((await plan()).length,1);
 await page.mouse.move(350,423);await press('1');await page.mouse.click(350,423);
 p=await plan();console.log('ground',p);assert.equal(p.length,2);assert.equal(p[1].y,0);
 await page.mouse.click(350,423,{button:'right'});console.log('delete',await plan());
 await page.mouse.move(683,380);await page.mouse.down({button:'right'});await page.mouse.move(430,310,{steps:8});await page.mouse.up({button:'right'});
 await page.mouse.wheel(0,80);await page.reload();await click('build');assert.ok(await page.evaluate(()=>JSON.parse(localStorage.muted)));
 await page.click('#build [data-act=map][data-value=coast]');
 for(let i=0;i<5;i++){
   await page.click('[data-act=preset][data-value="'+i+'"]');
   await shot('p'+i);
   await click('go');if(i===3)await press('g');await page.keyboard.down('w');
   await page.waitForTimeout(1000);await shot('d'+i);
   await page.waitForFunction(()=>parseFloat(document.querySelector('#jump').textContent)>0,null,{timeout:9500});
   console.log(i,await page.innerText('#dials'));
   await page.keyboard.up('w');await page.keyboard.up('Space');await press('r');await press('t');
   await press('Escape');assert.equal(await page.getAttribute('body','data-state'),'PAUSED');
   await press('p');await press('b');
 }
 await click('home');await click('quick');
 await page.keyboard.down('s');
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('扑通'),null,{timeout:9000});
 await page.keyboard.up('s');await page.waitForTimeout(1650);console.log('rescue',await page.innerText('#dials'));
 await press('p');await shot('results');
 console.log('requests',req.length,'errors',errors);
 assert.ok(req.every(([status,u])=>status===200&&u.startsWith(url)));assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})()