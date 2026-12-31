// Real Edge, real-time keyboard/touch events. The game is never instrumented.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.argv[2]||'http://127.0.0.1:8088/';
const out=process.argv[3]||'work/v3/browser';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const errors=[],requests=[];
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 function monitor(page){
   page.on('pageerror',e=>errors.push(e.stack));
   page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text())});
   page.on('requestfailed',r=>errors.push('failed '+r.url()));
   page.on('response',r=>{
     requests.push(r.url());
     if(!r.url().startsWith(url)||r.status()!==200)errors.push([r.url(),r.status()]);
     if(r.url().endsWith('.mjs')&&!r.headers()['content-type'].startsWith('text/javascript'))errors.push('wrong MIME');
   });
   page.setDefaultTimeout(12500);
 }
 monitor(page);
 const shot=async(name,p=page)=>p.screenshot({path:out+'/'+name+'.jpg',quality:92,scale:'css'});
 const click=(a,v,p=page)=>p.locator('[data-act="'+a+'"]'+(v===undefined?'':'[data-value="'+v+'"]')+':visible').first().click();
 const press=k=>page.keyboard.press(k);
 const cp=n=>page.waitForFunction(n=>document.querySelector('#cp').textContent==='CP '+n+' / 7',n);
 const mode=async(m)=>assert.equal(await page.getAttribute('body','data-state'),m);
 const count=()=>page.evaluate(()=>JSON.parse(localStorage.savedBlueprint).length);
 try{
   await page.goto(url);await page.waitForSelector('body[data-map=parkour]');await page.waitForTimeout(350);
   await shot('title');await click('help');await click('close');await click('mute');await click('mute');
   await click('map','coast');await click('map','parkour');await click('build');await mode('BUILD');
   await shot('garage');assert.equal(await page.locator('#parts button').count(),10);
   await click('durability');assert.equal(await page.innerText('#build .durability'),'坚固无损');
   await click('clear');assert.equal(await count(),1);
   await page.mouse.click(720,450,{button:'right'});assert.equal(await count(),1);
   for(const [k,part] of [['7','stabilizer'],['8','spring'],['9','wing'],['0','fin']]){
     await press(k);await page.mouse.move(720,450);await page.mouse.click(720,450);
     assert.equal(await count(),2);assert.equal(await page.evaluate(()=>JSON.parse(localStorage.savedBlueprint).at(-1).type),part);
     await press('Control+z');assert.equal(await count(),1);
   }
   await click('preset',1);await click('go');await press('p');await mode('PAUSED');
   await click('durability');assert.equal(await page.innerText('#pause .durability'),'真实易损');
   await press('Escape');await page.waitForTimeout(320);await press('e');await page.waitForTimeout(290);
   assert.match(await page.innerText('#ready'),/s$/);await shot('spring');
   await press('r');await page.waitForTimeout(220);assert.equal(await page.innerText('#faults'),'1');
   await press('t');await page.waitForTimeout(220);assert.equal(await page.innerText('#faults'),'0');
   await page.keyboard.down('s');
   await page.waitForFunction(()=>document.querySelector('#faults').textContent==='1');
   await page.keyboard.up('s');await page.waitForTimeout(460);
   assert.ok(Number(await page.textContent('#speed'))<2);
   await press('b');await click('preset',0);await click('go');
   const route=[0,3,0,0,3,1,2];
   for(let i=0;i<route.length;i++){
     if(i){
       await press('b');await mode('BUILD');
       await click('preset',route[i]);await shot('cp'+i+'-workshop');
       await click('continue');await cp(i);
     }
     if(route[i]===3)await page.waitForTimeout(1360);
     const gas=route[i]===3?'Space':'w';
     await page.keyboard.down(gas);
     const delay=[3240,2030,2750,3310,2000,3980,2600][i];
     await page.waitForTimeout(delay);await shot('stage'+(i+1));
     await cp(i+1);await page.keyboard.up(gas);
     console.log('CP',i+1,await page.textContent('#timer'),'faults',await page.textContent('#faults'));
   }
   assert.equal(await page.textContent('#faults'),'0');
   await mode('FINISHED');assert.ok(await page.isHidden('[data-act=resume]'));await page.waitForTimeout(620);await shot('finish');
   assert.ok(await page.evaluate(()=>Number(localStorage.bestTime)>0));
   assert.match(await page.innerText('#headline'),/纪录/);
   await click('home');await click('map','coast');await click('quick');await page.keyboard.down('w');
   await page.waitForFunction(()=>Number(document.querySelector('#score').innerText)>=200);
   assert.ok(parseFloat(await page.innerText('#distance'))<40);
   await page.waitForFunction(()=>parseFloat(document.querySelector('#jump').innerText)>10);
   await page.waitForFunction(()=>parseFloat(document.querySelector('#distance').innerText)>101);
   await page.keyboard.up('w');await shot('coast');console.log('coast',await page.innerText('#dials'));
   assert.ok(Number(await page.textContent('#score'))>=750);
   await press('b');await click('map','parkour');assert.ok(await page.isHidden('[data-act=continue]'));
   await click('map','coast');assert.ok(await page.isVisible('[data-act=continue]'));
   await click('home');await page.reload();await click('build');assert.ok(await count()>5);
   const m=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1});
   monitor(m);await m.goto(url);await m.waitForSelector('body[data-map]');await shot('phone-title',m);
   await click('build',undefined,m);await shot('phone-build',m);
   await click('part','spring',m);await click('preset',2,m);await click('go',undefined,m);await m.waitForTimeout(300);
   await m.tap('#launchSpring');await m.waitForTimeout(150);
   assert.match(await m.innerText('#ready'),/s$/);await shot('phone-spring',m);
   await m.setViewportSize({width:844,height:390});await m.waitForTimeout(250);await shot('phone-land',m);
   await click('build',undefined,m);await shot('phone-land-build',m);
   assert.deepEqual(await m.evaluate(()=>{
     const a=[...document.querySelectorAll('#parts button')].map(b=>b.getBoundingClientRect());
     return [new Set(a.map(b=>b.y)).size,a[0].x>=0,a.at(-1).right<=innerWidth];
   }),[1,true,true]);
   assert.ok(requests.some(r=>r.endsWith('/vendor/rapier.mjs')));
   assert.equal(requests.filter(r=>r.endsWith('.wasm')).length,0);
   console.log(requests.length+' responses, '+new Set(requests).size+' unique local URLs');
   assert.deepEqual(errors,[]);
 }catch(e){
   console.error('Failure',e,errors,await page.innerText('body'));await shot('failure');throw e;
 }finally{await browser.close()}
})()
