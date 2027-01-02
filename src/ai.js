import {Vector3 as V,Quaternion,Matrix4,MathUtils} from '../vendor/three.module.min.js';
import * as trials from './trials.js';
import * as highland from './highland.js';
import {climb} from './climber.js';
import {PRESETS} from './presets.js';
import {PARTS} from './parts.js';
import {acquire,canEngage} from './weapons.js';
import {Vehicle,STEP,GRAVITY} from './physics.js';
import {extents} from './arena.js';
import {randomCar,generator,TYPES} from './randomizer.js';
import {section,at,widthAt,headingAt,LOOPS,WALLS,BEAMS,JUMPS,SLOPES,ROWS,HAMMER_R,angle,lateral,opening,SPRINT,SPRINT_SPEED,CHECKS,gates,passed,LENGTH,TOTAL} from './track.js';
import {roadX,roadYaw,sampleWorldHeight,SEA,RAMPS as coastRamps} from './coast.js';

const {clamp,lerp}=MathUtils;
export const AI_DIFFICULTIES={
  easy:  {name:'休闲',speed:.86,chase:.85,slotBias:-6,range:72, reserve:.35,burst:[.90,1.35],cooldown:[1.50,2.20]},
  normal:{name:'标准',speed:.95,chase:1,  slotBias:0, range:88, reserve:.26,burst:[1.25,1.85],cooldown:[.85,1.45]},
  hard:  {name:'狂暴',speed:1.03,chase:1.18,slotBias:8,range:108,reserve:.16,burst:[1.70,2.50],cooldown:[.35,.75]}
};
const difficulty=race=>Object.hasOwn(AI_DIFFICULTIES,race?.difficulty)?
  AI_DIFFICULTIES[race.difficulty]:AI_DIFFICULTIES.normal;
const names=['涡轮铁憨憨','云朵大盗','阿布快跑','弹簧队长','风中土豆','彩虹小满','追风团子','暴走小葵','山顶老王','闪电芒果','漂移布丁','喷气阿喵','弯道锦鲤','飞天饭团'];
// Local [lane, station] pairs. The player takes the middle of row two.
export const GRID=[[-7.4,8.1],[7.4,8.1],[0,8.1],[-8,0],[8,0],[-6.8,-8.5],[6.8,-8.5]];
const coastGrid=[[-8.6,4],[8.6,4],[0,10],[-8.3,-4.5],[8.3,-4.5],[-8.6,-13.5],[8.6,-13.5]];
const coastLanes=[-6.4,6.4,0,-3.3,3.3,-5.5,5.5];
const lanes=[-7.1,7.1,0,-2.5,2.5,-4.8,4.8];
export const COAST_FINISH=1000;
const banked=[...WALLS,...LOOPS];
const mix=(s,a,b)=>clamp((s-a)/(b-a),0,1);
// Leave a full car width on either side of a player who is still
// standing at the checkpoint when the staggered back row starts.
const restartLanes=[-7.35,7.35,0,-6.8,6.8,-7.3,7.3];
const slots=[34,21,10,-2,-14,-27,-42];
const PURSUIT_GAP=130,REJOIN_GAP=60;
const special=s=>banked.find(b=>s>b.s-90&&s<b.end+14)||
  JUMPS.find(([a,b])=>s>a-84&&s<b+16);
// Derive a vehicle's genuine cruise capability from its actual mass, wheel
// top speed and total propulsion, so light racers feel distinctly quicker
// than heavy monster trucks or armoured towers.
export function carProfile(car){
  if(!car)return {lightness:.5,maxCruise:38,chaseCap:22,draftScale:1};
  const lightness=clamp((86-car.mass)/48,0,1);
  const wheelPeak=car.tires.reduce((sum,n)=>sum+n.wheelSpec.peak,0);
  const pwr=clamp((car.thrust+wheelPeak)/(car.mass*GRAVITY),.45,1.85);
  const maxCruise=clamp(car.wheelSpeed*(.84+.18*lightness)+(pwr-1)*4.5,25,45);
  const chaseCap=lerp(15,27,lightness);
  const draftScale=clamp(48/car.mass,.36,1.05)*lerp(.6,1.05,lightness);
  return {lightness,maxCruise,chaseCap,draftScale};
}
// In a network heat, target the nearest active human on the course.
export function anchor(bot,race){
  let best=race.car,gap=Infinity;
  for(const p of race.humans||[]){
    if(p.out||p.delay||p.time!=null)continue;
    const delta=Math.abs(p.car.s-bot.s);
    if(delta<gap){gap=delta;best=p.car}
  }
  return best;
}
export function pacing(bot,race){
  const {s,park,pace,id}=bot,player=anchor(bot,race),lead=s-player.s;
  const level=difficulty(race);
  const prof=bot.profile??carProfile(bot.car);
  // Cross-fade a pair of roles periodically, biased by real vehicle class so
  // nimble lightweight builds naturally battle ahead of heavy juggernauts.
  const cycle=race.time/32,shift=Math.floor(cycle),a=(id+shift)%slots.length;
  const classBias=(prof.lightness-.5)*18;
  const slotOffset=lerp(slots[a],slots[(a+1)%slots.length],MathUtils.smoothstep(cycle%1,.58,1))
    +5*Math.sin(race.time*.36+id*2)+classBias+level.slotBias;
  const excess=lead-slotOffset;
  const fade=park ? .35+.65*clamp((LENGTH-Math.max(player.s,s))/420,0,1):1;
  const chase=Math.max(mix(-lead,16,60),mix(-excess,0,42)*.92)*fade*level.chase;
  const wait=Math.max(mix(lead,18,50),mix(excess,6,34));
  const base=(park?pace:clamp(pace*lerp(.76,.86,prof.lightness),18.5,38))*level.speed;
  const stunt=park&&special(s);
  const v=player.speed??0;
  let speed=base+chase*prof.chaseCap;
  // Trim speed relative to the moving slot, even when that car belongs
  // behind the player. Absolute lead limits still apply during role changes.
  const follow=Math.max(12,v-Math.min(10,.45*excess));
  speed=lerp(speed,Math.min(speed,follow),wait);
  const cap=Math.min(base,Math.max(12,v*.94+4));
  speed=lerp(speed,Math.min(speed,cap),mix(lead,18,28));
  if(lead>48)speed=lerp(speed,12,MathUtils.smoothstep(lead,48,75));
  if(lead>120)speed=lerp(12,8,MathUtils.smoothstep(lead,120,140));
  if(bot.far&&lead< -REJOIN_GAP){
    // The finish fade applies to wheel-to-wheel racing. Distant cars still
    // need enough closing speed to get back into sight before the line.
    const pursuit=Math.min(88,Math.max(park?72:58,v+30+id*1.5));
    speed=lerp(speed,Math.max(speed,pursuit),mix(-lead,REJOIN_GAP,PURSUIT_GAP));
  }
  // Even a casual driver needs the minimum launch speed to cross a gap.
  if(stunt)speed=Math.max(speed,stunt.s?64:stunt[3]);
  return {slotOffset,lead,excess,fade,chase,wait,speed,stunt};
}

const widthOf=c=>Math.max(...c.plan.map(p=>Math.abs(p.x)))+.6;
// Project the actual rotating box onto the road's lateral axis. The side
// bridge arms pivot at one end, while the main road arms turn at the hub.
function armReach(h,t){
  const a=angle(h,t);
  return (h.half+Math.abs(h.armOffset))*Math.abs(Math.cos(a))+extents(h)[2]*Math.abs(Math.sin(a));
}
function approachTime(distance,v,target){
  if(distance<=0)return 0;
  const accel=target>=v?14:-22;
  const t=(target-v)/accel;
  const range=(target+v)*t/2;
  return distance>range?t+(distance-range)/Math.max(4,target):
    2*distance/Math.max(.1,v+Math.sqrt(Math.max(0,v*v+2*distance*accel)));
}
// Pick an opening at the estimated contact time, not the current photograph.
// If the row is closing, reduce speed on approach to catch the next window.
function movingGap(row,bot,x,d,speed){
  const {car:c}=bot,h=row.parts[0],now=c.arena.time;
  const half=bot.half??=widthOf(c);
  const v=bot.far?bot.speed:c.speed;
  const eta=approachTime(d,v,speed),sprint=row.s>=SPRINT[0];
  let lane=0,delay=0;
  if(row.kind==='shear'){
    lane=clamp(bot.lane*.08,-.72,.72);
    let arrival=eta;
    if(sprint&&bot.s<9900)arrival=approachTime(9900-bot.s,v,speed)+(row.s-9900)/SPRINT_SPEED;
    for(;delay<Math.PI/h.rate;delay+=.05){
      const time=now+arrival+delay;
      const margin=sprint ? .17 : .21;
      if(Math.min(opening(h,time-margin),opening(h,time+margin))*Math.abs(h.travel)>half+.28+Math.abs(lane))break;
    }
    if(sprint)d=Math.min(d,9900-bot.s);
  }else if(row.kind==='slider'){
    const edge=widthAt(row.s)/2-.5,room=h.half+half+.5;
    let predicted=lateral(h,now+eta);
    while(delay<1.5&&edge+Math.abs(predicted)<room+half)
      predicted=lateral(h,now+eta+(delay+=.05));
    const dir=predicted>0?-1:1;
    lane=dir*(edge+h.half-Math.abs(predicted))/2;
    if(d<30&&Math.abs(x-predicted)>room&&x*dir>0)lane=x;
  }else if(row.kind==='arm'){
    const triple=row.parts.length===3;
    const bend=headingAt(row.s+26)-headingAt(row.s-12);
    lane=triple?(bend<0?-1:1)*(row.parts[1].x-row.parts[0].x)/2:0;
    if(c.springs&&!row.side&&!triple&&bot.race)lane=clamp(bot.lane,-3.2,3.2);
    if(!c.springs||c.cooldown>eta){
      // The bar is closest to edge-on at PI/2, repeating every half turn.
      for(;delay<Math.PI/Math.abs(h.rate);delay+=.04){
        const open=row.parts.every(p=>[-.18,0,.18].every(dt=>
          Math.abs(p.x-lane)>armReach(p,now+eta+delay+dt)+half));
        if(open)break;
      }
    }
  }else{
    let best=-Infinity;
    let centers;
    for(;delay<1.4;delay+=.05){
      centers=row.parts.map(p=>lateral(p,now+eta+delay));
      if(Math.max(centers[1]-centers[0],centers[2]-centers[1])>2*(HAMMER_R+half+.42))break;
    }
    for(let l=-8;l<=8;l+=.25){
      const space=Math.min(...centers.map(center=>Math.abs(l-center)))-HAMMER_R-half;
      const score=Math.min(space,3)-.095*Math.abs(x-l)-.022*Math.abs(bot.lane-l)
        -Math.max(0,Math.abs(x-l)-eta*12)*.7;
      if(score>best){lane=l;best=score;}
    }
  }
  if((row.kind==='hammer'||row.kind==='slider')&&d<32&&bot.gap?.s===row.s){
    lane=bot.gap.lane;delay=0;
  }else if(d>=32||bot.gap?.s!==row.s)bot.gap={s:row.s,lane};
  if(delay>0&&d>(row.kind==='arm'?18:3)){
    const approach=approachTime(d,v,speed);
    speed=Math.min(speed,Math.max(row.kind==='shear'?9:17,(d-2)/(approach+delay)));
  }
  return {lane,speed};
}

function slalom(bot,slope,x,speed){
  const {car:c,s}=bot,risks=[],road=section(s),d=s-slope.s;
  // Enter outside the centre pin, cut inside the next pair, then switch
  // shoulders. Choose a reachable line even when several balls converge.
  const dir=(bot.lane<0?-1:1)*((bot.restarts||0)%2?-1:1);
  const line=5.2*mix(d,-40,0)-5.3*mix(d,56,78)+dir*4.9*mix(d,181,209)*(1-mix(d,228,254));
  // Predict downhill encounters in the track frame, including rebounds.
  for(const b of c.arena.balls){
    if(b.slope!==slope||!b.active||b.station<s-3||b.station>s+150)continue;
    const v=b.rb.linvel(),ahead=section(b.station),p=b.center.clone().sub(ahead.c);
    const eta=(b.station-s)/Math.max(4,Math.max(23,c.speed)-ahead.f.dot(v));
    if(eta<0||eta>2.2)continue;
    risks.push([p.dot(ahead.r)+eta*ahead.r.dot(v),eta,3.9]);
  }
  for(const {h,until} of c.arena.pins)if(!until&&h.s>s-5&&h.s<s+58)
    risks.push([h.x,(h.s-s)/Math.max(23,c.speed),5.15]);
  let best=Infinity,lane=x;
  for(let l=-8;l<=8;l++){
    let cost=Math.abs(l-x)*.13+Math.abs(l-line)*1.4;
    for(const [pos,t,w] of risks){
      const hit=x+clamp(l-x,-Math.max(.2,t)*12,Math.max(.2,t)*12);
      cost+=Math.max(0,w-Math.abs(hit-pos))**2/(.4+t)*(w>5?6:.18);
    }
    if(cost<best){best=cost;lane=l;}
  }
  return {lane:clamp(lane,x-5,x+5),speed:Math.min(speed,42),spring:best>17&&Math.abs(road.r.dot(c.forward))<.045&&Math.abs(x)<4};
}

// Peak curvature ahead sets a lateral acceleration budget. Include the
// available braking distance, so a slower sector need not cap the whole lap.
export function cornerPlan(s,nominal,small=false,mass=50){
  let speed=nominal;
  const heavyPenalty=clamp((mass-58)/45,0,1)*2.4;
  const latBudget=small?12:15.5-heavyPenalty;
  for(const d of [0,14,30,50,76,104]){
    const k=Math.abs(headingAt(s+d+13)-headingAt(s+d))/13;
    if(k<.0005)continue;
    const safe=Math.sqrt(latBudget/k+Math.max(0,d-8)*29);
    speed=Math.min(speed,safe);
  }
  const cut=clamp((headingAt(s+36)-headingAt(s+5))*5,-2.6,2.6);
  return {speed,cut};
}
export function laneFor(bot,s,speed=bot.pace){
  if(!bot.park){
    const lane=coastLanes[bot.id%coastLanes.length];
    // Straddling a ramp edge can tip a whole row onto its side. Keep both
    // wheel tracks on the same surface until the rear axle clears the lip.
    const ramp=coastRamps.find(([a,b])=>s>a-38&&s<b+8);
    if(!ramp||!lane)return {lane,speed};
    const outside=ramp===coastRamps[0]||Math.abs(lane)>5;
    const offset=outside?ramp[3]+2.95:Math.min(Math.abs(lane),ramp[3]-2.55);
    return {lane:Math.sign(lane)*offset,speed};
  }
  const chase=bot.pacing?.chase||0;
  const corner=cornerPlan(s,speed,bot.car.narrow||bot.car.wheels===3,bot.car.mass);
  corner.speed=Math.min(speed,corner.speed*(1+.095*chase));
  const plan=chooseLane(bot,s,corner.speed,corner.cut);
  const margin=Math.max(2.8,(bot.half??=widthOf(bot.car))+.35);
  const limit=Math.min(widthAt(s),widthAt(s+18))/2-margin;
  // On an open bend, pass a slower car on the side with more tarmac.
  // In a timed gap, queue behind it rather than steering around the gate.
  if(bot.race&&!bot.far&&s>145&&!banked.some(b=>s>b.s-160&&s<b.end+45)&&!special(s)&&s<9880){
    const road=section(s),x=bot.car.pos.clone().sub(road.c).dot(road.r);
    const busy=ROWS.some(r=>r.s>=s-6&&r.s<s+65)||BEAMS.some(([a,b])=>s>a-85&&s<b+8)||s>1790&&s<2110;
    const pressure=difficulty(bot.race).chase;
    for(const other of [bot.race.player,...bot.race.bots]){
      if(other===bot||other.far||other.delay||other.time!=null)continue;
      const ahead=other.car||bot.race.car,d=ahead.s-s;
      if(d<3||d>24*pressure||bot.car.speed<ahead.speed+1.5/pressure)continue;
      const frame=section(ahead.s),y=ahead.pos.clone().sub(frame.c).dot(frame.r);
      const room=bot.half+widthOf(ahead)+.45;
      if(Math.abs(x-y)>room||Math.abs(plan.lane-y)>room)continue;
      if(!busy){
        const dir=Math.abs(y)>limit-room?-Math.sign(y):x>y?1:-1;
        plan.lane=y+dir*room;
      }else if(d<14)plan.speed=Math.min(plan.speed,Math.max(13,ahead.speed+d*.5));
    }
  }
  plan.lane=clamp(plan.lane,-limit,limit);
  return plan;
}

function chooseLane(bot,s,speed,cut){
  const home=bot.lane;
  const c=bot.car,road=section(s);
  const x=bot.far?bot.cruiseLane:c.pos.clone().sub(road.c).dot(road.r);
  if(bot.race&&bot.cp>0&&s<CHECKS[bot.cp]+12&&s>=CHECKS[bot.cp]-10&&
    c.arena.time-bot.launched<3&&s<=bot.launchS+20)return {lane:restartLanes[bot.id%restartLanes.length],speed};
  if(s>10720)return {lane:bot.far?restartLanes[bot.id%restartLanes.length]:bot.race?home*.78:0,speed};
  if(s<147)return {lane:bot.race?clamp(GRID[bot.id%GRID.length][0],-7,7):home,speed};
  if(s>1790&&s<2110){
    if(s<1869)return {lane:clamp(home*.34,-2.3,2.3),speed:Math.min(speed,30)};
    return {lane:(home<0||!home&&bot.restarts%2)?-5.5:5.5,speed:Math.min(speed,30)};
  }
  for(const [a,b] of BEAMS)if(s>a-86&&s<b+9){
    if(c.narrow||c.wheels>=4&&c.tires.every(t=>Math.abs(t.lateral)<=1)&&(!bot.race||bot.id%2===0||bot.restarts>bot.entryRepairs))
      return {lane:0,speed:Math.min(speed,38)};
    const row=ROWS.find(r=>r.side&&r.s>s-5&&r.s<b);
    const side=home<0?-1:1,lane=side*8.55;
    if(!row)return {lane,speed};
    const d=row.s-s,h=row.parts[side<0?0:1];
    let target=Math.min(34,speed);
    if(!c.springs&&d>8){
      const eta=approachTime(d,c.speed,target);
      let delay=0;
      const room=Math.abs(lane-h.x)-(bot.half??=widthOf(c));
      while(delay<Math.PI/Math.abs(h.rate)&&armReach(h,c.arena.time+eta+delay)>room)delay+=.05;
      target=Math.min(target,Math.max(12,d/(eta+delay)));
    }
    return {lane,speed:target,spring:d>10&&d<clamp(c.speed*.58,16,26)};
  }
  for(const slope of SLOPES)if(s>slope.s-68&&s<slope.end+5)return slalom(bot,slope,x,speed);
  const row=ROWS.find(r=>r.s>s-5&&r.s<s+96&&!r.side&&r.kind!=='pin');
  if(!row)return {lane:home*.69+cut,speed};
  const d=row.s-s;
  const recover=bot.pacing?.chase||0;
  if(row.kind==='wall')return {lane:row.sign*(row.edge+widthAt(row.s)/2)/2+home*.12,speed:Math.min(speed,32+recover*8)};
  if(row.kind==='island'){
    const lane=Math.abs(x)<3.3&&row.s<900?0:(x<0?-7.25:7.25);
    return {lane,speed:Math.min(speed,32+recover*7)};
  }
  if(row.kind==='funnel'){
    const limit=-row.edge-(bot.half??=widthOf(c))-.5;
    return {lane:clamp(home*.6,-limit,limit),speed};
  }
  const plan=movingGap(row,bot,x,d,Math.min(speed,row.s>=SPRINT[0]?45:33+recover*11));
  if(row.kind==='slider'&&d>40)plan.lane=lerp(cut,plan.lane,mix(d,95,40));
  if(row.kind==='arm'&&c.springs&&Math.abs(headingAt(row.s+26)-headingAt(row.s-12))>.21)
    plan.speed=Math.min(plan.speed,27);
  plan.spring=row.kind==='arm'&&d>10&&d<clamp(c.speed*.61,15,24)&&Math.abs(road.r.dot(c.forward))<.14;
  return plan;
}
function frame(bot,s){
  if(bot.park)return section(s);
  const x=roadX(s),h=-roadYaw(s);
  return {s,c:new V(x,sampleWorldHeight(x,-s).height,-s),u:new V(0,1,0),r:new V(Math.cos(h),0,Math.sin(h)),
    f:new V(Math.sin(h),0,-Math.cos(h)),bowl:0};
}
export function pilot(bot){
  const {car:c,park,s,race}=bot;
  const level=difficulty(race);
  const p=race?(bot.pacing=pacing(bot,race)):{speed:bot.pace,stunt:park&&special(s),chase:0,wait:0};
  if(race)bot.slotOffset=p.slotOffset;
  const bank=park&&banked.find(b=>s>b.s-40&&s<b.end+48);
  // Replan at 20 Hz. Keep the steering servo and tyre dynamics at 120 Hz.
  if(!bot.plan||c.arena.time>=bot.nextPlan||s<bot.plannedS-2){
    bot.plan=laneFor(bot,s,p.speed);
    bot.plannedS=s;bot.nextPlan=c.arena.time+.05;
  }
  const {lane}=bot.plan,look=park?clamp(c.speed*.45,10,29):clamp(c.speed*.48,12,29);
  const target=frame(bot,s+look);
  const small=c.narrow||c.wheels===3;
  const offset=c.pos.clone().sub(target.c).dot(target.r);
  const reach=park?(small?5.2:7):(small?6.6:10);
  const aim=at(target,clamp(lane,offset-reach,offset+reach)).sub(c.pos);
  if(race)c.guideLane=clamp(bot.lane*.91,-6.6,6.6);
  const yaw=Math.atan2(aim.dot(c.right),Math.max(4,aim.dot(c.forward)));
  let turn=bank?0:clamp(yaw*(small?1.44:1.94)+c.omega.dot(c.up)*(small ? .18 : .055),-1,1);
  let speed=p.stunt?p.speed:bot.plan.speed;
  // Time the first boost strip as well as the four gates. A closed leaf
  // cannot be avoided by braking after the 72 m/s launch.
  if(park&&s>9867&&s<9900){
    const gap=9900-s,eta=c.arena.time+gap/Math.max(5,c.speed)+(SPRINT[0]-9900)/SPRINT_SPEED;
    const h=ROWS.find(r=>r.s===SPRINT[0]).parts[0];
    if(Math.min(opening(h,eta-.17),opening(h,eta+.17))*Math.abs(h.travel)<bot.half+Math.abs(lane)+.28){
      speed=Math.min(speed,Math.sqrt(39*Math.max(0,gap-2)));
    }
  }
  const sprint=park&&s>=9900&&s<10244;
  const delta=speed-c.speed,hard=p.stunt||sprint;
  // Save enough for wheel drive to the next full charge and one jump.
  // At a low reserve, coast on clear straights without braking for fuel
  // on the run-up to a gap, wall or loop.
  const next=park?CHECKS[c.cp+1]:race?.coastGates.find(g=>g>s)??COAST_FINISH;
  const eta=Math.max(0,(next??s)-s)/clamp(c.speed,20,36);
  const reserve=Math.min(c.maxEnergy*.48,Math.max(c.maxEnergy*.2,c.springCost+c.cruiseW*(eta+1)));
  const coast=!hard&&!c.infinite&&c.energy<.18&&(c.speed>14||c.energy<.09)&&delta>=-3;
  // Hard braking just off a launch strip saturates the lone rear contact
  // on trikes. Let it retain lateral grip until the initial surge settles.
  const preserveGrip=c.wheels===3&&c.padTime>0&&delta<0&&!hard;
  const throttle=coast||preserveGrip||sprint&&p.lead>45?0:hard||delta>1?1:delta< -3?-1:0;
  const clear=!hard&&Math.abs(turn)<(small ? .26 : .42)&&c.grounded&&s>(park?225:40);
  const prof=bot.profile??carProfile(c);
  const boost=!!(clear&&!coast&&(c.infinite||c.charge>reserve/level.chase)&&p.wait<.12&&
    !(p.lead>45)&&delta>1.8/level.chase-p.chase*1.6);
  const topDraftSpeed=c.wheelSpeed+(c.thrust>600?11:5);
  const assist=clear&&p.chase>0&&speed>Math.min(36,topDraftSpeed-2)&&c.speed<topDraftSpeed&&delta>0?
    p.chase*Math.min(8,delta*2)*prof.draftScale:0;
  let pitch;
  if(!c.grounded&&c.air>.075){
    turn=c.wings?clamp(c.right.y*1.6,-.3,.3):0;
    if(c.wings){
      // Land early enough to touch the second set of launch pads.
      const doubleJump=park&&s>7510&&s<7640;
      // Even two wings can overfly the top of the finish gate at pad speed.
      const flare=park&&s>10985;
      const trim=doubleJump||park&&s<10800 ? .77 : park ? .21 : .13;
      pitch=flare&&(s<11076||c.pos.y-section(s).c.y>14) ? -.94 : clamp(-c.forward.y*.9-c.omega.dot(c.right)*.16-trim,-.82,.45);
    }
  }
  const spring=!!(bot.plan.spring&&c.springs&&c.canAffordSpring&&c.grounded&&!c.cooldown&&c.speed>16);
  // A brief rear-tyre release as the front axle turns in. Keep both
  // tyres planted on narrow builds and end the slide before countersteer.
  const drift=!!(race&&park&&!small&&s>5800&&s<6568&&c.grounded&&c.speed>23&&
    Math.abs(turn)>.27&&Math.abs(c.omega.dot(c.up))<.24&&Math.abs(headingAt(s+28)-headingAt(s))>.36);
  // Keep the V6 pacing diagnostic. Vehicle.supply ignores this legacy hint:
  // every driver has the same idle delay and per-pack recovery rate.
  // The sprint needs tyre contact on all five pads, including for a boat
  // that can lift off under its own balloons before the first strip.
  const float=c.lift&&park&&s>9860&&s<10244?false:undefined;
  return {turn,throttle,boost,drift,spring,pitch,float,recharge:1+.8*p.chase,draft:assist};
}

// A separate deterministic stream keeps tactical decisions out of the
// checkpoint reward, chassis and racing-line random sequences.
export function tacticalFire(bot,race){
  const c=bot.car,t=race.time,level=difficulty(race);
  if(!c.weapons||!c.heads.length||c.driverDead||bot.far||bot.delay||bot.time!=null||!c.rb.isEnabled())return false;
  const random=bot.combatRandom??=generator(race.seed^(0x71b4+bot.id*997));
  if(bot.burstEnd&&t>=bot.burstEnd-1e-8){
    bot.nextBurst=bot.burstEnd+lerp(...level.cooldown,random());bot.burstEnd=0;
  }
  if(t<(bot.nextBurst??0))return false;
  // Wait for a stable gun platform on rough ground. Airborne boats and
  // gliders can still make diving attacks.
  const unsteady=!c.lift&&!c.wings&&
    (c.terrainHint==='rock'||(c.contacts<c.wheels&&c.air<.08)||c.debris.some(d=>d.n.wheel));
  if(!c.powered||c.energy<=level.reserve){
    if(bot.burstEnd){bot.nextBurst=t+lerp(...level.cooldown,random());bot.burstEnd=0;}
    return false;
  }
  const targets=race.bots.filter(b=>b!==bot&&!b.far&&!b.delay&&b.time==null).map(b=>b.car);
  if(!race.rescue&&(!race.online||race.player.time==null))targets.push(race.car);
  // A heavy off-road rig can consume most of a pack climbing one stage.
  // Budget for the remaining uphill drive before committing a whole shell.
  // The rock climb drops the heavy trucks below 14 m/s between steps.
  const legSpeed=race.highland&&c.cp===5?10:Math.max(14,c.speed);
  const leg=race.highland?(highland.CHECKS[c.cp+1]-c.s)/legSpeed:0;
  const shellReserve=race.highland?Math.max(level.reserve*c.maxEnergy,leg*c.cruiseW):0;
  // Test the live cone of each sensor against the range of its own guns.
  // A distant contact on a short-range rear guard cannot trigger the bow guns.
  const locks=bot.locks??=new Map();
  locks.clear();
  for(const h of c.heads){
    const guns=c.guns.filter(n=>n.controllers.includes(h)&&(!unsteady||n.p.type!=='cannon'));
    if(!guns.length)continue;
    const range=Math.min(level.range,Math.max(...guns.map(n=>PARTS[n.p.type].range)));
    const lock=acquire(c,h,targets,range,true);
    if(!lock||lock.distance<=5)continue;
    // On the single-track climb a jumping bike cannot dodge. Resume the
    // escort's burst at touchdown so the wider pitch arc doesn't strip
    // the same exposed rear tyre throughout a whole series of jumps.
    if(race.trials&&lock.car.moto&&!lock.car.contacts)continue;
    const ready=guns.filter(n=>canEngage(c,n,lock));
    const closeGun=ready.some(n=>n.p.type==='flame');
    for(const n of ready){
      const s=PARTS[n.p.type];
      // Use the flamethrower in its effective range. Leave room for the
      // nose to clear the blast front when only a launcher is available.
      if(s.blast&&(closeGun||lock.distance<s.radius+1+c.speed*.2||
         !c.infinite&&c.charge-s.cost<shellReserve))continue;
      locks.set(h,lock);locks.set(n,lock);
    }
  }
  if(!locks.size)return false;
  if(!bot.burstEnd)bot.burstEnd=t+Math.ceil(lerp(...level.burst,random())/STEP)*STEP;
  return true;
}
// Submit exactly the contacts that passed the tactical checks this tick.
const fireOrder=(bot,race)=>tacticalFire(bot,race)&&bot.locks;
function rivalEvent(race,bot,type,data){
  if(race.online)race.onAIEvent?.(bot,type,data);
  if(type==='destroy')bot.score=(bot.score||0)+100;
  if(type==='hit'&&data.broken&&data.target!=='car')bot.score=(bot.score||0)+data.score;
  if(type==='item'||type==='smash'||type==='cell'){
    if(data==='coins')bot.score=(bot.score||0)+500;
    bot.pickup={kind:type==='cell'?'arc':data==='coins'?'ring':'sparks',time:race.time};
  }
  if(type==='hit'&&data.broken||['impact','break','invalid','item','smash','cell','depleted','cannon','missile','muzzle','explosion','destroy','frozen','shield_hit','lock','driver_ko'].includes(type))
    race.onRivalEvent?.(bot,type,data);
}
// Measure a lack of forward progress separately from a crawl. Combat stops
// both clocks but never delays a real fall or a missed checkpoint.
function stalled(bot,timeout,progress=1,crawlTimeout=Infinity){
  const c=bot.car;
  const dt=c.frostTime>0||c.arena.time-c.lastCombatHit<2.5?0:STEP;
  if(bot.s>bot.best+progress){bot.best=bot.s;bot.stuck=0;}
  else bot.stuck+=dt;
  bot.crawl=c.speed<3.5?(bot.crawl??0)+dt:0;
  return bot.stuck>=timeout-1e-8||bot.crawl>=crawlTimeout-1e-8;
}
class Rival{
  constructor(race,id,model,name,jitter){
    this.race=race;this.id=id;this.slotOffset=slots[id%slots.length];this.model=model.name;this.name=name;this.park=race.park;
    this.lane=lanes[id%lanes.length];this.cp=race.checkpoint;
    this.car=new Vehicle(model.parts,race.arena,this.cp);
    this.profile=carProfile(this.car);
    this.pace=clamp(this.profile.maxCruise+jitter,24,45);
    this.entryRepairs=this.restarts=0;this.far=false;this.offset=new V();this.rotation=new Quaternion();
    this.spawn(race,true);
  }
  spawn(race,first=false){
    const c=this.car,i=this.id%GRID.length;
    if(!first){c.reset(this.cp);this.restarts++;}
    const [x,z]=this.park&&this.cp===0?GRID[i]:
      this.park?[restartLanes[i],GRID[i][1]]:coastGrid[i];
    const {pos}=race.arena.start(this.cp);
    const p=c.origin.clone().addScaledVector(c.right,x).addScaledVector(c.forward,z);
    if(!this.park)p.y+=sampleWorldHeight(p.x,p.z).height-pos.y;
    else if(gates[this.cp].bank){
      const row=section(CHECKS[this.cp]+z);
      p.copy(at(row,x,c.tune.rest+.025));
      c.rb.setRotation(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(row.r,row.u,row.f.clone().negate())),true);
      c.target.copy(row.u);c.lastTarget.copy(row.u);
    }
    c.rb.setTranslation(p,true);c.read();c.fragile=race.car.fragile;
    this.s=c.s=this.park?Math.max(0,CHECKS[this.cp]+z):-p.z;
    this.launched=race.arena.time;this.launchS=this.s;
    this.nextBurst=race.time+2.4+this.id*.22;this.burstEnd=0;
    this.plan=this.gap=this.controls=null;this.best=this.s;this.stuck=this.delay=this.crawl=0;this.far=false;
    this.pos=c.origin;this.q=c.q;
  }
  // Kinematic view of a sleeping vehicle. Carry the last physical offset and
  // orientation into cruise and decay them, including the vertical jump arc.
  cruisePose(){
    const row=frame(this,this.s),lane=this.cruiseLane;
    const base=at(row,lane,this.car.tune.rest-.11);
    const forward=frame(this,this.s+.7).c.sub(row.c).normalize();
    if(this.park)for(const [a,b,grade] of JUMPS)if(this.s>=a&&this.s<b){
      const t=(this.s-a)/(b-a),end=section(b).c.y;
      const launch=section(a).c.y;
      base.y=lerp(launch,end,t)+.93+4*t*(1-t)*grade*(b-a)*.4;
      forward.copy(row.f);forward.y=(end-launch)/(b-a)+1.6*grade*(1-2*t);forward.normalize();
    }
    const right=forward.clone().cross(row.u).normalize();
    const up=right.clone().cross(forward);
    const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right,up,forward.clone().negate()));
    return {base,q,forward};
  }
  sleep(){
    const road=frame(this,this.s);
    const limit=this.park?widthAt(this.s)/2-2.8:17;
    this.queued=false;
    this.cruiseLane=clamp(this.pos.clone().sub(road.c).dot(road.r),-limit,limit);
    const {car:c}=this,{base,q}=this.cruisePose();
    this.offset.copy(c.origin).sub(base);this.rotation.copy(c.q).multiply(q.invert());
    this.pos=c.origin.clone();this.q=c.q.clone();this.speed=clamp(c.speed,18,70);
    c.rb.setEnabled(false);
    for(const d of c.debris)d.rb.setEnabled(false);
    this.far=true;
  }
  wake(){
    const {car:c}=this,{forward}=this.cruisePose();
    c.rb.setTranslation(this.pos,true);c.rb.setRotation(this.q,true);
    c.rb.setLinvel(forward.multiplyScalar(this.speed),true);c.rb.setAngvel(new V(),true);
    c.rb.setEnabled(true);
    for(const d of c.debris)d.rb.setEnabled(true);
    c.read();c.target.copy(c.up);c.lastTarget.copy(c.up);
    c.s=this.s;c.cp=this.cp;c.air=0;c.jumpStart=null;c.steer=0;c.lastPad=null;
    this.best=this.s;this.stuck=this.crawl=0;this.far=false;this.plan=this.gap=null;this.pos=c.origin;this.q=c.q;
  }
  canWake(race){
    // Several pursuers can reach a narrow opening at the same time.
    // Check both axes so cars in adjacent lanes can still rejoin together.
    const blocked=c=>{
      if(this.pos.distanceToSquared(c.origin)>11**2)return false;
      const d=this.pos.clone().sub(c.origin);
      return Math.abs(d.dot(c.forward))<8&&Math.abs(d.dot(c.right))<widthOf(this.car)+widthOf(c)+.4;
    };
    return !blocked(race.car)&&!race.bots.some(b=>!b.far&&!b.delay&&b.time==null&&blocked(b.car));
  }
  cruise(race){
    const p=this.pacing=pacing(this,race);this.slotOffset=p.slotOffset;
    // A pursuer must still close on a fast player through successive bends.
    // Ease back to normal corner speed as it rejoins the contact solver.
    let target=p.stunt||!this.park?p.speed:cornerPlan(this.s,p.speed).speed;
    if(p.lead< -25){
      const closing=Math.min(88,anchor(this,race).speed+8+24*mix(-p.lead,REJOIN_GAP,PURSUIT_GAP));
      target=Math.max(target,closing);
    }
    // If the player is repairing, wait before the next launch rather
    // than chaining special-stage minimum speeds into a kilometre lead.
    // Stagger waiting positions by at least a car length. A long pause
    // must not leave several sleeping bodies at the same wake-up pose.
    const hold=p.lead>190+this.id*10&&!p.stunt;
    this.speed=lerp(this.speed,hold?0:target,.022);
    // Far leaders queue like a line of cars. Allow a car-length headway
    // even when several rivals are coasting to a stop or leaving a jump.
    // This limits only cruise speed, never moves an active rigid body.
    if(hold&&this.speed<1)this.queued=true;
    // Keep approaching rows staggered when they share a cruise lane.
    const regroup=p.lead<0&&p.lead> -180;
    if((this.queued||regroup)&&!hold)for(const other of race.bots){
      if(other===this||other.time!=null||other.delay)continue;
      const gap=other.s-this.s;
      if(gap<0||gap===0&&other.id<this.id||gap>48)continue;
      if(regroup&&(!other.far||Math.abs(this.cruiseLane-other.cruiseLane)>5.5))continue;
      const ahead=other.far?other.speed:Math.max(0,other.car.vel.dot(other.car.forward));
      const follow=Math.max(0,ahead+(gap-(regroup?10:12))*1.35);
      this.speed=Math.min(this.speed,follow);
    }
    this.s=Math.min(this.park?LENGTH:COAST_FINISH,this.s+STEP*this.speed);
    if(!this.plan||race.time>=this.nextPlan){
      this.plan=laneFor(this,this.s,p.speed);this.nextPlan=race.time+.08;
    }
    this.cruiseLane+=clamp(this.plan.lane-this.cruiseLane,-11*STEP,11*STEP);
    const {base,q}=this.cruisePose();
    this.offset.multiplyScalar(.974);this.rotation.slerp(identity,.026);
    this.pos.copy(base).add(this.offset);this.q.copy(q).premultiply(this.rotation);
    this.check(race);
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){
      if(!--this.delay)this.spawn(race);
      return;
    }
    // Enter cruise before either the leader hold or the long-range chase.
    // Use station distance so a helix cannot wake cars on the opposite arc.
    const leader=anchor(this,race),lead=this.s-leader.s;
    if(!this.far&&(lead>175||lead< -PURSUIT_GAP)){
      // The first stunt's approach extends over the grid. Allow a distant
      // start there once the tyres settle, but never interrupt a launch.
      const onGrid=this.s<12&&this.car.grounded&&race.arena.time-this.launched>=.25;
      if(!this.park||!special(this.s)||onGrid)this.sleep();
    }else if(this.far&&lead<=120&&lead>=-REJOIN_GAP&&this.canWake(race))this.wake();
    if(this.far){this.cruise(race);return;}
    this.car.fragile=race.car.fragile;
    this.controls=pilot(this);
    // Give each row time to roll clear before a lighter build launches.
    const launchDelay=this.id<3?0:this.id<5 ? .45 : .9;
    if(race.arena.time-this.launched<launchDelay){
      this.controls.throttle=0;this.controls.boost=false;this.controls.draft=0;
    }
    this.controls.fire=fireOrder(this,race);
    // Give repairs room on both sides. Before a bank, clear adjacent
    // lanes may accelerate immediately to reach the required entry speed.
    const ahead=leader.s-this.s;
    if(this.park&&ahead>1&&ahead<10&&leader.speed<8&&this.car.speed>leader.speed&&
       this.car.pos.distanceToSquared(leader.pos)<90&&
       (!banked.some(b=>this.s>b.s-175&&this.s<b.end)||
        Math.abs(this.car.pos.clone().sub(leader.pos).dot(this.car.right))<3.1)){
      this.controls.throttle=-1;this.controls.boost=false;
    }
    drivers.push({car:this.car,input:this.controls,emit:(type,data)=>{
      rivalEvent(race,this,type,data);
    }});
  }
  check(race){
    const previous=this.cp;
    if(this.park){
      const g=gates[this.cp+1];
      if(g&&(this.far?this.s>=g.s:passed(g,this.car.pos))){this.cp++;this.entryRepairs=this.restarts;}
      if(!this.far)this.car.baseHeight=gates[this.cp].c.y;
    }else{
      for(const gate of race.coastGates)if(gate>this.cp&&this.s>=gate)this.cp=gate;
    }
    if(this.cp!==previous){this.car.cp=this.cp;this.car.recharge(1);}
    if(this.park?this.cp===TOTAL:this.s>=COAST_FINISH){
      this.time=race.time;
      this.car.rb.setEnabled(false);
    }
  }
  after(race){
    if(this.time!=null||this.far||this.delay)return;
    this.s=this.car.s;this.check(race);
    if(this.time!=null)return;
    const missed=this.park&&this.s>CHECKS[this.cp+1]+10;
    if(stalled(this,9,1.5,7.5)||missed||this.car.pos.y<(this.park?section(this.s).c.y-27:SEA+.35)){
      this.delay=Math.round(.25/STEP);this.car.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
const identity=new Quaternion();
// Keep the physical controllers in charge of traction, braking and jumps.
// Both escorts ease off in two stages and can regain 18% when trailing.
function companionPace(lead){
  return 1+.18*MathUtils.smoothstep(-lead,30,75)
    -.38*MathUtils.smoothstep(lead,30,70)-.17*MathUtils.smoothstep(lead,70,90);
}
const bikeBays=[[-1.35,-5.8],[1.35,-5.8],[-3.45,-5],[3.45,-5]];
class Climber {
  constructor(race,id,name,rnd){
    this.id=id;this.name=name;this.cp=race.checkpoint;
    this.model=['金羽攀登手','疾风骑士','云梯快手','追星骑士'][id%4];
    const plan=PRESETS[5].parts;
    this.car=new Vehicle(plan,race.arena,this.cp);
    this.pace=1.01+rnd()*.045;this.restarts=0;this.spawn(true);
  }
  spawn(first=false){
    const c=this.car;
    if(!first){this.restarts++;c.reset(this.cp);}
    const [x,z]=bikeBays[this.id%bikeBays.length];
    c.rb.setTranslation(c.origin.clone().addScaledVector(c.right,x).addScaledVector(c.forward,z),true);
    c.read();c.s+=z;this.q=c.q;this.pos=c.origin;this.best=this.s=c.s;
    this.wait=first?(this.id+1)*1.15:0;this.delay=this.stuck=0;
    this.nextBurst=this.burstEnd=0;
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){if(!--this.delay)this.spawn();return;}
    const c=this.car;c.fragile=race.car.fragile;
    this.wait-=STEP;
    const level=difficulty(race);
    const pace=this.pace*level.speed*companionPace(c.s-anchor(this,race).s);
    // Land on the fixed strip between the lift and the sliding span. A
    // longer first jump leaves too little runway for the second spring.
    const bridges=c.s>=1050&&c.s<1135;
    this.controls=this.wait>0?{}:climb(c,bridges ? .90 : Math.max(.45,pace));
    // Queue on single-track approaches. Leave room for the bike ahead to
    // slow at the moving bridges, without braking during a committed jump.
    if(this.wait<=0&&c.grounded&&!this.controls.spring){
      if(!bridges)for(const other of race.bots){
        if(other===this||other.delay||other.wait>0||other.time!=null)continue;
        const gap=other.s-c.s;
        if(gap>0&&gap<18&&c.speed>Math.max(1,other.car.speed+(gap-10)*.8))
          this.controls.throttle=gap<9||c.speed>other.car.speed+3?-1:0;
      }
      // Only open fire on wide decks where a rider can take evasive action.
      if(c.contacts===2&&trials.width(c.s)>=5&&trials.width(c.s+12)>=5&&
        Math.abs(c.s-anchor(this,race).s)<level.range&&this.cp!==9)
        this.controls.fire=fireOrder(this,race);
    }
    if(this.wait<=0&&c.s>1097&&c.s<1111&&c.speed<19&&c.energy>.35)this.controls.boost=true;
    if(this.wait<=0&&c.s>=1355&&c.s<1435&&c.speed<27*level.speed&&c.energy>.35/level.chase)this.controls.boost=true;
    drivers.push({car:c,input:this.controls,emit:(t,d)=>rivalEvent(race,this,t,d)});
  }
  after(race){
    if(this.time!=null||this.delay||this.wait>0)return;
    const c=this.car;this.s=c.s;
    if(trials.passed(this.cp,c)){
      c.cp=++this.cp;c.recharge(1);
      if(this.cp===trials.TOTAL){this.time=race.time;c.rb.setEnabled(false);return;}
    }
    if(stalled(this,8.5)||trials.fallen(this.cp,c)){
      this.delay=Math.round(.25/STEP);c.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
// Look ahead along the contour. Use ordinary steering, gas and brakes
// throughout the valley, even for cars outside the render distance.
export function trailInput(car,lane=0,pace=1,race){
  const level=difficulty(race);
  pace*=level.speed;
  const s=car.s,row=highland.section(s),v=car.vel.dot(row.f);
  const side=car.pos.clone().sub(row.c).dot(row.r)-lane;
  const yaw=Math.atan2(car.forward.dot(row.r),car.forward.dot(row.f));
  const look=clamp(v*.57,5,14),bend=(highland.section(s+look).heading-row.heading)/look;
  const turn=clamp((4+.022*v*v)*bend-2.7*(yaw+Math.atan(side/look))+.22*car.omega.dot(row.u),-1,1);
  let speed=25*pace;
  if(s>1210&&s<1410)speed=Math.max(14,15*pace);
  else if(s>240&&s<465||s>1920&&s<2150)speed=19*pace;
  else if(s>985&&s<1070||s>765&&s<925||s>1690&&s<1825)speed=21*pace;
  speed=Math.min(speed,Math.sqrt(6.3/Math.max(.001,Math.abs(bend))));
  // Accelerate out of a pursuer's firing lane on clear straights. Keep
  // enough energy to climb the next section.
  const escape=race&&car.arena.time-car.lastCombatHit<2.5&&car.energy>.55&&
    car.grounded&&!car.terrainHint&&Math.abs(turn)<.2&&speed>22;
  if(escape)speed+=6*level.chase;
  const coast=race&&car.energy<.18&&v>Math.min(14,speed*.8);
  return {throttle:v<speed&&!coast?1:v>speed+1.5?-1:0,turn,boost:!!escape&&v<speed-1};
}
const trailGrid=[[-6.8,-7],[-2.8,8],[2.8,10],[6.8,-10]];
const trailLanes=[-7,-2.25,2.25,7];
const rockLanes=[-7,-2.5,3.5,7.7];
class TrailDriver{
  constructor(race,id,name,armed){
    this.id=id;this.name=name;this.cp=race.checkpoint;
    this.heavy=id===0||id===3;
    const plan=PRESETS[this.heavy?2:0];
    // Unarmed escorts carry a front impact guard in the weapon sockets.
    const parts=armed?plan.parts:plan.parts.map(p=>PARTS[p.type].fcs?{...p,type:'frame'}:
      PARTS[p.type].weapon?{...p,type:'bumper'}:p);
    this.car=new Vehicle(parts,race.arena,this.cp,race.car.tune);
    this.model=plan.name;this.lane=trailLanes[id%trailLanes.length];this.restarts=0;
    this.spawn(true);
  }
  spawn(first=false){
    const c=this.car;
    if(!first){c.reset(this.cp);this.restarts++;}
    const start=highland.CHECKS[this.cp];
    this.start=start;
    const [lane,z]=trailGrid[this.id%trailGrid.length],s=start+z;
    const clearance=c.origin.y-highland.heightAt(start);
    c.rb.setTranslation(highland.point(s,lane,clearance),true);
    c.read();this.pos=c.origin;this.q=c.q;this.s=this.best=c.s=s;
    this.delay=this.stuck=0;
    // Give the staggered grid the same launch clearance as the road racers.
    this.nextBurst=c.arena.time+2.4+this.id*.22;this.burstEnd=0;
  }
  before(race,drivers){
    if(this.time!=null)return;
    if(this.delay){if(!--this.delay)this.spawn();return;}
    const c=this.car;
    c.fragile=race.car.fragile;
    let lane=lerp(trailGrid[this.id%trailGrid.length][0],this.lane,MathUtils.smoothstep(c.s-this.start,10,62));
    // Straddling the steep bank of the ford pulls the outside truck into
    // the water. Stay on the dry shoulder until both axles are past it.
    if(this.id===3)lane+=2*MathUtils.smoothstep(c.s,945,1005)*(1-MathUtils.smoothstep(c.s,1075,1130));
    // Use the two channels between the high steps at the steepest grade.
    // An exposed hub needs the smoother centre of the climb.
    const rocks=MathUtils.smoothstep(c.s,1170,1230)*(1-MathUtils.smoothstep(c.s,1405,1465));
    if(rocks){
      const inner=c.debris.some(d=>d.n.wheel)?0:rockLanes[this.id%rockLanes.length];
      lane=lerp(lane,inner,rocks);
    }
    // Light all-terrain cruiser carries higher flat speed; heavy monster truck
    // runs slower on smooth flats yet claws steadily through mud and rocks.
    const lead=c.s-anchor(this,race).s,pace=(this.heavy ? .97 : 1.08)*companionPace(lead);
    this.controls=trailInput(c,lane,pace,race);
    // Conserve ammunition and drive energy when waiting outside the battle.
    this.controls.fire=Math.abs(lead)<difficulty(race).range&&fireOrder(this,race);
    drivers.push({car:c,input:this.controls,emit:(t,d)=>rivalEvent(race,this,t,d)});
  }
  after(race){
    if(this.time!=null||this.delay)return;
    const c=this.car;this.s=c.s;
    if(highland.passed(this.cp,c)){
      c.cp=++this.cp;c.recharge(1);
      if(this.cp===highland.TOTAL){this.time=race.time;c.rb.setEnabled(false);return;}
    }
    if(stalled(this,10)||highland.fallen(this.cp,c)){
      this.delay=Math.round(.35/STEP);c.rb.setEnabled(false);
    }
  }
  dispose(){this.car.dispose();}
}
export const rivalCount=map=>map==='trials'?bikeBays.length:map==='highland'?trailGrid.length:GRID.length;
export function fleet(race,seed,count=rivalCount(race.map)){
  const entries=Array.from({length:count});
  const rnd=generator(seed),pick=list=>list.splice(Math.floor(rnd()*list.length),1)[0];
  const types=TYPES.map((_,i)=>i),pool=[...names];
  const escort=generator(seed^0x539c);
  if(race.highland)return entries.map((_,i)=>new TrailDriver(race,i,pick(pool),escort()<.65));
  if(race.trials)return entries.map((_,i)=>new Climber(race,i,pick(pool),rnd));
  return entries.map((_,i)=>{
    const carSeed=Math.floor(rnd()*2**32);
    const type=types.length?pick(types):Math.floor(rnd()*TYPES.length);
    return new Rival(race,i,randomCar(carSeed,type),pick(pool),(rnd()-.5)*2.6);
  });
}
