import {MathUtils} from '../vendor/three.module.min.js';
import {section,stage,heading} from './trials.js';
const {clamp}=MathUtils;
// Use the same steering, throttle, weight and spring commands as a player.
// No grip assist, teleportation, or kinematic cruise on the tower.
export function climb(c,pace=1){
  const s=c.s,k=stage(s),d=s-k*150;
  const row=section(s),v=c.vel.dot(row.f),side=c.pos.clone().sub(row.c).dot(row.r);
  const yaw=Math.atan2(c.forward.dot(row.r),c.forward.dot(row.f));
  const h=clamp(v*.33,3,9);
  const curve=(heading(s+h)-heading(s))/h;
  const look=clamp(v*.55,5,12);
  const want=curve*(2.2+.012*v*v);
  const turn=clamp(want-2.65*(yaw+Math.atan(side/look))+.13*c.omega.dot(row.u),-1,1);
  let speed=18*pace;
  if(k===3||k===10||k===13)speed=22;
  if(k===2||k===6||k===8)speed=21;
  if(k===9)speed=d<88?27:16;
  for(const a of [0,6,13,22,32]){
    const bend=Math.abs((heading(s+a+5)-heading(s+a))/5);
    if(bend>.002)speed=Math.min(speed,Math.sqrt(5.6/bend+Math.max(0,a-4)*29));
  }
  const delta=speed-v;
  const pitch=k===9&&d>=35&&d<89?-.17:0;
  const spring=k===7&&[21,58].some(x=>d>x&&d<x+2)||
    k===12&&[30,66,139].some(x=>x-d>8&&x-d<10)||k===8&&[26,66].some(x=>x-d>9&&x-d<14);
  return {throttle:delta>0?1:delta< -1?-1:0,turn,pitch,spring,boost:false};
}
