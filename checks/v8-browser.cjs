const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict');
// Run from the repository root. Serve only the game's assets on a private
// loopback port. Each viewport uses isolated Edge storage and the real UI.
const out=process.argv[2]||'work/v82/acceptance/screens';
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{
  const name=req.url==='/'?'index.html':req.url.slice(1);
  if(!/^(index\.html|styles\.css|manifest\.webmanifest|(src|vendor)\/[\w.-]+\.m?js)$/.test(name)){res.writeHead(404).end();return;}
  res.setHeader('content-type',({'html':'text/html','css':'text/css','webmanifest':'application/manifest+json'})[name.split('.').pop()]||'text/javascript');
  fs.createReadStream(name).pipe(res);
});
(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const b=await chromium.launch({channel:'msedge',headless:true}),issues=[];
  console.log('Edge',b.version(),'Node',process.version);
  const url='http://127.0.0.1:'+server.address().port;
  try{
    for(const mobile of [false,true]){
      const page=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1600,height:960},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1});
      page.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
      page.on('pageerror',e=>{issues.push(e.message);console.error(e)});
      page.on('response',r=>{if(r.status()>=400)issues.push([r.url(),r.status()])});
      const click=(a,k)=>page.locator('button[data-act="'+a+'"]'+(k!=null?'[data-value="'+k+'"]':'')+':visible').first().click();
      const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      const shot=async name=>{await frame();await page.screenshot({path:out+'/'+name+'.png',timeout:30000});console.log('shot',name)};
      const still=()=>page.waitForFunction(()=>getComputedStyle(document.getElementById('toast')).opacity==='0'&&
        !document.getElementById('toast').classList.contains('show'));
      const drag=async(x,y,dx,dy)=>{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up()};
      const check=async()=>{
        const data=await page.evaluate(()=>{
          const btns=Array.from(document.querySelectorAll('#parts button'));
          const clipped=btns.filter(b=>{
            const r=b.getBoundingClientRect();
            return r.left<0||r.right>innerWidth||r.bottom>innerHeight||r.top<0||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
          const keys=btns.map(b=>b.getAttribute('aria-keyshortcuts')).join('');
          const stats=document.getElementById('stats').textContent;
          return {viewport:[innerWidth,innerHeight],keys,clipped:clipped.map(b=>b.dataset.value),
            monster:stats.includes('80.0 kg')&&stats.includes('约 101 km/h')&&stats.includes('22.1 W')&&stats.includes('440 Wh')};
        });console.log(JSON.stringify(data));assert.equal(data.keys,'1234567890-=[]');assert.deepEqual(data.clipped,[]);
        assert.ok(data.monster);
      };
      const oldPlan=[['frame',0,0,-1],['battery',0,0,0],['frame',0,0,1],['seat',0,1,0],['stabilizer',0,1,1],
        ['wheel',-1,0,-1],['wheel',1,0,-1],['wheel',-1,0,1],['wheel',1,0,1]]
        .map(([type,x,y,z])=>({type,x,y,z,rot:0,pitch:0}));
      if(!mobile)await page.addInitScript(plan=>{
        if(!localStorage.savedBlueprint)localStorage.savedBlueprint=JSON.stringify(plan);
      },oldPlan);
      await page.goto(url);await page.waitForSelector('#parts button',{state:'attached'});await frame();
      await click('build');
      if(!mobile){
        assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.savedBlueprint)),oldPlan);
        assert.match(await page.locator('#stats').textContent(),/9 件.*137 km\/h/);
        console.log('Legacy blueprint preserved');
      }
      await click('preset','2');await click('ai');
      await still();await check();
      if(mobile){
        await shot('garage-portrait');
        await click('part','monster_wheel');await page.waitForTimeout(275);await shot('spec-portrait');
        for(const [width,height] of [[320,568],[360,800],[430,932],[768,1024],[667,375],[740,360],[932,430]]){
          await page.setViewportSize({width,height});await frame();await check();
        }
        await page.setViewportSize({width:844,height:390});await still();await frame();await check();await shot('garage-landscape');
        await click('go');await page.waitForTimeout(550);await shot('drive-landscape');
        await page.setViewportSize({width:390,height:844});await shot('drive-portrait');
      }else{
        await shot('garage-default');
        for(const [width,height] of [[1024,768],[1280,720],[1366,768],[1600,960]]){
          await page.setViewportSize({width,height});await frame();await check();
        }
        await drag(740,460,353,-34);await page.mouse.move(2,2);
        await shot('garage');
        await page.mouse.move(768,470);await page.mouse.wheel(0,-210);await page.mouse.move(2,2);
        await shot('garage-detail');
        await page.mouse.move(768,470);await page.mouse.wheel(0,210);await page.mouse.move(2,2);
        for(const [i,key] of Array.from('1234567890-=[]').entries()){
          await page.keyboard.press(key);
          assert.equal(await page.locator('#parts .active').getAttribute('aria-keyshortcuts'),key);
          if([2,10,12,13].includes(i))assert.match(await page.locator('#toast').innerText(),/直径.*N.*km\/h.*kg.*W/);
        }
        await page.waitForTimeout(300);await shot('tire-spec');
        await still();
        await click('home');await still();await shot('title');
        await page.reload();await page.waitForSelector('#parts button',{state:'attached'});await click('build');
        assert.equal(await page.locator('#presets .active').getAttribute('data-value'),'2');
        await click('go');await page.waitForTimeout(400);
        await drag(950,555,-145,-85);await shot('parkour');
        await page.keyboard.down('w');await page.waitForTimeout(1600);await shot('parkour-moving');await page.keyboard.up('w');
        await page.keyboard.press('b');await click('map','coast');await click('go');await page.waitForTimeout(400);
        await drag(920,555,-285,-82);await shot('coast');
        await page.keyboard.press('b');await click('map','trials');await click('go');await page.waitForTimeout(400);
        await drag(920,555,-144,-80);await shot('trials');
        await page.keyboard.down('w');
        await page.waitForFunction(()=>Number(document.getElementById('mileage').textContent.match(/\d+/)[0])>=28);
        await page.mouse.move(920,555);await page.mouse.down();await page.mouse.move(690,485,{steps:4});
        await shot('trials-moving');await page.mouse.up();await page.keyboard.up('w');
        assert.equal(await page.locator('#faults').textContent(),'0');
        await page.keyboard.press('b');await click('home');await click('build');
        await drag(740,460,353,-34);await page.mouse.move(2,2);
        for(const [index,name] of [[0,'all-terrain'],[1,'racer']]){
          await click('preset',index);await still();await shot(name);
          assert.doesNotMatch(await page.locator('#stats').textContent(),/过载触底/);
        }
        await click('preset','2');await click('map','parkour');await click('ai');await click('go');
        await page.waitForFunction(()=>document.querySelector('#rank').textContent.includes('/ 6'));
        await page.keyboard.down('w');await page.waitForTimeout(1000);
        await shot('parkour-rivals');await page.keyboard.up('w');
      }
      await page.close();
    }
    console.log('console, page, HTTP errors',issues);assert.deepEqual(issues,[]);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
