/* Deterministic design search across all three difficulty levels. */
const R = rngFrom(819231);
const choice = a => a[Math.floor(R() * a.length)];
const orbiterScenarios = SCENARIOS.filter(s => s.type !== 'flyby');
const candidateCount = 750, flightSeeds = [3101, 3102, 3103];
const byDifficulty = {};
for (const df of Object.values(DIFFS)) {
  const candidates = [];
  for (let n = 0; n < candidateCount; n++) {
    const sc = orbiterScenarios[n % orbiterScenarios.length], d = defaultDesign(sc);
    const parts = a => a.filter(p => (p.tier || 1) <= df.maxTier);
    const pool = parts(INSTR), payload = [];
    const payloadCount = 1 + Math.floor(R() * 3);
    while (payload.length < payloadCount) { const id = choice(pool).id; if (!payload.includes(id)) payload.push(id); }
    Object.assign(d, {
      inst: payload, structure: choice(parts(STRUCT)).id, array: choice(parts(ARRAY)).id,
      battery: choice(parts(BATT)).id, adcs: choice(parts(ADCS)).id, prop: choice(parts(PROP)).id,
      comm: choice(parts(COMM)).id, obc: choice(parts(OBC)).id, team: choice(TEAMS).id,
      orbit: choice(ORBITS[sc.body]).id, launcher: choice(LAUNCHERS).id,
      life: choice([12, 18, 24, 30, 36]), reserve: choice([0, 5, 10, 15, 20])
    });
    const m = evaluate(d, sc, df);
    if (m.cap <= 0 || m.massMargin < 0) continue;
    let total = 0;
    for (const seed of flightSeeds) {
      const sim = simulate(d, sc, df, m, seed);
      const goals = [].concat.apply([], SEAT_SETS[1].map(st => seatGoals(st, m, sc)));
      total += scoreMission(m, sim, sc, goals, 0, 1).total;
    }
    candidates.push({ sc: sc.id, body: sc.body, orbit: d.orbit, inst: payload.slice().sort().join('+'), kindSet: [...new Set(m.inst.map(i => i.kind))].sort().join('+'), prop: d.prop, mean: total / flightSeeds.length, design: d });
  }
  candidates.sort((a, b) => b.mean - a.mean);
  const top = candidates.slice(0, 50), best = top[0]?.mean || 0;
  const archetypes = new Set(candidates.filter(x => x.mean >= best * .95).map(x => x.body + '/' + x.orbit + '/' + x.inst));
  const orbitCounts = {};
  top.forEach(x => { const key = x.body + '/' + x.orbit; orbitCounts[key] = (orbitCounts[key] || 0) + 1; });
  const dominant = Math.max(0, ...Object.values(orbitCounts)) / Math.max(1, top.length);
  byDifficulty[df.id] = { candidates, best, archetypes: archetypes.size, dominant, orbitCounts };
  console.log('\n' + df.name + ' search: ' + candidates.length + ' feasible designs × ' + flightSeeds.length + ' seeds');
  console.log('top archetypes within 5% of best: ' + archetypes.size + ' · largest orbit share in top 50: ' + Math.round(dominant * 100) + '%');
  candidates.slice(0, 3).forEach((x, i) => console.log('  #' + (i + 1) + ' ' + x.sc + ' · ' + x.inst + ' · ' + x.orbit + ' · ' + x.prop + ' · mean ' + x.mean.toFixed(1)));
}

let defaultOk = true; const defaults = [];
for (const df of Object.values(DIFFS)) for (const sc of orbiterScenarios) {
  const d = defaultDesign(sc), m = evaluate(d, sc, df), goals = [].concat.apply([], SEAT_SETS[1].map(st => seatGoals(st, m, sc)));
  const average = flightSeeds.reduce((sum, seed) => sum + scoreMission(m, simulate(d, sc, df, m, seed), sc, goals, 0, 1).total, 0) / flightSeeds.length;
  defaults.push({ difficulty: df.name, mission: sc.name, mean: average });
  if (average >= 700) defaultOk = false;
}
const diversityOk = Object.values(byDifficulty).every(x => x.archetypes >= 3 && x.dominant <= .7);
console.log('\nDefault design average grade stays at B or below: ' + (defaultOk ? 'PASS' : 'FAIL'));
console.log('Design diversity and orbit spread: ' + (diversityOk ? 'PASS' : 'FAIL'));
if (!defaultOk) console.log(defaults.filter(x => x.mean >= 700).map(x => x.difficulty + '/' + x.mission + ' ' + x.mean.toFixed(1)).join('\n'));
if (!diversityOk) Object.entries(byDifficulty).filter(([, x]) => x.archetypes < 3 || x.dominant > .7).forEach(([name, x]) => console.log(name + ' diversity failure · archetypes ' + x.archetypes + ' · orbit counts ' + JSON.stringify(x.orbitCounts)));
if (!defaultOk || !diversityOk) process.exitCode = 1;
