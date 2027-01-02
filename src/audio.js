// Three original 16-bar miniature scores. Voicings run bass to treble,
// melody degrees index each scene's scale. Dots are breathing space.
const scores={
  workshop:{
    bpm:78,scale:[60,62,64,67,69,72,74,76,79],
    harmony:[[41,57,60,64,67],[36,55,60,62,64],[38,53,57,60,64],[45,55,59,60,64],
      [41,57,60,64,67],[40,55,59,62,67],[38,53,57,60,64],[43,55,57,60,62]],
    song:['..4.56.3','2...1...','..2.4..5','3....24.','7...65.4','.3..12..','1..2.4..','3.......',
      '5..4.3.2','..3.6...','4..5..7.','5...4...','..4.7.86','3....2.1','0..2.1..','..3.....']
  },
  race:{
    bpm:128,scale:[57,59,60,62,64,67,69,71,72,74],
    harmony:[[33,55,60,64,69],[41,53,57,60,64],[36,55,60,64,67],[43,55,59,62,69],
      [38,53,57,60,65],[41,57,60,64,69],[45,55,60,64,69],[43,55,59,62,67]],
    song:['4.6.5.24','..5.4.2.','5..4.258','7...35.4','3.64.3.2','4..2..45','6.8.7.64','5...1..3',
      '4..56.8.','9.8..654','..5.8.75','6..5.3.1','3.6.5.43','2..4..56','8.7.6.45','3....12.']
  },
  road:{
    bpm:102,scale:[55,57,59,62,64,66,67,69,71,74],
    harmony:[[43,55,59,62,69],[38,54,57,62,64],[40,55,59,62,66],[36,55,59,64,67],
      [45,55,60,64,67],[35,54,59,62,66],[36,55,59,62,64],[38,54,57,62,69]],
    song:['2..3.6.7','5....13.','4..2.3..','..6.4.3.','1..34.6.','5.3...2.','4.6.8..7','3.....1.',
      '..6.7.89','7..5.3..','2.4..68.','6...432.','1.3.4..7','5.3..2..','..46.3.2','1..3....']
  }
};
const hz=midi=>440*2**((midi-69)/12);
// A short look-ahead on the audio clock keeps rhythm independent of WebGL.
// Wavetables and a quiet stereo echo give the mallets a rounded attack.
class Music{
  constructor(c,out,noise){
    this.c=c;this.noise=noise;
    const bus=(volume,dest)=>{
      const node=c.createGain();node.gain.value=volume;node.connect(dest);return node;
    };
    this.level=bus(.62,out);this.tension=bus(0,this.level);
    const low=c.createBiquadFilter();low.type='lowpass';low.frequency.value=4200;low.connect(this.level);
    this.mix=bus(1,low);
    for(const [seconds,pan] of [[.267,-.54],[.397,.54]]){
      const delay=c.createDelay();delay.delayTime.value=seconds;
      this.mix.connect(delay);
      const sound=c.createStereoPanner?.()??c.createGain();
      if(sound.pan)sound.pan.value=pan;
      delay.connect(sound);sound.connect(bus(.14,low));
    }
    this.waves={};
    for(const [name,weights] of Object.entries({
      reed:[1,.24,.12,.04],mallet:[1,.13,.04,.19,.018,.03],pad:[1,.22,.09,.052,.024],
      bass:[1,.31,.14,.065],pluck:[1,.42,.17,.12,.056,.029]
    }))this.waves[name]=c.createPeriodicWave(new Float32Array(weights.length+1),new Float32Array([0,...weights]));
    this.next=c.currentTime+.04;this.tick=0;
  }
  scene(mode,map){
    const key=mode==='TITLE'||mode==='BUILD'?'workshop':map==='coast'||map==='highland'?'road':'race';
    const now=this.c.currentTime;
    if(key!==this.key){
      this.key=key;this.tick=0;
      this.next=Math.max(this.next,now+.07);
    }
    this.level.gain.setTargetAtTime(mode==='PAUSED'?.14:.62,now,.19);
    this.combat(false);
  }
  combat(on){
    if(this.hot===on)return;
    this.hot=on;
    this.tension.gain.setTargetAtTime(on?.95:0,this.c.currentTime,on?.12:.48);
  }
  note(voice,n,t,dur,amp,attack,bus=this.mix){
    const c=this.c,g=c.createGain(),drum=voice==='drum';
    let source;
    if(voice==='brush'){
      source=c.createBufferSource();source.buffer=this.noise;
      const f=c.createBiquadFilter();f.type='bandpass';f.frequency.value=n;f.Q.value=.65;
      source.connect(f);f.connect(g);
    }else{
      source=c.createOscillator();source.connect(g);
      if(drum){
        source.frequency.setValueAtTime(n,t);source.frequency.exponentialRampToValueAtTime(46,t+.113);
      }else{
        source.setPeriodicWave(this.waves[voice]);
        source.frequency.setValueAtTime(hz(n),t);
        if(voice==='reed'){
          source.detune.setValueAtTime(-16,t);source.detune.linearRampToValueAtTime(4,t+.092);
          source.detune.linearRampToValueAtTime(-3,t+dur);
        }
      }
    }
    const level=g.gain;
    level.setValueAtTime(0,t);level.linearRampToValueAtTime(amp,t+attack);
    if(voice==='pad'||voice==='reed')level.linearRampToValueAtTime(amp*.69,t+dur*.62);
    level.exponentialRampToValueAtTime(.0001,t+dur);
    g.connect(bus);source.start(t);source.stop(t+dur+.01);
  }
  beat(score,tick,t){
    const {harmony,song,scale,bpm}=score,race=this.key==='race',calm=this.key==='workshop';
    const bar=Math.floor(tick/8)%16,i=tick%8,d=30/bpm,chord=harmony[bar%8];
    if(!i){
      for(const [j,pitch] of chord.slice(1).entries())
        this.note('pad',pitch,t+j*.018,d*10,.035,.27);
    }
    if(!i||race&&[3,4,6].includes(i)||!calm&&i===5)
      this.note('bass',chord[0]+(i===6?12:0),t,d*(calm?8:race?2.8:4.8),calm?.109:.16,.021);
    const arpeggio=(bar%2?[2,1,3,4,2,3,1,4]:[1,2,4,3,1,3,2,4])[i];
    if(!calm||i%3!==2)this.note(calm?'mallet':'pluck',chord[arpeggio]+(i===3?12:0),
      t+(i%2&&!race?.022:0),calm?1.56:.76,i%2?.048:.074,.009);
    const lead=song[bar][i];
    if(lead!=='.'){
      const gap=song[bar].slice(i+1).search(/\d/);
      const len=d*(gap<0?8-i:1+gap);
      this.note(race?'mallet':'reed',scale[+lead]+(calm?12:0),t+.008,
        race?.57+len*.58:len*1.1,race?.132:calm?.078:.093,race?.008:.064);
    }
    if(!calm){
      if(i===0||i===4||race&&i===7&&bar%2)this.note('drum',128,t,.33,.24,.006);
      if(i===2||i===6)this.note('brush',race?1450:970,t,.21,.094,.008);
      if(i%2)this.note('brush',3400,t,.084,i===3?.039:.027,.005);
    }
    // The combat bus stays beat-aligned even while its fader is down.
    if(!(i%2)||i===7)this.note('bass',chord[0]+12,t,d*.94,.121,.007,this.tension);
    if([0,3,5].includes(i))this.note('drum',163,t,.24,.19,.005,this.tension);
    if(i%2)this.note('brush',1800,t,.106,.072,.004,this.tension);
  }
  schedule(){
    const now=this.c.currentTime,score=scores[this.key];
    if(!score||this.c.state!=='running')return;
    if(this.next<now)this.next=now+.025;
    while(this.next<now+.32){
      this.beat(score,this.tick++,this.next);this.next+=30/score.bpm;
    }
  }
}

// Synthesised locally. Continuous voices share one noise buffer and one master fader.
export class Sound{
  constructor(muted){ this.muted=muted;this.mode='TITLE'; }
  unlock(){
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC||this.ctx?.state==='running')return;
    try{
      if(!this.ctx)this.setup(new AC());
      const c=this.ctx;
      // Both calls remain in the original gesture, including Safari's
      // interrupted state after a call or returning from the home screen.
      c.resume()?.catch(()=>{});
      const silent=c.createBufferSource();
      silent.buffer=c.createBuffer(1,1,c.sampleRate);silent.connect(this.out);silent.start();
    }catch{/* Retry on the next user gesture if audio is unavailable. */}
  }
  setup(c){
    this.ctx=c;
    this.out=c.createGain();this.out.gain.value=this.muted?0 : 0.38;
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-11;limiter.knee.value=9;limiter.ratio.value=10;
    limiter.attack.value=.004;limiter.release.value=.19;
    this.out.connect(limiter);limiter.connect(c.destination);
    this.buffer=c.createBuffer(1,c.sampleRate,c.sampleRate);
    const d=this.buffer.getChannelData(0);
    for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
    this.gyro=this.voice('sine',117);this.engine=this.voice('triangle',60);this.motor=this.voice('sawtooth',32);
    this.wind=this.voice('noise',520);this.buffet=this.voice('noise',86);
    this.jet=this.voice('noise',940);this.tire=this.voice('noise',3800);
    this.splash=this.voice('noise',1700);this.sludge=this.voice('noise',210);
    this.beam=this.voice('sine',248);this.arc=this.voice('noise',1840);
    this.flame=this.voice('noise',335);this.burn=this.voice('noise',102);
    this.frost=this.voice('noise',1430);this.crystal=this.voice('sine',1148);
    this.music=new Music(c,this.out,this.buffer);
    this.music.scene(this.mode,this.map);
    this.music.schedule();
    this.timer=setInterval(()=>{if(!this.muted)this.music.schedule();},75);
  }
  scene(mode,map){
    this.mode=mode;this.map=map;
    this.music?.scene(mode,map);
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
    const beam=body?.guns.find(n=>n.stream?.kind==='beam')?.stream;
    const burning=body?.guns.some(n=>n.stream?.kind==='flame');
    const cold=body?.guns.some(n=>n.stream?.kind==='frost');
    this.music.combat(!!body?.firing);
    this.beam.pitch.setTargetAtTime(247+7*Math.sin(t*27),t,.018);
    this.beam.g.setTargetAtTime(beam?.117:0,t,.026);
    this.arc.g.setTargetAtTime(beam?.hit?.13+.05*Math.sin(t*91):0,t,.022);
    this.burn.g.setTargetAtTime(burning?.66:0,t,.05);
    this.flame.pitch.setTargetAtTime(390+91*Math.sin(t*19),t,.025);
    this.flame.g.setTargetAtTime(burning?.73:0,t,.043);
    this.frost.g.setTargetAtTime(cold?.32:0,t,.038);
    this.crystal.pitch.setTargetAtTime(1080+105*Math.sin(t*5.4),t,.045);
    this.crystal.g.setTargetAtTime(cold?.031+.012*Math.sin(t*41):0,t,.054);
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
  radar(locks,fire){
    // Track the target across changes of hit part or sensor. A new rear
    // threat can alert once even if it was already visible up ahead.
    const previous=this.contacts;
    if(!locks.length){previous?.clear();return;}
    const contacts=new Map();
    for(const k of locks)if(k.ready||k.activeFiring){
      const target=k.car??k.prop;
      contacts.set(target,k.isRear||!!contacts.get(target));
    }
    if(!fire)for(const [target,rear] of contacts){
      if(!previous?.has(target)||rear&&!previous.get(target)){this.play('radar');break;}
    }
    this.contacts=contacts;
  }
  play(event,gain=1){
    if(!this.ctx||this.muted) return;
    const now=this.ctx.currentTime;
    if(event==='stream_tick'||event==='hit_tick'){
      if((event==='stream_tick'&&now<(this.nextTick??0))||now<(this.nextTransient??0))return;
      this.nextTick=now+.11;this.nextTransient=now+.025;
    }
    if(event==='pop'||event==='shatter'||event==='jade'){
      // A clustered explosion needs a single clear accent of each kind.
      this.accents??={};
      if(now<this.accents[event])return;
      this.accents[event]=now+(event==='jade'?.12:.045);
    }
    const tone=(type,start,end,duration,volume,delay=0)=>{
      const t=this.ctx.currentTime+delay,{src,pitch,g}=this.voice(type,start);
      pitch.setValueAtTime(start,t);pitch.exponentialRampToValueAtTime(end,t+duration);
      g.setValueAtTime(0,t);g.linearRampToValueAtTime(volume*gain,t+.009);
      g.exponentialRampToValueAtTime(.0001,t+duration);src.stop(t+duration+.02);
    };
    switch(event){
      case 'stream_tick':
      case 'hit_tick':
        tone('noise',6800,2200,.045,.42);tone('triangle',2210,1030,.059,.24);
        tone('sine',3160,2580,.042,.13,.012);break;
      case 'pop':
        tone('sine',670,155,.105,.68);tone('noise',4320,870,.079,.62);
        tone('triangle',270,1040,.14,.32,.045);tone('sine',1020,460,.12,.24,.089);break;
      case 'shatter':
        tone('triangle',178,57,.24,.64);tone('noise',1190,160,.28,.92);
        for(let i=0;i<5;i++)tone('noise',4800-i*610,350,.1+i*.02,.39,.024*i);
        break;
      case 'jade':
        for(const [hz,vol,dt] of [[1210,.35,0],[2428,.13,0],[1820,.26,.064],[3655,.08,.064]])
          tone('sine',hz,hz*.995,.54,vol,dt);
        break;
      case 'driver_ko':tone('noise',920,90,.34,.54);tone('triangle',390,56,.42,.58);
        tone('sine',155,42,.31,.52,.09);break;
      case 'rival_ko':tone('noise',1800,450,.16,.33);tone('triangle',255,1090,.26,.47);break;
      case 'radar':
        if(now<(this.nextRadar??0))return;
        this.nextRadar=now+1.8;
        tone('sine',1120,1420,.15,.17);tone('sine',2240,2080,.094,.043);break;
      case 'lock':tone('sine',760,790,.13,.27);tone('sine',1140,1190,.32,.26,.092);break;
      case 'frozen':for(const [i,f] of [1480,970,1780,1230].entries())tone('sine',f,f*.87,.23,.13,.036*i);
        tone('noise',3100,510,.29,.51);break;
      case 'shield_hit':tone('sine',540,190,.19,.27);tone('noise',1790,260,.18,.21);break;
      case 'cannon':tone('sine',172,39,.56,.95);tone('noise',1350,83,.45,1.12);
        tone('triangle',85,35,.51,.55,.045);
        // Fall through for the same short low pulse and metallic return at impact.
      case 'breech':
        tone('sine',110,60,.23,1.12);tone('noise',3600,620,.09,.81,.046);
        tone('triangle',1530,360,.084,.33,.067);tone('noise',2490,1460,.063,.44,.14);break;
      case 'missile':for(const dt of [0,.086]){
        tone('noise',360,1870,.55,.53,dt);tone('triangle',104,525,.32,.195,dt);
      }break;
      case 'explosion':tone('noise',1750,90,.78,1.04);tone('sine',92,31,.74,.86);
        tone('noise',374,64,.85,.83,.072);break;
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
