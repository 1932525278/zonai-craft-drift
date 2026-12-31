// Edge with real pointer, keyboard and multi-touch input. Only observe DOM and
// network traffic. The application code and simulation clock are unchanged.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.argv[2]||'http://127.0.0.1:8088/';
const out=process.argv[3]||'work/v3/flight';
fs.mkdirSync(out,{recursive:true});
const errors=[],responses=[],layouts=[];
function monitor(page){
  page.setDefaultTimeout(16000);
  page.on('pageerror',e=>errors.push(e.stack));
  page.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push(m.text());});
  page.on('requestfailed',r=>errors.push(r.failure().errorText+' '+r.url()));
  page.on('response',r=>{
    responses.push(r.url());
    if(r.status()!==200||!r.url().startsWith(url))errors.push([r.status(),r.url()]);
    if(/\.m?js$/.test(r.url())&&!r.headers()['content-type'].startsWith('text/javascript'))errors.push('MIME '+r.url());
  });
}
const btn=(page,act,value)=>page.locator('[data-act="'+act+'"]'+(value==null?'':'[data-value="'+value+'"]')+':visible').first();
const shot=(page,n)=>page.screenshot({path:out+'/'+n+'.jpg',quality:92,scale:'css'});
const selected=(page,act)=>page.locator('[data-act="'+act+'"][aria-pressed=true]:visible').first().getAttribute('data-value');
async function layout(page,mode){
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const result=await page.evaluate(mode=>{
    const issues=[],seen=[];
    const test=mode==='build'?'header button,.setting button,#utility button,#stats,#tools button,#parts':
      '#actions button,#dials,#fuel,#flight,#utility button,#touch button,.valve';
    for(const el of document.querySelectorAll(test)){
      const {left:x,right:r,top:y,bottom:b,width,height}=el.getBoundingClientRect();
      if(!width||!height)continue;
      const id=el.id||el.dataset.code||el.dataset.act+(el.dataset.value||'');
      if(x<-.5||r>innerWidth+.5||y<-.5||b>innerHeight+.5)issues.push(['clipped',id,x,r,y,b]);
      for(const a of seen){
        const dx=Math.min(r,a.r)-Math.max(x,a.x),dy=Math.min(b,a.b)-Math.max(y,a.y);
        if(dx>.7&&dy>.7)issues.push(['overlap',id,a.id,dx,dy]);
      }
      seen.push({x,y,r,b,id});
    }
    if(mode==='build'){
      const all=[...document.querySelectorAll('#parts button')];
      if(all.length!==10||new Set(all.map(el=>el.offsetTop)).size>1)issues.push('parts row');
      const strip=document.querySelector('#parts');
      if(innerWidth>=800&&strip.scrollWidth>strip.clientWidth+1)issues.push('desktop overflow');
      if(innerWidth<500&&strip.scrollWidth<=strip.clientWidth)issues.push('missing scroll');
      for(const el of all)if(el.querySelector('b').scrollWidth>el.clientWidth)issues.push(el.dataset.value+' text');
    }
    return [innerWidth,innerHeight,mode,issues];
  },mode);
  layouts.push(result);
  if(result[3].length)console.log('Layout',result);
}
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  let page;
  try{
    page=await browser.newPage({viewport:{width:1440,height:900}});
    monitor(page);await page.goto(url);
    const click=(act,v)=>btn(page,act,v).click();
    const press=k=>page.keyboard.press(k);
    await click('build');assert.equal(await selected(page,'suspension'),'balanced');
    await click('preset',4);
    assert.equal(await page.locator('#presets button').count(),5);
    assert.match(await page.innerText('#stats'),/气动稳定/);
    await click('suspension','soft');await page.reload();await click('build');
    assert.equal(await selected(page,'suspension'),'soft');
    assert.equal(await selected(page,'preset'),'4');
    for(const [k,name] of [['9','wing'],['0','fin']]){
      await press(k);await press('q');
      assert.equal(await selected(page,'part'),name);
      await press('e');
    }
    await click('suspension','balanced');await page.mouse.move(5,5);
    await page.waitForTimeout(1650);await shot(page,'workshop');
    for(const [width,height] of [[1440,900],[1366,768],[1280,720],[1142,768],[1024,768],[820,720],[768,1024]]){
      await page.setViewportSize({width,height});await layout(page,'build');
    }
    await page.setViewportSize({width:1440,height:900});
    await click('go');await press('p');await click('suspension','stiff');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.suspension)),'stiff');
    await press('Escape');await press('b');assert.equal(await selected(page,'suspension'),'stiff');
    for(const [width,height] of [[1321,768],[1141,760],[1041,720],[810,620]]){
      await page.setViewportSize({width,height});await layout(page,'build');
    }
    await page.setViewportSize({width:1440,height:900});
    await click('suspension','balanced');await click('continue');
    await page.waitForFunction(()=>[...document.querySelectorAll('#travel i')].every(e=>Number(e.style.getPropertyValue('--stroke'))>.05));
    await page.keyboard.down('w');
    await page.waitForFunction(()=>{
      const a=[...document.querySelectorAll('#travel i')].map(e=>Number(e.style.getPropertyValue('--stroke')));
      return a[2]-a[0]>.18;
    });
    await shot(page,'squat');
    await page.waitForSelector('#flight:visible');
    await page.keyboard.up('w');
    await page.waitForFunction(()=>document.querySelector('#flight').innerText.includes('升重比'));
    await page.waitForTimeout(300);await layout(page,'drive');await shot(page,'glide');
    await page.keyboard.down('s');await page.waitForSelector('#flight.stall:visible');
    await shot(page,'stall');await page.keyboard.up('s');await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(180);await page.keyboard.up('ArrowUp');await press('r');
    await page.waitForSelector('#flight',{state:'hidden'});await page.close();

    page=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
    monitor(page);await page.goto(url);
    const tap=(a,v)=>btn(page,a,v).tap();
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))});
    const center=async code=>{
      const b=await page.locator('[data-code="'+code+'"]').boundingBox();
      return [b.x+b.width/2,b.y+b.height/2];
    };
    assert.deepEqual(await page.evaluate(()=>[
      document.querySelector('meta[name="apple-mobile-web-app-capable"]').content,
      document.querySelector('meta[name="viewport"]').content.includes('viewport-fit=cover'),
      getComputedStyle(document.body).webkitUserSelect
    ]),['yes',true,'none']);
    await tap('build');await tap('preset',4);await tap('suspension','soft');
    await page.waitForTimeout(1600);await shot(page,'phone-workshop');
    const shelf=await page.locator('#parts').boundingBox(),y=shelf.y+35;
    for(let i=0;i<3;i++){
      await touch('touchStart',[353,y]);for(const x of [284,210,117,25])await touch('touchMove',[x,y]);
      await touch('touchEnd');await page.waitForTimeout(190);
    }
    assert.ok(await page.evaluate(()=>document.querySelector('#parts').scrollLeft>300));
    await tap('part','fin');assert.equal(await selected(page,'part'),'fin');
    await page.tap('#stats strong');assert.match(await page.innerText('#stats'),/气动稳定/);
    await page.tap('#stats strong');
    const sizes=[[390,844],[375,667],[360,740],[320,568],[414,896],[430,932],[568,320],[640,360],[667,375],[740,360],[844,390],[932,430]];
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});await layout(page,'build');
      if([320,667,844].includes(width))await shot(page,'garage-'+width);
    }
    await page.setViewportSize({width:390,height:844});await tap('go');await tap('pause');
    assert.equal(await selected(page,'suspension'),'soft');
    await tap('suspension','balanced');await shot(page,'phone-pause');await tap('resume');
    await touch('touchStart',await center('KeyW'));
    await page.waitForSelector('#flight:visible');
    await touch('touchEnd');
    assert.equal(await page.innerText('[data-code=KeyW]'),'压头');assert.equal(await page.innerText('[data-code=KeyS]'),'抬头');
    await layout(page,'drive');await shot(page,'phone-glide');
    await touch('touchStart',await center('KeyS'),await center('KeyD'));
    assert.equal(await page.locator('#touch .down').count(),2);
    await page.waitForTimeout(240);await touch('touchEnd');await tap('reset');
    await page.setViewportSize({width:844,height:390});
    await touch('touchStart',await center('KeyW'),await center('Space'));
    await page.waitForFunction(()=>parseFloat(document.querySelector('#fuel b').textContent)<95);
    await touch('touchEnd');await tap('reset');await touch('touchStart',await center('KeyW'));
    await page.waitForSelector('#flight:visible');await touch('touchEnd');await layout(page,'drive');
    await shot(page,'landscape-glide');await touch('touchStart',await center('KeyW'));
    await page.waitForTimeout(160);await touch('touchEnd');await tap('reset');
    for(const [width,height] of sizes){await page.setViewportSize({width,height});await layout(page,'drive');}
    await tap('build');
    for(const [width,height] of sizes){await page.setViewportSize({width,height});await layout(page,'build');}
    assert.ok(responses.some(r=>r.endsWith('/vendor/rapier.mjs'))&&responses.some(r=>r.endsWith('/vendor/three.module.min.js')));
    console.log(layouts.length,'layouts',responses.length,'responses',new Set(responses).size,'unique URLs');
    assert.deepEqual(errors,[]);assert.deepEqual(layouts.filter(r=>r[3].length),[]);
    console.log('V3 desktop + touch OK, 0 errors, warnings or failed requests');
  }catch(e){
    console.error(errors);
    if(page&&!page.isClosed())await shot(page,'failure');
    throw e;
  }finally{await browser.close();}
})();
