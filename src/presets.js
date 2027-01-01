export const part = (type,x,y,z,rot=0,pitch=0) => ({type,x,y,z,rot,pitch});
const row=(type,xs,z,y=0)=>xs.map(x=>part(type,x,y,z));
const wheels=(type,w,d)=>[-d,d].flatMap(z=>row(type,[-w,w],z));
const keel=(...types)=>types.map((t,i)=>part(t,0,0,i-Math.floor(types.length/2)));
const seat=part('seat',0,1,0),gyro=part('stabilizer',0,1,1);
export const PRESETS = [
  {name:'全能稳健越野车',parts:[
    ...keel('fire_30','frame','battery','battery','frame'),seat,gyro,...wheels('wheel',1,2),
    part('spring',0,1,-1),part('bumper',0,0,-3),...row('thruster',[-1,1],2,1),
    part('beam',0,1,-2)
  ]},
  {name:'大回环极速火箭车',parts:[
    seat,part('battery',0,0,0),part('frame',0,0,-1),part('stabilizer',0,0,-2),part('spring',0,1,-1),
    ...wheels('small_wheel',1,2),part('frame',0,0,1),...row('frame',[-1,1],-1),
    part('fin',0,1,2),part('fire_90',-1,1,2,2),part('frost',1,1,2,2),
    part('thruster',0,0,2),...row('thruster',[-1,1],1)
  ]},
  {name:'怪兽卡车碾压王',parts:[
    ...keel('frame','frame','frame'),seat,gyro,...row('battery',[-1,1],0),
    ...wheels('monster_wheel',2,2),...row('thruster',[-1,1,0],2),part('bumper',0,0,-3),
    part('fire_90',0,0,-2),part('flame',-1,0,-2),part('cannon',1,0,-2),part('spring',0,1,-1)
  ]},
  {name:'左纳乌飞天逃课艇',parts:[
    seat,part('battery',0,0,0),part('small_wheel',0,0,1),...row('small_wheel',[-1,1],-1),
    part('fire_90',0,0,-1,0,3),part('missile',0,0,-2,0,3),...row('thruster',[-1,1],1),
    gyro,...[-1,1].flatMap(z=>row('balloon',[-1,1],z,1))
  ]},
  {name:'左纳乌滑翔战机车',parts:[
    part('fire_30',0,1,-2),part('battery',0,0,0),part('frame',0,0,1),...row('frame',[-1,1],0),seat,gyro,...wheels('small_wheel',1,1),
    part('beam',0,0,-1),part('spring',0,1,-1),...row('thruster',[-1,1],2),
    ...row('frame',[-1,1],0,1),...row('wing',[-2,2],0,1),part('fin',0,1,2)
  ]},
  {name:'疾风特技攀登摩托',parts:[
    ...keel('fire_30','battery','spring'),seat,gyro,part('moto_wheel',0,0,-2),part('moto_wheel',0,0,2),
    part('beam',0,1,-2),part('thruster',0,1,2)
  ]},
  {name:'左纳乌武装战车',parts:[
    ...keel('bumper','frame','battery','frame','thruster'),seat,gyro,...wheels('wheel',2,2),
    ...row('battery',[-1,1],0),...row('frame',[-1,1],-2),...row('thruster',[-1,1],2),
    part('fire_90',0,1,-2),part('beam',-1,1,-2),part('cannon',1,1,-2),
    part('fire_180',0,1,2,2),part('missile',0,1,3,2)
  ]}
];
export const copyPlan=plan=>plan.map(p=>({...p}));
