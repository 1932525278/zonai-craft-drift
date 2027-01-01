import {part} from './presets.js';
import {validPlan,isWheel} from './parts.js';
import {measure,GRAVITY} from './physics.js';

export const TYPES=['越野怪兽','火箭跑车','特技骑士','滑翔战机','高塔战车','气球快艇'];
export const modelNames=new WeakMap();
const surnames=['脆皮','闪电','暴走','炸毛','咕噜','蜜瓜','飞旋','暴雨','云霄','辣椒','闪耀','熔岩'];
const key=(x,y,z)=>x+10*y+100*z;
export function connected(plan){
  const cells=new Set();
  for(const p of plan){
    cells.add(key(p.x,p.y,p.z));
    if(p.type==='balloon')cells.add(key(p.x,p.y+1,p.z));
  }
  if(!cells.size)return false;
  const queue=[cells.values().next().value];
  cells.delete(queue[0]);
  for(const k of queue)for(const d of [1,-1,10,-10,100,-100])if(cells.delete(k+d))queue.push(k+d);
  return cells.size===0;
}
const span=(ps,k)=>Math.max(...ps.map(p=>p[k]))-Math.min(...ps.map(p=>p[k]));
const symmetric=ps=>ps.every(a=>ps.some(b=>b.x===-a.x&&b.y===a.y&&b.z===a.z&&a.rot===b.rot&&a.pitch===b.pitch));
export function roadworthy(plan){
  if(!validPlan(plan)||!connected(plan)||plan.some(p=>p.type==='balloon'&&p.y>3))return false;
  const of=type=>plan.filter(p=>p.type===type);
  const [seat,...extra]=of('seat'),wheels=plan.filter(isWheel),jets=of('thruster'),wings=of('wing');
  if(extra.length||seat.rot||seat.y<1||!plan.some(p=>['frame','battery'].includes(p.type)&&p.x===seat.x&&p.z===seat.z&&p.y===seat.y-1))return false;
  if(!symmetric(of('battery')))return false;
  if(plan.some(p=>p.y>seat.y&&p.x===seat.x&&p.z<seat.z))return false;
  if(wheels.length<2||wheels.some(p=>p.y||p.rot)||!symmetric(wheels)||span(wheels,'z')<2)return false;
  if(wheels.some(p=>p.type!==wheels[0].type))return false;
  if(wheels[0].type==='monster_wheel'){
    if(of('battery').length<2||wheels.some(p=>wheels.some(q=>p!==q&&p.x===q.x&&Math.abs(p.z-q.z)<2)))return false;
  }
  if(wheels.length===2&&wheels.some(p=>p.x!==0))return false;
  if(!jets.length||jets.length>4||!symmetric(jets)||jets.some(p=>p.pitch||p.rot||p.z<=seat.z))return false;
  const m=measure(plan);
  if(m.highPower)return false;
  if(m.frontWeightRatio<.23||m.frontWeightRatio>.77)return false;
  if(-m.net.z<.42*m.mass*GRAVITY||Math.abs(m.moment.y)>=25||m.lift>=.72*m.mass*GRAVITY)return false;
  const top=plan.some(p=>p.y>=2);
  // Tall stacks need a longer base to resist pitch under the run-up pads.
  if(plan.some(p=>p.y>=3)&&span(wheels,'z')<3)return false;
  if((top||m.center.y>.42||wheels.length<4||span(wheels,'x')<=2)&&m.gyros!==1)return false;
  if(wings.length&&(!symmetric(wings)||wings.some(p=>!p.x||p.rot)||m.col.z<=m.center.z||
    !of('fin').some(p=>p.z>m.center.z&&!p.rot)))return false;
  return true;
}

// Seeded independently from particles and scenery, so a failed trial is replayable.
export function generator(seed){
  let n=seed>>>0;
  return ()=>{
    n=(n+0x6d2b79f5)>>>0;
    let t=Math.imul(n^n>>>15,1|n);
    t^=t+Math.imul(t^t>>>7,61|t);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
function skeleton(type,rnd,armed){
  // With no random source, build the long wheelbase and omit optional cargo.
  const plan=[],coin=(standard=false)=>rnd?rnd()<.5:standard;
  const put=(t,x,y,z)=>plan.push(part(t,x,y,z));
  const pair=(t,w,y,z)=>{put(t,-w,y,z);put(t,w,y,z);};
  const rocket=type===1,stunt=type===2,plane=type===3,tower=type===4,boat=type===5;
  const monster=(type===0||tower)&&coin(true);
  const compact=armed&&stunt&&coin();
  const tire=monster?'monster_wheel':rocket||plane||boat&&coin()?'small_wheel':'wheel';
  const front=!compact&&(monster||rocket||plane||coin(true))?2:1;
  const rear=!compact&&(monster||rocket||coin(true))?2:1;
  const w=monster||type===0||coin()?2:1;
  for(let z=-front;z<=rear;z++)put('frame',0,0,z);
  put('seat',0,1,0);put('stabilizer',0,1,1);
  if(stunt){
    if(compact||coin()){
      put('moto_wheel',0,0,-front-1);put('moto_wheel',0,0,rear+1);
      if(compact)plan.find(p=>p.z===-1).type='spring';
      else put('spring',0,1,-front);
      if(rear>1)put('frame',0,1,2);
      put('thruster',0,1,rear+1);put('thruster',0,0,rear+2);
      if(!armed&&coin())put('bumper',0,1,rear+2);
      return plan;
    }
    if(coin())put('wheel',0,0,-front-1);
    else pair('wheel',1,0,-front);
    put('wheel',0,0,rear+1);
    put('spring',0,1,-front);
    pair('thruster',1,0,rear);
    if(coin())put('fin',0,1,rear+1);
    if(coin())pair('bumper',1,0,0);
    return plan;
  }
  const trike=boat&&coin();
  for(const z of [-front,rear]){
    if(z>0&&trike){put(tire,0,0,z+1);continue;}
    if(w===2)pair('frame',1,0,z);
    pair(tire,w,0,z);
  }
  if(!monster&&(type===0||plane&&w===2||tower||boat||coin()))pair('frame',1,0,0);
  if(type===0&&!monster&&front===2&&rear===2&&coin())pair('wheel',2,0,0);
  if(!boat||coin(true)){
    put('bumper',0,0,-front-1);
    if(!monster&&(type===0||tower||coin(plane||rocket)))pair('bumper',1,0,-front-1);
  }
  pair('thruster',1,0,rear+1);
  if(rocket&&w===2&&coin())pair('thruster',2,0,rear+1);
  else if(!trike&&(monster||rocket||coin()))put('thruster',0,0,rear+1);
  if(plane||rocket){
    put('fin',0,1,rear+1);
    if(rear>1)put('frame',0,1,rear);
    if(plane){
      pair('frame',1,1,0);
      pair('wing',2,1,0);
      // A second span and full-width armour together overload the small
      // landing gear in a high-g turn. Keep the outboard panels on light builds.
      if(coin()&&plan.filter(p=>p.type==='bumper').length<3)pair('wing',3,1,0);
    }
  }
  if(tower){
    pair('frame',1,1,1);
    pair(coin()?'bumper':'frame',1,2,1);
    put('frame',0,2,1);
    put('spring',0,3,1);
    if(coin())put('fin',0,1,rear+1);
  }else if(boat){
    if(coin())pair('balloon',1,1,0);
    else put('balloon',0,2,1);
    if(coin())put('fin',0,1,rear+1);
  }else if(coin())put('spring',0,1,-front);
  return plan;
}
// Roll equipment independently of the chassis. Keep springs clear of the
// firing axis and use mirrored hardpoints for paired guns and broadside pods.
function arm(plan,type,rnd){
  const pick=options=>options[Math.floor(rnd()*options.length)];
  const put=(kind,x,y,z,rot=0,pitch=0)=>plan.push(part(kind,x,y,z,rot,pitch));
  const bike=plan.some(p=>p.type==='moto_wheel');
  const roles=bike?['strike']:['strike','guard'];
  if(type!==2)roles.push('twin','flank');
  if(type===4)roles.push('turret','turret');
  if(type===3||type===5)roles.push('dive','dive');
  const role=pick(roles);
  if(role==='guard'){
    // Move the spoiler onto the tail mount, leaving both exhausts open.
    const fin=plan.find(p=>p.type==='fin');
    if(fin)fin.y=2;
    const deck=plan.find(p=>p.type==='frame'&&p.y===1&&p.x===0&&p.z===2);
    if(deck)plan.splice(plan.indexOf(deck),1);
    put('fire_90',0,1,2,2);
    put(pick(['frost','flame','cannon']),0,1,3,2);
  }else if(role==='turret'){
    plan.find(p=>p.type==='spring').type='fire_180';
    put(pick(['beam','cannon','missile']),0,3,0);
  }else if(role==='flank'){
    const gun=pick(['frost','flame','beam']);
    for(const x of [-1,1]){
      const rot=x<0?3:1;
      put('fire_90',x,1,-1,rot);
      put(gun,2*x,1,-1,rot);
    }
  }else{
    const spring=plan.find(p=>p.type==='spring'&&p.y===1&&p.z<0);
    if(spring)spring.z=-1;
    const z=spring?-2:-1;
    if(role==='twin'){
      const gun=pick(['beam','flame','cannon','frost']);
      put('fire_90',0,1,z);
      for(const x of [-1,1])put(gun,x,1,z);
    }else{
      const dive=role==='dive',pitch=dive?3:0;
      put(dive?'fire_90':pick(['fire_30','fire_90']),0,1,z,0,pitch);
      // The single-track chassis has no second contact patch to catch
      // cannon recoil while leaning. Keep its offensive load light.
      const gun=bike?'beam':pick(dive?['missile','beam']:['beam','cannon','missile']);
      put(gun,0,1,z-1,0,pitch);
    }
  }
}

// Use the free middle sockets for a third axle if the outer pair would
// bottom out. Never mix tyre compounds or put adjacent giant tyres here.
function supportLoad(plan){
  const tires=plan.filter(isWheel);
  if(tires.length!==4||tires[0].type==='monster_wheel'||measure(plan).loadRating!=='过载触底')return;
  const w=Math.abs(tires[0].x);
  for(const x of [-w,w]){
    const socket=plan.find(p=>p.x===x&&!p.y&&!p.z);
    if(socket?.type==='frame')socket.type=tires[0].type;
    else if(!socket)plan.push(part(tires[0].type,x,0,0));
  }
}

// Size the pack for combined propulsion and sustained weapon use. Swapping
// spine cells keeps the lateral mass exactly balanced, including on bikes.
function fitBatteries(plan,type){
  const m=measure(plan);
  const heavy=type===4||m.maxRadius>.8||m.wheels>=6||m.thrust>=885||m.lift>=450;
  const watts=m.fullW+m.maxEnergy/m.fireSeconds;
  const count=m.weapons?(m.weapons>1||watts>145?3:2):heavy?2:1;
  const spine=plan.filter(p=>(p.type==='frame'||p.type==='battery')&&!p.x&&!p.y);
  // Light bikes can use a spring as the front socket, leaving just the
  // saddle and rear socket available for their two packs.
  for(const p of spine){
    const pack=spine.length===count||(count===3?Math.abs(p.z)<=1:Math.abs(p.z)===count-1);
    p.type=pack?'battery':'frame';
  }
}
export function randomCar(seed=Math.floor(Math.random()*2**32),type){
  const rnd=generator(seed);
  type??=Math.floor(rnd()*TYPES.length);
  if(!TYPES[type])throw new RangeError('未知车型');
  const loadout=generator(seed^0x5eca1e),armed=loadout()<.65;
  // The last candidate uses the validated standard layout for this class.
  for(let i=0;i<=96;i++){
    const equipped=armed&&i<96;
    const parts=skeleton(type,i===96?null:rnd,equipped);
    if(equipped)arm(parts,type,loadout);
    fitBatteries(parts,type);
    supportLoad(parts);
    if(parts.filter(isWheel).length===6)fitBatteries(parts,type);
    if(!roadworthy(parts))continue;
    const {mass,maxRadius,frontWeightRatio,center,col,wings,loadRating}=measure(parts);
    // Keep reserve suspension travel at the crown of an inverted loop.
    if(loadRating==='过载触底'||frontWeightRatio<.4||frontWeightRatio>.6||maxRadius===.4&&mass>78)continue;
    if(type===3){
      if(center.z>.2||wings===4&&col.z-center.z>.4)continue;
      if(col.z-center.z<.12||col.z-center.z>.72)continue;
    }
    const name=surnames[Math.floor(rnd()*surnames.length)]+TYPES[type];
    modelNames.set(parts,name);
    return {name,parts,type,seed};
  }
  throw new Error('随机蓝图未能通过校验');
}

// The workshop avoids repeating a recent layout even if two different
// seeds produce the same combination of axles, boosters and accessories.
export function workshopRolls(seed=Math.floor(Math.random()*2**32)){
  const recent=new Set();
  return ()=>{
    let roll,key;
    for(let retry=0;retry<32;retry++){
      roll=randomCar(seed++>>>0);key=JSON.stringify(roll.parts);
      if(!recent.has(key))break;
    }
    recent.add(key);
    if(recent.size>50)recent.delete(recent.values().next().value);
    return roll;
  };
}
