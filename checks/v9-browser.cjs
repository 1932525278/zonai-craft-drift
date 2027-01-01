const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
const out=process.argv[2]||'work/v9/screens',preview=process.argv.includes('--preview');
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{
  const name=req.url==='/'?'index.html':req.url.slice(1);
  if(!/^(index\.html|styles\.css|manifest\.webmanifest|(src|vendor)\/[\w.-]+\.m?js)$/.test(name)||!fs.existsSync(name)){
    res.writeHead(404).end();return;
  }
  res.setHeader('content-type',({'html':'text/html','css':'text/css','webmanifest':'application/manifest+json'})[name.split('.').pop()]||'text/javascript');
  fs.createReadStream(name).pipe(res);
});
async function main(){
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const b=await chromium.launch({channel:'msedge',headless:true}),issues=[];
  console.log('Edge',b.version(),'Node',process.version);
  try{
    for(const mobile of [false,true]){
      const page=await b.newPage({viewport:mobile?{width:390,height:844}:preview?{width:1280,height:720}:{width:1920,height:1080},
        isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});
      page.on('console',m=>{
        if(m.type()==='error'){issues.push(m.text());console.error(m.text())}
        else if(m.type()==='warning')console.log('warning',m.text().slice(0,300));
      });
      page.on('pageerror',e=>{issues.push(e.message);console.error(e)});
      page.on('response',r=>{if(r.status()>=400)issues.push([r.url(),r.status()])});
      page.setDefaultTimeout(45000);
      const click=(a,k)=>page.locator('button[data-act="'+a+'"]'+(k!=null?'[data-value="'+k+'"]':'')+':visible').first().click();
      const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      const shot=async name=>{
        await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show')&&
          Number(getComputedStyle(document.getElementById('toast')).opacity)===0);
        await frame();
        await page.screenshot({path:out+'/'+name+'.png'});
        console.log(name,await page.evaluate(()=>[document.body.dataset.state,window.runV9?.car.s?.toFixed(2),
          document.querySelector('#terrain').textContent,document.querySelector('#speed').textContent].join(' ')));
      };
      await page.goto('http://127.0.0.1:'+server.address().port);
      await page.waitForSelector('#parts button',{state:'attached'});
      await frame();await click('map','highland');await frame();
      assert.match(await page.locator('[data-act=quick]').textContent(),/怪兽车越野出发/);
      console.log('GPU',await page.evaluate(()=>{
        const gl=document.querySelector('canvas').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
        return ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      }));
      await shot(mobile?'10-phone-title':'01-title');
      // Exercise the normal race with analogue steering/gas/brake only.
      // Fast-forward the 120 Hz ticks between locations, then let the live
      // camera, HUD and particle emitter run normally through each shot.
      await page.evaluate(async()=>{
        const {Race}=await import('/src/race.js'),{trailInput}=await import('/src/ai.js');
        const tick=Race.prototype.tick,raf=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=cb=>{
          if(cb.name==='frame'&&window.holdV9){window.heldV9=cb;return 0}
          return raf(cb);
        };
        window.targetV9=0;
        window.driveV9=s=>{
          window.targetV9=s;window.holdV9=false;
          if(window.heldV9){raf(window.heldV9);window.heldV9=null}
        };
        Race.prototype.tick=function(input,emit){
          window.runV9=this;
          if(!this.highland||window.targetV9==null)return tick.call(this,input,emit);
          let n=0;
          do{
            if(window.targetV9===0){tick.call(this,{},emit);break}
            tick.call(this,trailInput(this.car),emit);
            if(this.car.s>=window.targetV9||this.finished){window.holdV9=true;break}
          }while(!window.realtimeV9&&this.car.s<window.targetV9-15&&++n<1400);
        };
      });
      const drive=async s=>{
        await page.evaluate(s=>window.driveV9(s),s);
        await page.waitForFunction(()=>!!window.heldV9,null,{polling:40});
        await page.waitForTimeout(250);
      };
      if(mobile){
        await click('build');await frame();await shot('11-phone-garage');
        await click('home');await frame();
      }
      await click('quick');await page.waitForFunction(()=>window.runV9?.car.tires.length===4);
      await frame();
      assert.ok(await page.evaluate(()=>window.runV9.car.tires.every(n=>n.p.type==='monster_wheel')));
      if(!mobile){
        await shot('02-valley');
        const rate=await page.evaluate(async()=>{
          window.realtimeV9=true;window.driveV9(52);
          const stamps=[];
          while(!window.heldV9&&stamps.length<2000)stamps.push(await new Promise(requestAnimationFrame));
          window.realtimeV9=false;
          const gaps=stamps.slice(1).map((t,i)=>t-stamps[i]).sort((a,b)=>a-b);
          return {frames:gaps.length,avgHz:+(1000*gaps.length/(stamps.at(-1)-stamps[0])).toFixed(1),
            p95ms:+gaps[Math.floor(gaps.length*.95)].toFixed(1)};
        });
        console.log('0–52 m real time',rate);await shot('02b-tarn');
        for(const [s,label,hint] of [[219,'02c-station'],[311,'03-gravel','gravel'],[534,'04-ridge'],[886,'05-mud','mud'],[1027,'06-ford','water'],
          [1309,'07-rock','rock'],[1525,'08-bridge'],[1773,'08b-wetland'],[2118,'08c-pass'],[2370,'09-summit']]){
          const pose=({311:[.05,2.3],534:[-.27,0],886:[-.37,-1.2],1027:[.67,-1.64],1525:[-.37,-1.2],2370:[-.13,-.8]})[s];
          if(pose){
            const {width,height}=page.viewportSize();
            await page.mouse.move(width*.5,height*.5);
            await page.mouse.down();
            await page.mouse.move(width*.5-pose[0]/.007,height*.5+pose[1]/.023,{steps:4});
          }
          await drive(s);await shot(label);
          if(pose){
            const {width,height}=page.viewportSize();
            await page.mouse.move(width*.5,height*.5,{steps:3});await page.mouse.up();
          }
          if(hint)assert.equal(await page.locator('#terrain').getAttribute('data-kind'),hint);
        }
        await drive(2400);await page.evaluate(()=>{window.driveV9(null)});
        await page.waitForSelector('[data-state=FINISHED]');await page.waitForTimeout(780);await shot('14-finish');
        const record=await page.evaluate(()=>[localStorage.highlandTime,localStorage.highlandScore].map(Number));
        assert.ok(record[0]>0&&record[1]>5000);console.log('record',record);
        await page.reload();await page.waitForSelector('#parts button',{state:'attached'});
        await click('map','highland');
        assert.deepEqual(await page.evaluate(()=>[localStorage.highlandTime,localStorage.highlandScore].map(Number)),record);
        assert.notEqual(await page.locator('#best').textContent(),'待挑战');
      }else{
        await drive(893);await shot('12-phone-portrait');
        await page.setViewportSize({width:844,height:390});await drive(1031);await shot('13-phone-landscape');
        await page.evaluate(()=>window.driveV9(null));await click('pause');
        assert.deepEqual(await page.locator('#segment option').evaluateAll(opts=>opts.map(o=>+o.value)),Array.from({length:10},(_,i)=>i));
        await click('ai');assert.equal(await page.evaluate(()=>window.runV9.bots.length),2);
        await page.locator('#segment').selectOption('9');await shot('15-practice');
        await click('practice');await frame();
        await page.waitForFunction(()=>window.runV9.checkpoint===9&&window.runV9.practice);
        assert.equal(await page.evaluate(()=>localStorage.highlandAI),'true');
        await click('pause');await click('ai');assert.equal(await page.evaluate(()=>window.runV9.bots.length),0);
        await page.locator('#segment').selectOption('0');await click('practice');
        await page.waitForFunction(()=>window.runV9.checkpoint===0&&window.runV9.practice);
        await click('pause');
        await click('build');await frame();await shot('16-landscape-garage');
      }
      await page.close();
    }
    assert.deepEqual(issues,[]);console.log('Edge OK, 0 console/page/HTTP errors.');
  }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
