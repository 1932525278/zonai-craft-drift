// V9.2 Realistic glider lift, reachable benign stall & flight controllability checks.
import assert from 'node:assert/strict';
import R from '../vendor/rapier.mjs';
import {Vector3 as V, Quaternion as Q, MathUtils} from '../vendor/three.module.min.js';
import {Vehicle, measure, GRAVITY, STEP} from '../src/physics.js';
import {coefficients} from '../src/aero.js';
import {Arena} from '../src/arena.js';
import {PRESETS, part} from '../src/presets.js';
import {Race} from '../src/race.js';
import {carProfile, pilot} from '../src/ai.js';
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

function fly(plan, fn, speed = 36, yaw = 0) {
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
assert.ok(m.col.z - m.center.z > 0.15 && Math.abs(m.frontWeightRatio - 0.5) < 0.12);
assert.match(m.aeroAdvice, /气动稳定/);
console.log('PRESETS[4] balance:', {kg: rnd(m.mass), frontRatio: rnd(m.frontWeightRatio), staticMargin: rnd(m.col.z - m.center.z)});

// 1. Realistic hands-off glide: stays upright, L/W stays realistic (< 1.05), descends under gravity.
fly(jet, c => {
  let maxLW = 0, minUp = 1;
  for (let i = 0; i < 480; i++) {
    c.step({});
    maxLW = Math.max(maxLW, c.liftRatio);
    minUp = Math.min(minUp, c.up.y);
  }
  assert.ok(maxLW > 0.55 && maxLW < 1.05 && c.pos.y < 195 && c.pos.y > 155 && minUp > 0.94,
    `hands-off: maxLW=${rnd(maxLW)} endY=${rnd(c.pos.y)} minUp=${rnd(minUp)}`);
  console.log('hands-off glide OK · max L/W / end y / minUpY:', [maxLW, c.pos.y, minUp].map(rnd));
});

// 2. Sustained W + Space boost stays grounded & realistic (L/W <= 1.25, gentle climb) without backflipping.
fly(jet, c => {
  let maxP = -999, minUp = 1, maxStall = 0, maxLW = 0;
  for (let i = 0; i < 480; i++) {
    c.step({throttle: 1, boost: true});
    maxP = Math.max(maxP, pitchOf(c));
    minUp = Math.min(minUp, c.up.y);
    maxStall = Math.max(maxStall, c.stall);
    maxLW = Math.max(maxLW, c.liftRatio);
  }
  assert.ok(maxP > 6 && maxP < 24 && minUp > 0.9 && maxStall === 0 && maxLW < 1.25 && c.pos.y > 218 && c.pos.y < 248,
    `boost 4s: maxP=${rnd(maxP)} minUp=${rnd(minUp)} maxLW=${rnd(maxLW)} y=${rnd(c.pos.y)}`);
  console.log('boost 4s OK · peak pitch / max L/W / end y:', [maxP, maxLW, c.pos.y].map(rnd));
});

// 3. Tap turn 0.5s then release: banks cleanly and self-levels back under 5 deg.
for (const dir of [-1, 1]) {
  fly(jet, c => {
    let peakBank = 0;
    for (let i = 0; i < 480; i++) {
      c.step({turn: i < 60 ? dir : 0});
      peakBank = Math.max(peakBank, Math.abs(rollOf(c)));
    }
    const endRoll = Math.abs(rollOf(c)), endYaw = dir * yawOf(c);
    assert.ok(peakBank > 16 && peakBank < 35 && endRoll < 5 && endYaw > 10 && c.up.y > 0.94);
    if (dir === 1) console.log('turn tap & self-level OK · peakBank / endRoll / yaw:', [peakBank, endRoll, endYaw].map(rnd));
  });
}

// 4. Continuous 2s full turn holds safe bank envelope (no inverted death spiral) and recovers.
for (const dir of [-1, 1]) {
  fly(jet, c => {
    let maxBank = 0, minUp = 1;
    for (let i = 0; i < 480; i++) {
      c.step({turn: i < 240 ? dir : 0});
      maxBank = Math.max(maxBank, Math.abs(rollOf(c)));
      minUp = Math.min(minUp, c.up.y);
    }
    assert.ok(maxBank > 28 && maxBank < 48 && minUp > 0.62 && Math.abs(rollOf(c)) < 12 && dir * yawOf(c) > 35);
    if (dir === 1) console.log('hold turn 2s OK · maxBank / endRoll / yaw:', [maxBank, Math.abs(rollOf(c)), yawOf(c)].map(rnd));
  });
}

// 5. Gentle mobile gyroscope tilt (0.25) + boost carves a smooth, realistic climbing turn.
fly(jet, c => {
  let maxBank = 0, minUp = 1;
  for (let i = 0; i < 480; i++) {
    c.step({throttle: 1, boost: true, turn: 0.25});
    maxBank = Math.max(maxBank, Math.abs(rollOf(c)));
    minUp = Math.min(minUp, c.up.y);
  }
  assert.ok(maxBank > 10 && maxBank < 25 && minUp > 0.85 && yawOf(c) > 15 && c.pos.y > 215);
  console.log('mobile gyro 0.25 + boost OK · maxBank / yaw / y:', [maxBank, yawOf(c), c.pos.y].map(rnd));
});

// 6. Reachable, authentic, yet benign stall: greedy full pitch-up without boost stalls cleanly
// (L/W collapses, nose drops without tumbling) and recovers within 1 s upon release!
fly(jet, c => {
  let stalled = false, minLWStall = 9, maxRoll = 0, minPitch = 90;
  for (let i = 0; i < 600; i++) {
    c.step({pitch: i < 480 ? 1 : 0});
    maxRoll = Math.max(maxRoll, Math.abs(rollOf(c)));
    if (c.stall > 0.7) {
      stalled = true;
      minLWStall = Math.min(minLWStall, c.liftRatio);
    }
    if (stalled) minPitch = Math.min(minPitch, pitchOf(c));
  }
  assert.ok(stalled && minLWStall < 0.45 && minPitch < -15 && maxRoll < 5 && c.stall === 0 && c.liftRatio > 0.9 && c.up.y > 0.7,
    `greedy stall: stalled=${stalled} minLW=${rnd(minLWStall)} minP=${rnd(minPitch)} maxR=${rnd(maxRoll)} endStall=${c.stall} endLW=${rnd(c.liftRatio)}`);
  console.log('reachable benign stall & recovery OK · stall L/W / noseDrop / end L/W:', [minLWStall, minPitch, c.liftRatio].map(rnd));
}, 34);

// 7. Pitch down dives cleanly without flipping past vertical.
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

// 8. Parkour Map 1 ramp launch: realistic glide (~82..125 m W-only vs ~60 m bare, ~120..185 m W+Space).
for (const [label, plan, boost, minDist, maxDist] of [
  ['ramp W-only winged', jet, false, 80, 125],
  ['ramp W+Space winged', jet, true, 120, 185]
]) {
  const a = new Arena('parkour');
  const c = new Vehicle(plan, a);
  try {
    let airStart = null, landS = null, maxP = -999, minUp = 1;
    for (let i = 0; i < 960; i++) {
      c.step({throttle: 1, boost: boost && i < 420});
      if (!c.contacts && c.s > 75 && airStart === null) airStart = c.s;
      if (airStart !== null && !c.contacts) {
        maxP = Math.max(maxP, pitchOf(c));
        minUp = Math.min(minUp, c.up.y);
      }
      if (airStart !== null && c.s > airStart + 25 && c.contacts) { landS = c.s; break; }
    }
    const dist = (landS ?? c.s) - airStart;
    assert.ok(airStart !== null && dist >= minDist && dist <= maxDist && maxP < 28 && minUp > 0.85,
      `${label}: dist=${rnd(dist)} maxP=${rnd(maxP)} minUp=${rnd(minUp)}`);
    console.log(label, 'OK · glide m / peakPitch / minUpY:', [dist, maxP, minUp].map(rnd));
  } finally { a.free(); }
}

// 9. Aerodynamic Honesty:
// (a) Wing polar realistically drops lift >55% and triples drag past stall.
const wingAttached = coefficients(14 * MathUtils.DEG2RAD, {}, true);
const wingStalled = coefficients(26 * MathUtils.DEG2RAD, {}, true);
assert.ok(wingAttached.cl > 0.55 && wingAttached.cl < 0.85 && wingStalled.cl < wingAttached.cl * 0.45 && wingStalled.cd > wingAttached.cd * 3);

// (b) Broken/missing right wing still rolls right strongly despite stabilizer.
const oneWing = jet.filter(p => !(p.type === 'wing' && p.x > 0));
fly(oneWing, c => {
  for (let i = 0; i < 45; i++) c.step({});
  const bank = Math.abs(rollOf(c)), rate = Math.abs(c.omega.dot(c.forward));
  assert.ok(bank > 10 || rate > 0.5, `one wing bank=${bank} rate=${rate}`);
  console.log('honesty 1-wing damage roll OK · bank / rad/s:', [bank, rate].map(rnd));
}, 42);

// (c) Wings mounted far forward (CoL ahead of CoM) still pitches up unstably.
const forwardWings = jet.map(p => p.type === 'wing' ? {...p, z: -2} : p);
fly(forwardWings, c => {
  for (let i = 0; i < 60; i++) c.step({});
  assert.ok(pitchOf(c) > 10, `forward CoL pitch=${pitchOf(c)}`);
  console.log('honesty forward-CoL pitch OK · pitch:', rnd(pitchOf(c)));
}, 42);

// (d) Stabilizer SAS turns off cleanly when battery is depleted; pure aero dihedral stays upright.
fly(jet, c => {
  c.energy = 0;
  for (let i = 0; i < 180; i++) {
    c.step({turn: i < 40 ? 1 : 0});
    if (i > 2) assert.ok(c.depleted);
  }
  assert.ok(c.depleted && c.up.y > 0.7, `depleted=${c.depleted} upY=${c.up.y}`);
  console.log('honesty depleted battery pure aero OK · endUpY / endRoll:', [c.up.y, rollOf(c)].map(rnd));
});

// 10. Random gliders (5 seeds) & custom tailless 2-wing car survive W + Space boost upright!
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
  assert.ok(minUp > 0.25, `tailless minUp=${minUp}`);
  console.log('custom tailless glider + 5 random gliders OK · tailless minUpY:', rnd(minUp));
});

// 11. Flap & rudder mesh animations still respond cleanly in sync().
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

// 12. AI Heavy vs Light vehicles exhibit unmistakable real speed & pace separation!
{
  const heavyModel = PRESETS[2].parts, lightModel = PRESETS[1].parts;
  const heavyProf = bench(heavyModel, c => carProfile(c));
  const lightProf = bench(lightModel, c => carProfile(c));
  assert.ok(lightProf.maxCruise - heavyProf.maxCruise >= 10,
    `AI pace gap too small: light=${rnd(lightProf.maxCruise)} heavy=${rnd(heavyProf.maxCruise)}`);
  assert.ok(lightProf.draftScale > heavyProf.draftScale * 1.8);
  const r = new Race(PRESETS[0].parts, 'coast', false, 'balanced', true, 42);
  try {
    const sum = Array(r.bots.length).fill(0), cnt = Array(r.bots.length).fill(0);
    const pDriver = {car: r.car, id: 2, park: false, pace: 32, lane: 0};
    for (let i = 0; i < 120 * 14; i++) {
      pDriver.s = r.car.s;
      r.tick({throttle: 1, turn: pilot(pDriver).turn});
      if (i > 240) for (const b of r.bots) { sum[b.id] += b.far ? b.speed : b.car.speed; cnt[b.id]++; }
    }
    const sorted = r.bots.map(b => ({kg: b.car.mass, kmh: (sum[b.id] / cnt[b.id]) * 3.6, dist: b.s}))
      .sort((a, b) => a.kg - b.kg);
    const lightest = sorted[0], heaviest = sorted.at(-1);
    assert.ok(heaviest.kg > lightest.kg * 1.5 && lightest.kmh > heaviest.kmh + 15 && lightest.dist > heaviest.dist + 50,
      `light=${JSON.stringify(lightest)} heavy=${JSON.stringify(heaviest)}`);
    console.log('AI heavy vs light separation OK · light/heavy kg & km/h:', [lightest.kg, lightest.kmh, heaviest.kg, heaviest.kmh].map(rnd));
  } finally { r.free(); }
}

console.log('V9.3 realistic glider + weight balance + AI speed separation ALL OK');
