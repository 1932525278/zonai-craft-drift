// V9.1 Glider flight stability, controllability & aerodynamic honesty checks.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V, Quaternion as Q, MathUtils} from '../vendor/three.module.min.js';
import {Vehicle, measure, GRAVITY, STEP} from '../src/physics.js';
import {aerodynamics, coefficients} from '../src/aero.js';
import {Arena} from '../src/arena.js';
import {PRESETS, part} from '../src/presets.js';
import {randomCar} from '../src/randomizer.js';
import {makeCar, disposeTree, Y} from '../src/parts.js';

const deg = r => r * MathUtils.RAD2DEG;
const rnd = x => +x.toFixed(2);
const pitchOf = c => deg(Math.asin(MathUtils.clamp(c.forward.y, -1, 1)));
const rollOf = c => deg(Math.atan2(c.right.y, c.up.y));
const yawOf = c => deg(Math.atan2(c.forward.x, -c.forward.z));

function bench(plan, fn) {
  const w = new R.World(new V(0, -GRAVITY, 0)), queue = new R.EventQueue(true);
  w.timestep = STEP; w.maxCcdSubsteps = 4; w.numSolverIterations = 6;
  w.createCollider(R.ColliderDesc.cuboid(2000, 1, 2000).setTranslation(0, -1, 0)); w.step();
  const arena = {world: w, time: 0, queue, types: new Map(), map: 'test',
    beforeStep(){ this.time += STEP; }, start: () => ({pos: new V(), angle: 0})};
  try { return fn(new Vehicle(plan, arena)); }
  finally { queue.free(); w.free(); }
}

function fly(plan, fn, speed = 38, yaw = 0) {
  return bench(plan, c => {
    c.rb.setTranslation(new V(0, 220, 0), true);
    c.rb.setRotation(new Q().setFromAxisAngle(Y, yaw), true);
    c.rb.setLinvel(new V(0, 0, -speed), true);
    c.air = 0.5;
    c.read();
    return fn(c);
  });
}

const jet = PRESETS[4].parts;
const m = measure(jet);
assert.ok(m.col.z - m.center.z > 0.18 && Math.abs(m.frontWeightRatio - 0.5) < 0.12);
assert.match(m.aeroAdvice, /气动稳定/);
console.log('PRESETS[4] balance:', {kg: rnd(m.mass), frontRatio: rnd(m.frontWeightRatio), staticMargin: rnd(m.col.z - m.center.z)});

// 1. Sustained W + Space boost climbs smoothly without backflipping or stalling.
fly(jet, c => {
  let maxP = -999, minUp = 1, maxStall = 0;
  for (let i = 0; i < 480; i++) {
    c.step({throttle: 1, boost: true});
    maxP = Math.max(maxP, pitchOf(c));
    minUp = Math.min(minUp, c.up.y);
    maxStall = Math.max(maxStall, c.stall);
  }
  assert.ok(maxP > 10 && maxP < 34 && minUp > 0.82 && maxStall === 0 && c.pos.y > 240,
    `boost 4s: maxP=${rnd(maxP)} minUp=${rnd(minUp)} stall=${maxStall} y=${rnd(c.pos.y)}`);
  console.log('boost 4s OK · peak pitch / end y / minUpY:', [maxP, c.pos.y, minUp].map(rnd));
});

// 2. Tap turn 0.5s then release: banks, turns cleanly, and self-levels back under 6 deg.
for (const dir of [-1, 1]) {
  fly(jet, c => {
    let peakBank = 0;
    for (let i = 0; i < 480; i++) {
      c.step({turn: i < 60 ? dir : 0});
      peakBank = Math.max(peakBank, Math.abs(rollOf(c)));
    }
    const endRoll = Math.abs(rollOf(c)), endYaw = dir * yawOf(c);
    assert.ok(peakBank > 14 && peakBank < 35 && endRoll < 6 && endYaw > 10 && c.up.y > 0.95);
    if (dir === 1) console.log('turn tap & self-level OK · peakBank / endRoll / yaw:', [peakBank, endRoll, endYaw].map(rnd));
  });
}

// 3. Continuous 2s full turn holds safe bank envelope (no inverted death spiral) and recovers.
for (const dir of [-1, 1]) {
  fly(jet, c => {
    let maxBank = 0, minUp = 1;
    for (let i = 0; i < 480; i++) {
      c.step({turn: i < 240 ? dir : 0});
      maxBank = Math.max(maxBank, Math.abs(rollOf(c)));
      minUp = Math.min(minUp, c.up.y);
    }
    assert.ok(maxBank > 28 && maxBank < 48 && minUp > 0.65 && Math.abs(rollOf(c)) < 14 && dir * yawOf(c) > 35);
    if (dir === 1) console.log('hold turn 2s OK · maxBank / endRoll / yaw:', [maxBank, Math.abs(rollOf(c)), yawOf(c)].map(rnd));
  });
}

// 4. Gentle mobile gyroscope tilt (0.25) + boost carves a smooth climbing turn.
fly(jet, c => {
  let maxBank = 0, minUp = 1;
  for (let i = 0; i < 480; i++) {
    c.step({throttle: 1, boost: true, turn: 0.25});
    maxBank = Math.max(maxBank, Math.abs(rollOf(c)));
    minUp = Math.min(minUp, c.up.y);
  }
  assert.ok(maxBank < 38 && minUp > 0.75 && yawOf(c) > 25 && c.pos.y > 240);
  console.log('mobile gyro 0.25 + boost OK · maxBank / yaw / y:', [maxBank, yawOf(c), c.pos.y].map(rnd));
});

// 5. Pitch up (1s) climbs smoothly without instant stall; pitch down dives cleanly without vertical flip.
fly(jet, c => {
  let peakP = -999;
  for (let i = 0; i < 120; i++) {
    c.step({pitch: 1});
    peakP = Math.max(peakP, pitchOf(c));
  }
  assert.ok(peakP > 11 && peakP < 32 && c.stall === 0);
  console.log('pitch up 1s OK · peak pitch / aoa:', [peakP, c.aoa].map(rnd));
});
fly(jet, c => {
  let minP = 999, minUp = 1;
  for (let i = 0; i < 360; i++) {
    c.step({throttle: 1, pitch: -1});
    minP = Math.min(minP, pitchOf(c));
    minUp = Math.min(minUp, c.up.y);
  }
  assert.ok(minP < -30 && minP > -65 && minUp > 0.45);
  console.log('pitch down 3s OK · min pitch / minUpY:', [minP, minUp].map(rnd));
});

// 6. Parkour Map 1 ramp launch with W + Space: glides smoothly over 100 m without backflipping!
{
  const a = new Arena('parkour');
  const c = new Vehicle(jet, a);
  try {
    let airStart = null, maxP = -999, minUp = 1, maxS = 0;
    for (let i = 0; i < 840; i++) {
      c.step({throttle: 1, boost: i < 420});
      if (!c.contacts && c.s > 75 && airStart === null) airStart = c.s;
      if (airStart !== null && !c.contacts) {
        maxP = Math.max(maxP, pitchOf(c));
        minUp = Math.min(minUp, c.up.y);
        maxS = Math.max(maxS, c.s);
      }
      if (airStart !== null && c.s > airStart + 40 && c.contacts) break;
    }
    assert.ok(airStart !== null && maxS - airStart > 100 && maxP < 30 && minUp > 0.85);
    console.log('Parkour ramp W+Space OK · glide m / peakPitch / minUpY:', [maxS - airStart, maxP, minUp].map(rnd));
  } finally { a.free(); }
}

// 7. Aerodynamic Honesty:
// (a) Broken/missing right wing still rolls right strongly despite stabilizer.
const oneWing = jet.filter(p => !(p.type === 'wing' && p.x > 0));
fly(oneWing, c => {
  for (let i = 0; i < 45; i++) c.step({});
  const bank = Math.abs(rollOf(c)), rate = Math.abs(c.omega.dot(c.forward));
  assert.ok(bank > 12 || rate > 0.6, `one wing bank=${bank} rate=${rate}`);
  console.log('honesty 1-wing damage roll OK · bank / rad/s:', [bank, rate].map(rnd));
}, 42);

// (b) Wings mounted far forward (CoL ahead of CoM) still pitches up unstably.
const forwardWings = jet.map(p => p.type === 'wing' ? {...p, z: -2} : p);
fly(forwardWings, c => {
  for (let i = 0; i < 60; i++) c.step({});
  assert.ok(pitchOf(c) > 12, `forward CoL pitch=${pitchOf(c)}`);
  console.log('honesty forward-CoL pitch OK · pitch:', rnd(pitchOf(c)));
}, 42);

// (c) High-AoA slow-speed stall (e.g., steep climb bleeding airspeed) still triggers
// authentic aerodynamic separation, buffet, and nose-down recovery!
const polarAttached = coefficients(16 * MathUtils.DEG2RAD);
const polarStalled = coefficients(31 * MathUtils.DEG2RAD);
assert.ok(polarAttached.cl > 1.2 && polarStalled.cl < polarAttached.cl * 0.45 && polarStalled.cd > polarAttached.cd * 3);
bench(jet, c => {
  c.rb.setTranslation(new V(0, 220, 0), true);
  c.rb.setRotation(new Q().setFromAxisAngle(new V(1, 0, 0), 38 * MathUtils.DEG2RAD), true);
  c.rb.setLinvel(new V(0, 2, -13), true);
  c.air = 0.5; c.read();
  let stalled = false, minAfter = 90;
  for (let i = 0; i < 420; i++) {
    c.step({});
    if (c.stall > 0.5) stalled = true;
    if (stalled) minAfter = Math.min(minAfter, pitchOf(c));
  }
  assert.ok(stalled && minAfter < 0 && c.up.y > 0.7, `stall=${stalled} minAfter=${minAfter} upY=${c.up.y}`);
  console.log('honesty high-AoA stall & nose-drop recovery OK · minPitch / endUpY:', [minAfter, c.up.y].map(rnd));
});

// (d) Stabilizer SAS turns off cleanly when battery is depleted; pure aero dihedral still prevents wild flip.
fly(jet, c => {
  c.energy = 0;
  for (let i = 0; i < 180; i++) {
    c.step({turn: i < 40 ? 1 : 0});
    if (i > 2) assert.ok(c.depleted);
  }
  assert.ok(c.depleted && c.up.y > 0.7, `depleted=${c.depleted} upY=${c.up.y}`);
  console.log('honesty depleted battery pure aero OK · endUpY / endRoll:', [c.up.y, rollOf(c)].map(rnd));
});

// 8. Random gliders (5 seeds) & custom tailless 2-wing car survive W + Space boost upright!
for (let seed = 1; seed <= 5; seed++) {
  const r = randomCar(seed * 7919, 3);
  fly(r.parts, c => {
    let minUp = 1;
    for (let i = 0; i < 360; i++) {
      c.step({throttle: 1, boost: i < 240});
      minUp = Math.min(minUp, c.up.y);
    }
    assert.ok(minUp > 0.85, `${r.name} minUp=${minUp}`);
  });
}
const tailless = [
  part('frame',0,0,-1), part('battery',0,0,0), part('frame',0,0,1),
  part('seat',0,1,0), part('stabilizer',0,1,1),
  part('wheel',-1,0,-1), part('wheel',1,0,-1), part('wheel',-1,0,1), part('wheel',1,0,1),
  part('thruster',-1,0,2), part('thruster',1,0,2),
  part('wing',-2,1,0), part('wing',2,1,0), part('frame',-1,1,0), part('frame',1,1,0)
];
fly(tailless, c => {
  let minUp = 1;
  for (let i = 0; i < 480; i++) {
    c.step({throttle: 1, boost: i < 240});
    minUp = Math.min(minUp, c.up.y);
  }
  assert.ok(minUp > 0.65, `tailless minUp=${minUp}`);
  console.log('custom tailless glider + 5 random gliders OK · tailless minUpY:', rnd(minUp));
});

// 9. Flap & rudder mesh animations still respond cleanly in sync().
fly(jet, c => {
  const mesh = makeCar(jet);
  try {
    for (let i = 0; i < 20; i++) c.step({turn: 1, pitch: 1});
    c.sync(mesh, STEP);
    const tail = c.nodes.find(n => n.p.type === 'fin');
    const rudder = mesh.children[tail.index].userData;
    assert.ok(rudder.rudder.rotation.y > 0 && rudder.flaps[0].rotation.x < 0);
    const flaps = c.nodes.filter(n => n.p.type === 'wing').map(n => mesh.children[n.index].userData.flaps[0].rotation.x);
    assert.ok(flaps[0] > 0 && flaps[1] < 0);
  } finally { disposeTree(mesh); }
});

console.log('V9.1 glider flight suite ALL OK');
