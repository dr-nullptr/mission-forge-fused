'use strict';
/* ---------- Mission Forge: model (pure functions) ---------- */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sumBy = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
const pickPart = (arr, id) => arr.find(p => p.id === id) || arr[0];
const fmt = (x, n) => Number(x).toLocaleString('en-US', { maximumFractionDigits: n == null ? 0 : n, minimumFractionDigits: 0 });

function defaultDesign(sc) {
  const b = sc.body;
  if (sc.type === 'flyby') return { inst: ['msi'], structure: 'lite', array: 'am', battery: 'bm', adcs: 'st', prop: 'mono', comm: 'ka', obc: 'o3', orbit: 'mel', launcher: 'bor', life: 6, reserve: 10, team: 't_std' };
  const objectiveInstrument = sc.custom ? INSTR.find(i => sc.kindWeight && sc.kindWeight[i.kind] === 1) : null;
  return {
    inst: [objectiveInstrument ? objectiveInstrument.id : { earth: 'msi', moon: 'neut', mars: 'sounder' }[b]],
    structure: 'std', array: b === 'mars' ? 'al' : 'am', battery: 'bm', adcs: 'rw',
    prop: b === 'earth' ? 'mono' : 'bip', comm: b === 'mars' ? 'dsh' : 'xb', obc: 'o2',
    orbit: { earth: 'sso', moon: 'llo_p', mars: 'lmo' }[b], launcher: b === 'earth' ? 'ard' : 'bor',
    life: sc.minLife, reserve: 10, team: 't_std'
  };
}

function evaluate(d, sc, df) {
  const body = BODIES[sc.body], bk = body.key;
  const selectedOrbit = ORBITS[sc.body].find(o => o.id === d.orbit) || ORBITS[sc.body][0];
  const orbit = sc.type === 'flyby' ? Object.assign({}, selectedOrbit, { name: 'Encounter path · ' + selectedOrbit.name, dvIns: 0, dvMo: 0, flyby: true }) : selectedOrbit;
  const L = pickPart(LAUNCHERS, d.launcher);
  const inst = d.inst.map(id => INSTR.find(i => i.id === id)).filter(Boolean);
  const st = pickPart(STRUCT, d.structure), ar = pickPart(ARRAY, d.array), ba = pickPart(BATT, d.battery),
    ad = pickPart(ADCS, d.adcs), pr = pickPart(PROP, d.prop), co = pickPart(COMM, d.comm),
    ob = pickPart(OBC, d.obc), tm = pickPart(TEAMS, d.team);
  const life = d.life;

  /* mass */
  const mInst = sumBy(inst, 'mass'), mPow = ar.mass + ba.mass, mComm = co.mass + ob.mass, mAP = ad.mass + pr.mass;
  const sub = mInst + mPow + mComm + mAP, mStruct = sub * st.frac, dry = sub + mStruct;
  const dv = orbit.dvIns + orbit.dvMo * life;
  const propKg = dry * (Math.exp(dv / (pr.isp * G0)) - 1) * 1.12;
  const wet = dry + propKg;
  const cap = L.cap[orbit.dest] || 0;
  const massMargin = cap > 0 ? (cap - wet) / cap : -1;

  /* power */
  const sunFrac = 1 - orbit.eclipseH / orbit.period;
  const genW = ar.w * body.sun * sunFrac;
  const loadW = sumBy(inst, 'power') + ad.power + co.power * 0.5 + ob.power + (pr.power || 0) + 20 + 0.015 * dry;
  const powerMargin = genW > 0 ? (genW - loadW) / genW : -1;
  const powerDuty = loadW <= genW ? 1 : genW / loadW;
  const eclipseWh = loadW * orbit.eclipseH, usableWh = ba.wh * 0.5;
  const battOK = eclipseWh > 0 ? Math.min(1, usableWh / eclipseWh) : 1;
  const battHeadroom = eclipseWh > 0 ? usableWh / eclipseWh : 9;
  const duty = powerDuty * (1 - (1 - sunFrac) * (1 - battOK));

  /* data */
  const encounterBurst = sc.type === 'flyby' ? Math.max(1, sc.burstFactor || 1) : 1;
  const dataGen = sumBy(inst, 'data') * duty * encounterBurst;
  const dataNeed = dataGen / ob.comp;
  const rateMbps = co.rate[bk];
  const downlink = rateMbps * orbit.contact * 60 / 1000;
  const dataRatio = dataNeed > 0 ? Math.min(1, downlink / dataNeed) : 1;

  /* pointing and science */
  const acc = (ad.id === 'mtq' && sc.body !== 'earth') ? 6 : ad.acc;
  const quality = inst.map(i => acc <= i.need ? 1 : Math.max(0.25, i.need / acc));
  const fits = inst.map(i => (orbit.fit[i.kind] == null ? 1 : orbit.fit[i.kind]));
  const kindWeights = inst.map(i => Number.isFinite(sc.kindWeight && sc.kindWeight[i.kind]) ? clamp(sc.kindWeight[i.kind], 0, 1.5) : 1);
  const per = inst.map((i, k) => i.sci[bk] * quality[k] * fits[k] * kindWeights[k]);
  const kinds = inst.map(i => i.kind);
  const synergy = sc.synergy.a.some(k => kinds.includes(k)) && sc.synergy.b.some(k => kinds.includes(k));
  let base = sumBy(per.map(v => ({ v })), 'v');
  if (synergy) base *= 1 + sc.synergy.bonus;
  const rate = base * duty * dataRatio;
  const rawSci = sumBy(inst.map(i => ({ v: i.sci[bk] })), 'v');
  const orbitFit = rawSci > 0 ? sumBy(inst.map((i, k) => ({ v: i.sci[bk] * fits[k] })), 'v') / rawSci : 1;

  /* cost and schedule */
  const hw = sumBy(inst, 'cost') + st.cost + ar.cost + ba.cost + ad.cost + pr.cost + co.cost + ob.cost;
  const integ = 0.12 * hw;
  const opsPerMonth = tm.cost + 0.08 * inst.length;
  const operationsMonths = sc.type === 'flyby' ? Math.max(1, sc.encounterDays || 6) / 30.4 : life;
  const opsCost = opsPerMonth * operationsMonths;
  const reserveAmt = (d.reserve / 100) * (hw + integ);
  const dev = 8 + sumBy(inst, 'dev') + st.dev + ar.dev + ad.dev + pr.dev + co.dev + ob.dev + 0.5 * inst.length;
  const win = sc.window + df.windowAdj;
  const slip = dev > win ? Math.ceil((dev - win) / sc.cadence) * sc.cadence : 0;
  const slipCost = slip * 1.8;
  const budget = sc.budget * df.budgetMul;
  const cost = hw + integ + L.cost + opsCost + reserveAmt + slipCost;
  const overrun = Math.max(0, (cost - budget) / budget);
  const cut = Math.min(0.6, overrun * 2);
  const opsMonths = operationsMonths * (1 - cut);
  const ionLong = !!pr.electric && orbit.dvIns > 300;
  const ionPowerOK = ar.w * body.sun >= 800;
  const transfer = ionLong ? orbit.transfer[1] * (ionPowerOK ? 1 : 1.8) : orbit.transfer[0];

  const massBreak = [
    { k: 'Instruments', v: mInst, c: 1 }, { k: 'Power', v: mPow, c: 2 }, { k: 'Comms & compute', v: mComm, c: 3 },
    { k: 'Pointing & engine', v: mAP, c: 4 }, { k: 'Structure', v: mStruct, c: 5 }, { k: 'Propellant', v: propKg, c: 6 }
  ];
  return {
    body, orbit, launcher: L, inst, st, ar, ba, ad, pr, co, ob, tm, kinds, life,
    dry, propKg, wet, cap, massMargin, massBreak, dv,
    sunFrac, genW, loadW, powerMargin, powerDuty, eclipseWh, usableWh, battOK, battHeadroom, duty,
    dataGen, dataNeed, downlink, dataRatio, rateMbps,
    acc, quality, fits, kindWeights, per, synergy, rate, orbitFit,
    hw, integ, opsCost, opsPerMonth, reserveAmt, reservePct: d.reserve, dev, win, slip, slipCost, budget, cost, overrun, cut, opsMonths, transfer, ionLong, ionPowerOK,
    sciPotential: rate * (sc.type === 'flyby' ? opsMonths * 12 * encounterBurst / 365.25 : opsMonths / 12)
  };
}

function requirementCause(m, sc, req) {
  if (req.id === 'objective') return 'Choose at least one instrument matched to this objective. Current payload: ' + (m.inst.length ? m.inst.map(i => i.name).join(', ') : 'empty') + '.';
  if (req.id === 'life') return 'Planned operations are ' + fmt(m.opsMonths, 1) + ' months. Increase mission duration or reduce cost overruns that cut operations.';
  if (req.id === 'data') return 'The ' + m.co.name + ' can return ' + fmt(m.downlink, 2) + ' Gbit/day against ' + fmt(m.dataNeed, 2) + ' Gbit/day produced. Increase radio capacity, compression, or contact time.';
  if (req.id === 'budget' || req.id === 'bud') return 'Estimated cost is $' + fmt(m.cost, 1) + 'M against the $' + fmt(m.budget, 1) + 'M cap. Reduce hardware or operating duration, or choose the cost priority.';
  if (req.id === 'orbit') return 'Current orbit is ' + m.orbit.name + '. Select an orbit that matches the requested coverage type.';
  if (req.id === 'science') return 'Objective-weighted potential is ' + fmt(m.sciPotential, 1) + ' points. Add instruments that serve the objective, improve their fit, and keep enough power and downlink.';
  if (req.id === 'h2') return 'The payload has no hydrogen-sensitive spectrometer or radar. Add a spectrometer or SAR.';
  if (req.id === 'sense') return 'Add an imager, altimeter, or radar instrument that can observe the coast.';
  if (req.id === 'alt' || req.id === 'polar') return 'Current orbit is ' + m.orbit.name + '. Select the required low or polar orbit.';
  if (req.id === 'pwr') return 'Power margin is ' + fmt(m.powerMargin * 100, 1) + '% and eclipse battery coverage is ' + fmt(m.battOK * 100) + '%. Increase array or battery capacity.';
  if (req.id === 'window') return 'Development takes ' + fmt(m.dev, 1) + ' months and misses the window by ' + fmt(m.slip) + ' months. Simplify the design or choose faster hardware.';
  return 'Review the design checks for the constraint that caused this requirement to fail.';
}
function reqResults(m, sc) { return sc.reqs.map(r => { const pass = !!r.test(m); return { id: r.id, text: r.text, difficulty: Number.isFinite(r.difficulty) ? r.difficulty : 1, pass, cause: pass ? '' : requirementCause(m, sc, r) }; }); }

/* Live design checks: each explains why, not only what */
function designChecks(m, sc) {
  const out = [];
  const add = (id, level, title, detail) => out.push({ id, level, title, detail });
  if (!m.inst.length) add('inst', 'bad', 'No instruments', 'A spacecraft with no science instruments returns nothing. Pick at least one on the Instruments tab.');
  if (m.cap === 0) add('cap', 'bad', 'Rocket cannot reach this orbit', m.launcher.name + ' has no capacity to ' + DEST_NAME[m.orbit.dest] + '. Choose a bigger rocket or a closer orbit.');
  else if (m.massMargin < 0) add('cap', 'bad', 'Too heavy for the rocket', 'Launch mass ' + fmt(m.wet) + ' kg exceeds ' + m.launcher.name + '’s ' + fmt(m.cap) + ' kg. Fuel is part of that weight: bigger orbit changes need more of it.');
  else if (m.massMargin < 0.05) add('cap', 'warn', 'Thin mass margin', 'Only ' + fmt(m.massMargin * 100, 1) + '% spare lift. Real teams keep margin because spacecraft always grow during development.');
  else add('cap', 'ok', 'Mass fits the rocket', fmt(m.wet) + ' kg of ' + fmt(m.cap) + ' kg (' + fmt(m.massMargin * 100) + '% spare).');
  if (m.powerMargin < 0) add('pwr', 'bad', 'Not enough power', 'Panels give ' + fmt(m.genW) + ' W on average but the spacecraft wants ' + fmt(m.loadW) + ' W. Instruments will be switched off about ' + fmt((1 - m.powerDuty) * 100) + '% of the time.');
  else if (m.powerMargin < 0.1) add('pwr', 'warn', 'Power is tight', 'Only ' + fmt(m.powerMargin * 100) + '% spare. Panels lose output with age, so tight designs fade.');
  else add('pwr', 'ok', 'Power balance is healthy', fmt(m.genW) + ' W available for a ' + fmt(m.loadW) + ' W load.');
  if (m.battOK < 1) add('bat', 'bad', 'Battery too small for eclipses', 'In eclipse the spacecraft needs ' + fmt(m.eclipseWh) + ' Wh but can safely use ' + fmt(m.usableWh) + ' Wh (batteries last longer if never drained fully). Instruments go dark during part of each eclipse.');
  else if (m.battHeadroom < 1.2) add('bat', 'warn', 'Battery has little headroom', 'It covers the eclipse, but batteries fade with age.');
  else add('bat', 'ok', 'Battery covers the eclipse', 'Needs ' + fmt(m.eclipseWh) + ' Wh per eclipse, with ' + fmt(m.usableWh) + ' Wh usable.');
  if (m.dataNeed > 0) {
    if (m.dataRatio < 0.7) add('data', 'bad', 'Radio link is a bottleneck', 'Instruments make ' + fmt(m.dataNeed) + ' Gbit/day (after compression) but only ' + fmt(m.downlink) + ' Gbit/day can reach Earth. About ' + fmt((1 - m.dataRatio) * 100) + '% of your science is lost.');
    else if (m.dataRatio < 0.95) add('data', 'warn', 'Radio link is nearly full', fmt(m.downlink) + ' Gbit/day of downlink for ' + fmt(m.dataNeed) + ' Gbit/day of data.');
    else add('data', 'ok', 'Downlink keeps up', fmt(m.downlink) + ' Gbit/day of downlink for ' + fmt(m.dataNeed) + ' Gbit/day of data.');
  }
  const poor = m.inst.map((i, k) => ({ i, q: m.quality[k] })).filter(x => x.q < 1);
  if (poor.length) {
    const worst = poor.reduce((a, b) => (a.q < b.q ? a : b));
    add('pt', worst.q < 0.6 ? 'bad' : 'warn', 'Pointing is too coarse', worst.i.name + ' needs ' + worst.i.need + '° steadiness but your pointing gives ' + m.acc + '°, so it works at ' + fmt(worst.q * 100) + '% quality.' + ((m.ad.id === 'mtq' && sc.body !== 'earth') ? ' Magnetorquers need a planetary magnetic field, and ' + BODIES[sc.body].name + ' has none.' : ''));
  } else if (m.inst.length) add('pt', 'ok', 'Pointing is good enough', 'All instruments get the steadiness they need.');
  if (m.cost > m.budget) add('bud', 'bad', 'Over budget', 'Total $' + fmt(m.cost) + 'M against $' + fmt(m.budget) + 'M. Overruns shorten operations because the agency cuts funding.');
  else if (m.cost > m.budget * 0.92) add('bud', 'warn', 'Budget nearly spent', '$' + fmt(m.budget - m.cost, 1) + 'M left. Little room for surprises.');
  else add('bud', 'ok', 'Within budget', '$' + fmt(m.cost) + 'M of $' + fmt(m.budget) + 'M.');
  if (m.slip > 0) add('sch', 'bad', 'Launch window missed', 'Build takes ' + fmt(m.dev, 1) + ' months but the window is ' + m.win + '. You wait ' + m.slip + ' more months (extra $' + fmt(m.slipCost, 1) + 'M).');
  else if (m.dev > m.win - 3) add('sch', 'warn', 'Schedule is tight', 'Build takes ' + fmt(m.dev, 1) + ' of ' + m.win + ' months.');
  else add('sch', 'ok', 'Schedule is safe', 'Build takes ' + fmt(m.dev, 1) + ' of ' + m.win + ' months.');
  if (m.pr.electric && m.ionLong) add('ion', m.ionPowerOK ? 'warn' : 'bad', 'Slow electric cruise', 'The ion thruster saves fuel but the trip takes ' + fmt(m.transfer, 1) + ' months' + (m.ionPowerOK ? '.' : ', longer because the panels cannot feed it at full thrust.'));
  return out;
}

/* Specialist goals, one set per domain, used for team scoring */
const GOALS = {
  instruments: [{ id: 'sci', text: 'Projected science reaches the mission target', test: (m, sc) => m.sciPotential >= sc.target }],
  bus: [{ id: 'mass', text: 'Keep at least 8% spare lift on the rocket', test: m => m.massMargin >= 0.08 },
        { id: 'pwr', text: 'Keep 10% spare power and cover every eclipse', test: m => m.powerMargin >= 0.1 && m.battOK >= 1 }],
  orbit: [{ id: 'win', text: 'Launch inside the development window', test: m => m.slip === 0 },
          { id: 'fit', text: 'Choose an orbit where instruments work at 80% or better', test: m => m.orbitFit >= 0.8 }],
  comms: [{ id: 'dl', text: 'Downlink at least 90% of the data', test: m => m.dataRatio >= 0.9 }],
  ops: [{ id: 'bud', text: 'Stay within budget with 8% or more reserve', test: m => m.cost <= m.budget && m.reservePct >= 8 }]
};
/* Cross-role tensions: where one role's choices squeeze another role's goals (used in team mode) */
function teamConflicts(m, sc) {
  const out = [], instMass = sumBy(m.inst, 'mass'), instPow = sumBy(m.inst, 'power');
  if (m.massMargin < 0.08 && m.inst.length) out.push({ a: 'instruments', b: 'bus', text: 'The payload weighs ' + fmt(instMass) + ' kg and leaves only ' + fmt(Math.max(0, m.massMargin) * 100) + '% spare lift. Drop an instrument, or pick a bigger rocket and pay for it.' });
  if ((m.powerMargin < 0.1 || m.battOK < 1) && instPow > 0.4 * m.loadW) out.push({ a: 'instruments', b: 'bus', text: 'Instruments draw ' + fmt(instPow) + ' W of a ' + fmt(m.loadW) + ' W load, so the bus has little spare power. Trade a hungry instrument for a bigger array.' });
  if (m.dataRatio < 0.9 && m.inst.length) out.push({ a: 'instruments', b: 'comms', text: 'Instruments make more data than the radio can send (' + fmt(m.dataRatio * 100) + '% gets home). A faster radio costs power and money; fewer imagers costs science.' });
  if (m.reservePct < 8 || m.cost > m.budget) out.push({ a: 'bus', b: 'ops', text: 'Spending is at $' + fmt(m.cost) + 'M of $' + fmt(m.budget) + 'M with ' + fmt(m.reservePct) + '% reserve. Every upgrade has to be paid for by something else.' });
  if (m.orbitFit < 0.8 && m.inst.length) out.push({ a: 'orbit', b: 'instruments', text: 'The orbit suits the instruments only at ' + fmt(m.orbitFit * 100) + '%. A better orbit may cost more rocket and fuel, or shorten ground contact.' });
  if (m.slip > 0) out.push({ a: 'orbit', b: 'ops', text: 'The build misses the launch window and costs $' + fmt(m.slipCost, 1) + 'M of waiting. Simpler parts or fewer instruments would save time.' });
  return out;
}
function seatGoals(seat, m, sc) {
  const out = [];
  seat.domains.forEach(dm => GOALS[dm].forEach(g => out.push({ id: dm + ':' + g.id, domain: dm, text: g.text, pass: !!g.test(m, sc) })));
  return out;
}

/* ---------- simulation ---------- */
function rngFrom(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const EVENTS = [
  { id: 'flare', w: 3, run: c => {
    if (c.m.st.rad) return { type: 'good', title: 'Solar storm', text: 'A burst of charged particles hit. The radiation-hardened bus shrugged it off.', lost: 0 };
    if (c.pool >= 6) return { type: 'warn', title: 'Solar storm', text: 'Charged particles reset the computer. Reserve funds paid for a recovery team (-$6M) and the loss was small.', lost: 0.15 * c.rec, spend: 6 };
    const perm = c.R() < 0.15;
    return { type: 'bad', title: 'Solar storm', text: 'Charged particles knocked electronics offline for weeks' + (perm ? ' and permanently damaged a sensor (-10% science).' : '.') + ' Shielding or a cash reserve would have softened it.', lost: 0.8 * c.rec, factor: perm ? 0.9 : 1 };
  } },
  { id: 'ground', w: 3, run: c => {
    const lost = 0.35 * (1 - Math.min(1, c.m.orbit.contact / 700)) * c.rec;
    if (lost < 0.03) return { type: 'good', title: 'Ground station outage', text: 'A ground antenna failed, but you talk to Earth for hours each day, so other passes made up the gap.', lost: 0 };
    return { type: 'warn', title: 'Ground station outage', text: 'A ground antenna failed. With only ' + fmt(c.m.orbit.contact) + ' minutes of contact a day, data piled up and some was overwritten.', lost };
  } },
  { id: 'calib', w: 3, run: c => {
    const k = Math.floor(c.R() * c.inst.length), i = c.inst[k];
    if (c.m.ob.auto >= 3) return { type: 'good', title: 'Calibration drift', text: 'The ' + i.name + ' drifted out of calibration. Edge-AI processing noticed and corrected it on board.', lost: 0 };
    const loss = c.shares[k] * 0.3;
    return { type: 'warn', title: 'Calibration drift', text: 'The ' + i.name + ' drifted out of calibration and the ground team spent weeks re-tuning it. Science dips about ' + fmt(loss * 100, 1) + '% from here on.', lost: 0.2 * c.rec, factor: 1 - loss };
  } },
  { id: 'battery', w: 2, run: c => {
    if (c.m.battHeadroom >= 1.4) return { type: 'good', title: 'Battery fade', text: 'The battery lost some capacity, but your headroom absorbed it.', lost: 0 };
    return { type: 'bad', title: 'Battery fade', text: 'The battery lost 35% of its usable capacity. Instrument power is now shed sooner during eclipses.', lost: 0.25 * c.rec, batteryLoss: 0.35 };
  } },
  { id: 'debris', w: 2, run: c => {
    if (c.pool >= 3) return { type: 'warn', title: 'Debris close approach', text: 'A fragment passed within a few hundred metres. A small avoidance burn (-$3M) kept the spacecraft safe.', lost: 0.05, spend: 3 };
    if (c.R() < 0.25) return { type: 'bad', title: 'Debris strike', text: 'No reserve funds for an avoidance manoeuvre, and a fragment clipped the spacecraft. About 20% of science capability is gone.', lost: 0.3, factor: 0.8 };
    return { type: 'warn', title: 'Debris close approach', text: 'A fragment passed close. Luck, not planning, saved the mission. A reserve would have paid for a manoeuvre.', lost: 0 };
  } },
  { id: 'software', w: 2, run: c => {
    const lost = 0.9 / c.m.ob.auto * c.rec;
    return { type: lost < 0.35 ? 'good' : 'warn', title: 'Flight software anomaly', text: 'The computer crashed into safe mode. ' + (c.m.ob.auto >= 3 ? 'It diagnosed and recovered itself within days.' : c.m.ob.auto === 2 ? 'It restarted itself, but waited for ground confirmation.' : 'It stayed frozen until ground controllers fixed it.'), lost };
  } },
  { id: 'pointing', w: 2, run: c => {
    const id = c.m.ad.id, lost = id === 'mtq' ? 0.5 : id === 'rw' ? 0.2 : 0.05;
    return { type: lost < 0.1 ? 'good' : 'warn', title: 'Pointing disturbance', text: id === 'st' ? 'The star tracker held steady through a disturbance.' : id === 'rw' ? 'A reaction wheel glitched and needed a short recovery.' : 'The spacecraft tumbled slightly because magnetorquers have little authority. Recovery took weeks.', lost: lost * c.rec };
  } },
  { id: 'opp', w: 2, run: c => {
    const ok = c.inst.some(i => c.sc.oppKinds.includes(i.kind));
    if (!ok) return { type: 'warn', title: 'Opportunity missed', text: c.sc.oppText + ' Without a suitable instrument, you watched it go by.', lost: 0 };
    return { type: 'good', title: 'Target of opportunity', text: c.sc.oppText + ' The extra data adds bonus science.', lost: 0, bonus: 0.08 * c.m.rate };
  } }
];
const DEV_SURPRISES = [
  { title: 'Supplier delay', text: 'A key component arrived late and the team paid for overtime to catch up.', cost: 4, months: 0.6 },
  { title: 'Test failure and rework', text: 'A pre-launch vibration test found a loose bracket that had to be redesigned.', cost: 5, months: 0.8 },
  { title: 'Launch range conflict', text: 'Another launch took the range slot, so the team paid to hold the spacecraft in storage.', cost: 3, months: 0.4 }
];
function pickEvent(R, source) {
  const list = source || EVENTS, tot = list.reduce((s, e) => s + e.w, 0); let x = R() * tot;
  for (const e of list) { x -= e.w; if (x <= 0) return e; }
  return list[0];
}
function simulate(d, sc, df, m, seed) {
  const R = rngFrom(seed), log = [], series = [{ t: 0, sci: 0, pool: m.reserveAmt, data: 0, generated: 0, duty: 0, ev: 0, battery: 0, batteryWh: 0, batteryCapacityWh: 0, buffer: 0, bufferGbit: 0, bufferCapacityGbit: 0, propellant: 0, propellantKg: 0, panel: 1, load: 0, generation: 0, dropped: 0 }];
  const res = { launchOK: true, science: 0, lostMonths: 0, factor: 1, log, series, events: 0, spent: 0, poolLeft: m.reserveAmt, seed, dataGenerated: 0, dataReturned: 0, bufferDropped: 0 };
  if (m.slip > 0) log.push({ t: 0, type: 'bad', title: 'Launch window missed', text: 'Development took ' + fmt(m.dev, 1) + ' months, past the ' + m.win + '-month window. The next window opened ' + m.slip + ' months later, costing $' + fmt(m.slipCost, 1) + 'M of waiting.' });
  log.push({ t: 0, type: 'phase', title: 'Launch', text: m.launcher.name + ' lifts ' + fmt(m.wet) + ' kg toward ' + DEST_NAME[m.orbit.dest] + '.' });
  if (df.launchRisk && R() > m.launcher.rel) {
    res.launchOK = false;
    log.push({ t: 0, type: 'bad', title: 'Launch failure', text: m.launcher.name + ' has a ' + fmt((1 - m.launcher.rel) * 100, 1) + '% failure rate and this was that flight. Spacecraft lost. Change the seed to fly again.' });
    return res;
  }
  let t = m.transfer;
  log.push({ t: 0, type: 'phase', title: 'Cruise', text: m.transfer < 0.5 ? 'Direct injection. No long cruise.' : fmt(m.transfer, 1) + ' months coasting to ' + m.body.name + (m.pr.electric ? ', with the ion thruster pushing gently.' : '.') });
  if (sc.type === 'flyby') log.push({ t, type: 'phase', title: 'Encounter', text: 'No orbit insertion burn. The spacecraft passes through the target path and begins a short burst of observations.' });
  else log.push({ t, type: 'phase', title: 'Orbit insertion', text: 'Engine burns ' + fmt(m.orbit.dvIns) + ' m/s of velocity change to settle into ' + m.orbit.name.toLowerCase() + '.' });
  const poor = m.inst.map((i, k) => ({ i, q: m.quality[k] })).filter(x => x.q < 1);
  const commissioningTime = t + (sc.type === 'flyby' ? 0.05 : 1);
  log.push({ t: commissioningTime, type: poor.length ? 'warn' : 'phase', title: sc.type === 'flyby' ? 'Encounter checkout' : 'Commissioning', text: poor.length ? 'Instrument check-out found pointing too coarse: ' + poor.map(x => x.i.name + ' at ' + fmt(x.q * 100) + '%').join(', ') + '.' : (sc.type === 'flyby' ? 'Instruments and burst recorder are ready for the close pass.' : 'Instruments checked out and calibrated.') });
  if (m.cut > 0) log.push({ t: commissioningTime, type: 'bad', title: 'Funding cut', text: 'The project is ' + fmt(m.overrun * 100) + '% over budget, so operations are cut from ' + m.life + ' to ' + fmt(m.opsMonths, 1) + ' months.' });
  t = commissioningTime;
  const sumPer = Math.max(1e-9, sumBy(m.per.map(v => ({ v })), 'v'));
  const shares = m.per.map(v => v / sumPer), pPer = 0.16 * df.events, rec = m.tm.rec;
  let pool = m.reserveAmt, carry = 0, cum = 0, dataCum = 0, generatedCum = 0, droppedCum = 0;
  const total = m.opsMonths, totalDays = Math.max(1, Math.ceil(total * 30.4));
  const maxBuffer = Math.max(250, m.ob.bufferGb || 4000), packets = [];
  let buffer = 0, batteryCap = Math.max(1, m.ba.wh * 0.9), batteryWh = batteryCap * 0.8;
  let panelFactor = 1, scienceFactor = 1, propLeft = Math.max(0, m.propKg), orbitStable = true, downtimeDays = 0, monthNow = 0;
  const insertionUse = (m.dry + propLeft) * (1 - Math.exp(-m.orbit.dvIns / (m.pr.isp * G0))) * 0.98;
  propLeft = Math.max(0, propLeft - insertionUse);
  const instrumentPower = sumBy(m.inst, 'power'), baseLoadW = Math.max(0, m.loadW - instrumentPower);
  const synergyScale = m.synergy ? 1 + sc.synergy.bonus : 1;
  const priority = m.inst.map((i, k) => ({ index: k, efficiency: m.per[k] / Math.max(1, i.power) })).sort((a, b) => a.efficiency - b.efficiency);
  const currentPoint = day => ({
    t: t + day / 30.4, sci: cum, pool, data: dataCum, generated: generatedCum,
    duty: day ? activeDutySum / day : 1, ev: res.events,
    battery: batteryCap > 0 ? batteryWh / batteryCap : 0, batteryWh, batteryCapacityWh: batteryCap,
    buffer: maxBuffer > 0 ? buffer / maxBuffer : 0, bufferGbit: buffer, bufferCapacityGbit: maxBuffer,
    propellant: m.propKg > 0 ? propLeft / m.propKg : 0, propellantKg: propLeft, panel: panelFactor,
    load: lastLoadW, generation: lastGenerationW, dropped: droppedCum
  });
  let activeDutySum = 0, lastLoadW = baseLoadW, lastGenerationW = m.genW;
  /* Unexpected constraint before operations: a development surprise draws on the reserve. */
  if (R() < 0.3 * df.events) {
    const sur = DEV_SURPRISES[Math.floor(R() * DEV_SURPRISES.length)];
    if (pool >= sur.cost) {
      pool -= sur.cost; res.spent += sur.cost;
      log.push({ t, type: 'warn', title: sur.title, text: sur.text + ' Reserve funds absorbed the $' + sur.cost + 'M hit.', tag: 'Before operations' });
    } else {
      carry += sur.months; res.lostMonths += sur.months;
      log.push({ t, type: 'bad', title: sur.title, text: sur.text + ' With no reserve to pay for it, about ' + fmt(sur.months, 1) + ' months of early operations were lost.', tag: 'Before operations' });
    }
  }
  series[0] = currentPoint(0);
  for (let day = 1; day <= totalDays; day++) {
    const elapsedMonth = (day - 1) / 30.4, month = Math.floor(elapsedMonth) + 1;
    if (month !== monthNow) {
      monthNow = month;
      const carried = Math.min(1, carry); carry -= carried; downtimeDays += carried * 30.4;
      if (R() < pPer) {
        const source = m.inst.length ? EVENTS : EVENTS.filter(e => e.id !== 'calib');
        const ev = pickEvent(R, source), out = ev.run({ m, d, sc, R, inst: m.inst, shares, pool, rec });
        res.events++;
        if (out.spend) { pool = Math.max(0, pool - out.spend); res.spent += out.spend; }
        if (out.factor) scienceFactor *= out.factor;
        if (out.batteryLoss) { batteryCap = Math.max(1, batteryCap * (1 - out.batteryLoss)); batteryWh = Math.min(batteryWh, batteryCap); }
        if (out.bonus) cum += out.bonus;
        const lost = out.lost || 0; downtimeDays += lost * 30.4; res.lostMonths += lost;
        log.push({ t: t + month, type: out.type, title: out.title, text: out.text, tag: 'Ops month ' + month });
      }
    }

    const blackout = downtimeDays > 0;
    if (blackout) downtimeDays = Math.max(0, downtimeDays - 1);
    const elapsedYears = day / 365.25;
    panelFactor = Math.pow(0.98, elapsedYears);
    const eclipseHours = 24 * (1 - m.sunFrac), sunHours = 24 - eclipseHours;
    const solarW = m.ar.w * m.body.sun * panelFactor;
    const solarWh = solarW * sunHours;
    const availableWh = solarWh + batteryWh;
    const active = Array(m.inst.length).fill(!blackout);
    let required = (baseLoadW + (blackout ? 0 : instrumentPower)) * 24;
    for (const low of priority) {
      if (availableWh >= required || blackout) break;
      if (!active[low.index]) continue;
      active[low.index] = false; required -= m.inst[low.index].power * 24;
    }
    const activePower = active.reduce((sum, on, index) => sum + (on ? m.inst[index].power : 0), 0);
    const loadW = baseLoadW + activePower, loadWh = loadW * 24;
    const served = loadWh > 0 ? clamp(availableWh / loadWh, 0, 1) : 1;
    batteryWh = clamp(batteryWh + solarWh - loadWh, 0, batteryCap);
    const observe = blackout ? 0 : served;
    activeDutySum += observe * (m.inst.length ? active.filter(Boolean).length / m.inst.length : 1);
    lastLoadW = loadW; lastGenerationW = solarW * m.sunFrac;

    let stationBurn = 0;
    if (orbitStable && m.orbit.dvMo > 0 && propLeft > 0) {
      const dailyDv = m.orbit.dvMo / 30.4;
      stationBurn = (m.dry + propLeft) * (1 - Math.exp(-dailyDv / (m.pr.isp * G0))) * 0.98;
      if (stationBurn >= propLeft) { stationBurn = propLeft; propLeft = 0; orbitStable = false; }
      else propLeft -= stationBurn;
    } else if (!propLeft) orbitStable = false;

    if (!blackout && served > 0) {
      for (let index = 0; index < m.inst.length; index++) {
        if (!active[index]) continue;
        const instrument = m.inst[index], scale = observe * scienceFactor * (orbitStable ? 1 : 0.35);
        const burstScale = sc.type === 'flyby' ? Math.max(1, sc.burstFactor || 1) : 1;
        const bits = instrument.data / m.ob.comp * scale * burstScale;
        const science = m.per[index] * synergyScale / 365.25 * scale * burstScale;
        generatedCum += bits; res.dataGenerated += bits;
        if (bits > 0) { packets.push({ bits, science }); buffer += bits; }
      }
    }
    while (buffer > maxBuffer && packets.length) {
      let excess = buffer - maxBuffer;
      const packet = packets[0], drop = Math.min(excess, packet.bits);
      packet.science *= (packet.bits - drop) / packet.bits; packet.bits -= drop; buffer -= drop; droppedCum += drop; res.bufferDropped += drop;
      if (packet.bits <= 1e-9) packets.shift(); else break;
    }
    let downlinkLeft = m.downlink * (orbitStable ? 1 : 0.5), dailyScience = 0;
    while (downlinkLeft > 1e-9 && packets.length) {
      const packet = packets[0], take = Math.min(downlinkLeft, packet.bits), portion = take / packet.bits;
      dailyScience += packet.science * portion; packet.science *= 1 - portion; packet.bits -= take; buffer -= take; downlinkLeft -= take; dataCum += take;
      if (packet.bits <= 1e-9) packets.shift();
    }
    cum += dailyScience;
    if (!orbitStable && day === Math.max(1, Math.floor(totalDays * 0.4))) log.push({ t: t + day / 30.4, type: 'bad', title: 'Orbit maintenance fuel depleted', text: 'The spacecraft ran out of station-keeping propellant. Coverage and data return fell for the rest of the mission.' });
    if (day % 30 === 0 || day === totalDays) {
      series.push(currentPoint(day));
      if (day % 180 === 0 && day < totalDays) log.push({ t: t + day / 30.4, type: 'phase', title: 'Month ' + Math.round(day / 30.4) + ' report', text: fmt(cum, 1) + ' science points returned; battery at ' + fmt(batteryWh / batteryCap * 100) + '%, buffer ' + fmt(buffer / maxBuffer * 100) + '%.', tag: 'Ops month ' + Math.round(day / 30.4) });
    }
  }
  res.science = cum; res.poolLeft = pool; res.endT = t + totalDays / 30.4; res.dataReturned = dataCum;
  res.state = { batteryWh, batteryCapacityWh: batteryCap, bufferGbit: buffer, bufferCapacityGbit: maxBuffer, propellantKg: propLeft, panelFactor, orbitStable };
  log.push({ t: res.endT, type: 'phase', title: 'End of mission', text: 'Operations complete after ' + fmt(m.opsMonths, 1) + ' months. Returned ' + fmt(cum, 1) + ' science points and ' + fmt(dataCum, 1) + ' Gbit of data.' });
  return res;
}

/* ---------- scoring ---------- */
function gradeOf(total) {
  if (total >= 850) return { g: 'S', t: 'Landmark mission' };
  if (total >= 700) return { g: 'A', t: 'Mission success' };
  if (total >= 520) return { g: 'B', t: 'Partial success' };
  if (total >= 320) return { g: 'C', t: 'Marginal return' };
  return { g: 'D', t: 'Mission lost or failed' };
}
function scoreMission(m, sim, sc, goals, penalty, players) {
  const r = sim.science / sc.target;
  const science = 400 * Math.min(r, 1.25) / 1.25;
  const reqs = reqResults(m, sc);
  const requirements = sc.reqs.length ? 200 * reqs.filter(x => x.pass).length / sc.reqs.length : 200 * Math.min(1, m.opsMonths / 12);
  const refBudget = sc.id === 'sandbox' ? { earth: 240, moon: 290, mars: 460 }[sc.body] : m.budget;
  const eff = (sim.science / Math.max(1, m.cost)) / (sc.target / (refBudget * 0.85));
  const g1 = (x, lo, hi) => x < lo ? Math.max(0, x / lo) : x > hi ? Math.max(0.3, 1 - (x - hi)) : 1;
  const margins = (g1(m.massMargin, 0.05, 0.3) + g1(m.powerMargin, 0.05, 0.5) + Math.min(1, m.dataRatio / 0.95)) / 3;
  let efficiency = 100 * clamp(eff, 0, 1) + 100 * margins;
  const lostFrac = Math.min(1, sim.lostMonths / Math.max(1, m.opsMonths) * 4 + Math.max(0, 1 - sim.factor));
  let resilience = 100 * (1 - lostFrac);
  const passed = goals.filter(g => g.pass).length;
  let team = goals.length ? 100 * passed / goals.length : 0;
  const crewSize = Math.max(1, Math.floor(+players || 1));
  if (crewSize === 1) {
    const reqChecks = reqResults(m, sc);
    const reqQuality = reqChecks.length ? reqChecks.filter(x => x.pass).length / reqChecks.length : 1;
    const scienceQuality = clamp(m.sciPotential / Math.max(1, sc.target), 0, 1);
    const marginQuality = (clamp((m.massMargin + 0.1) / 0.4, 0, 1) + clamp((m.powerMargin + 0.1) / 0.5, 0, 1) + clamp(m.dataRatio, 0, 1)) / 3;
    team = 100 * (0.45 * reqQuality + 0.35 * scienceQuality + 0.2 * marginQuality);
  } else team = Math.max(0, team - (penalty || 0));
  let sci = science, req = requirements;
  if (!sim.launchOK) { sci = 0; req = 0; resilience = 0; efficiency *= 0.4; team *= 0.4; }
  const cats = [
    { k: 'Science return', v: sci, max: 400 }, { k: 'Requirements met', v: req, max: 200 }, { k: 'Engineering efficiency', v: efficiency, max: 200 },
    { k: 'Resilience', v: resilience, max: 100 }, { k: crewSize === 1 ? 'Decision quality' : 'Team coordination', v: team, max: 100 }
  ];
  const rawTotal = Math.round(cats.reduce((s, c) => s + c.v, 0));
  const difficulty = reqs.reduce((s, x) => s + x.difficulty, 0);
  const multiplier = sc.custom ? 1 + Math.min(0.3, difficulty * 0.0125) : 1;
  /* Upper-end compression keeps strong but different mission architectures competitive. */
  const calibrated = rawTotal > 700 ? 700 + (rawTotal - 700) * 0.3 : rawTotal;
  const total = Math.min(1000, Math.round(calibrated * multiplier));
  let grade = gradeOf(total);
  if (grade.g === 'S' && !(sim.science >= sc.target && m.cost <= m.budget * .92 && resilience >= 75 && m.massMargin >= .08 && m.powerMargin >= .1)) grade = { g: 'A', t: 'High score; one or more S-grade flight margins were missed' };
  return { cats, total, rawTotal, multiplier, riskBonus: total - rawTotal, grade, reqs, ratio: r };
}

/* Post-mission analysis: say why, and what to try */
function analyze(m, sim, sc, d, df) {
  const out = []; const add = (level, title, text) => out.push({ level, title, text });
  if (!sim.launchOK) { add('bad', 'The rocket failed', m.launcher.name + ' is rated ' + fmt(m.launcher.rel * 100, 1) + '% reliable. Bigger rockets cost more but tend to be more proven. Fly again with a new seed, or pay for a more reliable vehicle.'); return out; }
  const r = sim.science / sc.target;
  add(r >= 1 ? 'ok' : 'warn', r >= 1 ? 'Science target met' : 'Science fell short', 'You returned ' + fmt(sim.science, 1) + ' points against a target of ' + sc.target + ' (' + fmt(r * 100) + '%).' + (r < 1 ? ' The biggest levers are below.' : ''));
  if (m.dataRatio < 0.95) add(m.dataRatio < 0.7 ? 'bad' : 'warn', 'Data bottleneck', 'Instruments made ' + fmt(m.dataNeed) + ' Gbit/day but only ' + fmt(m.downlink) + ' could be sent, so ' + fmt((1 - m.dataRatio) * 100) + '% of the science never reached Earth. Try a faster radio, onboard compression, an orbit with longer ground contact, or fewer data-hungry instruments.');
  if (m.powerDuty < 0.98) add('bad', 'Power shortfall', 'Panels supplied ' + fmt(m.genW) + ' W for a ' + fmt(m.loadW) + ' W load, so instruments ran about ' + fmt(m.powerDuty * 100) + '% of the time. A bigger array, or lighter instruments, would fix it.');
  if (m.battOK < 1) add('bad', 'Eclipse brownouts', 'The battery could not cover the dark part of each orbit, costing about ' + fmt((1 - m.duty / m.powerDuty) * 100) + '% of observing time.');
  const worst = m.inst.map((i, k) => ({ i, q: m.quality[k] })).filter(x => x.q < 0.8).sort((a, b) => a.q - b.q)[0];
  if (worst) add('warn', 'Blurry pointing', worst.i.name + ' ran at ' + fmt(worst.q * 100) + '% quality. Better attitude control would unlock the rest.');
  const lowFit = m.inst.map((i, k) => ({ i, f: m.fits[k] })).filter(x => x.f < 0.6 && x.i.sci[m.body.key] > 5).sort((a, b) => a.f - b.f)[0];
  if (lowFit) add('warn', 'Wrong orbit for an instrument', lowFit.i.name + ' only works at ' + fmt(lowFit.f * 100) + '% from ' + m.orbit.name.toLowerCase() + '. Instruments care about distance, coverage and viewing angle.');
  if (m.massMargin > 0.4) {
    const cheaper = LAUNCHERS.filter(L => L.cost < m.launcher.cost && (L.cap[m.orbit.dest] || 0) >= m.wet * 1.05).sort((a, b) => a.cost - b.cost)[0];
    if (cheaper) add('warn', 'Bigger rocket than you needed', cheaper.name + ' could have carried your ' + fmt(m.wet) + ' kg and saved $' + fmt(m.launcher.cost - cheaper.cost) + 'M. That money could buy instruments or reserve.');
  }
  if (m.overrun > 0) add('bad', 'Over budget', 'You spent $' + fmt(m.cost) + 'M against $' + fmt(m.budget) + 'M, so operations were cut short and science dropped with them.');
  const fails = reqResults(m, sc).filter(x => !x.pass);
  if (fails.length) add('bad', 'Requirements not met', fails.map(f => f.text).join('; ') + '.');
  if (sim.events === 0) add('ok', 'Quiet mission', 'No anomalies. A reserve is insurance that mostly goes unused, and that is how it is supposed to work.');
  else if (sim.spent > 0) add('ok', 'Reserve earned its keep', 'Contingency funds covered $' + fmt(sim.spent) + 'M of problems that would otherwise have cost science.');
  if (sim.lostMonths > 1.5) add('warn', 'Anomalies cost time', 'About ' + fmt(sim.lostMonths, 1) + ' months of observing were lost to events. Radiation-hardened parts, autonomy and a bigger ground team shorten recoveries.');
  if (m.synergy) add('ok', 'Instrument synergy', sc.synergy.text);
  return out;
}
