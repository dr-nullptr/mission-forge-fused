'use strict';
/* ---------- Mission Forge: launch, flight, report ---------- */
function openLaunch() {
  recompute(); S.screen = 'launch';
  const m = S.m, checks = designChecks(m, S.sc), blocked = m.cap === 0 || m.massMargin < 0;
  const bad = checks.filter(c => c.level === 'bad').length, warn = checks.filter(c => c.level === 'warn').length;
  app().innerHTML =
    '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row">' + TUTORIAL_BUTTON + roomControls() + '</div></div>' +
    '<div class="card" style="max-width:820px;margin:0 auto"><h2>Launch checks</h2><p class="mute" style="margin-top:6px">' + m.launcher.name + ' to ' + DEST_NAME[m.orbit.dest] + ' · ' + fmt(m.wet) + ' kg of ' + fmt(m.cap) + ' kg capacity · ' + (S.df.launchRisk ? fmt(m.launcher.rel * 100, 1) + '% launch reliability' : 'launch failures are off on ' + S.df.name) + '</p>' +
    '<ul class="checks" style="margin-top:14px">' + checks.map(c => '<li>' + pillFor(c.level) + '<span><b>' + c.title + '</b><span class="mute">' + c.detail + '</span></span></li>').join('') + '</ul>' +
    '<p style="margin-top:14px" class="small">' + (blocked ? '<b style="color:var(--bad)">Launch blocked.</b> The rocket cannot lift this spacecraft, so go back and fix the mass.' : bad ? 'You can still fly with ' + bad + ' problem' + (bad > 1 ? 's' : '') + ', and the report will explain what each one cost you. Real teams would not.' : warn ? warn + ' item' + (warn > 1 ? 's' : '') + ' on watch. A good chance to improve margin before you commit.' : 'All checks pass. Good engineering.') + '</p>' +
    '<div class="row" style="margin-top:14px"><button class="btn" id="back">Back to design</button><button class="btn primary" id="fly"' + (blocked ? ' disabled' : '') + '>Launch</button></div></div>';
  $('#back').onclick = () => { S.screen = 'work'; renderWork(); };
  attachRoomControls();
  $('#fly').onclick = () => { if (S.room) { sendRoomAction({ type: 'launch' }); return; } const sd = S.challengeSeed || (1 + Math.floor(Math.random() * 99999)); S.challengeSeed = 0; fly(sd); };
  MFUI.focusHeading();
}

function chartSvg(sim, sc, tNow) {
  const W = 560, H = 230, L = 40, R = 14, T = 14, B = 26, pts = sim.series, endT = Math.max(1, sim.endT || (pts.length ? pts[pts.length - 1].t : 1));
  const maxY = Math.max(sc.target * 1.2, ...pts.map(p => p.sci), 10), X = t => L + (t / endT) * (W - L - R), Y = v => H - B - (v / maxY) * (H - T - B);
  const vis = pts.filter(p => p.t <= tNow + 1e-9);
  let d = vis.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ',' + Y(p.sci).toFixed(1)).join(' ');
  const last = vis[vis.length - 1] || { t: 0, sci: 0 };
  let s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Science returned over mission time">';
  for (let i = 0; i <= 4; i++) { const v = maxY * i / 4; s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + Math.round(v) + '</text>'; }
  s += '<line class="tgt" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(sc.target) + '" y2="' + Y(sc.target) + '"/><text x="' + (L + 6) + '" y="' + (Y(sc.target) - 5) + '" style="fill:var(--warn)">target ' + sc.target + '</text>';
  if (vis.length > 1) s += '<path class="area" d="' + d + ' L' + X(last.t).toFixed(1) + ',' + Y(0) + ' L' + X(0) + ',' + Y(0) + 'Z"/><path class="ln" d="' + d + '"/><circle cx="' + X(last.t).toFixed(1) + '" cy="' + Y(last.sci).toFixed(1) + '" r="4" style="fill:var(--accent)"/>';
  s += '<text x="' + L + '" y="' + (H - 6) + '">launch</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end">' + fmt(endT) + ' months</text><text x="' + (L + 120) + '" y="' + (H - 6) + '" style="fill:var(--ink)">' + fmt(last.sci, 1) + ' pts</text></svg>';
  return s;
}

function dashboardHtml(sim, m, tNow) {
  const vis = sim.series.filter(p => p.t <= tNow + 1e-9), p = vis[vis.length - 1] || sim.series[0];
  const tot = Math.max(1, m.reserveAmt), pool = p.pool == null ? m.reserveAmt : p.pool;
  const cell = (label, val, pct, cls) => '<div class="dash-cell"><span>' + label + '</span><b class="num">' + val + '</b><div class="bar"><i class="' + (cls || '') + '" style="width:' + clamp(pct, 1, 100) + '%"></i></div></div>';
  const dataMax = Math.max(1, Math.min(m.dataNeed, m.downlink) * 30.4 * m.opsMonths);
  return cell('Reserve fund', '$' + fmt(pool, 1) + 'M of $' + fmt(tot, 1) + 'M', pool / tot * 100, pool / tot < 0.3 ? 'low' : '') +
    cell('Data returned', fmt(p.data || 0) + ' Gbit', (p.data || 0) / dataMax * 100) +
    cell('Observing time', fmt((p.duty == null ? 1 : p.duty) * 100) + '%', (p.duty == null ? 1 : p.duty) * 100, (p.duty || 1) < 0.7 ? 'low' : '') +
    cell('Battery charge', fmt((p.battery || 0) * 100) + '% · ' + fmt(p.batteryWh || 0) + ' Wh', (p.battery || 0) * 100, (p.battery || 0) < 0.2 ? 'low' : '') +
    cell('Onboard buffer', fmt(p.bufferGbit || 0) + ' / ' + fmt(p.bufferCapacityGbit || 1) + ' Gbit', (p.buffer || 0) * 100, (p.buffer || 0) > 0.85 ? 'low' : '') +
    cell('Propellant left', fmt(p.propellantKg || 0) + ' kg', (p.propellant || 0) * 100, (p.propellant || 0) < 0.15 ? 'low' : '') +
    cell('Power draw', fmt(p.load || 0) + ' W of ' + fmt(p.generation || 0) + ' W generated', (p.load || 0) / Math.max(1, p.generation || 0) * 100, (p.load || 0) > (p.generation || 0) ? 'low' : '') +
    cell('Data dropped', fmt(p.dropped || 0) + ' Gbit', Math.min(100, (p.dropped || 0) / Math.max(1, sim.dataGenerated) * 100), (p.dropped || 0) > 0 ? 'low' : '') +
    cell('Anomalies so far', String(p.ev || 0), Math.min(100, (p.ev || 0) * 20), (p.ev || 0) > 3 ? 'low' : '');
}

function telemetrySvg(sim, tNow) {
  const points = sim.series.filter(p => p.t <= tNow + 1e-9); if (points.length < 2) points.push(sim.series[Math.min(1, sim.series.length - 1)] || points[0]);
  const spark = (label, field, color, format) => {
    const values = points.map(p => Math.max(0, field === 'powerRatio' ? (+p.load || 0) / Math.max(1, +p.generation || 0) : Math.min(1, +p[field] || 0))), max = Math.max(.05, ...values);
    const d = values.map((v, i) => (i ? 'L' : 'M') + (i * 100 / Math.max(1, values.length - 1)).toFixed(1) + ',' + (34 - v / max * 27).toFixed(1)).join(' ');
    return '<div class="telemetry-spark"><span>' + label + '</span><svg viewBox="0 0 100 40" role="img" aria-label="' + label + ' over time"><path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.5"/><line x1="0" y1="35" x2="100" y2="35" stroke="var(--line)"/></svg><b>' + format(values[values.length - 1] || 0) + '</b></div>';
  };
  return '<div class="telemetry-sparks">' + spark('Battery charge', 'battery', '#43ddbd', v => Math.round(v * 100) + '%') + spark('Onboard buffer', 'buffer', '#60b5ff', v => Math.round(v * 100) + '% full') + spark('Propellant remaining', 'propellant', '#c891ff', v => Math.round(v * 100) + '%') + spark('Power draw', 'powerRatio', '#ffc45c', () => fmt(points[points.length - 1].load || 0) + ' W') + '</div>';
}

function oneOrbitPowerSvg(m, tNow, sim) {
  const state = sim.series.filter(p => p.t <= tNow + 1e-9).slice(-1)[0] || sim.series[0];
  const cap = Math.max(1, state.batteryCapacityWh || m.ba.wh * .9), period = Math.max(.2, m.orbit.period), dark = Math.max(0, Math.min(period, m.orbit.eclipseH));
  const hours = period / 48, solar = m.ar.w * m.body.sun * (state.panel || 1), load = m.loadW;
  let charge = Math.max(0, Math.min(cap, state.batteryWh || cap * .8)); const vals = [];
  for (let i = 0; i <= 48; i++) { const hour = i * hours, generation = hour < dark ? 0 : solar; charge = Math.max(0, Math.min(cap, charge + (generation - load) * hours)); vals.push(charge / cap); }
  const d = vals.map((v, i) => (i ? 'L' : 'M') + (30 + i * 10.3).toFixed(1) + ',' + (122 - v * 92).toFixed(1)).join(' '), darkW = dark / period * 494;
  return '<svg class="orbit-power-svg" viewBox="0 0 560 150" role="img" aria-label="Illustrative battery charge over one orbit, with eclipse shading"><rect x="30" y="20" width="' + darkW.toFixed(1) + '" height="105" fill="#72544b" opacity=".3"/><path d="' + d + '" fill="none" stroke="#43ddbd" stroke-width="3"/><line x1="30" y1="124" x2="524" y2="124" stroke="var(--line)"/><text x="32" y="15">Eclipse · ' + fmt(dark, 1) + ' h</text><text x="' + (40 + darkW).toFixed(1) + '" y="15">Sunlight · ' + fmt(period - dark, 1) + ' h</text><text x="30" y="145">0 h</text><text x="524" y="145" text-anchor="end">' + fmt(period, 1) + ' h · load ' + fmt(load) + ' W · array ' + fmt(solar) + ' W</text></svg>';
}

function decisionTrace(m) {
  const payload = m.inst.length ? m.inst.map(i => i.name).join(', ') : 'no science instruments';
  const route = S.sc.type === 'flyby' ? 'on the brief flyby encounter path' : 'in ' + m.orbit.name;
  const limiting = m.dataRatio < 0.95 ? 'Downlink capacity is below generated data, so some observations could not be returned.' : m.powerDuty < 0.98 ? 'Available power limited instrument operating time.' : m.massMargin < 0.1 ? 'The design used most of the selected rocket’s payload capacity, leaving little mass margin.' : m.cost > m.budget ? 'The design exceeded its budget, which reduced funded operations.' : 'No major resource bottleneck dominated; the chosen orbit and payload remained within the main design limits.';
  return '<div class="card" style="margin-top:12px"><h3>How your choices shaped the mission</h3><p style="margin-top:7px">You flew <b>' + payload + '</b> ' + route + ' on <b>' + m.launcher.name + '</b>. The payload contributes ' + fmt(m.inst.reduce((s, i) => s + i.mass, 0)) + ' kg of instrument mass, draws ' + fmt(m.inst.reduce((s, i) => s + i.power, 0)) + ' W, and generates ' + fmt(m.dataNeed) + ' Gbit/day against ' + fmt(m.downlink) + ' Gbit/day of downlink capacity.</p><p style="margin-top:7px"><b>Main effect:</b> ' + limiting + '</p></div>';
}

function fly(seed) {
  clearTimeout(S.timer);
  if (!S.room) S.sharedScore = null;
  recompute(); S.seed = seed; S.screen = 'flight';
  S.sim = S.room && S.sharedFlight && S.sharedFlight.seed === seed ? S.sharedFlight : simulate(S.d, S.sc, S.df, S.m, seed);
  const sim = S.sim, reducedMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let position = 0, playing = !reducedMotion, speed = 1;
  app().innerHTML =
    '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row">' + TUTORIAL_BUTTON + roomControls() + '<span class="pill">seed ' + seed + '</span><button class="btn" id="skip">Skip to report</button></div></div>' +
    '<section class="card playback" aria-labelledby="playback-title"><h2 id="playback-title">Flight playback</h2><div class="row playback-buttons"><button class="btn primary" id="flight-toggle" aria-pressed="' + playing + '">Pause flight</button><button class="btn" id="flight-back" aria-label="Previous flight event">Previous event</button><button class="btn" id="flight-next" aria-label="Next flight event">Next event</button><button class="btn" id="flight-end">Skip to end</button><label for="flight-speed">Playback speed</label><select class="field speed-select" id="flight-speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></div><label class="timeline-label" for="flight-timeline">Flight timeline</label><input id="flight-timeline" class="timeline" type="range" min="0" max="' + sim.log.length + '" value="0" aria-valuetext="Before the first event"><div class="small mute" id="flight-position" aria-live="polite"></div><p class="small mute" id="motion-note">' + (reducedMotion ? 'Playback is paused because reduced motion is enabled. Press Play flight when you are ready.' : 'Pause, step through events, or move the timeline to review the mission.') + '</p></section>' +
    '<div class="card dash" style="margin-bottom:14px"><h3>Live mission dashboard</h3><div class="dash-grid" id="dash"></div></div>' +
    '<div class="telemetry-layout"><section class="card"><h3>Resource history</h3><div id="telemetry"></div></section><section class="card"><h3>' + (S.sc.type === 'flyby' ? 'Encounter power view' : 'One-orbit power view') + '</h3><p class="small mute">Illustrates battery charge through the path proxy’s sunlight and eclipse at the selected flight point.</p><div id="orbit-power"></div></section></div>' +
    '<section class="card spacecraft-animation" style="margin-bottom:14px"><h3>Spacecraft configuration</h3><p class="small mute">Solar wings deploy after commissioning. The thruster flame appears during orbit insertion when the mission uses an orbiter.</p><div id="flight-craft" class="flight-craft">' + craftSvg(S.m, true) + '</div></section>' +
    '<div class="flight"><div class="card"><h3>Science returned</h3><div id="chart"></div></div><div class="card"><h3>Mission log</h3><div class="log" id="log" role="log" aria-live="off"></div></div></div>';
  const logEl = $('#log'), chartEl = $('#chart');
  attachRoomControls();
  const dashEl = $('#dash'), telemetryEl = $('#telemetry'), orbitPowerEl = $('#orbit-power'), timeline = $('#flight-timeline'), toggle = $('#flight-toggle');
  const currentTime = () => position ? Math.max(0, ...sim.log.slice(0, position).map(e => e.t)) : 0;
  const draw = () => {
    const tNow = currentTime(), event = position ? sim.log[position - 1] : null;
    const craft = $('#flight-craft');
    if (craft) { craft.classList.toggle('deployed', sim.log.slice(0, position).some(e => e.title === 'Commissioning' || e.title === 'Encounter checkout')); craft.classList.toggle('burn', !!(event && event.title === 'Orbit insertion')); }
    logEl.innerHTML = sim.log.slice(0, position).map(e => {
      const type = ['good', 'bad', 'warn', 'phase'].includes(e.type) ? e.type : 'phase';
      return '<div class="ev ' + type + '"><span class="t">' + MFUI.escapeHtml(e.tag || 'Month ' + fmt(e.t, 1)) + '</span><b>' + MFUI.escapeHtml(e.title) + '</b>' + MFUI.escapeHtml(e.text) + '</div>';
    }).join('') || '<p class="small mute">Waiting for the first event.</p>';
    if (playing) logEl.scrollTop = logEl.scrollHeight;
    chartEl.innerHTML = chartSvg(sim, S.sc, tNow);
    dashEl.innerHTML = dashboardHtml(sim, S.m, tNow);
    telemetryEl.innerHTML = telemetrySvg(sim, tNow);
    orbitPowerEl.innerHTML = oneOrbitPowerSvg(S.m, tNow, sim);
    timeline.value = String(position);
    const label = position === sim.log.length ? 'Mission playback complete' : event ? (event.tag || 'Month ' + fmt(event.t, 1)) + ': ' + event.title : 'Before the first event';
    timeline.setAttribute('aria-valuetext', position + ' of ' + sim.log.length + ' events. ' + label);
    $('#flight-position').textContent = position === sim.log.length ? 'Playback complete · ' + label : position + ' of ' + sim.log.length + ' events · ' + label + (event ? '. ' + event.text : '');
    $('#motion-note').textContent = reducedMotion
      ? playing ? 'Reduced motion is enabled. Playback is running because you started it; pause whenever you want.' : 'Playback is paused because reduced motion is enabled. Press Play flight when you are ready.'
      : 'Pause, step through events, or move the timeline to review the mission.';
    toggle.textContent = playing ? 'Pause flight' : position === sim.log.length ? 'Replay flight' : 'Play flight';
    toggle.setAttribute('aria-pressed', String(playing));
  };
  const stop = () => { clearTimeout(S.timer); S.timer = null; };
  const schedule = delay => {
    stop();
    if (!playing || position >= sim.log.length) { playing = false; draw(); return; }
    S.timer = setTimeout(() => {
      position++;
      draw();
      if (position >= sim.log.length) { playing = false; draw(); }
      else schedule(delay);
    }, delay);
  };
  const interval = () => Math.max(150, (sim.log[position]?.type === 'phase' ? 700 : 1000) / speed);
  $('#flight-toggle').onclick = () => {
    if (position >= sim.log.length) position = 0;
    playing = !playing; draw();
    if (playing) schedule(interval()); else stop();
  };
  $('#flight-back').onclick = () => { playing = false; stop(); position = Math.max(0, position - 1); draw(); };
  $('#flight-next').onclick = () => { playing = false; stop(); position = Math.min(sim.log.length, position + 1); draw(); };
  $('#flight-end').onclick = () => { playing = false; stop(); position = sim.log.length; draw(); };
  $('#flight-speed').onchange = e => { speed = +e.target.value || 1; if (playing) schedule(interval()); };
  timeline.oninput = () => { playing = false; stop(); position = clamp(+timeline.value, 0, sim.log.length); draw(); };
  $('#skip').onclick = () => { stop(); report(); };
  draw();
  if (playing) schedule(interval());
  MFUI.focusHeading(app());
}

function report() {
  clearTimeout(S.timer); S.screen = 'report';
  if (S.room && S.room.state.phase === 'flight') sendRoomAction({ type: 'report' });
  const m = S.m, sc = S.sc, sim = S.sim, df = S.df;
  const goals = [].concat.apply([], seats().map(st => seatGoals(st, m, sc)));
  const localCoordinationPenalty = S.players > 1 ? Math.min(100, teamConflicts(m, sc).length * 18) : 0;
  const sco = S.room && S.sharedScore ? S.sharedScore : scoreMission(m, sim, sc, goals, localCoordinationPenalty, S.players), notes = analyze(m, sim, sc, S.d, df);
  const prev = S.last; S.last = { total: sco.total, sci: sim.science };
  S.score = sco;
  const hof = highScores(); hof.push({ sc: sc.id, score: sco.total, grade: sco.grade.g, players: S.players, diff: df.name, sci: sim.science });
  lsSet('mf-hof', hof.sort((a, b) => b.score - a.score).slice(0, 60));
  const delta = prev ? sco.total - prev.total : null;
  app().innerHTML =
    '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row">' + TUTORIAL_BUTTON + roomControls() + '<span class="pill">seed ' + S.seed + '</span></div></div>' +
    '<div class="card"><div class="grade"><div class="g ' + sco.grade.g + '" aria-label="Grade ' + sco.grade.g + '">' + sco.grade.g + '</div><div><h2>' + sco.grade.t + '</h2><p class="mute" style="margin-top:4px">' + sc.name + ' · score <b class="num">' + sco.total + '</b> / 1000' + (delta !== null ? ' · <span class="num">' + (delta >= 0 ? '+' : '') + delta + ' since your last flight</span>' : '') + '</p>' +
    '<p style="margin-top:6px">Science returned: <b class="num">' + fmt(sim.science, 1) + '</b> of the <b class="num">' + sc.target + '</b> point target (' + fmt(sco.ratio * 100) + '%).</p>' + (sc.custom ? '<p class="small mute" style="margin-top:5px">Requirement challenge multiplier ×' + sco.multiplier.toFixed(2) + ' · +' + sco.riskBonus + ' score points.</p>' : '') + '</div></div>' +
    '<div class="cats">' + sco.cats.map(c => '<div class="cat"><span>' + c.k + '</span><div class="bar"><i style="width:' + clamp(c.v / c.max * 100, 1, 100) + '%"></i></div><span class="num">' + Math.round(c.v) + ' / ' + c.max + '</span></div>').join('') + '</div></div>' +
    '<div class="flight" style="margin-top:14px"><div class="card"><h3>Science over time</h3>' + chartSvg(sim, sc, 1e9) + '</div>' +
    '<div class="card"><h3>Requirements</h3><ul class="reqs">' + (sco.reqs.length ? sco.reqs.map(r => '<li>' + pillFor(r.pass ? 'ok' : 'bad') + '<span>' + MFUI.escapeHtml(r.text) + (r.pass ? '' : '<small class="req-cause">' + MFUI.escapeHtml(r.cause) + '</small>') + '</span></li>').join('') : '<li class="mute">Sandbox: no requirements.</li>') + '</ul>' +
    (S.players > 1 ? '<h4 style="margin-top:14px">Team goals</h4>' + seats().map((st, i) => '<p class="small" style="margin-top:8px"><b>Player ' + (i + 1) + ' · ' + st.name + '</b></p><ul class="goals">' + seatGoals(st, m, sc).map(g => '<li>' + pillFor(g.pass ? 'ok' : 'warn') + '<span>' + g.text + '</span></li>').join('') + '</ul>').join('') : '') + '</div></div>' +
    (S.players > 1 ? '<div class="card" style="margin-top:14px"><h3>Team negotiation</h3>' + (teamConflicts(m, sc).length ? '<ul class="checks">' + teamConflicts(m, sc).map(c => '<li>' + pillFor('warn') + '<span>' + c.text + '</span></li>').join('') + '</ul>' : '<p class="small mute">The team settled every cross-role tension before launch.</p>') + (S.coordination ? '<p class="small mute" style="margin-top:8px">Coordination inputs: ' + S.coordination.unresolvedConflicts + ' unresolved conflict' + (S.coordination.unresolvedConflicts === 1 ? '' : 's') + ', ' + S.coordination.designChurn + ' design changes after Ready, ' + S.coordination.resolvedTrades + ' resolved trade request' + (S.coordination.resolvedTrades === 1 ? '' : 's') + '.</p>' : '<p class="small mute" style="margin-top:8px">The local hot-seat score counts unresolved conflicts. Online rooms also count Ready churn and resolved trades.</p>') + '</div>' : '') +
    '<h3 class="section-title">Why it went this way</h3><div class="insights">' + notes.map(n => '<div class="ins">' + pillFor(n.level) + '<span><b>' + n.title + '</b>' + n.text + '</span></div>').join('') + '</div>' + decisionTrace(m) +
    realMissionComparison(m, sc) +
    '<section class="card score-submit" style="margin-top:14px"><h3>Server-verified leaderboard</h3><p class="small mute">The server recalculates the flight from your design and seed before accepting a score. The local record remains available if the server is offline.</p><div class="row" style="margin-top:10px"><label for="score-team-name">Team name</label><input class="field" id="score-team-name" maxlength="32" autocomplete="nickname" placeholder="Anonymous"><button class="btn primary" id="submit-score">Submit score</button></div><p class="small mute" id="score-submit-msg" aria-live="polite" style="margin-top:8px"></p><div id="challenge-board"></div></section>' +
    '<details class="card" style="margin-top:14px"><summary><b>Full mission log</b></summary><div class="log" style="margin-top:10px;max-height:none">' + sim.log.map(e => '<div class="ev ' + e.type + '"><span class="t">' + (e.tag || 'Month ' + fmt(e.t, 1)) + '</span><b>' + e.title + '</b>' + e.text + '</div>').join('') + '</div></details>' +
    '<div class="row" style="margin-top:16px"><button class="btn primary" id="tweak">Improve the design</button><button class="btn" id="again">Fly this design again (new seed)</button><button class="btn" id="share">Copy challenge code</button><button class="btn ghost" id="menu">All missions</button></div><p class="small mute" id="sharemsg" style="margin-top:8px"></p>' +
    '<p class="small mute" style="margin-top:10px">Same design, different random events: that spread is why real missions carry reserves. Your best scores are saved on this device.</p>';
  attachRoomControls();
  $('#submit-score').onclick = async () => {
    const status = $('#score-submit-msg'), button = $('#submit-score'); button.disabled = true; status.textContent = 'Recalculating this flight on the server…';
    const payload = { name: $('#score-team-name').value, scenario: roomDescriptor(sc), design: S.d, seed: S.seed, difficulty: df.id, players: S.players };
    if (S.room) payload.room = { code: S.room.code, token: S.room.token, seat: S.room.seat };
    try {
      const response = await fetch('/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || 'Leaderboard submission failed.');
      status.textContent = 'Accepted · server-recalculated score ' + data.score.score + ' · ' + data.score.grade + ' grade. This challenge has a separate board.';
      const board = $('#challenge-board'); board.innerHTML = '<h4 style="margin-top:12px">Challenge board · same design and seed</h4><div class="tablewrap" id="challenge-board-rows"></div>';
      const target = $('#challenge-board-rows'), rows = data.challengeBoard || [];
      target.innerHTML = rows.length ? '<table class="hof"><tr><th>Team</th><th>Grade</th><th>Score</th></tr>' + rows.slice(0, 10).map(r => '<tr><td>' + MFUI.escapeHtml(r.name) + '</td><td>' + MFUI.escapeHtml(r.grade) + '</td><td class="num">' + r.score + '</td></tr>').join('') + '</table>' : '';
    } catch (error) { status.textContent = error.message + ' Your score is still saved on this device.'; }
    finally { button.disabled = false; }
  };
  $('#tweak').onclick = () => { if (S.room) { sendRoomAction({ type: 'reopen' }); return; } S.screen = 'work'; S.ready = seats().map(() => false); renderWork(); };
  $('#again').onclick = () => { if (S.room) { if (S.room.host) sendRoomAction({ type: 'again' }); else setRoomStatus('The room host starts the next shared flight.'); return; } fly(1 + Math.floor(Math.random() * 99999)); };
  $('#share').onclick = () => {
    const code = encodeDesign(S.seed), msg = $('#sharemsg');
    const done = () => { msg.textContent = 'Challenge code copied. Another team can load it from All missions, then Load a shared design, and will fly the same seed and the same random events to compare scores fairly.'; };
    try { navigator.clipboard.writeText(code).then(done, () => { msg.textContent = 'Copy this code: ' + code; }); } catch (e) { msg.textContent = 'Copy this code: ' + code; }
  };
  $('#menu').onclick = () => { S.last = null; S.screen = 'home'; renderHome(); };
  MFUI.focusHeading(app());
}

renderHome();
