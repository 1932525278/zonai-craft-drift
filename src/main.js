import * as THREE from '../vendor/three.module.min.js';
import RAPIER from '../vendor/rapier.mjs';
import {makeCar,displayCar,disposeTree,validPlan,PARTS,PART_KEYS,Y} from './parts.js';
import {PRESETS,copyPlan} from './presets.js';
import {Builder} from './builder.js';
import {Gyro} from './gyro.js';
import {environment} from './finish.js';
import {labels} from './interactions.js';
import {makeWorld,RivalsView} from './world.js';
import {SUSPENSION} from './suspension.js';
import {STEP} from './physics.js';
import {autoFireOrders,scanRadar} from './weapons.js';
import {Race} from './race.js';
import {AI_DIFFICULTIES} from './ai.js';
import {Particles} from './particles.js';
import {Sound} from './audio.js';
import {UI} from './ui.js';
import {Room} from './room.js';
import {makeHeat,receiveFrame,receiveInput,snapshot,drawReplica,command,ownerStep} from './heat.js';

const canvas=document.getElementById('stage'),help=document.getElementById('help'),fsTip=document.getElementById('fsTip');
const save={difficulty:'normal',highlandTime:0,highlandScore:0,highlandAI:false,trialTime:0,trialScore:0,trialAI:false,quality:true,gyro:false,sensitivity:1,opponents:true,suspension:'balanced',touchMode:'stick',bestTime:0,parkScore:0,bestDistance:0,bestJump:0,bestScore:0,savedBlueprint:copyPlan(PRESETS[0].parts),muted:false};
const storageKey=k=>k==='bestTime'||k==='parkScore'?'v6.'+k:k;
try{
  for(const key of Object.keys(save)){
    const value=JSON.parse(localStorage.getItem(storageKey(key)));
    if(key==='suspension'?typeof value==='string'&&Object.hasOwn(SUSPENSION,value):
      key==='difficulty'?typeof value==='string'&&Object.hasOwn(AI_DIFFICULTIES,value):
      key==='touchMode'?(value==='stick'||value==='pad'):
      key==='sensitivity'?[0,1,2].includes(value):
      key==='savedBlueprint'?validPlan(value):typeof save[key]==='boolean'?typeof value==='boolean':Number.isFinite(value)&&value>=0)save[key]=value;
  }
}catch{/* A blocked or corrupt store leaves the in-memory defaults usable. */}
function store(key,value){
  save[key]=value;
  try{localStorage.setItem(storageKey(key),JSON.stringify(value));}catch{/* Private browsing may block storage. */}
}
store('savedBlueprint',save.savedBlueprint);
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(47,innerWidth/innerHeight,.12,1650);
const reflection=environment(renderer,scene);
const rivals=new RivalsView(scene),world=makeWorld(scene),fx=new Particles(scene),audio=new Sound(save.muted);
const keys=new Set(),ui=new UI(renderer,action);
const gyro=new Gyro(s=>ui.show(s,2400),enabled=>{
  store('gyro',enabled);ui.gyro(gyro);
});
gyro.level=save.sensitivity;ui.gyro(gyro);
function quality(){
  world.quality(save.quality);fx.density=save.quality?1:.46;
}
quality();
const builder=new Builder(scene,camera,canvas,save.savedBlueprint,(b,changed)=>{
  ui.updateBuilder(b);if(changed)store('savedBlueprint',b.plan);
},s=>ui.show(s),p=>ui.aimBanner(p));
builder.sound=e=>audio.play(e);
ui.sound(save.muted);
ui.setTouchMode(save.touchMode);
let mode='TITLE',map='parkour',fragile=true,car,run,clock=0,accumulator=0,showtime=0;
let pan=0,tilt=0,drag=null,jump=false,pausedDrawn=false,fireworks=0;
let shake=0;
const V=THREE.Vector3,Q=THREE.Quaternion;
const eye=new V(),look=new V(),orbit=new Q(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let baseFov=56;
const punch={at:-1,dir:new V(),strength:0,hold:0};
function hitPunch(pos,strength){
  if(reduced)return;
  const age=clock-punch.at;
  if(age<.08&&strength<=punch.strength)return;
  punch.dir.subVectors(run.car.pos,pos).normalize();
  punch.at=clock;punch.strength=strength;
  punch.hold=.025+.017*strength;
  shake=Math.max(shake,.09+.13*strength);
  if(age>.12&&/Android/i.test(navigator.userAgent)){
    try{navigator.vibrate?.(Math.round(12+18*strength));}catch{/* Optional device capability. */}
  }
}
const control={throttle:0,turn:0,drift:false,boost:false,spring:false,fire:false};
const orders=new Map();
let seq=0,netDelta=0,actions={},beforeOnline,manualHeld=false;
const online=new Room({
  blueprint(){const p=save.savedBlueprint;return validPlan(p)&&p.length<=80&&p.filter(n=>n.type==='seat').length===1?p:null},
  load(room,seed,self){
    beforeOnline={map,fragile};map=room.map;fragile=true;
    clearCar();run?.free();run=null;ui.setAutoFire(false);
    run=makeHeat(room,seed,self);world.reset();
    seq=netDelta=0;actions={spring:0,reset:0,shot:0};manualHeld=false;
    car=makeCar(run.car.plan);scene.add(car);
    run.onRivalEvent=(d,type,data)=>{
      const dist=d.pos.distanceTo(run.car.pos);
      if(dist<110)combatEffect(type,data,d.car,Math.min(.56,14/Math.max(1,dist)));
    };
    state('DRIVE');run.car.sync(car,0);driveView(0,true);ui.drive(run.car,run,save);
  },
  input:(id,m)=>receiveInput(run,id,m),
  frame:m=>{if(!run.finished)receiveFrame(run,m,event)},
  go(){run.started=true;run.startAt=performance.now()+3000},
  roster(players){
    for(const d of run.humans)if(!players.some(p=>p.id===d.uid)){d.out=true;d.delay=1;d.car.rb.setEnabled(false);run.standings=run.standings.filter(p=>p!==d)}
  },
  back(){
    if(beforeOnline){map=beforeOnline.map;fragile=beforeOnline.fragile;beforeOnline=null}
    help.hidden=fsTip.hidden=true;title();
  }
});
function titleView(){
  const wide=map==='highland'||map!=='trials'&&save.savedBlueprint.some(p=>p.type==='monster_wheel');
  const short=camera.aspect>1&&innerHeight<=540;
  const distance=Math.max(map==='trials'?8.68:map==='highland'?12.1:wide?11.7:9.2,(map==='highland'?10.9:wide?9.5:7.8)/camera.aspect)*(short?1.31:1.12);
  const focus=(wide?1.14:1.25)-(short?.67:camera.aspect<.85?.85:.08);
  camera.position.set(-distance*Math.sin(1.06),focus+distance*.15,distance*Math.cos(1.06));
  camera.fov=45;camera.updateProjectionMatrix();camera.lookAt(0,focus,0);
}
function driveView(dt,snap=false){
  const body=run.car,{pos,speed,up,forward}=body;
  if(!drag&&speed>1){pan*=Math.exp(-dt*2.6);tilt*=Math.exp(-dt*2.6);}
  const aim=body.q.clone().multiply(new Q().setFromAxisAngle(Y,body.seatYaw));
  const riding=body.contacts&&speed>11;
  // Track the bank of the road while allowing the suspension to move relative
  // to the chase camera. Retain the seat direction even when driving inverted.
  if(riding&&body.surface.lengthSq()>.9){
    const level=new Q().setFromUnitVectors(up,body.surface).multiply(aim);
    aim.slerp(level,.72);
  }
  if((!riding&&body.air>.14)||speed<5){
    if(Math.hypot(forward.x,forward.z)>.16)aim.setFromAxisAngle(Y,Math.atan2(-forward.x,-forward.z));
    else aim.copy(orbit);
  }
  orbit.slerp(aim,snap?1:1-Math.exp(-dt*(riding?14:5)));
  // Keep the horizon readable through alternating ruts. Retain the grade
  // without pitching the lens down at individual washboard ridges.
  if(run.highland){
    const level=new Q().setFromAxisAngle(Y,Math.atan2(-forward.x,-forward.z));
    orbit.slerp(level,.17);
  }
  const view=orbit.clone().multiply(new Q().setFromAxisAngle(Y,pan));
  const steep=1-THREE.MathUtils.clamp(up.y,0,1);
  const pull=1+(run.bots.length ? .32*Math.max(0,1-run.time/3):0)+steep*.085+Math.min(.15,body.air*.23);
  const extra=Math.max(0,body.maxRadius-.6);
  const dist=(9.1+extra*4+Math.min(speed,70)*.024)*pull*Math.max(1,.85/camera.aspect)
    *(run.highland&&camera.aspect>=.95?1.32:1);
  // A portrait camera backs up beyond the starting arch. Raise it gradually
  // as the car leaves the grid so the sign stays above the sight line.
  const pullHeight=run.park&&camera.aspect<.85?Math.min(dist-10,body.s):dist-10;
  const rise=(run.highland?3.85:4.28)+steep*1.8+tilt+Math.max(0,pullHeight)*.43;
  eye.set(body.moto?.84:0,rise,dist).applyQuaternion(view);
  // Retract the boom if a real road face would hide the driver.
  const len=eye.length(),ray=new RAPIER.Ray(pos,eye.clone().normalize());
  const obstruction=body.world.castRay(ray,len,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
  if(obstruction)eye.setLength(Math.max(1.35,obstruction.timeOfImpact-.28));
  camera.position.copy(eye).add(pos);
  camera.up.copy(Y).applyQuaternion(view);
  // Offset the boom, never the orbit or horizon. Each frame starts from
  // the unshaken pose, including through a checkpoint camera cut.
  if(snap){shake=0;punch.at=-1;}
  const pulse=Math.max(0,1-(clock-punch.at)/.15)**2;
  if(pulse)camera.position.addScaledVector(punch.dir,pulse*(.16+.28*punch.strength));
  if(shake>.001&&!reduced){
    camera.position.addScaledVector(camera.up,shake*Math.sin(clock*69))
      .addScaledVector(body.right,.45*shake*Math.cos(clock*53));
    shake*=Math.exp(-dt*13);
  }
  look.set(0,run.highland?.98:.51-extra,run.highland?-3.7:-2.32+extra).applyQuaternion(view).add(pos);camera.lookAt(look);
  const fov=(run.highland?62:56)+Math.min(speed*.18,10)+(body.boost?3:0)+(body.padTime>0&&!reduced?7:0);
  baseFov=snap?fov:THREE.MathUtils.lerp(baseFov,fov,1-Math.exp(-dt*6));
  camera.fov=baseFov+pulse*(1.6+1.6*punch.strength);
  camera.updateProjectionMatrix();
}
function podiumView(){
  const p=run.car.pos,portrait=camera.aspect<.95;
  if(run.highland){
    const {forward,right}=run.car;
    camera.fov=portrait?62:52;camera.up.copy(Y);
    camera.position.copy(p).addScaledVector(forward,3.7).addScaledVector(right,portrait?12.5:11.8).addScaledVector(Y,4.2);
    camera.lookAt(p.clone().addScaledVector(forward,portrait?.2:-2.12).addScaledVector(Y,portrait?-3.4:1.1));
    camera.updateProjectionMatrix();return;
  }
  if(run.trials){
    camera.fov=53;camera.up.copy(Y);
    camera.position.copy(p).addScaledVector(run.car.forward,portrait?13:9.8).addScaledVector(run.car.right,-5).addScaledVector(Y,5.5);
    camera.lookAt(p.clone().addScaledVector(run.car.right,portrait?0:3.2).addScaledVector(Y,portrait?-4.7:.7));
    camera.updateProjectionMatrix();return;
  }
  camera.up.copy(Y);camera.fov=49;
  camera.position.copy(p).add(portrait?new V(9.7,3.3,-5):new V(8,2.7,-4.5));
  camera.lookAt(p.clone().add(portrait?new V(0,-2.2,0):new V(1.45,.68,2.62)));
  camera.updateProjectionMatrix();
}
const trailerMode=new URLSearchParams(location.search).get('trailer')==='1';
function resize(){
  if(trailerMode)return;
  pausedDrawn=false;
  const w=Math.round(window.visualViewport?.width||innerWidth),h=Math.round(window.visualViewport?.height||innerHeight);
  renderer.setPixelRatio(save.quality?Math.min(devicePixelRatio||1,ui.touch?1.5:2):Math.min(.86,(devicePixelRatio||1)*.83));
  renderer.setSize(w,h,false);camera.aspect=w/Math.max(1,h);
  if(mode==='TITLE')titleView();
  else if(mode==='BUILD')builder.cameraView();
  else if(mode==='FINISHED')podiumView();
  else if(run)driveView(0,true);
}
addEventListener('resize',resize);
function state(next){
  orders.clear();control.fire=false;
  mode=next;keys.clear();jump=false;control.float=undefined;drag=null;accumulator=0;audio.drive(null);
  audio.scene(mode,map);
  ui.settings(map,fragile,save,run);ui.state(mode,save,run);
  if(mode==='PAUSED'||mode==='FINISHED'){
    const exit=document.querySelector('#pause [data-act=home]');
    exit.textContent=run?.online?(run.authority?'结束并回房':'退出比赛'):'标题页';
    if(run?.online)document.getElementById('headline').textContent=run.finished?'本局结算 · 第 '+run.player.rank+' 名':'联机设置 · 比赛继续';
  }
}
function clearCar(){
  rivals.clear();
  if(mode==='BUILD')builder.leave();
  if(car)disposeTree(car);
  car=null;fx.clear();camera.up.copy(Y);pan=tilt=0;
}
function title(){
  clearCar();run?.free();run=null;
  state('TITLE');world.reset();showtime=0;titleView();
  const plan=map==='highland'?PRESETS[2].parts:map==='trials'?PRESETS[5].parts:save.savedBlueprint;
  car=makeCar(plan);scene.add(car);displayCar(car,plan,.014);
}
function garage(){
  clearCar();
  const plan=run?.car.plan??save.savedBlueprint;
  if(run?.finished){run.free();run=null;}
  state('BUILD');builder.enter(plan);
}
function launch(plan,continuing=false,start=0,practice=false){
  clearCar();
  if(continuing&&run&&run.map===map&&!run.finished){
    run.rebuild(plan);
  }else{
    ui.setAutoFire(false);
    run?.free();run=new Race(plan,map,fragile,save.suspension,map==='highland'?save.highlandAI:map==='trials'?save.trialAI:save.opponents,undefined,start,save.difficulty);
    if(practice&&run.highland)run.practice=true;
    world.reset();
  }
  run.car.fragile=fragile;car=makeCar(plan);scene.add(car);
  run.onRivalEvent=(bot,type,data)=>{
    const dist=(data?.pos??bot.pos).distanceTo(run.car.pos);
    if(dist>110)return;
    combatEffect(type,data,bot.car,Math.min(.56,14/Math.max(1,dist)));
  };
  state('DRIVE');run.car.sync(car,0);driveView(0,true);ui.drive(run.car,run,save);
  if(save.gyro&&!gyro.enabled&&!gyro.pending){
    if(window.DeviceOrientationEvent&&!window.DeviceOrientationEvent.requestPermission)gyro.toggle();
    else ui.show('点击「陀螺仪」重新授权并校准',2400);
  }
  if(run.practice&&!continuing)ui.show('分段练习 · 不计通关纪录',1050);
  if(continuing)ui.show('改装完成 · 从检查点继续',1200);
}
function isFullscreen(){return !!(document.fullscreenElement||document.webkitFullscreenElement);}
async function toggleFullscreen(){
  try{
    if(isFullscreen()){
      const exit=document.exitFullscreen||document.webkitExitFullscreen;
      if(exit)await exit.call(document);
      ui.fullscreen(isFullscreen());resize();return;
    }
    const el=document.documentElement;
    const req=el.requestFullscreen||el.webkitRequestFullscreen;
    const enabled=document.fullscreenEnabled!==false&&document.webkitFullscreenEnabled!==false;
    if(req&&enabled){
      await req.call(el);
      ui.fullscreen(isFullscreen());resize();return;
    }
  }catch{/* iOS Safari or permission restriction falls back to guided fullscreen tips. */}
  window.scrollTo(0,1);
  if(window.navigator.standalone||matchMedia('(display-mode: fullscreen),(display-mode: standalone)').matches){
    ui.show('当前已是主屏幕全屏模式！',1200);return;
  }
  fsTip.hidden=false;
}
addEventListener('fullscreenchange',()=>{ui.fullscreen(isFullscreen());resize();});
addEventListener('webkitfullscreenchange',()=>{ui.fullscreen(isFullscreen());resize();});
if(window.visualViewport)visualViewport.addEventListener('resize',resize);
function action(act,value){
  if(act==='online'&&mode==='TITLE'){audio.play('ui');online.enter(map);return}
  if(online.inRace){
    if(act==='home'){online.exitRace();return}
    if(['build','restart','ai','difficulty','durability','suspension','practice','map'].includes(act))return;
    if(act==='reset'){if(!run.finished&&!run.player.out){actions.reset++;pan=tilt=0}return}
  }
  if(act==='inspect'){if(mode==='BUILD')builder.action(act,value);return;}
  if(act==='close'){help.hidden=true;return;}
  if(act==='closeFs'){fsTip.hidden=true;return;}
  if(!help.hidden||!fsTip.hidden)return;
  if(act==='dismissTip'){document.getElementById('landscapeTip').hidden=true;return;}
  if(act==='buildSettings'&&mode==='BUILD'){
    builder.hide();ui.toggleSettings();return;
  }
  if(act==='stats'&&mode==='BUILD'){
    ui.showStats(document.getElementById('stats').hidden);return;
  }
  if(act==='autoFire'&&mode==='DRIVE'&&ui.touch){
    if(!run.car.guns.length)return;
    if(!run.car.heads.length){
      ui.setAutoFire(false);
      ui.show('需安装火控才能自动锁射，请长按开火手动射击',2500,2);
      return;
    }
    ui.setAutoFire(!ui.autoFire);audio.play('ui');return;
  }
  if(act==='gyro'){gyro.toggle();return;}
  if(act==='calibrate'){gyro.calibrate();return;}
  if(act==='sensitivity'){
    gyro.level=(gyro.level+1)%3;store('sensitivity',gyro.level);ui.gyro(gyro);return;
  }
  if(act==='quality'){
    store('quality',!save.quality);quality();resize();ui.settings(map,fragile,save,run);return;
  }
  if(act==='spring'){jump=true;return;}
  if(act==='fullscreen'){audio.play('ui');toggleFullscreen();return;}
  audio.play('ui');
  if(act==='category'&&mode==='BUILD'){ui.filter(value);return;}
  if(act==='help'){
    if(ui.settingsDialog.open)ui.toggleSettings(false);
    help.hidden=false;builder.hide();return;
  }
  if(act==='mute'){store('muted',!save.muted);audio.mute(save.muted);ui.sound(save.muted);return;}
  if(act==='suspension'&&Object.hasOwn(SUSPENSION,value)){
    store('suspension',value);
    if(run)run.car.tune=SUSPENSION[value];
    ui.settings(map,fragile,save,run);return;
  }
  if(act==='difficulty'){
    const levels=Object.keys(AI_DIFFICULTIES);
    store('difficulty',levels[(levels.indexOf(save.difficulty)+1)%levels.length]);
    if(run)run.difficulty=save.difficulty;
    ui.settings(map,fragile,save,run);return;
  }
  if(act==='ai'){
    const key=map==='highland'?'highlandAI':map==='trials'?'trialAI':'opponents';store(key,!save[key]);
    if(run&&run.map===map){
      run.setAI(save[key]);rivals.clear();pausedDrawn=false;
      if(mode==='PAUSED'){
        rivals.update(run,camera,fx,0);
        ui.state(mode,save,run);
      }
    }
    ui.settings(map,fragile,save,run);return;
  }
  if(act==='practice'&&mode==='PAUSED'&&(run.park||run.trials||run.highland)){
    launch(run.car.plan,false,Number(document.getElementById('segment').value),true);return;
  }
  if(act==='map'||act==='durability'){
    if(act==='map'){
      const prev=map;map=value;
      if(mode==='TITLE'&&prev!==map){title();return;}
    }
    else{fragile=!fragile;if(run)run.car.fragile=fragile;}
    ui.settings(map,fragile,save,run);return;
  }
  if(act==='home')title();
  else if(act==='build')garage();
  else if(act==='quick')launch(PRESETS[map==='highland'?2:map==='trials'?5:0].parts);
  else if(act==='go'||act==='continue')launch(builder.plan,act==='continue');
  else if(act==='pause')state('PAUSED');
  else if(act==='resume')state('DRIVE');
  else if(act==='restart')launch(run.car.plan);
  else if(act==='reset'){
    if(run.car.driverDead)return;
    control.float=undefined;run.reset(true);tilt=pan=0;fx.clear();ui.feedback.clear();driveView(0,true);ui.show('已修复 · 返回检查点',970);
  }else if(act==='float'&&run?.car.lift){
    control.float=!(control.float??run.car.float);
    ui.show(control.float?(run.car.depleted?'恢复供电后自动充气':'气球充气'):'气球收起 · 准备着陆',980);
  }else if(act==='touch')ui.setTouch(!ui.touch);
  else if(act==='touchMode'){
    if(!ui.touch)ui.setTouch(true);
    store('touchMode',value);ui.setTouchMode(value);
  }
  else if(mode==='BUILD')builder.action(act,value);
}
const keyActions={KeyB:'build',KeyR:'reset',KeyT:'restart',KeyP:'pause',Escape:'pause',KeyE:'spring',KeyG:'float'};
const buildActions={KeyQ:'left',KeyE:'right',KeyF:'pitch',Escape:'home',Delete:'delete'};
addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||online.visible)return;
  audio.unlock();
  if(!help.hidden){if(e.code==='Escape')action('close');return;}
  if(!fsTip.hidden){if(e.code==='Escape')action('closeFs');return;}
  if(ui.settingsDialog.open)return; // Native Escape and focus stay inside the dialog.
  if(e.target instanceof HTMLButtonElement&&(e.code==='Space'||e.code==='Enter'))return;
  if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
  if(e.repeat)return;
  if(mode==='DRIVE'){
    keys.add(e.code);
    if(keyActions[e.code])action(keyActions[e.code]);
  }else if(mode==='PAUSED'||mode==='FINISHED'){
    if(mode==='PAUSED'&&(e.code==='Escape'||e.code==='KeyP'))action('resume');
    if(e.code==='KeyB')action('build');
    if(e.code==='KeyT')action('restart');
  }else if(mode==='BUILD'){
    if(e.code==='KeyF'&&!builder.canPitch)return;
    if(e.code==='Escape'&&ui.compact&&!document.getElementById('stats').hidden){ui.showStats(false);return;}
    if(e.ctrlKey&&e.code==='KeyZ'){e.preventDefault();action('undo');}
    else if(e.code==='Enter')action(run?.map===map?'continue':'go');
    else if(buildActions[e.code])action(buildActions[e.code]);
    else if(!e.ctrlKey){
      const symbol={Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']'}[e.code];
      const index=PART_KEYS.indexOf(symbol??(/^(Digit[0-9]|Key[A-Z])$/.test(e.code)?e.code.slice(-1):e.key));
      if(index>=0){
        const value=Object.keys(PARTS)[index];
        const button=document.querySelector('#parts [data-value="'+value+'"]');
        if(button.hidden)ui.filter(button.dataset.category);
        action('part',value);
        button.scrollIntoView({block:'nearest',inline:'nearest'});
      }
    }
  }else if(e.code==='Enter')action('build');
});
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>{
  keys.clear();drag=null;builder.pointers.clear();
  if(mode==='DRIVE'&&!online.inRace)state('PAUSED');else if(online.inRace)ui.resetControls();
});
addEventListener('pointerdown',()=>audio.unlock(),true);
addEventListener('touchend',()=>audio.unlock(),{capture:true,passive:true});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(mode!=='DRIVE')return;
  drag=e.pointerId;canvas.setPointerCapture(drag);
});
canvas.addEventListener('pointermove',e=>{
  if(e.pointerId!==drag)return;
  pan-=e.movementX*.007;tilt=THREE.MathUtils.clamp(tilt+e.movementY*.023,-2.2,6);
});
canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag)drag=null;});

function combatEffect(type,data,body,gain=1){
  if(type==='hit'){
    const {target,kind,broken,ko,pos,critical}=data;
    if(broken&&target!=='car'){
      fx.shatter(data);
      audio.play(target==='boulder'?'pop':'shatter',gain);
    }
    if(body===run.car){
      ui.feedback.hit(data,clock);
      audio.play(PARTS[kind]?.dps?'stream_tick':'hit_tick');
      if(target==='car'&&(broken||ko))audio.play('jade');
      if(data.charge)ui.chargeFlash();
      if(critical)hitPunch(pos,ko||kind==='cannon'?1:target==='box'?.18:.54);
    }
    return true;
  }
  if(type==='muzzle'){
    fx.muzzle(data);
    if(body===run.car)shake=Math.max(shake,.075*PARTS[data.kind].shockwave);
    return true;
  }
  if(type==='explosion'){
    fx.explosion(data);
    if(data.kind==='cannon'){
      audio.play('breech',gain*.86);
      if(body===run.car)hitPunch(data.pos,1);
    }
    const strength=PARTS[data.kind].shockwave;
    const near=Math.max(0,1-data.pos.distanceTo(run.car.pos)/(data.radius*1.5));
    shake=Math.max(shake,.09*strength*near);
    gain*=Math.min(1,.45+strength*.25);
  }
  else if(type==='driver_ko'){
    fx.burst('ember',data.pos,40);
    if(body===run.car){hitPunch(data.pos,1);ui.show('驾驶员阵亡 · 返回检查点！',1450,2);}
  }
  else if(type==='rival_ko')return true; // The credited hit already carries the KO cue.
  else if(type==='frozen')fx.burst('frost',data,28);
  else if(type==='shield_hit')fx.burst('arc',data,12);
  else if(type==='cannon'||type==='missile')fx.burst('ember',data,18);
  else if(type==='destroy'){
    fx.burst('break',data.pos,30);
    return true;
  }else if(type==='smash')return true; // Visuals and audio come from the shared hit event.
  else if(type!=='lock')return false;
  if(type!=='lock'||body===run.car)audio.play(type,gain);
  return true;
}
function event(type,data){
  const body=run.car;
  if(combatEffect(type,data,body))return;
  if(type==='impact'){
    if(data.vClose>3)fx.burst('ember',data.pos,Math.min(30,Math.ceil(data.vClose)));
    return;
  }
  if(type==='damage'){
    if(run.time>=(body.nextWarning??0)){
      body.nextWarning=run.time+.7;
      ui.show(PARTS[data.part].name+' 受损 · 剩余 '+Math.ceil(100*data.hp/data.maxHp)+'%',970);
    }
    return;
  }
  if(type==='battery_break'){
    fx.batteryBreak(data.pos);
    ui.show('电池飞脱！容量降至 '+data.maxEnergy+' Wh · '+(ui.compact?'重生':'按 R')+'修复',1650);
    return;
  }
  if(type==='duel'){ui.duel(data);return;}
  if(type==='respawn'){pan=tilt=0;driveView(0,true);return;}
  // Coast rings are collected by the existing renderer, course rings by Race.
  if(type==='ring'&&!run.online&&run.map==='coast')body.recharge(.25);
  if(['cell','gate','checkpoint','ring','pad','nitro'].includes(type)||type==='item'&&data==='energy')ui.chargeFlash();
  audio.play(type==='cell'?'item':type==='gate'?'checkpoint':type);
  if(type==='land'){
    if(!run.online&&run.map==='coast'&&data>save.bestJump)store('bestJump',data);
    if(data>8)ui.show('飞跃 '+data.toFixed(1)+' 米！',900);
  }else if(type==='depleted'){
    ui.show('动力中断 · 可转向和刹车，回充至 25% 自动恢复',1600);
  }else if(type==='restored'){
    ui.show('供电恢复 · 电量 25%',750);
  }else if(type==='low_energy'){
    ui.show('电量不足 · '+(data?PARTS[data.part].name:'弹射')+'需要 '+Number((data?.cost??body.springCost).toFixed(1))+' Wh',1000);
  }else if(type==='cell'){
    fx.burst('arc',body.pos,72);ui.show('能量结晶 +45% 电量',1050);
  }else if(type==='item'){
    fx.burst(data==='coins'?'ring':'sparks',body.pos,74);
    ui.show(labels[data]+(data==='energy'?' · 满电 5 秒':''),900);
  }else if(type==='nitro'||type==='bounce'||type==='repel'){
    fx.burst(type==='bounce'?'ring':'fire',body.pos,54,body.forward.clone().negate());
  }else if(type==='water'){
    fx.burst('water',body.pos,98);ui.show('扑通！救援小队来了…',1300);
  }else if(type==='ring'){
    fx.burst('ring',data,36);ui.show('穿越金环 +200 · 电量 +25%',720);
  }else if(type==='box'){
    ui.show((run.combo>1?'连撞木箱 ×'+run.combo:'撞飞木箱')+'  +'+50*Math.min(10,run.combo),920);
  }else if(type==='gate'){
    fx.burst('arc',body.pos,55);ui.show(data+' 米拱门 +300 · 电量已满',1100);
  }else if(type==='pad')fx.burst('fire',body.pos,25,body.forward.clone().negate());
  else if(type==='spring'){fx.burst('break',body.pos,55);ui.show('弹射！',500);}
  else if(type==='break'){
    body.nextWarning=run.time+1.3;
    if(data.part!=='battery'){
      fx.burst('break',data.pos,63);ui.show(PARTS[data.part].name+' 飞脱！'+(ui.compact?'重生':'按 R')+'修复',1300);
    }
  }else if(type==='checkpoint'){
    fx.burst('arc',body.pos,55);ui.show('检查点 '+data+'/'+run.total+' · 电量已满',1200);
  }else if(type==='reef')ui.show('进入特技赛段 · 已收气球',1100);
  else if(type==='fall')ui.show(['云海吸尘器启动！','牛顿表示赞同…','掉进棉花糖里了！'][run.faults%3],1200);
  else if(type==='finish'){
    const time=run.highland?'highlandTime':run.trials?'trialTime':'bestTime';
    const score=run.highland?'highlandScore':run.trials?'trialScore':'parkScore';
    run.record=!run.practice&&(!save[time]||run.time<save[time]);
    if(run.record)store(time,run.time);
    if(!run.practice&&run.score>save[score])store(score,run.score);
    fireworks=0;
  }
}
function netDrive(dt,manual){
  if(mode==='PAUSED'||run.player.time!=null){
    control.turn=control.throttle=0;control.drift=control.boost=manual=jump=false;control.pitch=undefined;
  }
  if(!run.started){online.hud(run);return}
  run.countdown=Math.max(0,(run.startAt-performance.now())/1000);
  if(run.countdown>0&&run.lastFrame===-1){online.hud(run);return}
  if(jump)actions.spring++;
  if(manual&&!manualHeld)actions.shot++;
  manualHeld=manual;jump=false;
  if(typeof control.float==='boolean')actions.float=control.float;
  control.float=undefined;control.fire=manual;control.auto=mode==='DRIVE'&&ui.autoFire;
  netDelta+=dt;
  if(run.authority||netDelta>=1/30){
    const msg=command(control,++seq,actions);
    if(run.authority)receiveInput(run,online.id,msg);
    else{online.transmit(msg);netDelta=0}
  }
  if(run.authority){
    accumulator=Math.min(accumulator+dt,STEP*8);
    while(accumulator>=STEP&&!run.finished){ownerStep(run,event);accumulator-=STEP}
    if(netDelta>=1/20||run.finished){
      if(run.humans.length>1)online.transmit(snapshot(run));else run.netEvents.length=0;
      netDelta=0;
    }
  }else drawReplica(run,dt,control);
  online.hud(run);
}
function drive(dt){
  const body=run.car;
  const held=code=>keys.has(code)||ui.touchKeys.has(code);
  const key=(a,b)=>Number(held(a)||held(b));
  gyro.update(dt);
  control.throttle=body.moto?key('KeyW')-key('KeyS'):key('KeyW','ArrowUp')-key('KeyS','ArrowDown');
  const keyTurn=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
  control.turn=THREE.MathUtils.clamp(keyTurn+ui.stick.x+gyro.turn,-1,1);
  const explicitPitch=key('PitchUp')-key('PitchDown')+ui.stick.y+gyro.pitch+(body.moto?key('ArrowDown')-key('ArrowUp'):0);
  if(Math.abs(explicitPitch)>.01)control.pitch=THREE.MathUtils.clamp(explicitPitch,-1,1);
  else if(!body.moto&&keys.has('ArrowUp'))control.pitch=-1;
  else if(!body.moto&&keys.has('ArrowDown'))control.pitch=1;
  else control.pitch=undefined;
  control.boost=held('Space');control.drift=key('ShiftLeft','ShiftRight')>0;
  const manual=key('KeyF','KeyJ')>0;
  if(run.online)netDrive(dt,manual);
  else{
  accumulator=Math.min(accumulator+dt,STEP*7);
  while(accumulator>=STEP&&!run.finished){
    control.fire=manual||ui.autoFire&&autoFireOrders(body,orders,run.rescue);
    control.spring=jump;jump=false;run.tick(control,event);control.float=undefined;accumulator-=STEP;
    if(!run.rescue)world.collect(run,event);
  }
  if(run.map==='coast'){
    if(Math.floor(run.distance)>save.bestDistance)store('bestDistance',Math.floor(run.distance));
    if(run.score>save.bestScore)store('bestScore',run.score);
  }
  }
  body.sync(car,dt);if(!run.rescue)fx.trail(body,dt);audio.drive(run.rescue?null:body,control.throttle);
  driveView(dt);
  const locks=scanRadar(body,camera);
  audio.radar(locks,body.firing);
  ui.drive(body,run,save);
  rivals.update(run,camera,fx,dt);fx.combat(run,camera,dt);
  if(locks.length)fx.diamond.visible=false;
  ui.radar.project(locks,camera);
  ui.feedback.update(camera,clock,reduced);
  if(run.finished){state('FINISHED');podiumView();}
}
let last=performance.now();
function frame(now){
  const dt=Math.min(Math.max(0,(now-last)/1000),.05);last=now;
  if(mode==='PAUSED'&&run?.online){
    if(!run.finished)netDrive(dt,false);
    if(run.finished){online.hud(run);run.car.sync(car,0);state('FINISHED');podiumView()}
  }
  if(mode!=='PAUSED'){
    clock+=dt;
    if(mode==='DRIVE')drive(dt);
    if(mode==='TITLE'){
      if(!reduced)showtime+=dt;
      car.rotation.y=1.24+showtime*.125;
      for(const o of car.children){
        if(o.userData.fan)o.userData.fan.rotation.z=clock*4;
        if(o.userData.rotor)o.userData.rotor.rotation.y=clock*7;
      }
    }
    if(mode==='FINISHED'&&(fireworks-=dt)<=0){
      const driver=run.car;
      if(run.highland){
        const p=driver.pos.clone().addScaledVector(driver.right,-6-Math.random()*6)
          .addScaledVector(driver.forward,Math.random()*8-6).addScaledVector(Y,4+4*Math.random());
        fx.firework(p);fireworks=.28;
      }else if(run.trials){
        const p=driver.pos.clone().addScaledVector(driver.forward,-9-Math.random()*7)
          .addScaledVector(driver.right,Math.random()*17-6).addScaledVector(Y,1+Math.random()*3);
        fx.firework(p);fireworks=.32;
      }else{
        const p=driver.pos.clone().add(new V(-5-Math.random()*10,Math.random()*5,Math.random()*28-14));
        fx.burst('celebrate',p,120);fireworks=.22;
      }
    }
    world.update(camera,clock,map,mode==='DRIVE'||mode==='FINISHED'?run:null,mode==='TITLE');fx.update(dt);
  }
  // Present the impact frame immediately, then hold only that canvas.
  // Input, the 120 Hz accumulator, audio and the HUD keep advancing.
  const age=clock-punch.at;
  const hold=mode==='DRIVE'&&age>0&&age<punch.hold;
  if(!hold&&(mode!=='PAUSED'||!pausedDrawn))renderer.render(scene,camera);
  pausedDrawn=mode==='PAUSED';requestAnimationFrame(frame);
}
if(trailerMode){
  const {direct}=await import('./trailer-hook.js');
  window.__TRAILER__=direct({renderer,scene,camera,world,fx});
}else{
  resize();title();requestAnimationFrame(frame);
  if(new URL(location.href).searchParams.has('room'))online.enter(map);
}
