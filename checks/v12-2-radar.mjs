// V12.2 — production Rapier contacts, camera projection and workshop mesh.
import assert from 'node:assert/strict';
import {Vector3 as V,Quaternion as Q,PerspectiveCamera,Scene} from '../vendor/three.module.min.js';
import R from '../vendor/rapier.mjs';
import {Arena,STEP} from '../src/arena.js';
import {Vehicle,simulate} from '../src/physics.js';
import {PARTS,aimQuaternion,disposeTree,makeCar} from '../src/parts.js';
import {part} from '../src/presets.js';
import {Builder} from '../src/builder.js';
import {inCone,canEngage,scanRadar} from '../src/weapons.js';

const rad=Math.PI/180,near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b);
const front=new V(0,0,-1),origin=new V(0,120,0),bank=new Q().setFromAxisAngle(new V(1,2,3).normalize(),.59);
const direction=(yaw,pitch)=>new V(-Math.sin(yaw*rad)*Math.cos(pitch*rad),Math.sin(pitch*rad),
  -Math.cos(yaw*rad)*Math.cos(pitch*rad));
const seat=part('seat',0,1,0),dummy=[part('seat',0,0,0)];
const specs={fire_30:[30,45],fire_90:[90,70],fire_180:[180,85],
  beam:[90,65],cannon:[120,72],flame:[150,75],frost:[150,75],missile:[180,85]};
const b=new Builder(new Scene(),null,new EventTarget(),[seat],()=>{},()=>{});
b.root.visible=true;b.car=makeCar([seat]);
for(const [type,[horizontal,vertical]] of Object.entries(specs)){
  const s=PARTS[type],h=horizontal/2*rad,v=vertical*rad;
  assert.equal(s.aimAngle??s.angle,horizontal);
  assert.equal(s.aimVAngle??s.vAngle,vertical);
  near(s.aimHalfRad??s.halfRad,h);near(s.aimVHalfRad??s.vHalfRad,v);
  b.action('part',type);
  const mesh=b.cone.children[0],positions=mesh.geometry.attributes.position;
  assert.ok(mesh.material.transparent&&mesh.geometry.index.count>0);
  const extents=[],corners=new Set();
  for(let i=0;i<positions.count;i++){
    const p=new V().fromBufferAttribute(positions,i);
    if(!p.lengthSq())continue;
    const yaw=Math.atan2(-p.x,-p.z),el=Math.asin(p.normalize().y);
    assert.ok(p.z<=1e-7&&Math.abs(yaw)<=h+1e-6&&Math.abs(el)<=v+1e-6,type);
    if(Math.abs(Math.abs(yaw)-h)<1e-6&&Math.abs(Math.abs(el)-v)<1e-6)
      corners.add([Math.sign(yaw),Math.sign(el)].join('/'));
    extents.push(el);
  }
  near(Math.max(...extents),v);near(Math.min(...extents),-v);assert.equal(corners.size,4,type);
}
b.leave();disposeTree(b.root);
console.log('Eight H × V specifications and spherical shells, including all four corners OK');

const a=new Arena('coast'),drivers=[],events=[];
function place(car,p,q=new Q()){
  car.rb.setGravityScale(0,true);car.rb.setTranslation(p,true);car.rb.setRotation(q,true);
  car.rb.lockTranslations(true,true);car.rb.lockRotations(true,true);car.read();
}
function add(plan,p=origin,q){
  const car=new Vehicle(plan,a);place(car,p,q);
  drivers.push({car,emit:t=>events.push(t)});
  return car;
}
function clear(){
  for(const {car} of drivers)car.dispose();
  drivers.length=events.length=0;
}
function tick(fire=false,count=1){
  drivers[0].input={fire};
  for(let i=0;i<count;i++)simulate(a,drivers);
}
const rig=(head,weapon)=>[seat,part(head,0,0,0),part(weapon,0,0,1)];
try{
  for(const [head,weapon,pitch] of [['fire_30','beam',38],['fire_90','cannon',-62],
    ['fire_180','missile',80],['fire_180','missile',-80]]){
    const c=add(rig(head,weapon)),h=c.heads[0],gun=c.guns[0];
    const enemy=add(dummy,origin.clone().addScaledVector(direction(0,pitch),28));
    tick();
    const [lock]=scanRadar(c);
    assert.ok(lock?.car===enemy&&lock.head===h&&lock.ready&&!lock.activeFiring);
    assert.equal(lock.directionLabel,pitch>0?'空中':'下方');
    assert.equal(c.weaponW,0);assert.equal(c.charge,120);
    for(let i=0;i<45;i++){
      tick(true);
      assert.ok(gun.lock?.car===enemy&&h.lock?.car===enemy);
      assert.ok(Math.abs(h.aimYaw)<=PARTS[head].halfRad&&Math.abs(h.aimPitch)<=PARTS[head].vHalfRad);
      assert.ok(Math.abs(gun.aimYaw)<=PARTS[weapon].aimHalfRad&&Math.abs(gun.aimPitch)<=PARTS[weapon].aimVHalfRad);
    }
    near(h.aimPitch,pitch*rad);assert.ok(gun.aimPitch*pitch>0);
    assert.ok(gun.stream?.hit||events.includes(weapon));
    assert.ok(scanRadar(c)[0].activeFiring);
    tick();assert.equal(c.weaponW,0);assert.equal(scanRadar(c)[0].activeFiring,false);
    tick(false,70);
    assert.ok(events.includes('hit')&&enemy.driverHp<enemy.driverMaxHp,weapon+' missed at '+pitch+'°');
    if(PARTS[weapon].cost)assert.equal(events.filter(t=>t===weapon).length,1);
    clear();
  }
  console.log('Direct hits at +38° / +80° and -62° / -80°, per-axis gimbal stops OK');

  // A rotated socket on a banked chassis has its own up vector. Check the
  // four independent edges and a point just past 90° even inside tolerance.
  for(const [type,[width,v]] of Object.entries(specs)){
    const p=part(type,0,0,0,1,1),c=add([seat,p],origin,bank),n=c.nodes[1],s=PARTS[type];
    const enemy=add(dummy),base=c.q.clone().multiply(aimQuaternion(p));
    const accepts=(az,el)=>{
      const point=direction(az,el).applyQuaternion(base).multiplyScalar(16).add(n.world);
      return s.fcs?inCone(n.world,base,point,s):
        canEngage(c,n,{point,car:enemy,node:enemy.nodes[0],distance:16});
    };
    for(const sign of [-1,1]){
      assert.ok(accepts(sign*(width/2-.01),sign*(v-.01)),type+' diagonal inside');
      assert.ok(!accepts(sign*(width/2+.01),sign*(v-.01)),type+' yaw');
      assert.ok(!accepts(0,sign*(v+.01)),type+' pitch');
      assert.ok(!accepts(sign*(90+1e-7),0),type+' back');
      assert.ok(!accepts(0,sign*90),type+' zenith');
    }
    clear();
  }
  const c=add(rig('fire_30','beam'),origin,bank);
  add(dummy,origin.clone().addScaledVector(direction(25,38).applyQuaternion(bank),30));
  tick();assert.equal(scanRadar(c).length,0);tick(true);
  assert.ok(!c.heads[0].lock&&!c.guns[0].lock&&!c.guns[0].stream);
  clear();
  console.log('Banked + tilted sockets, strict ±90° rear cutoff and 25° horizontal rejection OK');

  const camera=new PerspectiveCamera(54,16/9,.1,500);
  camera.position.copy(origin).add(new V(0,2,9));camera.lookAt(origin);
  const dual=add([seat,part('fire_30',0,0,-1),part('beam',0,0,-2),
    part('fire_180',0,0,1,2),part('missile',0,0,2,2)]);
  const lead=add(dummy,origin.clone().add(new V(0,0,-26)));
  const rear=add(dummy,origin.clone().add(new V(0,0,25)));
  const charge=dual.charge;
  for(let i=0;i<2/STEP;i++){
    tick();const locks=scanRadar(dual,camera);
    assert.equal(locks.length,2);assert.equal(locks,dual.radarLocks);
    const [bow,stern]=locks;
    assert.ok(bow.car===lead&&bow.targetCar===lead&&!bow.prop&&bow.point===lead.nodes[0].world);
    assert.ok(!bow.isRear&&!bow.isOffscreen&&Math.abs(bow.screen.x)<1&&Math.abs(bow.screen.y)<1);
    assert.ok(stern.car===rear&&stern.isRear===true&&stern.isOffscreen===true);
    near(stern.distance,24);assert.equal(stern.directionLabel,'后方');
    assert.ok(locks.every(k=>k.ready&&!k.activeFiring));
    assert.ok(!dual.firing&&!dual.lock&&dual.guns.every(n=>!n.firing&&!n.lock&&!n.stream&&!n.reload));
    assert.ok(dual.heads.every(h=>!h.lock&&!h.aimYaw&&!h.aimPitch));
    assert.equal(dual.weaponW,0);assert.equal(dual.charge,charge);assert.equal(dual.powerW,0);
  }
  assert.equal(events.length,0);assert.ok(!a.projectiles?.length);
  camera.lookAt(camera.position.clone().sub(front));
  const [turned,behind]=scanRadar(dual,camera);
  assert.ok(turned.isOffscreen&&turned.isRear&&behind.isRear&&!behind.isOffscreen);
  dual.charge=20;assert.ok(!scanRadar(dual)[1].ready);
  dual.charge=charge;tick(true);
  assert.ok(scanRadar(dual,camera).every(k=>k.activeFiring));
  tick();assert.equal(dual.weaponW,0);
  rear.rb.setEnabled(false);assert.equal(scanRadar(dual).length,1);
  const sensor=dual.heads[0];dual.applyWeaponDamage(sensor,sensor.hp,null,null,'beam');
  assert.equal(scanRadar(dual).length,0);
  clear();
  console.log('240 standby ticks at 0 W, projected front + rear locks, camera reversal, charge and detachment OK');

  const broad=add(rig('fire_180','beam'));
  add(dummy,origin.clone().addScaledVector(direction(66,0),12));
  tick();assert.equal(scanRadar(broad).length,0);
  const reachable=add(dummy,origin.clone().addScaledVector(direction(36,30),24));
  const wall=a.world.createCollider(R.ColliderDesc.cuboid(8,8,.2).setTranslation(-6,126,-8));
  tick();assert.equal(scanRadar(broad).length,0);
  a.world.removeCollider(wall,true);
  tick();assert.ok(scanRadar(broad)[0]?.car===reachable);
  tick(true);assert.ok(broad.guns[0].lock?.car===reachable);
  clear();
  const short=add(rig('fire_90','flame'));
  add(dummy,origin.clone().add(new V(0,0,-23.5)));
  tick();assert.equal(scanRadar(short).length,0);
  clear();
  const reversed=add([seat,part('fire_180',0,0,0,2),part('missile',1,0,0)]);
  add(dummy,origin.clone().add(new V(0,0,15)));
  tick();assert.equal(scanRadar(reversed).length,0);
  tick(true);assert.ok(reversed.heads[0].lock&&!reversed.guns[0].lock&&!reversed.guns[0].firing);
  assert.equal(scanRadar(reversed).length,0);
  clear();
  const side=add(rig('fire_180','missile'));
  const rival=add(dummy,origin.clone().addScaledVector(direction(78,0),38));
  camera.position.copy(origin);camera.lookAt(origin.clone().add(front));tick();
  const [blind]=scanRadar(side,camera);
  assert.ok(blind.isOffscreen&&!blind.isRear&&blind.directionLabel==='左侧');
  place(rival,origin.clone().addScaledVector(direction(0,80),35));tick();
  const [high]=scanRadar(side,camera);
  assert.ok(high.isOffscreen&&!high.isRear&&high.directionLabel==='空中');
  clear();
  console.log('Gun blind spot, occlusion, valid diagonal beyond nearer contact, socket range and side/air alerts OK');

  const box=a.crates.find(o=>o.energy),dir=front.clone().applyQuaternion(box.q);
  const p=new V().copy(box.rb.translation()).addScaledVector(dir,-12);
  const player=add(rig('fire_90','beam'),p,box.q);
  const foe=add(dummy,p.clone().addScaledVector(dir,25).add(new V(0,6,0)));
  tick();assert.ok(scanRadar(player)[0]?.car===foe);
  foe.far=true;const [prop]=scanRadar(player);
  assert.ok(prop.prop===box&&!prop.car&&prop.ready);near(prop.distance,12,1e-3);
  box.col.setEnabled(false);assert.ok(!scanRadar(player).some(k=>k.prop===box));
  console.log('Visible rival before closer crate, passive prop lock and disabled collider cleanup OK');
}finally{a.free();}
