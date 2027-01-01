// Edge desktop and touch emulation. Appended observer reads real renderer,
// race and input state without changing the controls, game clock or physics.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.argv[2]||'http://127.0.0.1:8088/';
const out=process.argv[3]||'work/v6/browser';
fs.mkdirSync(out,{recursive:true});
const errors=[],responses=[],layouts=[];
const shot=(page,name)=>page.screenshot({path:out+'/'+name+'.jpg',quality:90,scale:'css'});
async function layout(p,key,mode){
  const issues=await p.evaluate(mode=>{
    const problems=[],seen=[];
    const sel=mode==='garage'?'header button,.setting button,#utility button,#stats,#tools button,#parts':
      mode==='pause'?'#pause button,#segment,#leaderboard,#results':
      '#actions button,#drive .orient button,#dials,#fuel,#flight,#utility button,#touch button,.valve,#stick';
    for(const el of document.querySelectorAll(sel)){
      const {left:x,right:r,top:y,bottom:b,width,height}=el.getBoundingClientRect();
      if(!width||!height)continue;
      const id=el.id||el.dataset.code||el.dataset.act+(el.dataset.value||'');
      if(x<-.5||r>innerWidth+.5||y<-.5||b>innerHeight+.5)problems.push(['clipped',id,x,r,y,b]);
      for(const a of seen){
        const dx=Math.min(r,a.r)-Math.max(x,a.x),dy=Math.min(b,a.b)-Math.max(y,a.y);
        if(dx>1&&dy>1)problems.push(['overlap',id,a.id,dx,dy]);
      }
      seen.push({x,y,r,b,id});
    }
    return problems;
  },mode);
  layouts.push([key,mode,issues]);
  if(issues.length)console.log('Layout',key,mode,issues);
}
async function sample(p,key,minActive=0){
  const data=await p.evaluate(async()=>{
    const ts=[],stats=[];
    for(let i=0;i<=150;i++){
      ts.push(await new Promise(requestAnimationFrame));stats.push(window.snapshot());
    }
    const times=ts.slice(1).map((t,i)=>t-ts[i]).sort((a,b)=>a-b);
    const gl=document.querySelector('canvas').getContext('webgl2');
    return {fps:+(150000/(ts.at(-1)-ts[0])).toFixed(1),p95:+times[142].toFixed(1),
      active:Math.max(...stats.map(d=>d.active)),balls:Math.max(...stats.map(d=>d.balls)),
      distance:+(stats.at(-1).s-stats[0].s).toFixed(2),chunks:Math.max(...stats.map(d=>d.chunks)),calls:Math.max(...stats.map(d=>d.calls)),
      triangles:Math.max(...stats.map(d=>d.triangles)),near:Math.max(...stats.map(d=>d.near)),
      gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)};
  });
  console.log(key,JSON.stringify(data));
  assert.ok(data.chunks>=1&&data.chunks<=10&&data.near===5&&data.active>=minActive&&data.fps>=60);
  if(minActive>=20)assert.ok(data.balls>=minActive&&data.distance>1);
}
async function visit(b,key,width,height){
  const mobile=key!=='desktop';
  const p=await b.newPage({...mobile?devices['iPhone 13']:{},viewport:{width,height},deviceScaleFactor:mobile?3:1});
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>errors.push(e.stack));
  p.on('console',m=>{if(['error','warning'].includes(m.type()))errors.push([key,m.type(),m.text()]);});
  p.on('requestfailed',r=>errors.push([r.url(),r.failure().errorText]));
  p.on('response',r=>{
    responses.push(r.url());
    if(r.status()>=400||!r.url().startsWith(url))errors.push([r.status(),r.url()]);
    if(/\.m?js$/.test(r.url())&&!r.headers()['content-type'].startsWith('text/javascript'))errors.push(['MIME',r.url()]);
  });
  await p.route('**/src/main.js',async route=>{
    const r=await route.fetch();
    await route.fulfill({response:r,body:await r.text()+`
    import {section as survey,at as lanePoint} from './track.js';
    const turnDemand=()=>{
      const car=run?.car;
      if(!car||!run.park)return 0;
      const target=lanePoint(survey(car.s+Math.max(11,car.speed*.5)),0,1).sub(car.pos);
      return Math.atan2(target.dot(car.right),Math.max(4,target.dot(car.forward)))+car.omega.dot(car.up)*.05;
    };
    const markers=[];
    scene.traverse(m=>{if(m.userData.signCount)markers.push([m.parent.name,m.userData.signCount,m.material.isMeshBasicMaterial]);});
    window.signBatches=markers;
    window.snapshot=()=>({demand:turnDemand(),pitch:control.pitch,turn:control.turn,gas:control.throttle,mode,
      seconds:run?.time,detached:run?.car.debris.length,cooldown:run?.car.cooldown,
      active:run?.arena.objects.filter(o=>o.active).length,balls:run?.arena.balls.filter(o=>o.active).length,
      chunks:run?.visibleChunks,near:run?.bots.filter(d=>!d.far).length,s:run?.car.s,up:run?.car.up.y,
      far:camera.far,fog:scene.fog.far,geo:renderer.info.memory.geometries,tex:renderer.info.memory.textures,
      calls:renderer.info.render.calls,triangles:renderer.info.render.triangles});`});
  });
  const btn=(a,v)=>p.locator('[data-act="'+a+'"]'+(v==null?'':'[data-value="'+v+'"]')+':visible').first();
  const click=(a,v)=>mobile?btn(a,v).tap():btn(a,v).click();
  const snap=()=>p.evaluate(()=>window.snapshot());
  const settle=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  try{
    await p.goto(url);assert.match(await p.title(),/V7/);
    await p.waitForFunction(()=>typeof window.snapshot==='function');
    assert.equal(await p.evaluate(async()=>{
      const r=await fetch(document.querySelector('link[rel=manifest]').href);
      return r.headers.get('content-type').includes('application/manifest+json')&&(await r.json()).display;
    }),'fullscreen');
    assert.match(await p.innerText('body'),/云端秋名山/);
    const batches=await p.evaluate(()=>window.signBatches);
    const signs=batches.reduce((n,[,count])=>n+count,0);
    assert.ok(signs>=150&&new Set(batches.map(b=>b[0])).size===batches.length&&batches.every(b=>b[2]));
    assert.ok(batches.length<=23);
    if(!mobile)console.log('unlit direction signs',signs,'batches',batches.length);
    await shot(p,key+'-title');
    if(mobile){
      // Exercise the no-Fullscreen-API branch used on iPhone Safari.
      await p.evaluate(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false,configurable:true}));
      await click('fullscreen');await p.waitForSelector('#fsTip:visible');await click('closeFs');
    }else{
      await click('fullscreen');await p.waitForFunction(()=>!!document.fullscreenElement);
      await click('fullscreen');await p.waitForFunction(()=>!document.fullscreenElement);
    }
    await click('build');await settle();
    assert.equal(await p.locator('#parts button').count(),11);
    assert.equal(await p.locator('#presets button').count(),6);
    assert.equal(await btn('ai').getAttribute('aria-pressed'),'true');
    await layout(p,key,'garage');
    await click('ai');assert.equal(await btn('ai').getAttribute('aria-pressed'),'false');await click('ai');
    const plan=()=>p.evaluate(()=>localStorage.savedBlueprint);
    const old=await plan();
    await click('random');assert.notEqual(await plan(),old);
    assert.match(await p.innerText('#toast'),/已随机拼装：「.+」/);
    if(mobile)await click('undo');else await p.keyboard.press('Control+z');
    assert.equal(await plan(),old);
    await click('preset',4);await p.waitForTimeout(1650);
    await shot(p,key+'-garage');
    const extra=key==='desktop'?[[1366,768],[1280,720],[1142,768],[1024,768],[820,720],[768,1024]]:
      key==='portrait'?[[375,667],[360,740],[320,568],[414,896],[430,932]]:[[667,375],[740,360],[932,430]];
    async function resizeChecks(mode){
      for(const [w,h] of extra){
        await p.setViewportSize({width:w,height:h});await settle();await layout(p,w+'x'+h,mode);
      }
      await p.setViewportSize({width,height});await settle();
    }
    await resizeChecks('garage');
    await click('go');await settle();await layout(p,key,'drive');
    assert.match(await p.innerText('#rank'),/第 [1-6] \/ 6 名/);
    assert.match(await p.innerText('#mileage'),/11\.2 km/);
    assert.match(await p.innerText('#cp'),/0 \/ 27/);
    assert.equal(await p.locator('.rival').count(),5);
    const info=await snap();assert.ok(info.far>=1400&&info.fog>=1100&&info.fog<=1350);
    await shot(p,key+'-grid');
    if(!mobile)await p.keyboard.down('w');
    await sample(p,key);
    if(!mobile)await p.keyboard.up('w');
    await resizeChecks('drive');
    await click('pause');await settle();
    assert.equal(await p.locator('#leaderboard div').count(),6);
    await layout(p,key,'pause');await shot(p,key+'-board');
    await click('ai');assert.equal(await p.locator('#leaderboard div').count(),1);
    await click('ai');assert.equal(await p.locator('#leaderboard div').count(),6);
    await click('resume');await click('reset');
    if(mobile){
      const cdp=await p.context().newCDPSession(p);
      const touch=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))});
      async function center(sel){
        const b=await p.locator(sel).boundingBox();return [b.x+b.width/2,b.y+b.height/2];
      }
      const gas=await center('[data-code=KeyW]'),[x,y]=await center('#stick');
      await touch('touchStart',[x,y],gas);await touch('touchMove',[x+31,y-32],gas);
      await p.waitForFunction(()=>snapshot().gas===1&&snapshot().turn>.4&&snapshot().pitch>.4);
      await touch('touchMove',[x-31,y+32],gas);
      await p.waitForFunction(()=>snapshot().turn<-.4&&snapshot().pitch<-.4);
      await touch('touchEnd');await settle();assert.equal((await snap()).turn,0);
      await click('touchMode');await settle();await layout(p,key,'pad');await shot(p,key+'-pad');
      for(const [code,sign] of [['PitchUp',1],['PitchDown',-1]]){
        await touch('touchStart',await center('[data-code="'+code+'"]'),gas,await center('[data-code=KeyD]'));
        await p.waitForFunction(sign=>snapshot().pitch===sign&&snapshot().gas===1&&snapshot().turn===1,sign);
        await touch('touchEnd');
      }
      await click('touchMode');await click('fullscreen');await p.waitForSelector('#fsTip:visible');await click('closeFs');
      await p.setViewportSize({width:height,height:width});await settle();
      assert.ok(await p.evaluate(()=>Math.abs(document.querySelector('canvas').width/visualViewport.width-1.5)<.01));
      await p.setViewportSize({width,height});
    }
    await click('build');await settle();await layout(p,key+'-continue','garage');await resizeChecks('garage');
    await click('random');await click('continue');await settle();
    assert.equal((await snap()).mode,'DRIVE');
    if(mobile){
      await click('pause');await p.selectOption('#segment','19');await click('practice');
      await settle();await sample(p,key+'-twin-loops');
    }
    for(const [cp,name,count] of [[3,'windmill',13],[10,'bowling',20],[14,'hairpins',1],[22,'inferno',22],[24,'shears',8]]){
      await click('pause');await p.selectOption('#segment',String(cp));await click('practice');
      await settle();
      let release;
      if(mobile){
        const ctl=await p.context().newCDPSession(p);
        const {x,y,width,height}=await p.locator('[data-code=KeyW]').boundingBox();
        await ctl.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
        release=async()=>{await ctl.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await ctl.detach();};
      }else{
        await p.keyboard.down('w');release=()=>p.keyboard.up('w');
      }
      await p.waitForFunction(()=>snapshot().seconds>1.7);
      await sample(p,key+'-'+name,count);
      await release();
      await layout(p,key+'-'+name,'drive');
      await shot(p,key+'-'+name);
    }
    if(!mobile){
      await click('pause');await click('ai');await click('resume');
      const mem=[],profiler=await p.context().newCDPSession(p);
      for(let i=0;i<10;i++){
        await click('restart');await settle();
        await profiler.send('HeapProfiler.collectGarbage');
        const d=await snap(),heap=await profiler.send('Runtime.getHeapUsage');
        mem.push([d.geo,d.tex,+(heap.usedSize/1048576).toFixed(2)]);
      }
      await profiler.detach();
      console.log('memory geometry/texture/post-GC heap MiB, ten solo restarts',JSON.stringify(mem));
      assert.ok(mem.slice(2).every(([g,t,h])=>g<=mem[1][0]+2&&t===mem[1][1]&&h<=mem[1][2]+5));
      // Two real keyboard launches, no scripted position/velocity changes.
      await click('build');await click('preset',1);await click('go');await click('pause');
      await p.selectOption('#segment','3');await click('practice');
      await p.keyboard.down('w');
      for(const mark of [1291,1371]){
        await p.waitForFunction(s=>snapshot().s>=s,mark);
        await p.keyboard.press('e');await p.waitForFunction(()=>snapshot().cooldown>1.5);
      }
      await p.waitForFunction(()=>snapshot().s>1439);
      await p.keyboard.up('w');assert.equal((await snap()).detached,0);
      await shot(p,'triple-hammer');
      await click('build');await click('preset',0);await click('go');await click('pause');
      for(const [cp,photo] of [[14,'hairpin-entry'],[24,'sprint-entry'],[17,'bridges'],[10,'bowling-entry']]){
        await p.selectOption('#segment',String(cp));await click('practice');await settle();
        await shot(p,photo);await click('pause');
      }
      await p.selectOption('#segment','19');await click('practice');await settle();
      await shot(p,'double-loop');
      await p.keyboard.down('w');
      await p.waitForFunction(()=>snapshot().up<-.94);await shot(p,'inverted');
      await p.waitForFunction(()=>snapshot().s>8140);await p.keyboard.up('w');
      await p.keyboard.press('b');await click('continue');assert.match(await p.innerText('#cp'),/19 \/ 27/);
      await click('pause');await p.selectOption('#segment','26');await click('practice');await p.keyboard.down('w');
      // Drive the new curved approach with real A/D key presses.
      let held='';
      for(let i=0;i<600;i++){
        const {s,demand}=await snap();
        if(s>10953)break;
        const turn=demand>.056?'d':demand<-.056?'a':'';
        if(turn!==held){
          if(held)await p.keyboard.up(held);
          if(turn)await p.keyboard.down(turn);
          held=turn;
        }
        await p.waitForTimeout(22);
      }
      if(held)await p.keyboard.up(held);
      await p.waitForFunction(()=>snapshot().s>11081);await click('pause');await click('ai');await click('resume');await p.keyboard.down('w');
      await p.waitForFunction(()=>snapshot().mode==='FINISHED',null,{timeout:35000});
      await p.keyboard.up('w');assert.equal(await p.locator('#leaderboard div').count(),6);await shot(p,'finish');
      await click('build');await click('map','coast');await click('go');await settle();
      assert.equal((await snap()).near,5);await shot(p,'coast');
    }
    console.log(key,'touch/controls, toggles and navigation OK');
  }catch(err){
    await shot(p,key+'-failure');console.log('Failed state',await snap().catch(()=>null));throw err;
  }finally{await p.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true});
  try{
    for(const size of [['desktop',1440,900],['portrait',390,844],['landscape',844,390]])await visit(b,...size);
    for(const file of ['vendor/rapier.mjs','vendor/three.module.min.js','src/randomizer.js','src/ai.js','src/obstacles.js','manifest.webmanifest'])
      assert.ok(responses.some(r=>r.endsWith('/'+file)));
    assert.deepEqual(layouts.filter(l=>l[2].length),[]);
    assert.deepEqual(errors,[]);
    console.log(layouts.length,'layouts',responses.length,'responses',new Set(responses).size,'URLs; 0 errors/warnings/404/failed');
  }finally{console.log('issues',errors);await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
