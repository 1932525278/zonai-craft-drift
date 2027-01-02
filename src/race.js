import {Arena,STEP} from './arena.js';
import {fleet,COAST_FINISH,AI_DIFFICULTIES} from './ai.js';
import {PRESETS} from './presets.js';
import * as highland from './highland.js';
import * as trials from './trials.js';
import {modelNames,generator} from './randomizer.js';
import {Vehicle,simulate} from './physics.js';
import {gates,passed,section,AIR_RING,COINS,coinHeight,at,TOTAL,LENGTH,CHECKS} from './track.js';
import {GATES,SEA,roadX,sampleWorldHeight} from './world.js';

const modelName=plan=>modelNames.get(plan)??PRESETS.find(p=>JSON.stringify(p.parts)===JSON.stringify(plan))?.name??'自制怪车';
export class Race{
  constructor(plan,map,fragile=true,tune='balanced',opponents=map!=='trials'&&map!=='highland',seed=Math.floor(Math.random()*2**32),start=0,difficulty='normal'){
    this.difficulty=Object.hasOwn(AI_DIFFICULTIES,difficulty)?difficulty:'normal';
    this.map=map;this.park=map==='parkour';
    this.highland=map==='highland';this.trials=map==='trials';this.arena=new Arena(map);this.arena.random=generator(seed^7345);
    this.total=this.highland?highland.TOTAL:this.trials?trials.TOTAL:TOTAL;
    this.car=new Vehicle(plan,this.arena,start,tune);this.car.fragile=fragile;
    this.time=this.checkpoint=this.faults=this.rescue=this.score=this.distance=this.jump=this.combo=this.comboEnd=0;
    this.checkpoint=start;this.practice=start>0;this.seed=seed;this.coastGates=GATES;
    this.length=this.highland?highland.LENGTH:this.park?LENGTH:this.trials?trials.LENGTH:COAST_FINISH;
    this.player={name:'我',model:modelName(plan),id:-1,s:this.car.s};
    this.bots=[];this.setAI(opponents);
    this.finished=false;this.record=false;this.collected=new Set();
    this.coins=this.highland?[]:COINS.map(s=>at(section(s),0,coinHeight(s)));
  }
  setAI(enabled){
    if(this.bots.length&&!enabled){
      for(const bot of this.bots)bot.dispose();
      this.bots=[];
    }else if(!this.bots.length&&enabled)this.bots=fleet(this,this.seed);
    this.standings=[this.player,...this.bots];this.rank();
    this.quietUntil=this.time+3.5;
  }
  rank(){
    this.player.s=Math.max(0,this.car.s);
    this.standings.sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||b.s-a.s||a.id-b.id);
    this.standings.forEach((driver,i)=>driver.rank=i+1);
  }
  duel(emit){
    if(this.finished||this.player.time!=null)return;
    let change,closing;
    for(const b of this.bots){
      const gap=b.s-this.car.s,previous=b.lastGap;
      b.lastGap=gap;
      // Ignore resets, LOD handoffs, near-ties and the starting grid.
      if(this.rescue||b.delay||b.far||b.time!=null||previous==null||Math.abs(gap-previous)>4){
        b.ahead=gap>0;continue;
      }
      if(Math.abs(gap)>1.2&&b.ahead!==(gap>0)){
        b.ahead=gap>0;
        if(Math.abs(gap)<5&&this.car.speed>3&&b.car.speed>3)
          change={kind:b.ahead?'passed':'pass',name:b.name,rank:this.player.rank};
      }
      if(this.player.rank===1&&previous< -25&&gap>=-25&&b.car.speed>this.car.speed+1)
        closing={kind:'closing',name:b.name};
    }
    if(this.time>=this.quietUntil&&(change||closing)){
      emit('duel',change||closing);this.quietUntil=this.time+3.5;
    }
  }
  free(){this.arena.free();}
  rebuild(plan){
    const {fragile,tune}=this.car;
    this.car.dispose();
    this.car=new Vehicle(plan,this.arena,this.checkpoint,tune);
    this.quietUntil=this.time+3.5;
    this.car.fragile=fragile;this.rescue=0;this.player.model=modelName(plan);this.rank();
  }
  reset(manual=false){
    if(manual&&!this.rescue)this.faults++;
    this.quietUntil=this.time+3.5;
    this.car.reset(this.checkpoint);this.rescue=0;this.rank();
  }
  tick(input,emit=()=>{}){
    if(this.finished)return;
    this.time+=STEP;
    const car=this.car,drivers=[];
    for(const bot of this.bots)bot.before(this,drivers);
    if(!this.rescue)drivers.push({car,input,emit:(t,d)=>{
      if(t==='item'&&d==='coins')this.score+=500;
      if(t==='hit'&&d.broken&&d.target!=='car')this.score+=d.score;
      if(t==='destroy')this.score+=100;
      if(t==='land'){
        this.jump=Math.max(this.jump,d);
        this.score+=Math.round(d*5);
      }
      if(t==='box'){
        this.combo=this.time<this.comboEnd?this.combo+1:1;this.comboEnd=this.time+1.45;
        this.score+=50*Math.min(10,this.combo);
      }
      emit(t,d);
    }});
    simulate(this.arena,drivers);
    for(const bot of this.bots){
      if(!bot.delay&&bot.car.driverDead){
        bot.car.rb.setEnabled(false);bot.delay=Math.round(.8/STEP);
        if(bot.car.driverKiller===car){
          this.score+=250;
          emit('rival_ko',{name:bot.name,pos:bot.pos.clone()});
        }
      }else bot.after(this);
    }
    if(this.rescue){
      if(!--this.rescue){this.reset();emit('respawn');}
    }else if(car.driverDead){
      car.rb.setEnabled(false);this.faults++;
      this.rescue=Math.round(.45/STEP);
    }else this.updatePlayer(emit);
    this.rank();this.duel(emit);
  }
  updatePlayer(emit){
    const {car}=this,p=car.pos;
    if(this.park||this.trials||this.highland){
      const climb=this.highland?highland:this.trials?trials:null;
      if(climb?climb.passed(this.checkpoint,car):passed(gates[this.checkpoint+1],p)){
        car.cp=++this.checkpoint;
        car.baseHeight=this.highland?highland.altitude(car.s):(this.trials?trials.gates:gates)[this.checkpoint].c.y;
        car.recharge(1);
        this.score+=500;
        emit('checkpoint',this.checkpoint);
        if(this.checkpoint===this.total){
          this.player.time=this.time;
          this.finished=true;this.score+=Math.max(0,Math.round(18000-28*this.time-125*this.faults));
          emit('finish');return;
        }
      }
      if(climb){
        if(car.lift)car.baseHeight=climb.section(car.s).c.y;
        if(climb.fallen(this.checkpoint,car)){
          car.rb.setEnabled(false);this.faults++;this.rescue=Math.round(.25/STEP);emit('fall');
        }
        return;
      }
      const road=section(car.s);
      if(car.lift)car.baseHeight=road.c.y;
      if(car.s>=COINS[0]-4)for(const [i,coin] of this.coins.entries())if(!this.collected.has(i)&&coin.distanceToSquared(p)<(COINS[i]===AIR_RING?3.1**2:5.8)){
        this.collected.add(i);this.score+=200;car.recharge(.25);emit('ring',coin);
      }
      if(p.y<road.c.y-28||car.s>CHECKS[this.checkpoint+1]+14){
        car.rb.setEnabled(false);
        this.rescue=Math.round(.25/STEP);this.faults++;emit('fall');
      }
    }else{
      const s=-p.z;
      if(s>=COAST_FINISH&&this.player.time==null)this.player.time=this.time;
      if(p.y<=SEA+.35){car.rb.setEnabled(false);this.faults++;this.rescue=Math.round(.9/STEP);emit('water');}
      if(s>this.distance&&sampleWorldHeight(p.x,p.z).surface!=='water'){
        this.distance=s;
        for(const g of GATES)if(g>this.checkpoint&&s>=g&&s<g+5&&Math.abs(p.x-roadX(g))<13){
          car.cp=this.checkpoint=g;car.recharge(1);this.score+=300;emit('gate',g);
        }
      }
    }
  }
}
