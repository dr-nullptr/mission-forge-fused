const df = DIFFS.standard;
function run(label, sc, patch, seeds){
  const d = Object.assign(defaultDesign(sc), patch||{});
  const m = evaluate(d, sc, df);
  const checks = designChecks(m, sc).filter(c=>c.level!=='ok').map(c=>c.id+':'+c.level).join(' ');
  const reqs = reqResults(m, sc).map(r=>r.pass?'Y':'n').join('');
  let scores=[];
  for(const s of seeds||[1,2,3,4,5,6]){ const sim=simulate(d,sc,df,m,s); const goals=[].concat(...SEAT_SETS[1].map(st=>seatGoals(st,m,sc))); const sco=scoreMission(m,sim,sc,goals,0); scores.push(sco.total+(sim.launchOK?'':'x')); }
  console.log(label.padEnd(26), 'wet',Math.round(m.wet),'cap',m.cap,'mm',m.massMargin.toFixed(2),'pm',m.powerMargin.toFixed(2),'dr',m.dataRatio.toFixed(2),'cost',Math.round(m.cost),'/',m.budget,'dev',m.dev,'rate',m.rate.toFixed(0),'proj',m.sciPotential.toFixed(0),'/',sc.target,'reqs',reqs,'| bad:',checks,'| scores',scores.join(','));
}
const [coast,ice,mars]=SCENARIOS;
run('coast default', coast);
run('coast msi+alt', coast,{inst:['msi','radalt']});
run('coast msi+alt ka', coast,{inst:['msi','radalt'],comm:'ka'});
run('coast big', coast,{inst:['sar','hrc'],comm:'ka',obc:'o3',array:'al',battery:'bl',adcs:'st',launcher:'bor',structure:'lite'});
run('coast lean kestrel', coast,{inst:['msi'],array:'as',battery:'bs',comm:'sb',obc:'o1',adcs:'mtq',launcher:'kes',life:18});
run('coast msi+tir+alt', coast,{inst:['msi','radalt','tir','mag'],comm:'xb',obc:'o2'});
run('ice default', ice);
run('ice 2 spectro', ice,{inst:['neut','gamma'],launcher:'ard',structure:'std'});
run('ice neut+lidar+gamma', ice,{inst:['neut','lidar','gamma'],launcher:'ard'});
run('ice neut+lidar+gamma bor', ice,{inst:['neut','lidar','gamma','msi'],launcher:'bor'});
run('ice mtq (bad)', ice,{inst:['neut','lidar'],adcs:'mtq'});
run('ice sar', ice,{inst:['sar','neut'],launcher:'bor',array:'al',comm:'ka'});
run('mars default', mars);
run('mars sounder+msi+tir', mars,{inst:['sounder','msi','tir']});
run('mars areo', mars,{inst:['sounder','msi'],orbit:'areo',obc:'o3'});
run('mars sounder lmo o3', mars,{inst:['sounder','msi','tir'],obc:'o3'});
run('mars ion', mars,{inst:['sounder','msi'],prop:'ion'});
run('mars med', mars,{inst:['sounder'],launcher:'ard',array:'am'});
console.log('--- mars variants');
run('mars areo+tir dish o3', mars,{inst:['sounder','msi','tir'],orbit:'areo',obc:'o3',comm:'dsh'});
run('mars areo+hrc', mars,{inst:['sounder','hrc'],orbit:'areo',obc:'o3',comm:'dsh',adcs:'st',array:'ax'});
run('mars mel', mars,{inst:['sounder','msi'],orbit:'mel',obc:'o3'});
run('mars ion areo', mars,{inst:['sounder','msi'],prop:'ion',orbit:'areo',obc:'o3',array:'ax'});
run('mars areo std tm', mars,{inst:['sounder','msi'],orbit:'areo',obc:'o3',team:'t_full',reserve:15});

/* --- feature checks: dashboard series, development surprises, team conflicts --- */
(function () {
  const sc = SCENARIOS[0], d = defaultDesign(sc), m = evaluate(d, sc, DIFFS.standard);
  let surprises = 0, ok = true;
  for (let s = 1; s <= 200; s++) {
    const sim = simulate(d, sc, DIFFS.standard, m, s);
    if (!sim.launchOK) continue;
    const p = sim.series[sim.series.length - 1];
    if (p.pool == null || p.data == null || p.duty == null) ok = false;
    if (sim.log.some(e => e.tag === 'Before operations')) surprises++;
  }
  const heavy = evaluate(Object.assign({}, d, { inst: ['sar', 'hrc', 'radalt'], launcher: 'kes' }), sc, DIFFS.standard);
  const conflicts = teamConflicts(heavy, sc);
  console.log('\n--- feature checks');
  console.log('dashboard series fields present:', ok ? 'PASS' : 'FAIL');
  console.log('development surprises in 200 flights:', surprises, surprises > 20 && surprises < 120 ? 'PASS' : 'CHECK');
  console.log('team conflicts on an overloaded design:', conflicts.length, conflicts.length > 0 ? 'PASS' : 'FAIL');
})();

/* --- mission definition and requirement regression checks --- */
(function () {
  const defaultsFailing = SCENARIOS.map(sc => {
    const m = evaluate(defaultDesign(sc), sc, DIFFS.standard);
    return { name: sc.name, failed: reqResults(m, sc).filter(r => !r.pass).length };
  });
  const enoughDefaultPressure = defaultsFailing.every(x => x.failed >= 2);
  const customCases = [];
  BODIES && Object.keys(BODIES).forEach(body => OBJECTIVES.forEach(objective => {
    const sc = buildScenario(body, objective.id, defaultMissionOptions(body, objective.id));
    const m = evaluate(defaultDesign(sc), sc, DIFFS.standard);
    customCases.push({ label: body + '/' + objective.id, valid: !!(sc.custom && sc.kindWeight && sc.reqs.length >= 5 && Number.isFinite(m.sciPotential) && sc.budget > 0 && sc.target > 0), values: [sc.custom, !!sc.kindWeight, sc.reqs.length, m.sciPotential, sc.budget, sc.target] });
  }));
  const ice = buildScenario('moon', 'ice', defaultMissionOptions('moon', 'ice'));
  const weighted = evaluate(Object.assign(defaultDesign(ice), { inst: ['neut', 'msi'] }), ice, DIFFS.standard);
  const fullWeight = evaluate(Object.assign(defaultDesign(ice), { inst: ['neut', 'msi'] }), Object.assign({}, ice, { kindWeight: { imaging: 1, radar: 1, ranging: 1, spectro: 1, sounder: 1, mag: 1 } }), DIFFS.standard);
  const objectiveWeightsChangeScience = weighted.sciPotential < fullWeight.sciPotential;
  const riskReward = scoreMission(weighted, simulate(Object.assign(defaultDesign(ice), { inst: ['neut', 'msi'] }), ice, DIFFS.standard, weighted, 13), ice, [], 0);
  console.log('\n--- mission definition checks');
  console.log('preset defaults fail at least two requirements:', enoughDefaultPressure ? 'PASS' : 'FAIL', defaultsFailing.map(x => x.name + ' ' + x.failed).join(', '));
  console.log('custom body/objective scenarios evaluate:', customCases.every(x => x.valid) ? 'PASS' : 'FAIL', customCases.length + ' combinations', customCases.filter(x => !x.valid).slice(0, 3).map(x => x.label + ' ' + JSON.stringify(x.values)).join(', '));
  console.log('unrelated instruments have reduced objective science:', objectiveWeightsChangeScience ? 'PASS' : 'FAIL');
  console.log('custom mission risk multiplier rewards requirements:', riskReward.multiplier > 1 ? 'PASS' : 'FAIL', '×' + riskReward.multiplier.toFixed(2));
  if (!enoughDefaultPressure || !customCases.every(x => x.valid) || !objectiveWeightsChangeScience || riskReward.multiplier <= 1) throw new Error('Mission definition regression check failed.');
})();

/* --- flyby and time-stepped resource regressions --- */
(function () {
  const flyby = SCENARIOS.find(sc => sc.type === 'flyby');
  const fd = defaultDesign(flyby), fm = evaluate(fd, flyby, DIFFS.beginner);
  const fs = simulate(fd, flyby, DIFFS.beginner, fm, 21);
  const noOrbitInsertion = fm.orbit.dvIns === 0 && fm.orbit.dvMo === 0 && !fs.log.some(e => e.title === 'Orbit insertion');
  const shortEncounter = fm.opsMonths > 0 && fm.opsMonths * 30.4 <= (flyby.encounterDays || 6) + 0.1 && fs.log.some(e => e.title === 'Encounter');
  let overflow = null;
  for (const instrument of INSTR.slice().sort((a, b) => b.data - a.data)) {
    const d = Object.assign({}, fd, { inst: [instrument.id], array: 'ax', obc: 'o1' });
    const m = evaluate(d, flyby, DIFFS.standard), sim = simulate(d, flyby, DIFFS.standard, m, 21);
    if (sim.bufferDropped > 0) { overflow = { m, sim }; break; }
  }
  const longScenario = SCENARIOS[0], longDesign = defaultDesign(longScenario), longMetrics = evaluate(longDesign, longScenario, DIFFS.beginner);
  const longFlight = simulate(longDesign, longScenario, DIFFS.beginner, longMetrics, 19);
  const telemetry = longFlight.series.length > 2 && longFlight.series.every(p => [p.batteryWh, p.batteryCapacityWh, p.bufferGbit, p.bufferCapacityGbit, p.propellantKg, p.panel, p.load, p.generation].every(Number.isFinite)) && longFlight.series.at(-1).panel < longFlight.series[0].panel;
  const mars = SCENARIOS.find(sc => sc.body === 'mars'), ion = evaluate(Object.assign(defaultDesign(mars), { prop: 'ion' }), mars, DIFFS.standard);
  const ionLoad = ion.loadW >= sumBy(ion.inst, 'power') + ion.ad.power + ion.co.power * 0.5 + ion.ob.power + ion.pr.power + 20 + 0.015 * ion.dry;
  const soloScore = scoreMission(longMetrics, longFlight, longScenario, [], 0, 1);
  const soloUsesDecisionQuality = soloScore.cats.at(-1).k === 'Decision quality' && soloScore.cats.at(-1).v < 100;
  console.log('\n--- flyby and time-step checks');
  console.log('flyby skips insertion and observes only during its short encounter:', noOrbitInsertion && shortEncounter ? 'PASS' : 'FAIL');
  console.log('high-volume flyby data exercises buffer overflow:', overflow ? 'PASS' : 'FAIL');
  console.log('flight telemetry tracks charge, buffer, propellant, load, and aging:', telemetry ? 'PASS' : 'FAIL');
  console.log('ion thruster power is included in spacecraft load:', ionLoad ? 'PASS' : 'FAIL');
  console.log('solo scoring uses decision quality:', soloUsesDecisionQuality ? 'PASS' : 'FAIL');
  if (!noOrbitInsertion || !shortEncounter || !overflow || !telemetry || !ionLoad || !soloUsesDecisionQuality) throw new Error('Flyby or time-stepped resource regression check failed.');
})();
