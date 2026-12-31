// Run with Node 24. No renderer, network, timers or substitute physics integrator.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Scene,Vector3 as V,Quaternion as Q,MathUtils} from '../vendor/three.module.min.js';
import {Vehicle,measure,GRAVITY,STEP} from '../src/physics.js';
import {aerodynamics,coefficients} from '../src/aero.js';
import {SUSPENSION} from '../src/suspension.js';
import {PRESETS,part} from '../src/presets.js';
import {makeCar,disposeTree,Y} from '../src/parts.js';
import {Particles} from '../src/particles.js';
import {Race} from '../src/race.js';

const [suv,,bike,,jet]=PRESETS.map(p=>p.parts);
const round=x=>Number(x.toFixed(3)),degrees=x=>x*MathUtils.RAD2DEG;
const near=(a,b,tol=.0001)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const avg=(c,condition,key='compression')=>mean(c.tires.filter(condition).map(n=>n[key]));
const front=n=>n.front,rear=n=>!n.front,left=n=>n.lateral<0,right=n=>n.lateral>0;
function tick(c,input={},count=1){
  for(let i=0;i<count;i++)c.step(input,t=>assert.notEqual(t,'invalid'));
}
function setVelocity(c,v){c.rb.setLinvel(v,true);c.read();}
function bench(plan,fn,tune='balanced'){
  // Level test strip. No boost pads, check points or automatic resets.
  const w=new R.World(new V(0,-GRAVITY,0)),queue=new R.EventQueue(true);
  w.timestep=STEP;w.maxCcdSubsteps=4;w.numSolverIterations=6;
  w.createCollider(R.ColliderDesc.cuboid(500,1,500).setTranslation(0,-1,0));w.step();
  const arena={world:w,time:0,queue,types:new Map(),map:'test',beforeStep(){this.time+=STEP;},
    start:()=>({pos:new V(),angle:0})};
  try{return fn(new Vehicle(plan,arena,0,tune));}
  finally{queue.free();w.free();}
}

function dynamic(test,tune='balanced'){
  return bench(suv,c=>{
    tick(c,{},240);
    assert.equal(c.pairs.length,2);
    const start=c.forward.y;
    if(test==='brake'||test==='right')setVelocity(c,new V(0,0,-27));
    const input={gas:{throttle:1,boost:true},brake:{throttle:-1},right:{turn:1}}[test];
    tick(c,input,45);
    const roll=test==='right',a=roll?left:test==='brake'?front:rear,b=roll?right:test==='brake'?rear:front;
    const angle=degrees(Math.asin(roll?c.right.y:c.forward.y));
    const diff=avg(c,a)-avg(c,b);
    const loads=[avg(c,a,'normalLoad'),avg(c,b,'normalLoad')];
    assert.ok(loads[0]>loads[1]&&diff>.065);
    if(roll)assert.ok(angle>2&&c.vel.x>0);
    else assert.ok((test==='brake'?-1:1)*(angle-degrees(Math.asin(start)))>2);
    console.log(test,tune,'deg',round(angle),'compression m',round(avg(c,a)),round(avg(c,b)),'N',loads.map(round));
    return diff;
  },tune);
}
dynamic('gas');dynamic('brake');dynamic('right');
assert.ok(dynamic('right','soft')>dynamic('right','stiff'));
// A step under the front right wheel. Compare the same instant with the
// bar uncoupled. Sample before the chassis can react to the new force.
function kerb(withBar){
  return bench(suv,c=>{
    tick(c,{},240);
    const [inner,outer]=c.pairs.find(([a])=>a.front);
    c.world.createCollider(R.ColliderDesc.cuboid(.39,.07,.39).setTranslation(outer.world.x,.07,outer.world.z));
    if(!withBar)c.tune={...c.tune,bar:0};
    tick(c,{},2);
    return [outer.compression-inner.compression,outer.normalLoad,inner.normalLoad];
  });
}
const plain=kerb(false),coupled=kerb(true);
console.log('front step m, right/left N',plain.map(round),coupled.map(round));
near(coupled[0],.14,.002);assert.ok(coupled[1]>plain[1]+10&&coupled[2]<plain[2]-10);
near(coupled[1]+coupled[2],plain[1]+plain[2],.01);
const drops=Object.keys(SUSPENSION).map(tune=>bench(suv,c=>{
  tick(c,{},240);
  const mesh=makeCar(suv),wheel=c.tires[0],a=mesh.children[wheel.index].userData;
  const base=c.origin.y;
  c.rb.setTranslation(c.origin.clone().addScaledVector(Y,4),true);c.read();
  let extended,arm,peak=0,low=base,deepest=0,returned=0,rebound=0;
  for(let i=0;i<330;i++){
    tick(c);c.sync(mesh,STEP);
    near(a.steer.position.y,wheel.travel);near(a.hub.position.y,wheel.travel);
    near(a.shock.position.x,a.hub.position.x+a.rod.position.x);
    near(a.shock.position.y+a.shock.scale.y,.504);
    near(a.rod.position.y+a.rod.scale.y+a.hub.position.y,.36);
    for(const bar of a.arms){
      const end=Y.clone().applyQuaternion(bar.quaternion).multiplyScalar(bar.scale.y).add(bar.position);
      near(end.distanceTo(a.hub.position),0);
      assert.ok(Math.abs(a.shock.position.x-bar.position.x)>.056+.083+.018);
    }
    if(i===40){extended=a.shock.scale.y;arm=a.arms[0].quaternion.clone();}
    if(wheel.compression>peak){
      peak=wheel.compression;
      near(extended-a.shock.scale.y,peak);
    }
    if(wheel.compression>c.tune.stroke*.8){
      assert.ok(a.arms[0].quaternion.angleTo(arm)>.35);
      if(wheel.loadRatio>2)assert.ok(a.shock.material.emissive.g>.01);
    }
    if(c.origin.y<low){low=c.origin.y;deepest=i;}
    if(deepest&&i>deepest&&c.origin.y>=base&&!returned)returned=i;
    if(deepest)rebound=Math.max(rebound,c.origin.y-base);
  }
  disposeTree(mesh);
  const back=(returned-deepest)*STEP;
  assert.ok(peak>.8*c.tune.stroke&&back>0&&rebound<.13&&c.contacts===4);
  near(c.origin.y,base,.005);
  console.log(tune,'peak m',round(peak),'sag m',round(base-low),'return s',round(back),'overshoot m',round(rebound));
  return [peak,base-low,back,base];
},tune));
for(let i=0;i<4;i++)assert.ok(drops[0][i]>drops[1][i]&&drops[1][i]>drops[2][i]);
bench(bike,c=>{
  tick(c,{},200);
  c.rb.applyTorqueImpulse(new V(0,0,7),true);tick(c,{},200);
  assert.ok(c.narrow&&c.up.y>.999);
});
function pressure(plan){
  return bench(plan,c=>{
    tick(c,{},240);
    const a=avg(c,rear),low=avg(c,rear,'normalLoad');
    setVelocity(c,new V(0,0,-50));tick(c,{throttle:1},36);
    const b=avg(c,rear),high=avg(c,rear,'normalLoad');
    assert.ok(c.speed*3.6>160);
    console.log('tail',c.fins,'km/h',round(c.speed*3.6),'rear m',round(a),round(b),'N',round(low),round(high));
    if(c.fins)assert.ok(high>low*1.2&&b>a*1.25);
    return b-a;
  });
}
const normal=pressure([...suv,part('fin',0,1,2)]);
assert.ok(normal>pressure(suv)+.05);
assert.ok(pressure([...suv,part('fin',0,1,2,2)])>normal);
pressure(jet);

// Record an actual cliff departure, including angular velocity. Replay it on the
// same terrain, with only wing and tail removed. No propulsion after takeoff.
const launch=new Vehicle(jet);
let airframe;
try{
  for(let i=0;i<800;i++){
    tick(launch,{throttle:1});
    if(launch.jumpStart&&launch.pos.z<-75){
      airframe={origin:launch.origin.clone(),q:launch.q.clone(),v:launch.vel.clone(),w:launch.omega.clone(),
        target:launch.target.clone(),air:launch.air};
      break;
    }
  }
}finally{launch.arena.free();}
assert.ok(airframe&&airframe.v.length()>35);
function glide(plan){
  const c=new Vehicle(plan),a=airframe;
  try{
    c.rb.setTranslation(a.origin,true);c.rb.setRotation(a.q,true);
    c.rb.setLinvel(a.v,true);c.rb.setAngvel(a.w,true);
    c.air=a.air;c.target.copy(a.target);c.read();
    near(c.speed,a.v.length());
    const start=c.pos.clone();
    for(let i=0;i<1300;i++){
      tick(c);
      if(c.grounded){
        assert.ok(c.pos.y>70&&c.pos.y<79&&c.up.y>.65);
        return Math.hypot(start.x-c.pos.x,start.z-c.pos.z);
      }
    }
    assert.fail('Did not land on the course');
  }finally{c.arena.free();}
}
const withWings=glide(jet),bare=glide(jet.filter(p=>!['wing','fin'].includes(p.type)));
console.log('takeoff m/s',round(airframe.v.length()),'glide m',round(withWings),'bare m',round(bare),'gain %',round(100*(withWings/bare-1)));
assert.ok(withWings>100&&withWings>bare*1.6);

const polar=[0,8,18,22,25,30,40].map(deg=>{
  const {cl,cd}=coefficients(deg*MathUtils.DEG2RAD);
  console.log('alpha',deg,'CL',round(cl),'CD',round(cd));return {cl,cd};
});
near(polar[0].cl,0);
assert.ok(polar[1].cl>0&&polar[2].cl>polar[1].cl*2);
for(const point of polar.slice(4))assert.ok(point.cl<polar[2].cl*.4&&point.cd>polar[2].cd*3);

function fly(plan,fn,speed=42,yaw=0){
  return bench(plan,c=>{
    c.rb.setTranslation(new V(0,180,0),true);
    c.rb.setRotation(new Q().setFromAxisAngle(Y,yaw),true);
    setVelocity(c,new V(0,0,-speed));c.air=.5;
    return fn(c);
  });
}
const atAngle=deg=>fly(jet,c=>{
  c.rb.setRotation(new Q().setFromAxisAngle(new V(1,0,0),(deg-7.6)*MathUtils.DEG2RAD),true);
  c.read();aerodynamics(c,{});
  near(c.aoa,deg);
  return [c.liftRatio,c.aeroDrag];
});
const attached=atAngle(16),separated=atAngle(31);
console.log('16 vs 31 deg: lift/weight and drag N',attached.map(round),separated.map(round));
assert.ok(attached[0]>1&&separated[0]<attached[0]*.45&&separated[1]>attached[1]*3);
const heading=c=>degrees(Math.atan2(c.forward.x,-c.forward.z));
const bank=c=>degrees(Math.asin(c.right.y));
const pitch=c=>degrees(Math.asin(c.forward.y));
const slip=c=>Math.abs(heading(c)-degrees(Math.atan2(c.vel.x,-c.vel.z)));
const noFin=jet.filter(p=>p.type!=='fin');
const one=jet.filter(p=>!(p.type==='wing'&&p.x>0));
const ahead=jet.map(p=>p.type==='wing'?{...p,z:-2}:p);
assert.ok(measure(jet).col.z>measure(jet).center.z&&measure(ahead).col.z<measure(ahead).center.z);
assert.match(measure(ahead).aeroAdvice,/偏前/);assert.match(measure(one).aeroAdvice,/右滚/);
const yawTest=plan=>fly(plan,c=>{
  const initial=slip(c);tick(c,{},120);const final=slip(c);
  console.log('fin',c.fins,'slip deg',round(initial),round(final));return final;
},42,.29);
const aligned=yawTest(jet);
assert.ok(aligned<4&&aligned<yawTest(noFin)*.4);
fly(one,c=>{
  tick(c,{},30);const roll=c.omega.dot(c.forward);
  console.log('left wing only rad/s',round(roll));assert.ok(roll>1);
});
fly(ahead,c=>{tick(c,{},30);console.log('forward CoL pitch deg',round(pitch(c)));assert.ok(pitch(c)>15);});
const torque=(speed,pitch)=>fly(jet,c=>{
  aerodynamics(c,{pitch});return c.rb.userTorque().x;
},speed);
const authority=s=>torque(s,1)-torque(s,-1);
near(authority(0),0);near(authority(40)/authority(20),4,.02);
console.log('control torque spread at 0/20/40 m/s',[0,20,40].map(s=>round(authority(s))));
function control(input,count){
  return fly(jet,c=>{
    tick(c,input,count);
    console.log(input,'pitch/bank/heading deg',[pitch(c),bank(c),heading(c)].map(round));
    return [pitch(c),bank(c),heading(c)];
  });
}
const up=control({throttle:-1},57),down=control({pitch:-1},57);
assert.ok(up[0]>10&&down[0]<-10);
for(const dir of [-1,1]){
  const [,roll,yaw]=control({turn:dir},112);
  assert.ok(-dir*roll>20&&yaw*dir>4);
}
fly(jet,c=>{
  c.air=.21;aerodynamics(c,{throttle:1});
  const tail=c.nodes.find(n=>n.p.type==='fin');
  near(tail.aero.deflection[0],0);
  c.air=.75;aerodynamics(c,{throttle:1});assert.ok(tail.aero.deflection[0]>0);
  const mesh=makeCar(jet),fx=new Particles(new Scene());
  tick(c,{turn:1,throttle:-1},15);c.sync(mesh,STEP);fx.trail(c);
  tick(c,{turn:1,throttle:-1},2);fx.trail(c);fx.update(.016);
  assert.equal(fx.vapor.count,4);
  const rudder=mesh.children[tail.index].userData;
  assert.ok(rudder.rudder.rotation.y>0&&rudder.flaps[0].rotation.x<0);
  const flaps=c.nodes.filter(n=>n.p.type==='wing').map(n=>mesh.children[n.index].userData.flaps[0].rotation.x);
  assert.ok(flaps[0]>0&&flaps[1]<0);disposeTree(mesh);
});
fly(jet,c=>{
  let peak=0,minPitch=90,stallSpeed=Infinity,stalled=false;
  for(let i=0;i<360;i++){
    tick(c,{throttle:-1});peak=Math.max(peak,c.pos.y);
    if(c.stall>.5&&!stalled){stalled=true;stallSpeed=c.speed;}
    if(stalled)minPitch=Math.min(minPitch,pitch(c));
  }
  console.log('stall m/s',round(stallSpeed),'min pitch deg',round(minPitch),'descent m',round(peak-c.pos.y));
  assert.ok(stalled&&stallSpeed<35&&minPitch<0&&peak-c.pos.y>1);
});
bench(jet,c=>{
  for(const type of ['wing','wing','fin']){
    const surface=c.nodes.find(n=>n.p.type===type);
    c.breakPart(surface,()=>{});
    if(c.wings===1)assert.match(c.aeroAdvice,/起飞/);
  }
  assert.equal(c.col,null);assert.equal(c.debris.length,3);
  c.reset();assert.ok(c.col&&c.wings===2&&c.fins===1);
});
const race=new Race(suv,'parkour',true,'soft');
race.car.tune=SUSPENSION.stiff;race.reset();race.rebuild(jet);
assert.equal(race.car.tune,SUSPENSION.stiff);race.free();
console.log('V3 physics OK');
