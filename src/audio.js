// Synthesised locally. Continuous voices share one noise buffer and one master fader.
export class Sound{
  constructor(muted){ this.muted=muted; }
  unlock(){
    if(this.ctx){
      if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{});
      return;
    }
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC) return;
    const c=this.ctx=new AC();
    this.out=c.createGain();this.out.gain.value=this.muted?0 : 0.38;this.out.connect(c.destination);
    this.buffer=c.createBuffer(1,c.sampleRate,c.sampleRate);
    const d=this.buffer.getChannelData(0);
    for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
    this.gyro=this.voice('sine',117);this.engine=this.voice('triangle',60);this.motor=this.voice('sawtooth',32);
    this.wind=this.voice('noise',520);this.buffet=this.voice('noise',86);
    this.jet=this.voice('noise',940);this.tire=this.voice('noise',3800);
    this.splash=this.voice('noise',1700);this.sludge=this.voice('noise',210);
  }
  mute(value){
    this.muted=value;
    if(this.ctx) this.out.gain.setTargetAtTime(value?0 : 0.38,this.ctx.currentTime,.022);
  }
  voice(type,freq){
    const c=this.ctx,g=c.createGain();g.gain.value=0;g.connect(this.out);
    let src,pitch;
    if(type==='noise'){
      src=c.createBufferSource();src.buffer=this.buffer;src.loop=true;
      const filter=c.createBiquadFilter();filter.type='bandpass';pitch=filter.frequency;
      src.connect(filter);filter.connect(g);
    }else{
      src=c.createOscillator();src.type=type;pitch=src.frequency;src.connect(g);
    }
    pitch.value=freq;src.start();
    return {src,g:g.gain,pitch};
  }
  drive(body,gas=0){
    if(!this.ctx) return;
    const t=this.ctx.currentTime, rpm=body?42+body.speed*2.34+Math.abs(gas)*16:42;
    this.engine.pitch.setTargetAtTime(rpm,t,.05);this.motor.pitch.setTargetAtTime(rpm*.52,t,.075);
    this.engine.g.setTargetAtTime(body?.powered&&body.wheels ? 0.11+.12*Math.abs(gas):0,t,.055);
    this.motor.g.setTargetAtTime(body?.powered&&body.wheels ? 0.034:0,t,.05);
    this.gyro.g.setTargetAtTime(body?.powered&&body.gyros ? 0.048:0,t,.075);
    this.gyro.pitch.setTargetAtTime(body?106+body.speed*.61:106,t,.08);
    const air=body?Math.min(1,body.air*4)*Math.min(1,body.speed/53):0;
    const separation=body?.stall||0,angle=Math.min(1,Math.abs(body?.aoa||0)/21);
    this.wind.pitch.setTargetAtTime(290+1310*air+angle*310,t,.11);
    this.wind.g.setTargetAtTime(air*(.29+.14*angle),t,.1);
    this.buffet.g.setTargetAtTime(air*separation*(.83+.35*Math.sin(t*74)),t,.038);
    this.jet.g.setTargetAtTime(body?.boost ? 0.47:0,t,.063);
    this.tire.g.setTargetAtTime(body?.drifting ? 0.17:0,t,.045);
    const speed=Math.min(1,(body?.speed||0)/22),water=body?.waterIntensity||0,mud=body?.mudIntensity||0;
    this.splash.pitch.setTargetAtTime(980+1700*speed+260*Math.sin(16*t),t,.04);
    this.splash.g.setTargetAtTime(water*speed*(.47+.1*Math.cos(t*26)),t,.064);
    this.sludge.pitch.setTargetAtTime(175+speed*280+95*Math.sin(29*t),t,.028);
    this.sludge.g.setTargetAtTime(mud*(speed+.25*Math.abs(gas))*(.4+.19*Math.sin(45*t)),t,.037);
  }
  play(event){
    if(!this.ctx||this.muted) return;
    const tone=(type,start,end,duration,volume,delay=0)=>{
      const t=this.ctx.currentTime+delay,{src,pitch,g}=this.voice(type,start);
      pitch.setValueAtTime(start,t);pitch.exponentialRampToValueAtTime(end,t+duration);
      g.setValueAtTime(0,t);g.linearRampToValueAtTime(volume,t+.009);
      g.exponentialRampToValueAtTime(.0001,t+duration);src.stop(t+duration+.02);
    };
    switch(event){
      case 'item':tone('sine',540,1850,.23,.63);tone('triangle',1900,1690,.29,.25,.055);break;
      case 'bounce':tone('sine',280,47,.22,.92);tone('triangle',67,730,.48,.73,.05);break;
      case 'smash':for(let i=0;i<8;i++)tone('noise',6300-i*320,280,.21,.42,.023*i);break;
      case 'nitro':tone('sawtooth',90,850,.53,.23);tone('noise',560,4000,.64,.71);break;
      case 'repel':tone('sine',420,120,.31,.8);break;
      case 'spring':tone('triangle',85,880,.38,.83);tone('sine',170,44,.34,.83);tone('noise',720,3300,.2,.48);break;
      case 'pad':tone('noise',290,6000,.65,.67);tone('sine',165,1220,.59,.47);break;
      case 'break':tone('noise',6700,500,.33,.9);for(let i=0;i<5;i++)tone('triangle',2200-i*300,163,.16,.39,i*.032);break;
      case 'checkpoint':for(const hz of [659,831,988,1318])tone('sine',hz,hz,.8,.28);break;
      case 'finish':for(const f of [220,330,440,554,659]){tone('triangle',f*.91,f,.34,.26);tone('sawtooth',f,f*1.011,1.34,.14,.32);}break;
      case 'place':tone('triangle',410,950,.105,.59);tone('sine',790,1050,.12,.32,.05);break;
      case 'delete':tone('sine',630,120,.165,.8);break;
      case 'ring':for(const hz of [880,1108.73,1318.51]) tone('sine',hz,hz,.42,.29);break;
      case 'box':tone('noise',3400,180,.37,.89);tone('triangle',138,48,.27,.7);break;
      case 'land':tone('sine',125,32,.32,1);tone('noise',780,63,.3,.67);break;
      case 'water':tone('noise',380,5500,.87,.93);tone('noise',4700,260,1,.84,.15);break;
      default:tone('sine',510,690,.115,.29);
    }
  }
}
