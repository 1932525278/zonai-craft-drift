export const part = (type,x,y,z,rot=0,pitch=0) => ({type,x,y,z,rot,pitch});
const row=(type,xs,z,y=0)=>xs.map(x=>part(type,x,y,z));
const wheels=(type,w,d)=>[-d,d].flatMap(z=>row(type,[-w,w],z));
const seat=part('seat',0,1,0),gyro=part('stabilizer',0,1,1);
const spine=[-1,0,1].map(z=>part('frame',0,0,z));
const poweredSpine=[spine[0],part('battery',0,0,0),spine[2]];
export const PRESETS = [
  {name:'全能稳健越野车',parts:[
    ...poweredSpine,part('frame',0,0,-2),part('frame',0,0,2),seat,gyro,...wheels('wheel',1,2),
    part('spring',0,1,-2),part('bumper',0,0,-3),...row('thruster',[-1,1],2,1)
  ]},
  {name:'大回环极速火箭车',parts:[
    ...poweredSpine,...[-1,1].flatMap(z=>row('frame',[-1,1],z)),seat,part('stabilizer',0,0,-2),
    ...row('frame',[-1,1],0),...wheels('small_wheel',1,2),part('thruster',-1,0,3),part('thruster',0,0,2),
    part('thruster',1,0,3),part('spring',0,1,-1),part('fin',0,1,2)
  ]},
  {name:'怪兽卡车碾压王',parts:[
    ...spine,seat,gyro,...row('battery',[-1,1],0),part('spring',0,1,-1),
    ...[-2,2].flatMap(z=>row('frame',[-1,0,1],z)),...wheels('monster_wheel',2,2),
    ...row('bumper',[-1,0,1],-3),...row('thruster',[-1,1],3)
  ]},
  {name:'左纳乌飞天逃课艇',parts:[
    ...poweredSpine,seat,gyro,part('small_wheel',0,0,2),...row('small_wheel',[-1,1],-1),
    ...row('thruster',[-1,1],1),...[-1,1].flatMap(z=>row('balloon',[-1,1],z,1))
  ]},
  {name:'左纳乌滑翔战机车',parts:[
    ...poweredSpine,...row('frame',[-1,1],0),seat,gyro,...wheels('small_wheel',1,1),
    part('bumper',0,0,-2),part('spring',0,1,-1),...row('thruster',[-1,1],2),
    ...row('frame',[-1,1],0,1),...row('wing',[-2,2],0,1),part('fin',0,1,2)
  ]},
  {name:'疾风特技攀登摩托',parts:[
    ...spine,seat,gyro,part('moto_wheel',0,0,-2),part('moto_wheel',0,0,2),
    part('spring',0,1,-1),part('bumper',0,1,-2),part('thruster',0,0,3),part('thruster',0,1,3)
  ]},
  {name:'左纳乌武装战车',parts:[
    ...spine,part('frame',0,0,-2),part('frame',0,0,2),seat,gyro,...wheels('wheel',1,2),
    ...row('battery',[-1,1],0),...row('thruster',[-1,1],2,1),part('bumper',0,0,-3),
    part('fire_90',0,1,-1),part('beam',-1,1,-1),part('cannon',1,1,-1)
  ]}
];
export const copyPlan=plan=>plan.map(p=>({...p}));
