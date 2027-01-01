// Local Edge, actual rendered UI and Rapier. Only the orientation sensor and
// Safari permission API are simulated. The desktop record test additionally
// runs the production 120 Hz solver in a batch, seeded like the Node trial.
const {chromium,devices}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const url=process.argv[2]||'http://127.0.0.1:8088/';
const out=process.argv[3]||'work/v7/views';
fs.mkdirSync(out,{recursive:true});
const issues=[],responses=[],frames=[];
let layouts=0;
const observer=`
import {climb} from './climber.js';
window.replayTower=()=>{
  // The restart picks its normal seed from Math.random. Restore the original
  // source before the first tick. Submit only input, never set body state.
  const original=Math.random;
  try{Math.random=()=>1324/2**32;action('restart');}
  finally{Math.random=original;}
  if(run.seed!==1324||run.practice||run.checkpoint!==0)throw Error('seeded start failed');
  const cp=[];
  for(let i=0;i<24000&&!run.finished;i++){
    run.tick(climb(run.car),(t,d)=>{
      if(t==='checkpoint')cp.push(d);
      if(t==='finish')event(t,d);
    });
  }
  return {seed:run.seed,time:run.time,cp,record:run.record,faults:run.faults};
};
window.v7=()=>{
  const c=run?.car,f=c?.nodes.find(n=>n.p.type==='fin')?.aero;
  const wings=c?.nodes.filter(n=>n.p.type==='wing')||[];
  const mats=new Set();
  car?.traverse(o=>{if(o.material)mats.add(o.material)});
  const point=new THREE.Vector3(2,.04,1).project(camera);
  return {mode,map,plan:builder.plan,point:[(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2],
    turn:control.turn,pitch:control.pitch||0,gyro:gyro.enabled,level:gyro.level,steer:c?.steer,bank:c?.leanAngle,
    weight:c?.weightShift,roll:c?.right.y,tilt:c?.forward.y,air:c?.air,s:c?.s,time:run?.time,ai:run?.bots.length,
    fins:f?.deflection[0],rudder:f?.rudder,flaps:wings.map(n=>n.aero.deflection[0]),
    moto:c?.tires.filter(n=>n.moto).length,stage:run?.checkpoint,blocks:run?.arena.extras.reduce((n,o)=>n+o.blocks.length,0),
    geo:renderer.info.memory.geometries,tex:renderer.info.memory.textures,ratio:renderer.getPixelRatio(),
    pmrem:scene.environment===reflection.texture&&scene.environment.mapping===THREE.CubeUVReflectionMapping,
    intensity:scene.environmentIntensity,shadow:world.sun.shadow.map?.width,def:world.sun.shadow.mapSize.x,
    pbr:[...mats].filter(m=>m.isMeshStandardMaterial).length,
    bump:[...mats].filter(m=>m.bumpMap?.isCanvasTexture&&m.map?.anisotropy>=4).length,
    aces:renderer.toneMapping===THREE.ACESFilmicToneMapping&&renderer.outputColorSpace===THREE.SRGBColorSpace,
    density:fx.density,webgl:renderer.getContext().getError(),env:scene.environment?.image.width};
};`;
async function visit(b,key,w,h,angle){
  const phone=key!=='desktop';
  const p=await b.newPage({...phone?devices['iPhone 13']:{},viewport:{width:w,height:h},deviceScaleFactor:phone?3:1});
  p.setDefaultTimeout(16000);
  p.on('pageerror',e=>issues.push(e.stack));
  p.on('console',m=>{if(['error','warning'].includes(m.type()))issues.push([key,m.type(),m.text()]);});
  p.on('requestfailed',r=>issues.push([r.url(),r.failure()]));
  p.on('response',r=>{responses.push(r.url());if(r.status()>=400||!r.url().startsWith(url))issues.push([r.url(),r.status()]);});
  await p.route('**/src/main.js',async route=>{
    const r=await route.fetch();
    await route.fulfill({response:r,body:await r.text()+observer});
  });
  await p.addInitScript(a=>{
    window.simAngle=a;window.permission='granted';window.gestures=[];
    Object.defineProperty(screen.orientation,'angle',{get:()=>simAngle,configurable:true});
    let inClick=false;
    document.addEventListener('click',()=>{inClick=true;},true);
    window.addEventListener('click',()=>{inClick=false;});
    window.mockOrientation=class DeviceOrientationEvent extends Event{
      constructor(type,{beta,gamma}){super(type);this.beta=beta;this.gamma=gamma;}
      static requestPermission(){
        gestures.push(inClick&&navigator.userActivation.isActive);
        return Promise.resolve(window.permission);
      }
    };
    window.DeviceOrientationEvent=mockOrientation;
    window.fireTilt=(beta,gamma)=>dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta,gamma}));
  },angle);
  const btn=(a,v)=>p.locator('[data-act="'+a+'"]'+(v==null?'':'[data-value="'+v+'"]')+':visible').first();
  const click=(a,v)=>phone?btn(a,v).tap():btn(a,v).click();
  const snap=()=>p.evaluate(()=>v7());
  const settle=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  const shot=async name=>{await settle();await p.screenshot({path:out+'/'+key+'-'+name+'.jpg',quality:88,scale:'css'});};
  async function check(){
    const a=await snap();assert.equal(a.webgl,0);
    const errors=await p.evaluate(()=>{
      const boxes=[],errors=[];
      for(const o of document.querySelectorAll('button:not(#parts button),#dials,#leaderboard,#segment,#parts,#stick,#stats,#results,#fuel,#flight,#power')){
        const {left:x,right:r,top:y,bottom:b,width,height}=o.getBoundingClientRect();
        if(!width||!height)continue;
        const name=o.id||o.dataset.code||o.dataset.act+(o.dataset.value||'');
        if(x<-.5||y<-.5||r>innerWidth+.5||b>innerHeight+.5)errors.push(['clip',name,x,y,r,b]);
        for(const el of boxes)if(Math.min(el.r,r)-Math.max(el.x,x)>1&&Math.min(el.b,b)-Math.max(el.y,y)>1)
          errors.push(['overlap',name,el.name]);
        boxes.push({x,y,r,b,name});
      }
      return errors;
    });layouts++;assert.deepEqual(errors,[],key+' '+a.mode+' '+JSON.stringify(errors));
  }
  async function sample(name){
    const timing=await p.evaluate(async()=>{
      const ts=[];
      for(let i=0;i<=150;i++)ts.push(await new Promise(requestAnimationFrame));
      const intervals=ts.slice(1).map((t,i)=>t-ts[i]).sort((a,b)=>a-b);
      return [+(150000/(ts.at(-1)-ts[0])).toFixed(1),+intervals[142].toFixed(1)];
    });
    console.log(key,name,'FPS / p95 ms',...timing);frames.push(timing[0]);assert.ok(timing[0]>=60);
  }
  const tilt=(roll,pitch)=>p.evaluate(([r,p])=>{
    const [b,g]=simAngle===90?[r,-p]:simAngle===-90?[-r,p]:[p,r];
    fireTilt(18+b,7+g);
  },[roll,pitch]);
  const practice=async cp=>{await click('pause');await p.selectOption('#segment',String(cp));await click('practice');await settle();};
  try{
    await p.goto(url);await p.waitForFunction(()=>window.v7!=null);await settle();
    await click('map','trials');await check();await shot('title');
    await click('quick');await settle();await check();await shot('trials');
    const a=await snap();
    assert.ok(a.aces&&a.pmrem&&a.pbr>12&&a.bump>0&&a.env>=256&&a.shadow===2048&&a.ai===0&&a.moto===2);
    assert.match(await p.innerText('#mileage'),/海拔.*342/);assert.match(await p.innerText('#cp'),/0 \/ 14/);
    console.log(key,'ACES PMREM, PBR/bump, shadow, DPR',a.aces,a.pmrem,a.pbr,a.bump,a.shadow,a.ratio);
    await sample('trials');
    await click('pause');await check();await click('ai');assert.equal((await snap()).ai,2);
    await check();await shot('pause');await click('ai');await click('quality');await settle();
    const low=await snap();
    assert.ok(low.def===1024&&low.shadow===1024&&low.intensity<a.intensity&&low.ratio<a.ratio&&low.density<a.density);
    assert.equal(await p.evaluate(()=>localStorage.quality),'false');
    await click('resume');await settle();await sample('smooth');
    await click('build');await click('preset',5);await settle();await check();await shot('garage');
    await click('quality');await settle();assert.equal((await snap()).shadow,2048);
    assert.equal(await p.locator('#parts button').count(),11);
    assert.equal(await p.locator('#presets button').count(),6);
    await click('part','moto_wheel');await shot('wheel');
    assert.equal(await btn('part','moto_wheel').getAttribute('aria-pressed'),'true');
    const {plan,point}=await snap();
    if(phone)await p.touchscreen.tap(...point);else await p.mouse.click(...point);
    await settle();const built=await snap();
    assert.equal(built.plan.length,plan.length+1);assert.equal(built.plan.at(-1).type,'moto_wheel');
    assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.savedBlueprint)),built.plan);
    await click('undo');assert.deepEqual((await snap()).plan,plan);
    await click('go');await settle();
    if(!phone){
      await p.evaluate(()=>window.DeviceOrientationEvent=undefined);await click('gyro');
      assert.match(await p.innerText('#toast'),/传感器/);
      await p.evaluate(()=>{window.DeviceOrientationEvent=mockOrientation;window.permission='denied';});
      await click('gyro');assert.equal((await snap()).gyro,false);
      assert.match(await p.innerText('#toast'),/权限/);await p.evaluate(()=>window.permission='granted');
    }
    await click('gyro');await tilt(0,0);await tilt(2,3);await p.waitForTimeout(160);
    assert.equal((await snap()).turn,0);
    await p.keyboard.down('w');await p.waitForFunction(()=>v7().s>9);
    await tilt(19,19);
    await p.waitForFunction(()=>v7().turn>.55&&v7().pitch>.55);
    await p.waitForTimeout(90);
    const lean=await snap();await p.keyboard.up('w');
    console.log(key,angle,'turn/pitch/lean/weight',...[lean.turn,lean.pitch,lean.bank,lean.weight].map(x=>+x.toFixed(3)));
    assert.ok(lean.steer>.35&&lean.weight>.35&&lean.bank>.045);
    await click('calibrate');await settle();assert.ok(Math.abs((await snap()).turn)<.01&&Math.abs((await snap()).pitch)<.01);
    await tilt(0,0);await p.waitForFunction(()=>v7().turn<-.52&&v7().pitch<-.52);
    await click('calibrate');await click('pause');await click('sensitivity');
    assert.equal((await snap()).level,2);await click('calibrate');await click('resume');
    assert.ok(await p.evaluate(()=>gestures.length>0&&gestures.every(Boolean)));
    await p.evaluate(()=>{simAngle=simAngle===0?90:0;fireTilt(42,23);});
    await settle();assert.equal((await snap()).turn,0);
    await p.evaluate(a=>{simAngle=a;fireTilt(18,7);},angle);
    await click('build');await click('map','coast');await click('ai');await click('preset',4);await click('go');
    await p.keyboard.down('w');await p.waitForFunction(()=>v7().s>5);await p.keyboard.press('e');await tilt(16,16);
    await p.waitForFunction(()=>v7().air>.25&&v7().turn>.7);
    const jet=await snap();await p.keyboard.up('w');
    console.log(key,'ailerons/rudder/elevator',...[...jet.flaps,jet.rudder,jet.fins].map(x=>+x.toFixed(4)));
    assert.ok(jet.flaps[0]>0&&jet.flaps[1]<0&&jet.rudder<0&&jet.fins<0);
    await click('gyro');await settle();assert.equal((await snap()).gyro,false);
    await click('build');await click('map','trials');await click('preset',5);await click('go');
    await practice(2);await shot('bricks');await check();
    if(!phone){
      await p.keyboard.down('w');await p.waitForFunction(()=>v7().blocks===12);await p.keyboard.up('w');await shot('shatter');
      for(const [cp,name] of [[1,'nitro'],[3,'mushrooms'],[5,'bridges'],[6,'fan'],[7,'lift'],[8,'sweep'],
            [9,'wall'],[10,'hop'],[11,'spiral'],[12,'hammer'],[13,'gold']]){
        await practice(cp);await check();
        if(cp!==1){
          await p.keyboard.down('w');
          const reach=({3:12,6:14,9:17,11:18,12:9,13:11})[cp]||10;
          await p.waitForFunction(d=>v7().s>d,cp*150+reach);
          await p.keyboard.up('w');
        }
        await shot(name);
      }
      await p.keyboard.down('w');await p.waitForFunction(()=>v7().s>2038);
      await p.keyboard.up('w');await p.waitForFunction(()=>v7().s>2052);await shot('temple');
      const profiler=await p.context().newCDPSession(p),mem=[];
      for(let j=0;j<10;j++){
        await click('restart');await settle();await profiler.send('HeapProfiler.collectGarbage');
        const d=await snap(),heap=await profiler.send('Runtime.getHeapUsage');
        mem.push([d.geo,d.tex,+(heap.usedSize/1048576).toFixed(2)]);
      }
      console.log('trials x10 geo/tex/heap MiB',JSON.stringify(mem));
      assert.ok(mem.slice(2).every(([g,t,h])=>g<=mem[1][0]+2&&t===mem[1][1]&&h<mem[1][2]+5));
      await profiler.detach();
      const result=await p.evaluate(()=>replayTower());
      await p.waitForFunction(()=>v7().mode==='FINISHED');
      assert.ok(result.record&&result.cp.length===14&&!result.faults);
      assert.ok(await p.evaluate(t=>Number(localStorage.trialTime)===t&&!localStorage['v6.bestTime'],result.time));
      console.log('tower record',JSON.stringify(result));await p.waitForTimeout(680);await shot('summit');
      await click('restart');await settle();
    }else{
      await practice(6);await shot('fan');await check();
    }
    await click('pause');await click('quality');
    await p.reload();await p.waitForFunction(()=>window.v7!=null);await settle();
    assert.equal((await snap()).def,1024);assert.equal((await snap()).level,2);
    await click('map','trials');if(!phone)assert.match(await p.innerText('#best'),/^02:07/);
    await click('build');assert.deepEqual((await snap()).plan,plan);
    console.log(key,'PASS');
  }catch(e){await shot('failure');throw e;}finally{await p.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true});
  try{
    for(const size of [['desktop',1440,900,0],['portrait',390,844,0],['left',844,390,90],['right',844,390,-90]]){
      if(!process.argv[4]||process.argv[4]===size[0])await visit(b,...size);
    }
    assert.deepEqual(issues,[]);
    console.log('PASS',layouts,'layouts',responses.length,'responses',Math.min(...frames),'-',Math.max(...frames),'FPS, zero errors/warnings/404/failed');
  }finally{console.log('issues',issues);await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
