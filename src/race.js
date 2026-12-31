import {Arena,STEP} from './arena.js';
import {Vehicle} from './physics.js';
import {gates,passed,section,COINS,at} from './track.js';
import {GATES,SEA,roadX,sampleWorldHeight} from './world.js';

export class Race{
  constructor(plan,map,fragile=true,tune='balanced'){
    this.map=map;this.park=map==='parkour';
    this.arena=new Arena(map);
    this.car=new Vehicle(plan,this.arena,0,tune);this.car.fragile=fragile;
    this.time=this.checkpoint=this.faults=this.rescue=this.score=this.distance=this.jump=this.combo=this.comboEnd=0;
    this.finished=false;this.record=false;this.collected=new Set();
    this.coins=COINS.map(s=>at(section(s),0,1.7));
  }
  free(){this.arena.free();}
  rebuild(plan){
    const {fragile,tune}=this.car;
    this.car.dispose();
    this.car=new Vehicle(plan,this.arena,this.checkpoint,tune);
    this.car.fragile=fragile;this.rescue=0;
  }
  reset(manual=false){
    if(manual&&!this.rescue)this.faults++;
    this.car.reset(this.checkpoint);this.rescue=0;
  }
  tick(input,emit=()=>{}){
    if(this.finished)return;
    this.time+=STEP;
    if(this.rescue>0){
      if(--this.rescue===0){this.reset();emit('respawn');}
      return;
    }
    const car=this.car;
    car.step(input,(t,d)=>{
      if(t==='land'){
        this.jump=Math.max(this.jump,d);
        this.score+=Math.round(d*5);
      }
      if(t==='box'){
        this.combo=this.time<this.comboEnd?this.combo+1:1;this.comboEnd=this.time+1.45;
        this.score+=50*Math.min(10,this.combo);
      }
      emit(t,d);
    });
    const p=car.pos;
    if(this.park){
      const next=gates[this.checkpoint+1];
      if(passed(next,p)){
        car.cp=++this.checkpoint;car.baseHeight=next.c.y;
        this.score+=500;
        emit('checkpoint',this.checkpoint);
        if(this.checkpoint===7){
          this.finished=true;this.score+=Math.max(0,Math.round(5000-12*this.time-125*this.faults));
          emit('finish');return;
        }
      }
      if(this.checkpoint===0&&car.lift){
        const s=Math.max(0,-p.z);
        car.baseHeight=s<=74?section(s).c.y:Math.max(71,79-(s-74)*.155);
      }
      if(this.checkpoint===4&&car.lift){
        const s=613+p.x-gates[4].c.x;
        car.baseHeight=section(Math.min(770,Math.max(613,s))).c.y;
      }
      for(const [i,coin] of this.coins.entries())if(!this.collected.has(i)&&coin.distanceToSquared(p)<5.8){
        this.collected.add(i);this.score+=200;emit('ring',coin);
      }
      if(p.y<gates[this.checkpoint].c.y-28){
        this.rescue=Math.round(.25/STEP);this.faults++;emit('fall');
      }
    }else{
      const s=-p.z;
      if(p.y<=SEA+.35){this.faults++;this.rescue=Math.round(.9/STEP);emit('water');}
      if(s>this.distance&&sampleWorldHeight(p.x,p.z).surface!=='water'){
        this.distance=s;
        for(const g of GATES)if(g>this.checkpoint&&s>=g&&s<g+5&&Math.abs(p.x-roadX(g))<13){
          car.cp=this.checkpoint=g;this.score+=300;emit('gate',g);
        }
      }
    }
  }
}
