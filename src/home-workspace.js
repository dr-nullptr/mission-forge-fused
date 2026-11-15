'use strict';
/* ---------- Mission Forge: interface (home + workspace) ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const S = { screen: 'home', scId: 'coast', diff: 'beginner', players: 1, bodySand: 'earth', custom: null, d: null, sc: null, df: null, seat: 0, tab: 'instruments', ready: [], seed: 0, m: null, sim: null, score: null, showCode: false, timer: null, room: null };
const app = () => $('#app');
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const pillFor = l => '<span class="pill ' + l + '">' + ({ ok: 'OK', warn: 'Watch', bad: 'Fix', info: 'Info' }[l] || l) + '</span>';
const chip = (a, b) => '<span class="chip">' + a + ' ' + b + '</span>';
const seats = () => SEAT_SETS[S.players];
const mySeat = () => seats()[S.seat];
const canEdit = dom => (S.players === 1 || canEditDomain(S.players, S.seat, dom)) && !(S.room && S.ready[S.seat]);
const ownerOf = dom => seats().find(s => s.domains.includes(dom));
const avail = arr => arr.filter(p => (p.tier || 1) <= S.df.maxTier);
const planetDot = b => '<span class="planet" style="display:inline-block;background:radial-gradient(circle at 35% 30%,' + BODIES[b].col[1] + ',' + BODIES[b].col[0] + ')"></span>';
const MARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-28 12 12)"/></svg>';
const TUTORIAL_BUTTON = '<button class="btn" type="button" data-tutorial>How to use</button>';
const TAB_TOUR_BUTTON = '<button class="btn" type="button" data-tab-tour>Tab tour</button>';

function highScores() {
  const x = lsGet('mf-hof');
  if (!Array.isArray(x)) return [];
  const grades = ['S', 'A', 'B', 'C', 'D', 'F'], diffNames = Object.values(DIFFS).map(d => d.name);
  return x.filter(r => r && typeof r === 'object' && Number.isFinite(+r.score) && typeof r.sc === 'string')
    .map(r => ({
      sc: SCENARIOS.some(s => s.id === r.sc) || r.sc === 'sandbox' || (typeof r.sc === 'string' && /^custom:(earth|moon|mars):[a-z]+$/.test(r.sc)) ? r.sc : '',
      score: clamp(+r.score, 0, 1000),
      grade: grades.includes(r.grade) ? r.grade : '—',
      players: clamp(Math.floor(+r.players || 1), 1, 4),
      diff: diffNames.includes(r.diff) ? r.diff : 'Unknown',
      sci: Number.isFinite(+r.sci) ? +r.sci : 0
    })).filter(r => r.sc);
}
function roomDescriptor(sc) { return { id: sc.custom ? 'custom' : sc.id, body: sc.body, objective: sc.objective || null, options: sc.custom ? sc.options : null }; }
function scenarioFromRoom(meta) { return meta.id === 'custom' ? buildScenario(meta.body, meta.objective, meta.options) : meta.id === 'sandbox' ? sandboxScenario(meta.body) : SCENARIOS.find(x => x.id === meta.id) || SCENARIOS[0]; }
async function postRoom(path, data) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Room request failed.');
  return result;
}
function setRoomStatus(message) { const el = $('#room-status'); if (el) el.textContent = message; }
function savedRoomCredentials() { try { const data = JSON.parse(sessionStorage.getItem('mf-room') || 'null'); return data && /^[A-F0-9]{6}$/.test(data.code) && typeof data.token === 'string' ? data : null; } catch { return null; } }
async function loadServerBoard(scenario, difficulty, players, challenge, options) {
  const state = $('#server-board-state'), rows = $('#server-board-rows'); if (!state || !rows) return;
  const query = new URLSearchParams({ scenario, difficulty, players: String(players) }); if (challenge) query.set('challenge', challenge); if (options) query.set('options', JSON.stringify(options));
  try {
    const response = await fetch('/api/scores?' + query.toString()); if (!response.ok) throw new Error('unavailable');
    const data = await response.json(), list = Array.isArray(data.scores) ? data.scores : [];
    state.textContent = list.length ? 'Server-verified scores · ' + difficulty + ' · ' + players + ' player' + (players === 1 ? '' : 's') : 'No online scores for this mission yet.';
    rows.innerHTML = list.length ? '<table class="hof"><tr><th>Team</th><th>Grade</th><th>Score</th><th>Science</th></tr>' + list.slice(0, 10).map(r => '<tr><td>' + MFUI.escapeHtml(r.name) + '</td><td>' + MFUI.escapeHtml(r.grade) + '</td><td class="num">' + r.score + '</td><td class="num">' + fmt(r.science, 1) + '</td></tr>').join('') + '</table>' : '';
  } catch { state.textContent = 'Online board unavailable. Local records still work; start the Node server to use shared scores.'; }
}
function roomControls() {
  return S.room ? '<span class="pill online-pill">ROOM ' + MFUI.escapeHtml(S.room.code) + ' · SEAT ' + (S.room.seat + 1) + '</span><span class="small mute room-status" id="room-status" aria-live="polite"></span><button class="btn" type="button" id="fallback-room">Use hot-seat copy</button><button class="btn" type="button" id="leave-room">Leave room</button>' : '';
}
function attachRoomControls() { const button = $('#leave-room'), fallback = $('#fallback-room'); if (button) button.onclick = leaveOnlineRoom; if (fallback) fallback.onclick = switchRoomToHotseat; }
function applyRoomState(state, initial) {
  if (!S.room || !state) return;
  S.room.state = state; S.players = state.players; S.seat = S.room.seat;
  S.sc = scenarioFromRoom(state.scenario); S.scId = S.sc.id;
  S.custom = S.sc.custom ? { body: S.sc.body, objective: S.sc.objective, options: S.sc.options } : S.custom;
  S.diff = state.difficulty; S.df = DIFFS[S.diff] || DIFFS.standard;
  S.d = JSON.parse(JSON.stringify(state.design)); S.ready = state.ready.slice(); S.seed = state.seed; S.sharedFlight = state.flight; S.sharedScore = state.score; S.coordination = state.coordination; S.roleBudget = state.roleBudget; S.trades = state.trades || [];
  if (!initial && state.phase === 'flight' && (S.screen !== 'flight' || S.seed !== state.seed)) { fly(state.seed); return; }
  if (!initial && state.phase === 'report' && S.screen === 'flight') { report(); return; }
  if (state.phase === 'design' && ['flight', 'report', 'launch'].includes(S.screen)) { S.screen = 'work'; renderWork(); return; }
  if (S.screen === 'work') { recompute(); renderTabs(); renderPanel(); refresh(); }
  const status = $('#room-status');
  if (status) status.textContent = state.launchError || (state.phase === 'flight' ? 'The server started the shared seeded flight.' : state.roles.map((r, i) => 'Seat ' + (i + 1) + ': ' + (r.connected ? 'connected' : r.claimed ? 'reconnecting' : 'open')).join(' · '));
}
function openRoomStream() {
  const room = S.room;
  room.events = new EventSource('/room/' + encodeURIComponent(room.code) + '/events?seat=' + room.seat + '&token=' + encodeURIComponent(room.token));
  room.events.addEventListener('state', event => { try { applyRoomState(JSON.parse(event.data)); } catch { setRoomStatus('Could not read the latest room update.'); } });
  room.events.onopen = () => setRoomStatus('Connected · your changes sync with the team.');
  room.events.onerror = () => setRoomStatus('Connection interrupted · reconnecting. If the server is unavailable, return to All missions and use hot-seat play.');
}
function enterOnlineRoom(payload, isHost) {
  S.room = { code: payload.code, token: payload.token, seat: payload.seat, host: !!isHost, state: payload.state, events: null };
  try { sessionStorage.setItem('mf-room', JSON.stringify({ code: payload.code, token: payload.token, seat: payload.seat, host: !!isHost })); } catch { /* in-memory reconnect remains available */ }
  applyRoomState(payload.state, true);
  S.tab = 'instruments'; S.screen = 'work'; renderWork(); attachRoomControls(); openRoomStream();
  if (payload.state.phase === 'flight') fly(payload.state.seed);
  else if (payload.state.phase === 'report' && payload.state.flight) { S.sim = payload.state.flight; S.seed = payload.state.seed; report(); }
}
async function createOnlineRoom(sc) {
  setRoomStatus('Creating room…');
  try {
    const result = await postRoom('/room', { scenario: roomDescriptor(sc), difficulty: S.diff, players: S.players });
    enterOnlineRoom(result, true);
  } catch (error) { setRoomStatus(error.message + ' Online rooms require the Node server (`npm start`). Hot-seat remains available on this device.'); }
}
async function joinOnlineRoom() {
  const code = ($('#join-room-code')?.value || '').trim().toUpperCase();
  if (!/^[A-F0-9]{6}$/.test(code)) { setRoomStatus('Enter the six-character room code.'); return; }
  setRoomStatus('Joining room…');
  try { const result = await postRoom('/room/' + encodeURIComponent(code) + '/join', {}); enterOnlineRoom(result, false); }
  catch (error) { setRoomStatus(error.message + ' Check the code and confirm the server is running. Hot-seat remains available on this device.'); }
}
async function resumeOnlineRoom() {
  const saved = savedRoomCredentials(); if (!saved) return;
  setRoomStatus('Reconnecting to room…');
  try { const result = await postRoom('/room/' + encodeURIComponent(saved.code) + '/join', { seat: saved.seat, token: saved.token }); enterOnlineRoom(result, saved.host); }
  catch (error) { setRoomStatus(error.message + ' The seat is held for one minute after a disconnect.'); }
}
function sendRoomAction(action) {
  if (!S.room) return Promise.resolve();
  return postRoom('/room/' + encodeURIComponent(S.room.code) + '/action', { token: S.room.token, seat: S.room.seat, action })
    .catch(error => { setRoomStatus(error.message); });
}
function leaveOnlineRoom() {
  if (S.room && S.room.events) S.room.events.close();
  try { sessionStorage.removeItem('mf-room'); } catch { /* storage may be disabled */ }
  S.room = null; S.sharedScore = null; S.coordination = null; S.roleBudget = null; S.trades = []; S.screen = 'home'; S.seat = 0; S.sc = null; renderHome();
}
function switchRoomToHotseat() {
  if (S.room && S.room.events) S.room.events.close();
  try { sessionStorage.removeItem('mf-room'); } catch { /* storage may be unavailable */ }
  S.room = null; S.sharedScore = null; S.coordination = null; S.roleBudget = null; S.trades = [];
  S.seat = 0; S.ready = seats().map(() => false); S.screen = 'work'; renderWork();
}

/* ---------- Home ---------- */
function renderHome(focusSelector) {
  if (S.screen === 'define') return renderDefineMission(focusSelector);
  const sc = S.scId.indexOf('custom:') === 0 && S.custom ? buildScenario(S.custom.body, S.custom.objective, S.custom.options) : S.scId === 'sandbox' ? sandboxScenario(S.bodySand) : SCENARIOS.find(s => s.id === S.scId);
  const hof = highScores();
  const savedRoom = savedRoomCredentials();
  const rows = hof.filter(h => h.sc === S.scId).sort((a, b) => b.score - a.score).slice(0, 5);
  app().innerHTML =
    '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row"><span class="small mute">Space mission design game</span>' + TUTORIAL_BUTTON + '<button class="btn" id="learn">Mission design primer</button></div></div>' +
    '<section class="hero"><div><h1>Design a space mission. Then fly it.</h1>' +
    '<p class="lead">Pick an objective, build the spacecraft, choose an orbit and a rocket, and watch your decisions meet physics. Every part you add costs mass, power, money or data somewhere else.</p>' +
    '<div class="steps"><span><b>1</b>Choose objective</span><span><b>2</b>Design</span><span><b>3</b>Launch checks</span><span><b>4</b>Fly</span><span><b>5</b>Debrief</span></div></div>' + heroArt() + '</section>' +
    (savedRoom ? '<section class="card online-reconnect"><span class="small mute">A room session is saved for this browser.</span><button class="btn" id="resume-room">Reconnect to ' + MFUI.escapeHtml(savedRoom.code) + '</button></section>' : '') +
    '<h3>Choose a mission</h3><div class="grid scen-grid" style="margin-top:10px">' +
    SCENARIOS.map(s => scenCard(s)).concat([scenCard({ id: 'sandbox', body: S.bodySand, name: 'Sandbox', level: 'Free play', budget: 1500, target: '-', pitch: 'No requirements and a huge budget. Experiment freely on any world.', window: '-' })]).join('') + '</div>' +
    '<div class="card custom-mission-prompt"><div><span class="eyebrow">YOUR SCIENCE GOAL</span><h3>Define your mission</h3><p class="small mute">Choose a world, objective, priority, and the requirements your team will be judged against.</p></div><button class="btn primary" id="define-mission">Define mission</button></div>' +
    (S.scId === 'sandbox' ? '<div class="card" style="margin-top:14px"><h4>Sandbox world</h4><div class="seg" id="bodyseg">' + Object.keys(BODIES).map(b => '<button data-body="' + b + '" aria-pressed="' + (S.bodySand === b) + '">' + BODIES[b].name.replace('the ', '') + '</button>').join('') + '</div></div>' : '') +
    '<div class="opts"><div class="card"><h4>Difficulty</h4><div class="seg" id="diffseg">' + Object.values(DIFFS).map(d => '<button data-diff="' + d.id + '" aria-pressed="' + (S.diff === d.id) + '">' + d.name + '</button>').join('') + '</div><p class="small mute" style="margin-top:8px">' + DIFFS[S.diff].blurb + '</p></div>' +
    '<div class="card"><h4>Crew</h4><div class="seg" id="crewseg">' + [1, 2, 3, 4].map(n => '<button data-n="' + n + '" aria-pressed="' + (S.players === n) + '">' + (n === 1 ? 'Solo' : n + ' players') + '</button>').join('') + '</div>' +
    '<p class="small mute" style="margin-top:8px">' + (S.players === 1 ? 'You hold every role.' : 'Hot-seat team: each role owns part of the design and has its own goals. ' + seats().map(s => s.name).join(', ') + '. Pass the device between seats, or create an online room for separate devices.') + '</p></div></div>' +
    (S.players > 1 ? '<section class="card online-room"><div><span class="eyebrow">TEAM PLAY</span><h4>Separate devices</h4><p class="small mute">Create a room for your chosen mission, or join a teammate’s room code.</p></div><button class="btn primary" id="create-room">Create online room</button><label>Room code<input id="join-room-code" maxlength="6" inputmode="latin" autocomplete="off" placeholder="ABC123"></label><button class="btn" id="join-room">Join room</button><p class="small mute" id="room-status" aria-live="polite"></p></section>' : '') +
    '<div class="row" style="margin-top:16px"><button class="btn primary" id="start">Start designing ' + sc.name + '</button><button class="btn ghost" id="loadcode">Load a shared design</button></div>' +
    (S.showCode ? '<div class="card" style="margin-top:12px"><textarea class="codebox" id="code" aria-label="Design code" placeholder="Paste a design code here"></textarea><div class="row" style="margin-top:8px"><button class="btn" id="docode">Load design</button><span class="small mute" id="codemsg"></span></div></div>' : '') +
    '<h3 class="section-title">Best missions on this device: ' + sc.name + '</h3>' +
    (rows.length ? '<div class="card tablewrap"><table class="hof"><tr><th>Grade</th><th>Crew</th><th>Difficulty</th><th>Science</th><th>Score</th></tr>' + rows.map(r => '<tr><td>' + r.grade + '</td><td>' + r.players + '</td><td>' + r.diff + '</td><td class="num">' + fmt(r.sci, 1) + '</td><td class="num">' + r.score + '</td></tr>').join('') + '</table></div>' : '<p class="small mute">No flights yet. Your best scores will appear here.</p>') +
    '<section class="card server-board" style="margin-top:14px"><h3>Online leaderboard</h3><p class="small mute" id="server-board-state" aria-live="polite">Loading scores for this mission…</p><div class="tablewrap" id="server-board-rows"></div></section>';
  loadServerBoard(sc.id, S.diff, S.players, null, sc.custom ? sc.options : null);
  $$('.scen').forEach(b => b.onclick = () => { S.scId = b.dataset.id; S.sc = null; renderHome('.scen[aria-pressed="true"]'); });
  $$('#diffseg button').forEach(b => b.onclick = () => { S.diff = b.dataset.diff; renderHome('#diffseg button[aria-pressed="true"]'); });
  $$('#crewseg button').forEach(b => b.onclick = () => { S.players = +b.dataset.n; renderHome('#crewseg button[aria-pressed="true"]'); });
  $$('#bodyseg button').forEach(b => b.onclick = () => { S.bodySand = b.dataset.body; renderHome('#bodyseg button[aria-pressed="true"]'); });
  $('#start').onclick = () => startMission();
  const createRoom = $('#create-room'); if (createRoom) createRoom.onclick = () => createOnlineRoom(sc);
  const joinRoom = $('#join-room'); if (joinRoom) joinRoom.onclick = joinOnlineRoom;
  $('#define-mission').onclick = () => beginMissionDefinition();
  const resumeRoom = $('#resume-room'); if (resumeRoom) resumeRoom.onclick = resumeOnlineRoom;
  $('#learn').onclick = () => showLearningCenter();
  $('#loadcode').onclick = () => { S.showCode = !S.showCode; renderHome(S.showCode ? '#code' : '#loadcode'); };
  const dc = $('#docode'); if (dc) dc.onclick = () => importCode($('#code').value, true);
  if (focusSelector) $(focusSelector)?.focus();
}

function beginMissionDefinition() {
  const body = 'earth', objective = OBJECTIVES[0];
  S.custom = { body, objective: objective.id, options: defaultMissionOptions(body, objective.id, 'science') };
  S.screen = 'define';
  renderDefineMission();
}
function requirementDifficulty(sc, id) {
  const req = sc.reqs.find(x => x.id === id);
  return req ? req.difficulty.toFixed(1) : '1.0';
}
function renderDefineMission(focusSelector) {
  const c = S.custom || { body: 'earth', objective: OBJECTIVES[0].id, options: defaultMissionOptions('earth', OBJECTIVES[0].id) };
  S.custom = c;
  const sc = buildScenario(c.body, c.objective, c.options);
  const objective = objectiveById(c.objective), baseBudget = { earth: 240, moon: 290, mars: 460 }[c.body];
  app().innerHTML = '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row">' + TUTORIAL_BUTTON + '<button class="btn ghost" id="definition-back">All missions</button></div></div>' +
    '<section class="card mission-definition" aria-labelledby="definition-title"><span class="eyebrow">MISSION PLANNING · STEP 1</span><h1 id="definition-title">Define your mission</h1><p class="lead">Set a science goal and the constraints that will shape your spacecraft. Harder requirements increase your score multiplier.</p>' +
    '<div class="definition-fields"><label>Destination<select id="custom-body">' + Object.keys(BODIES).map(b => '<option value="' + b + '"' + (b === c.body ? ' selected' : '') + '>' + BODIES[b].name.replace('the ', '') + '</option>').join('') + '</select></label>' +
    '<label>Science objective<select id="custom-objective">' + OBJECTIVES.map(o => '<option value="' + o.id + '"' + (o.id === c.objective ? ' selected' : '') + '>' + o.name + '</option>').join('') + '</select></label>' +
    '<label>Priority<select id="custom-priority"><option value="science"' + (c.options.priority === 'science' ? ' selected' : '') + '>Science return</option><option value="cost"' + (c.options.priority === 'cost' ? ' selected' : '') + '>Lower cost</option><option value="longevity"' + (c.options.priority === 'longevity' ? ' selected' : '') + '>Longer operations</option></select></label></div>' +
    '<p class="small mute objective-description">' + objective.description + ' Objective instruments: ' + objective.kinds.map(k => KINDS[k]).join(', ') + '.</p>' +
    '<h2 class="section-title">Requirements</h2><p class="small mute">Adjust each card to set the challenge level. The body budget reference is $' + baseBudget + 'M.</p>' +
    '<div class="requirement-editor-grid">' +
    '<label class="requirement-editor"><span><b>Minimum operations</b><small>Longer missions need more operating budget and fuel.</small></span><output id="life-value">' + c.options.minLife + ' mo</output><input id="req-life" type="range" min="6" max="36" step="1" value="' + c.options.minLife + '"><small class="req-difficulty">Difficulty <b id="diff-life">' + requirementDifficulty(sc, 'life') + '</b></small></label>' +
    '<label class="requirement-editor"><span><b>Minimum data returned</b><small>Increase radio capacity or reduce data production.</small></span><output id="data-value">' + Math.round(c.options.minData * 100) + '%</output><input id="req-data" type="range" min="40" max="100" step="5" value="' + Math.round(c.options.minData * 100) + '"><small class="req-difficulty">Difficulty <b id="diff-data">' + requirementDifficulty(sc, 'data') + '</b></small></label>' +
    '<label class="requirement-editor"><span><b>Budget cap</b><small>Harder cost caps earn more score potential.</small></span><output id="budget-value">$' + c.options.budgetCap + 'M</output><input id="req-budget" type="range" min="80" max="' + Math.round(baseBudget * 1.6) + '" step="10" value="' + c.options.budgetCap + '"><small class="req-difficulty">Difficulty <b id="diff-budget">' + requirementDifficulty(sc, 'budget') + '</b></small></label>' +
    '<label class="requirement-editor"><span><b>Orbit type</b><small>Choose coverage geometry for the observation plan.</small></span><select id="req-orbit"><option value="any"' + (c.options.orbitType === 'any' ? ' selected' : '') + '>Any orbit</option><option value="polar"' + (c.options.orbitType === 'polar' ? ' selected' : '') + '>Polar</option><option value="equatorial"' + (c.options.orbitType === 'equatorial' ? ' selected' : '') + '>Equatorial</option><option value="continuous"' + (c.options.orbitType === 'continuous' ? ' selected' : '') + '>Continuous coverage</option></select><small class="req-difficulty">Difficulty <b id="diff-orbit">' + requirementDifficulty(sc, 'orbit') + '</b></small></label>' +
    '<label class="requirement-editor"><span><b>Minimum projected science</b><small>Objective-weighted science before random flight events.</small></span><output id="science-value">' + c.options.minScience + ' pts</output><input id="req-science" type="range" min="20" max="' + Math.max(200, Math.round(sc.target * 1.5)) + '" step="5" value="' + c.options.minScience + '"><small class="req-difficulty">Difficulty <b id="diff-science">' + requirementDifficulty(sc, 'science') + '</b></small></label></div>' +
    '<div class="definition-preview"><div><b>Generated scenario</b><span>' + sc.name + '</span></div><div><b>Science target</b><span id="preview-target">' + sc.target + ' points</span></div><div><b>Budget</b><span id="preview-budget">$' + sc.budget + 'M</span></div><div><b>Challenge bonus</b><span id="preview-multiplier">×' + (1 + Math.min(0.3, sc.reqs.reduce((s, r) => s + r.difficulty, 0) * 0.0125)).toFixed(2) + '</span></div></div>' +
    '<div class="row" style="margin-top:16px"><button class="btn" id="definition-cancel">Cancel</button>' + (S.players > 1 ? '<button class="btn" id="create-custom-room">Create online room</button>' : '') + '<button class="btn primary" id="build-custom">Build this mission</button></div></section>';
  const refreshPreview = () => {
    c.options = { priority: $('#custom-priority').value, minLife: +$('#req-life').value, minData: +$('#req-data').value / 100, budgetCap: +$('#req-budget').value, orbitType: $('#req-orbit').value, minScience: +$('#req-science').value };
    const next = buildScenario(c.body, c.objective, c.options);
    $('#life-value').textContent = c.options.minLife + ' mo'; $('#data-value').textContent = Math.round(c.options.minData * 100) + '%';
    $('#budget-value').textContent = '$' + c.options.budgetCap + 'M'; $('#science-value').textContent = c.options.minScience + ' pts';
    ['life', 'data', 'budget', 'orbit', 'science'].forEach(id => $('#diff-' + id).textContent = requirementDifficulty(next, id));
    $('#preview-target').textContent = next.target + ' points'; $('#preview-budget').textContent = '$' + next.budget + 'M';
    $('#preview-multiplier').textContent = '×' + (1 + Math.min(0.3, next.reqs.reduce((s, r) => s + r.difficulty, 0) * 0.0125)).toFixed(2);
  };
  ['#req-life', '#req-data', '#req-budget', '#req-orbit', '#req-science'].forEach(sel => $(sel).addEventListener('input', refreshPreview));
  $('#custom-body').onchange = () => { c.body = $('#custom-body').value; c.options = defaultMissionOptions(c.body, c.objective, c.options.priority); renderDefineMission('#custom-body'); };
  $('#custom-objective').onchange = () => { c.objective = $('#custom-objective').value; c.options = defaultMissionOptions(c.body, c.objective, c.options.priority); renderDefineMission('#custom-objective'); };
  $('#custom-priority').onchange = () => { c.options = defaultMissionOptions(c.body, c.objective, $('#custom-priority').value); renderDefineMission('#custom-priority'); };
  $('#definition-back').onclick = $('#definition-cancel').onclick = () => { S.screen = 'home'; renderHome(); };
  $('#build-custom').onclick = () => { S.scId = buildScenario(c.body, c.objective, c.options).id; S.bodySand = c.body; startMission(); };
  const createCustomRoom = $('#create-custom-room'); if (createCustomRoom) createCustomRoom.onclick = () => createOnlineRoom(buildScenario(c.body, c.objective, c.options));
  if (focusSelector) $(focusSelector)?.focus();
}

function showTutorial() {
  if (document.getElementById('tutorial-overlay')) return;
  const sections = [
    ['1 · Choose a mission', 'Select a mission card to set its world and science goal. Sandbox removes mission requirements; use its world buttons to choose Earth, Moon, or Mars. Difficulty changes the budget, available hardware, and event risk. Choose Solo or 2–4 players for hot-seat team roles, then select Start designing. Load a shared design accepts a code from another player. Mission design primer opens science terms and reference sources.'],
    ['2 · Workspace controls', 'All missions returns to the mission picker. Save design stores a named copy on this device. Compare with saved design shows how its mass, power, cost, data, and estimated science compare with the current build. Share design creates a copyable code. Reset design restores the mission’s default build.'],
    ['3 · Read the meters', 'Mass compares spacecraft mass with the selected rocket’s capacity. Power compares the spacecraft load with generation. Budget compares build cost with the mission allowance. Data compares instrument output with radio capacity. Schedule compares development time with the launch window. Science is an estimate against the mission target. Red means a constraint needs attention; amber means a tight margin. The right column shows the spacecraft, mass breakdown, orbit, and design checks.'],
    ['Instruments · Choose what to study', 'Click an instrument tile to add or remove it. You can also drag a tile into one of the six payload slots, move an installed instrument between slots, or drag it back to the tray. Use the separate ? button to open a centered, text-only details card with the component’s purpose and mass, power, data, and science values. Close details with ×, Escape, or a click on the shaded area.'],
    ['Spacecraft bus · Keep the payload working', 'Choose one structure, solar array, battery, pointing-control system, and propulsion system. Click a system card to select it. Its ? button opens the centered details card; close it with ×, Escape, or the shaded area. Structure affects the mass of the rest of the craft; arrays generate power; batteries carry energy through eclipses; pointing control aims instruments; propulsion provides maneuver capability. Each choice trades capability against mass, power, cost, or reliability.'],
    ['Comms & data · Send science home', 'Choose a radio and a flight computer. Radio capacity depends on the destination and available ground contact. The computer can compress or reduce data before transmission. Use the Data meter and each card’s rate to balance what instruments produce against what the spacecraft can return.'],
    ['Orbit & launch · Pick the route and rocket', 'Choose an orbit that suits the mission: altitude affects coverage, detail, contact time, and eclipses. Then choose a launcher that can reach that destination and carry the current mass. Cards show capacity, cost, reliability, and whether the craft fits. The ? button explains each option.'],
    ['Operations · Set mission duration and reserves', 'Use Planned operations to set how long the spacecraft works. Longer missions can return more science but cost more and may need more propellant. Cash reserve holds part of the budget for unexpected events. Ground team choices affect operating cost and recovery after problems.'],
    ['Teams · Switch seats and finish sign-off', 'In a team, use the player buttons to pass the device and switch the active role. Each seat can edit its assigned tabs and has its own design goals. A design change clears previous Ready votes. Every player must mark Ready before running the shared launch checks.'],
    ['Launch, flight, and debrief', 'Run launch checks to see blockers, warnings, and fixes; go back to adjust the design or launch when available. During flight, Pause/Play controls playback, Previous/Next step through events, Skip to end reveals the completed timeline, the speed menu changes pace, and the slider moves to any event. Skip to report opens the debrief immediately. In the debrief, Improve the design returns to the workspace, Fly again uses a new random seed, Copy challenge code shares the same design and flight seed, and All missions returns home.']
  ];
  const overlay = document.createElement('div');
  overlay.id = 'tutorial-overlay';
  overlay.innerHTML = '<button class="primer-backdrop" aria-label="Close tutorial"></button><section class="primer-panel tutorial-panel" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" tabindex="-1"><header class="primer-header"><div><span class="small">MISSION FORGE GUIDE</span><h2 id="tutorial-title">How to use Mission Forge</h2><p class="small mute">A walkthrough of the screens, controls, and spacecraft choices.</p></div><button class="btn" id="tutorial-close" aria-label="Close tutorial">×</button></header><div class="tutorial-grid">' + sections.map(section => '<article class="tutorial-card"><h3>' + section[0] + '</h3><p>' + section[1] + '</p></article>').join('') + '</div></section>';
  document.body.appendChild(overlay);
  const panel = overlay.querySelector('.tutorial-panel');
  const controls = MFUI.bindDialog(overlay, panel, () => overlay.remove(), { initialFocus: '#tutorial-close' });
  overlay.querySelector('.primer-backdrop').onclick = controls.close;
  overlay.querySelector('#tutorial-close').onclick = controls.close;
}

function showTabTour() {
  if (document.getElementById('tab-tour-overlay')) return;
  const startTab = S.tab;
  const steps = [
    ['Instruments', 'Select science instruments for the mission. Click a tile to add or remove it, drag it into one of the six payload slots, or use its ? button for component details. The instrument choices set science potential and add mass, power use, cost, and data.'],
    ['Spacecraft bus', 'Choose the structure, solar array, battery, pointing control, and propulsion. These support and power the payload, aim instruments, and provide maneuver capability. Each selection changes the live resource meters.'],
    ['Comms & data', 'Choose the radio and flight computer. The radio returns data to Earth; the computer can compress or reduce the data instruments produce. Compare the data meter with the radio capacity.'],
    ['Orbit & launch', 'Choose where the spacecraft flies, then a launcher that can reach the destination and carry its mass. Orbit affects observation coverage, ground contact, and eclipses; the cards show capacity, cost, and reliability.'],
    ['Operations', 'Set how long the spacecraft operates, how much budget to keep in reserve, and the ground team. Longer operations can earn more science but cost more; reserve funds help cover surprises.']
  ];
  const overlay = document.createElement('div');
  overlay.id = 'tab-tour-overlay';
  overlay.className = 'tab-tour-overlay';
  overlay.innerHTML = '<section class="tab-tour-card" role="dialog" aria-modal="true" aria-labelledby="tab-tour-title" aria-describedby="tab-tour-description" tabindex="-1"><header class="tab-tour-header"><div><span class="eyebrow" id="tab-tour-count"></span><h2 id="tab-tour-title"></h2></div><button class="info-close" type="button" id="tab-tour-close" aria-label="Close tab tour">×</button></header><p id="tab-tour-description"></p><div class="tab-tour-controls"><button class="btn" type="button" id="tab-tour-previous">Previous</button><button class="btn primary" type="button" id="tab-tour-next">Next</button></div></section>';
  document.body.appendChild(overlay);
  let step = 0;
  const panel = overlay.querySelector('.tab-tour-card');
  const close = () => { S.tab = startTab; renderTabs(); renderPanel(); refresh(); overlay.remove(); };
  const controls = MFUI.bindDialog(overlay, panel, close, { initialFocus: '#tab-tour-next' });
  const drawStep = () => {
    const [id, label] = TABS[step];
    S.tab = id;
    renderTabs(); renderPanel(); refresh();
    $('#tab-tour-count').textContent = 'TAB TOUR · ' + (step + 1) + ' OF ' + steps.length;
    $('#tab-tour-title').textContent = steps[step][0];
    $('#tab-tour-description').textContent = steps[step][1];
    $('#tab-tour-previous').disabled = step === 0;
    $('#tab-tour-next').textContent = step === steps.length - 1 ? 'Finish' : 'Next';
  };
  $('#tab-tour-close').onclick = controls.close;
  $('#tab-tour-previous').onclick = () => { if (step > 0) { step--; drawStep(); } };
  $('#tab-tour-next').onclick = () => { if (step === steps.length - 1) controls.close(); else { step++; drawStep(); } };
  overlay.onclick = event => { if (event.target === overlay) controls.close(); };
  drawStep();
}

document.addEventListener('click', event => {
  const trigger = event.target instanceof Element ? event.target.closest('[data-tutorial]') : null;
  if (trigger) showTutorial();
  const tour = event.target instanceof Element ? event.target.closest('[data-tab-tour]') : null;
  if (tour) showTabTour();
});

function scenCard(s) {
  return '<button class="scen" data-id="' + s.id + '" aria-pressed="' + (S.scId === s.id) + '">' + planetDot(s.body) + '<span class="pill">' + s.level + '</span><h3>' + s.name + '</h3><p class="small mute">' + s.pitch + '</p>' +
    '<dl><dt>World</dt><dd>' + BODIES[s.body].name + '</dd><dt>Budget</dt><dd>$' + fmt(s.budget) + 'M</dd><dt>Science goal</dt><dd>' + s.target + ' pts</dd><dt>Build window</dt><dd>' + (s.window === '-' || s.window === 99 ? 'none' : s.window + ' months') + '</dd></dl></button>';
}
function heroArt() {
  return '<svg viewBox="0 0 420 300" role="img" aria-label="Spacecraft orbiting a planet along a transfer path"><defs><radialGradient id="pg" cx="35%" cy="30%"><stop offset="0" stop-color="#9bd6ff"/><stop offset="1" stop-color="#2d6cd6"/></radialGradient></defs>' +
    '<g fill="none" stroke="var(--line)" stroke-width="1.4"><ellipse cx="210" cy="150" rx="190" ry="110"/><ellipse cx="210" cy="150" rx="140" ry="70" transform="rotate(-24 210 150)"/><ellipse cx="210" cy="150" rx="100" ry="38" transform="rotate(32 210 150)" stroke="var(--accent)"/></g>' +
    '<circle cx="210" cy="150" r="44" fill="url(#pg)"/><g transform="rotate(32 210 150)"><circle r="6" fill="var(--accent)"><animateMotion dur="9s" repeatCount="indefinite" path="M110,150 a100,38 0 1,0 200,0 a100,38 0 1,0 -200,0"/></circle></g>' +
    '<g font-family="IBM Plex Mono, monospace" font-size="10" fill="var(--mute)"><text x="14" y="30">LEO 500 km</text><text x="300" y="276">GEO 35,786 km</text><text x="330" y="60">TRANSFER</text></g></svg>';
}

/* ---------- Start / import ---------- */
function startMission() {
  S.sc = S.scId.indexOf('custom:') === 0 && S.custom ? buildScenario(S.custom.body, S.custom.objective, S.custom.options) : S.scId === 'sandbox' ? sandboxScenario(S.bodySand) : SCENARIOS.find(s => s.id === S.scId);
  S.df = DIFFS[S.diff]; S.d = defaultDesign(S.sc); S.seat = 0; S.tab = 'instruments'; S.ready = seats().map(() => false); S.showCode = false; S.last = null;
  S.screen = 'work'; renderWork();
  if (S.diff === 'beginner' && S.players === 1 && !lsGet('mf-guide-seen')) showFirstMissionGuide();
}

function savedDesigns() {
  const x = lsGet('mf-designs'), keys = ['mass', 'power', 'load', 'budget', 'data', 'downlink', 'science'];
  if (!Array.isArray(x)) return [];
  return x.filter(item => item && typeof item === 'object' && Number.isFinite(+item.id) && typeof item.name === 'string' &&
    item.metrics && typeof item.metrics === 'object' && keys.every(k => Number.isFinite(+item.metrics[k])));
}
function saveCurrentDesign() {
  const name = prompt('Name this design:', S.sc.name + ' design');
  if (!name || !name.trim()) return;
  recompute();
  const list = savedDesigns();
  list.unshift({ id: Date.now(), name: name.trim().slice(0, 50), scenario: S.sc.name, body: S.sc.body, design: JSON.parse(JSON.stringify(S.d)), metrics: { mass: S.m.wet, power: S.m.genW, load: S.m.loadW, budget: S.m.cost, data: S.m.dataNeed, downlink: S.m.downlink, science: S.m.sciPotential }, saved: new Date().toLocaleDateString() });
  $('#savemsg').textContent = lsSet('mf-designs', list.slice(0, 12)) ? 'Saved on this device.' : 'Could not save: browser storage is unavailable or full.';
}
function compareSavedDesign() {
  const select = $('#compare-design');
  if (!select || !select.value) return;
  const old = savedDesigns().find(x => String(x.id) === select.value);
  if (!old) return;
  recompute(); const a = old.metrics, b = { mass: S.m.wet, power: S.m.genW, load: S.m.loadW, budget: S.m.cost, data: S.m.dataNeed, downlink: S.m.downlink, science: S.m.sciPotential };
  const rows = [['Launch mass', fmt(a.mass) + ' kg', fmt(b.mass) + ' kg'], ['Power generated / load', fmt(a.power) + ' / ' + fmt(a.load) + ' W', fmt(b.power) + ' / ' + fmt(b.load) + ' W'], ['Build cost', '$' + fmt(a.budget) + 'M', '$' + fmt(b.budget) + 'M'], ['Data generated / downlink', fmt(a.data) + ' / ' + fmt(a.downlink) + ' Gbit/day', fmt(b.data) + ' / ' + fmt(b.downlink) + ' Gbit/day'], ['Potential science', fmt(a.science, 1), fmt(b.science, 1)]];
  $('#compare-result').innerHTML = '<div class="card tablewrap" style="margin-top:10px"><table class="hof"><tr><th>' + MFUI.escapeHtml(old.name) + '</th><th>Saved</th><th>Current design</th></tr>' + rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</table><p class="small mute" style="margin-top:8px">Saved design: ' + MFUI.escapeHtml(old.scenario || 'Unknown mission') + ', ' + MFUI.escapeHtml(old.saved || 'Unknown date') + '. Current mission: ' + S.sc.name + '. Science is a design estimate; mission simulation may differ.</p></div>';
}
function showFirstMissionGuide() {
  const steps = [
    ['1 · Start with the objective', 'Your mission has science goals and requirements. Choose instruments that address those goals; each instrument also adds mass, power demand, cost, and data.'],
    ['2 · Watch the resource meters', 'Use the live meters and spacecraft panel to check mass, power, budget, data, schedule, and science. A strong design balances these limits instead of maximizing one number.'],
    ['3 · Choose orbit and launch', 'Orbit affects instrument performance, ground contact, and mission lifetime. Check that your selected rocket can carry the spacecraft to that destination.'],
    ['4 · Review, then fly', 'Run launch checks when ready. After the simulation, the debrief explains resource bottlenecks and requirements you can improve.']
  ];
  let i = 0, dialogBinding = null;
  let box = document.getElementById('first-guide');
  if (!box) { box = document.createElement('div'); box.id = 'first-guide'; document.body.appendChild(box); }
  const close = () => { if (dialogBinding) dialogBinding.dispose(); box.remove(); lsSet('mf-guide-seen', true); };
  const draw = () => {
    if (dialogBinding) dialogBinding.dispose();
    box.innerHTML = '<button class="primer-backdrop" aria-label="Close guide"></button><section class="primer-panel" role="dialog" aria-modal="true" aria-labelledby="guide-title" tabindex="-1"><span class="small">OPTIONAL FIRST-MISSION GUIDE · ' + (i + 1) + ' / ' + steps.length + '</span><h2 id="guide-title" style="margin-top:8px">' + steps[i][0] + '</h2><p style="margin-top:10px">' + steps[i][1] + '</p><div class="row" style="margin-top:18px"><button class="btn" id="guide-skip">Skip guide</button><button class="btn primary" id="guide-next">' + (i === steps.length - 1 ? 'Finish' : 'Next') + '</button></div></section>';
    const dialog = box.querySelector('.primer-panel');
    dialogBinding = MFUI.bindDialog(box, dialog, close, { initialFocus: '#guide-next' });
    box.querySelector('.primer-backdrop').onclick = dialogBinding.close;
    box.querySelector('#guide-skip').onclick = dialogBinding.close;
    box.querySelector('#guide-next').onclick = () => { if (++i >= steps.length) dialogBinding.close(); else draw(); };
  };
  draw();
}
function encodeDesign(seed) { return btoa(JSON.stringify({ s: S.sc.custom ? 'custom' : S.sc.id, b: S.sc.body, o: S.sc.objective || null, options: S.sc.custom ? S.sc.options : null, f: S.df.id, d: S.d, sd: seed || 0 })); }
function importCode(text, fromHome) {
  const msg = $('#codemsg');
  try {
    const o = JSON.parse(atob(text.trim()));
    const sid = o.s, sc = sid === 'custom' ? buildScenario(o.b, o.o, o.options) : sid === 'sandbox' ? sandboxScenario(o.b in BODIES ? o.b : 'earth') : SCENARIOS.find(s => s.id === sid);
    if (!sc) throw new Error('unknown mission');
    const base = defaultDesign(sc), d = Object.assign({}, base);
    const okPart = (arr, id) => arr.some(p => p.id === id);
    ['structure:STRUCT', 'array:ARRAY', 'battery:BATT', 'adcs:ADCS', 'prop:PROP', 'comm:COMM', 'obc:OBC', 'team:TEAMS', 'launcher:LAUNCHERS'].forEach(pair => {
      const [k, n] = pair.split(':'); const arr = { STRUCT, ARRAY, BATT, ADCS, PROP, COMM, OBC, TEAMS, LAUNCHERS }[n]; if (okPart(arr, o.d[k])) d[k] = o.d[k];
    });
    if (ORBITS[sc.body].some(x => x.id === o.d.orbit)) d.orbit = o.d.orbit;
    d.inst = (Array.isArray(o.d.inst) ? o.d.inst : []).filter(id => INSTR.some(i => i.id === id)).slice(0, 6);
    d.life = clamp(+o.d.life || base.life, 6, 36); d.reserve = clamp(+o.d.reserve || 0, 0, 25);
    S.scId = sc.id; if (sc.custom) S.custom = { body: sc.body, objective: sc.objective, options: sc.options }; if (sc.id === 'sandbox') S.bodySand = sc.body; S.diff = DIFFS[o.f] ? o.f : S.diff;
    S.sc = sc; S.df = DIFFS[S.diff]; S.d = d; S.seat = 0; S.tab = 'instruments'; S.ready = seats().map(() => false); S.showCode = false; S.challengeSeed = (+o.sd > 0 ? Math.floor(+o.sd) : 0); S.screen = 'work'; renderWork();
  } catch (e) { if (msg) msg.textContent = 'That code did not load. Copy the whole code and try again.'; }
}

/* ---------- Workspace ---------- */
const TABS = [['instruments', 'Instruments'], ['bus', 'Spacecraft bus'], ['comms', 'Comms & data'], ['orbit', 'Orbit & launch'], ['ops', 'Operations']];
const CONCEPT = {
  instruments: ['Science costs resources.', 'Every instrument returns science, but it also adds mass, draws power, costs money and creates data that must fit through your radio. Different instruments are good at different worlds.'],
  bus: ['The bus carries everything.', 'Mass is the master variable. The heavier the spacecraft, the more fuel it needs, and fuel itself has to be lifted (the rocket equation). Panels must feed the instruments, and a battery must carry them through eclipses.'],
  comms: ['Data has to get home.', 'Radio speed falls steeply with distance, and you can only talk to Earth while a ground station sees you. Compressing or filtering on board shrinks what has to be sent.'],
  orbit: ['Where you fly sets what you see.', 'Low orbits see fine detail but cover less ground and lose sight of Earth quickly. High orbits see more at once, with coarser detail. A rocket’s capacity depends on where it is going, not only how big it is.'],
  ops: ['Time is money.', 'Longer operations return more science, but every month needs a ground crew. A reserve is cash you hope not to spend; it pays for the surprises that come with every real mission.']
};
function recompute() { S.m = evaluate(S.d, S.sc, S.df); }
function toggleInstrument(id) { if (!canEdit('instruments')) return; if (S.room) { sendRoomAction({ type: 'toggle-instrument', id }); return; } const n = S.d.inst.indexOf(id); if (n >= 0) S.d.inst.splice(n, 1); else if (S.d.inst.length < 6) S.d.inst.push(id); S.ready = seats().map(() => false); recompute(); renderTabs(); renderPanel(); refresh(); $$('#panel [data-inst]').find(b => b.dataset.inst === id)?.focus(); }
function renderWork() {
  recompute();
  const sc = S.sc;
  app().innerHTML =
    '<div class="top"><div class="brand">' + MARK + 'Mission Forge</div><div class="row">' + TUTORIAL_BUTTON + TAB_TOUR_BUTTON + roomControls() + '<button class="btn ghost" id="home">All missions</button><button class="btn" id="save-design">Save design</button><button class="btn" id="share">Share design</button><button class="btn" id="reset">Reset design</button></div></div>' +
    '<div class="card brief"><div><div class="row">' + planetDot(sc.body) + '<div><h2>' + sc.name + '</h2><span class="small mute">' + sc.level + ' mission · ' + BODIES[sc.body].name + ' · ' + S.df.name + ' difficulty · ' + (S.players === 1 ? 'solo' : S.players + ' players') + '</span></div></div><p style="margin-top:8px">' + sc.brief + '</p></div>' +
    '<div><h4>Requirements</h4><ul class="reqs" id="reqs"></ul></div></div>' +
    '<div id="sharebox"></div><div class="small mute" id="savemsg" aria-live="polite"></div><div class="meters" id="meters"></div>' +
    '<div class="card" style="margin:12px 0"><div class="row"><label for="compare-design"><b>Compare with saved design</b></label><select id="compare-design"><option value="">Choose a saved design</option>' + savedDesigns().filter(x => x.body === sc.body).map(x => '<option value="' + x.id + '">' + MFUI.escapeHtml(x.name) + ' · ' + MFUI.escapeHtml(x.scenario || 'Unknown mission') + '</option>').join('') + '</select><button class="btn" id="compare-now">Compare</button></div><div id="compare-result"></div></div>' +
    (S.players > 1 ? '<div class="seats" id="seats"></div>' : '') +
    '<div class="work"><div><div class="tabs" role="tablist" id="tabs"></div><div id="panel"></div>' +
    '<div class="launchbar"><div id="launchmsg" class="small"></div><button class="btn primary" id="launch">Run launch checks</button></div></div>' +
    '<aside class="aside" id="aside"></aside></div>';
  $('#home').onclick = () => { S.screen = 'home'; renderHome(); };
  attachRoomControls();
  $('#save-design').onclick = saveCurrentDesign;
  $('#compare-now').onclick = compareSavedDesign;
  $('#reset').onclick = () => { if (S.room) { sendRoomAction({ type: 'reset' }); return; } S.d = defaultDesign(sc); S.ready = seats().map(() => false); renderWork(); };
  $('#share').onclick = () => {
    const box = $('#sharebox');
    if (box.innerHTML) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="card" style="margin-bottom:12px"><p class="small mute">Copy this code and send it to a friend. They can load it from the home screen, then fly or tweak your design.</p><textarea class="codebox" id="code" readonly aria-label="Design code">' + encodeDesign() + '</textarea><div class="row" style="margin-top:8px"><button class="btn" id="copycode">Copy code</button><span class="small mute" id="codemsg"></span></div></div>';
    $('#copycode').onclick = () => { const t = $('#code'); t.select(); let p; try { p = navigator.clipboard.writeText(t.value); } catch (e) { p = null; } if (p && p.then) p.then(() => { $('#codemsg').textContent = 'Copied.'; }, () => { $('#codemsg').textContent = 'Select the text and copy it.'; }); else $('#codemsg').textContent = 'Select the text and copy it.'; };
  };
  $('#launch').onclick = () => openLaunch();
  renderTabs(); renderPanel(); refresh(); MFUI.focusHeading();
}
function renderTabs() {
  $('#tabs').setAttribute('aria-label', 'Mission design sections');
  $('#tabs').innerHTML = TABS.map(t => '<button class="tab" id="tab-' + t[0] + '" role="tab" aria-controls="panel" tabindex="' + (S.tab === t[0] ? '0' : '-1') + '" aria-selected="' + (S.tab === t[0]) + '" data-t="' + t[0] + '">' + (S.sc.type === 'flyby' && t[0] === 'orbit' ? 'Trajectory & encounter' : t[1]) + (S.players > 1 && mySeat().domains.includes(t[0]) ? '<span class="own">yours</span>' : '') + '</button>').join('');
  $$('#tabs .tab').forEach(b => {
    const choose = () => { S.tab = b.dataset.t; renderTabs(); renderPanel(); $('#tabs [aria-selected="true"]').focus(); };
    b.onclick = choose;
    b.onkeydown = e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const tabs = $$('#tabs .tab'), here = tabs.indexOf(b);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (here + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      S.tab = tabs[next].dataset.t; renderTabs(); renderPanel(); $('#tabs [aria-selected="true"]').focus();
    };
  });
  if (S.players > 1) {
    $('#seats').innerHTML = seats().map((s, i) => {
      const remote = S.room && S.room.state && S.room.state.roles[i];
      const status = S.room ? (remote && remote.connected ? 'connected' : remote && remote.claimed ? 'reconnecting' : 'open') : (S.ready[i] ? 'ready' : 'not ready');
      return '<button class="seat" data-i="' + i + '" aria-pressed="' + (i === S.seat) + '"' + (S.room && i !== S.seat ? ' disabled' : '') + '><b>Player ' + (i + 1) + ' · ' + s.name + (i === S.seat && S.room ? ' · you' : '') + '</b><small>Owns: ' + s.domains.map(d => DOMAIN_NAME[d]).join(', ') + ' · ' + status + '</small></button>';
    }).join('');
    $$('#seats .seat').forEach(b => b.onclick = () => { if (S.room) return; S.seat = +b.dataset.i; renderTabs(); renderPanel(); refresh(); $('#seats .seat[aria-pressed="true"]').focus(); });
  }
}
function pick(k, id) { if (!canEdit(domainOfKey(k))) return; if (S.room) { sendRoomAction({ type: 'pick', key: k, id }); return; } S.d[k] = id; S.ready = seats().map(() => false); recompute(); if (S.players > 1) renderTabs(); renderPanel(); refresh(); }
function domainOfKey(k) { return { inst: 'instruments', structure: 'bus', array: 'bus', battery: 'bus', adcs: 'bus', prop: 'bus', comm: 'comms', obc: 'comms', orbit: 'orbit', launcher: 'orbit', life: 'ops', reserve: 'ops', team: 'ops' }[k]; }

function partCard(k, p, extra, stats) {
  const sel = S.d[k] === p.id, lock = !canEdit(domainOfKey(k));
  const media = k === 'orbit' ? '<span class="orbit-path-art" aria-hidden="true"></span>' : hardwarePhotoMarkup(systemPhoto(k), p.name);
  return '<div class="system-card-wrap"><button class="system-photo-card' + (sel ? ' selected' : '') + '" data-k="' + k + '" data-id="' + p.id + '" aria-pressed="' + sel + '"' + (lock ? ' disabled' : '') + '><span class="system-photo' + (k === 'orbit' ? ' orbit-photo' : '') + '">' + media + '</span><b>' + p.name + '</b></button><button class="system-help" type="button" data-system-info="' + k + ':' + p.id + '" aria-label="Details about ' + p.name + '">?</button><span class="system-stats" hidden data-stats="' + k + ':' + p.id + '">' + stats + (extra || '') + '</span></div>';
}
function lockBar(dom) {
  if (canEdit(dom)) return '';
  const o = ownerOf(dom); return '<div class="lockbar">This tab belongs to <b>' + o.name + '</b>. Switch seats to edit it, or ask that player for a change. What you can see here still affects your goals.</div>';
}
function hintFor(dom) {
  if (!S.df.hints) return '';
  const sc = S.sc, bk = BODIES[sc.body].key; let t = '';
  if (dom === 'instruments') { const best = INSTR.filter(i => (S.df.maxTier >= i.tier)).map(i => ({ i, v: i.sci[bk] / i.cost })).sort((a, b) => b.v - a.v)[0].i; t = 'Look at the science bar on each card. For this mission, ' + best.name + ' gives the most science per dollar. Try two or three instruments, then watch the Radio and Power meters.'; }
  if (dom === 'bus') t = 'Start with the green and red marks on the right. If Power is red, enlarge the array. If Battery is red, you need a bigger battery for eclipses.';
  if (dom === 'comms') t = 'If the data meter is nearly full, try a faster radio or a smarter computer. Both lose nothing in science.';
  if (dom === 'orbit') t = 'First choose the orbit that suits your instruments, then the smallest rocket whose capacity (shown on each card) still clears your mass.';
  if (dom === 'ops') t = 'Aim to keep at least 8-10% reserve. It looks wasteful until something breaks.';
  return '<div class="hint"><b>Hint.</b> ' + t + '</div>';
}
function renderPanel() {
  const d = S.d, df = S.df, m = S.m, bk = BODIES[S.sc.body].key, dom = S.tab; let h = '';
  const concept = S.sc.type === 'flyby' && dom === 'orbit' ? ['Trajectory & encounter.', 'A flyby has no orbit insertion. Choose the closest path proxy for pointing, eclipse, and radio contact; the spacecraft records a brief high-rate burst and keeps coasting.'] : CONCEPT[dom];
  h += '<div class="concept"><b>' + concept[0] + '</b> ' + concept[1] + '</div>' + hintFor(dom) + lockBar(dom);
  if (dom === 'instruments') {
    h += '<div class="assembly-board"><div class="assembly-head"><div><span class="eyebrow">PAYLOAD INTEGRATION</span><h3>Spacecraft assembly bay</h3><p class="small mute">Drag an instrument into an open slot. Drag a mounted instrument back to the tray to remove it.</p></div><span class="pill">' + d.inst.length + ' / 6 installed</span></div><div class="assembly-stage"><div class="array-wing"></div><div class="bus-core"><span class="bus-label">MISSION<br>BUS<small>' + fmt(m.dry) + ' kg dry</small></span></div><div class="array-wing"></div><div class="payload-bay" id="payload-bay">' + Array.from({ length: 6 }, (_, n) => { const item = d.inst[n] && INSTR.find(i => i.id === d.inst[n]); return '<div class="payload-slot" data-slot="' + n + '"' + (item ? ' draggable="true" data-mounted="' + item.id + '"' : '') + '>' + (item ? '<b>' + item.name + '</b><small>' + item.mass + ' kg · ' + item.power + ' W</small>' : '<span>+' + (n + 1) + '</span><small>payload slot</small>') + '</div>'; }).join('') + '</div></div><div class="assembly-meta"><span>Orbit · ' + m.orbit.name + '</span><span>Launch · ' + m.launcher.name + '</span><span>Wet mass · ' + fmt(m.wet) + ' kg</span></div></div><p class="small mute" style="margin:14px 0 8px">Parts tray · drag or click to install · up to 6 payloads</p><div class="parts" id="instrument-tray">' +
      INSTR.filter(i => i.tier <= df.maxTier || d.inst.includes(i.id)).map(i => {
        const sel = d.inst.includes(i.id), lock = !canEdit('instruments'), val = i.sci[bk], fit = m.orbit.fit[i.kind];
        return '<div class="component-tile-wrap"><button class="component-tile' + (sel ? ' installed' : '') + '" type="button" draggable="' + !lock + '" data-inst="' + i.id + '" aria-pressed="' + sel + '"' + (lock ? ' disabled' : '') + '><span class="component-photo hardware-photo-frame">' + hardwarePhotoMarkup(instrumentPhoto(i.kind), i.name) + '<span class="tile-drag">' + (sel ? 'INSTALLED' : 'DRAG') + '</span></span><b class="component-name">' + i.name + '</b></button><button class="instrument-help" type="button" data-inst-info="' + i.id + '" aria-label="Details about ' + i.name + '">?</button></div>';
      }).join('') + '</div>';
  }
  if (dom === 'bus') {
    h += '<h4 class="group">Structure</h4><div class="parts">' + avail(STRUCT).map(p => partCard('structure', p, '', chip('adds', Math.round(p.frac * 100) + '% mass') + chip('cost', '$' + p.cost + 'M') + (p.rad ? chip('shields', 'radiation') : ''))).join('') + '</div>' +
      '<h4 class="group">Solar array</h4><div class="parts">' + avail(ARRAY).map(p => partCard('array', p, '', chip('output', p.w + ' W') + chip('mass', p.mass + ' kg') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>' +
      '<h4 class="group">Battery</h4><div class="parts">' + avail(BATT).map(p => partCard('battery', p, '', chip('store', p.wh + ' Wh') + chip('mass', p.mass + ' kg') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>' +
      '<h4 class="group">Pointing control</h4><div class="parts">' + avail(ADCS).map(p => partCard('adcs', p, '', chip('accuracy', p.acc + '°') + chip('mass', p.mass + ' kg') + chip('power', p.power + ' W') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>' +
      '<h4 class="group">Propulsion</h4><div class="parts">' + avail(PROP).map(p => partCard('prop', p, '', chip('efficiency', p.isp + ' s') + chip('mass', p.mass + ' kg') + (p.power ? chip('power', p.power + ' W') : '') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>';
  }
  if (dom === 'comms') {
    h += '<h4 class="group">Radio</h4><div class="parts">' + avail(COMM).map(p => partCard('comm', p, '', chip('rate here', p.rate[bk] + ' Mbps') + chip('mass', p.mass + ' kg') + chip('power', p.power + ' W') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>' +
      '<h4 class="group">Flight computer</h4><div class="parts">' + avail(OBC).map(p => partCard('obc', p, '', chip('squeezes', p.comp + '×') + chip('mass', p.mass + ' kg') + chip('power', p.power + ' W') + chip('cost', '$' + p.cost + 'M'))).join('') + '</div>';
  }
  if (dom === 'orbit') {
    h += '<h4 class="group">' + (S.sc.type === 'flyby' ? 'Flyby path · encounter geometry' : 'Orbit around ' + BODIES[S.sc.body].name.replace('the ', '')) + '</h4><div class="parts">' + ORBITS[S.sc.body].map(o => partCard('orbit', o, '', chip(o.alt, '') + chip('ground contact', o.contact + ' min/day') + chip('eclipse', Math.round(o.eclipseH / o.period * 100) + '% of orbit'))).join('') + '</div>' +
      '<h4 class="group">Launch vehicle</h4><div class="parts">' + LAUNCHERS.map(L => { const cap = L.cap[m.orbit.dest], ok = cap >= m.wet; return partCard('launcher', L, '', chip('lifts', cap ? fmt(cap) + ' kg' : 'cannot reach') + chip('to', DEST_NAME[m.orbit.dest]) + chip('cost', '$' + L.cost + 'M') + chip('reliable', fmt(L.rel * 100, 1) + '%') + '<span class="pill ' + (cap === 0 ? 'bad' : ok ? 'ok' : 'bad') + '">' + (cap === 0 ? 'cannot reach' : ok ? 'fits ' + fmt(m.wet) + ' kg' : 'too small') + '</span>'); }).join('') + '</div>';
  }
  if (dom === 'ops') {
    const lk = !canEdit('ops') ? ' disabled' : '';
    h += (S.sc.type === 'flyby' ? '<div class="sliderbox"><b>Encounter window</b>: ' + S.sc.encounterDays + ' days<p class="small mute">The spacecraft observes during one brief pass. It does not enter orbit or stay for months; the main trade is the data burst against buffer, compression, and downlink capacity.</p></div>' : '<div class="sliderbox"><label for="life"><b>Planned operations</b>: <span class="num" id="lifev">' + d.life + ' months</span></label><input type="range" id="life" min="6" max="36" step="1" value="' + d.life + '"' + lk + '><p class="small mute">Longer life earns more science, needs more fuel for orbit upkeep, and costs ground-team money each month.</p></div>') +
      '<div class="sliderbox"><label for="reserve"><b>Cash reserve</b>: <span class="num" id="resv">' + d.reserve + '% of build cost</span></label><input type="range" id="reserve" min="0" max="25" step="1" value="' + d.reserve + '"' + lk + '><p class="small mute">Money held back for surprises. It does nothing unless something goes wrong.</p></div>' +
      '<h4 class="group">Ground team</h4><div class="parts">' + TEAMS.map(p => partCard('team', p, '', chip('cost', '$' + p.cost + 'M/month') + chip('recovery', p.rec === 1 ? 'normal' : p.rec < 1 ? 'faster' : 'slower'))).join('') + '</div>';
  }
  $('#panel').setAttribute('role', 'tabpanel');
  $('#panel').setAttribute('aria-labelledby', 'tab-' + S.tab);
  $('#panel').setAttribute('tabindex', '0');
  $('#panel').innerHTML = h;
  $$('#panel [data-k]').forEach(b => b.onclick = () => pick(b.dataset.k, b.dataset.id));
  $$('#panel [data-system-info]').forEach(b => b.onclick = e => { e.stopPropagation(); const [key, id] = b.dataset.systemInfo.split(':'); const p = ({ structure: STRUCT, array: ARRAY, battery: BATT, adcs: ADCS, prop: PROP, comm: COMM, obc: OBC, orbit: ORBITS[S.sc.body], launcher: LAUNCHERS, team: TEAMS })[key].find(x => x.id === id); const s = $('[data-stats="' + key + ':' + id + '"]'); showPartInfo(key, p, s ? s.innerHTML : ''); });
  $$('#panel [data-inst]').forEach(b => b.onclick = () => toggleInstrument(b.dataset.inst));
  $$('#panel [data-inst-info]').forEach(b => b.onclick = e => { e.stopPropagation(); showComponentInfo(INSTR.find(x => x.id === b.dataset.instInfo)); });
  $$('#panel [data-inst]').forEach(b => b.ondragstart = e => { e.dataTransfer.setData('text/plain', b.dataset.inst); e.dataTransfer.effectAllowed = 'copy'; });
  const bay = $('#payload-bay');
  if (bay) {
    bay.ondragover = e => { e.preventDefault(); bay.classList.add('drop-ready'); };
    bay.ondragleave = e => { if (!bay.contains(e.relatedTarget)) bay.classList.remove('drop-ready'); };
    bay.ondrop = e => { e.preventDefault(); bay.classList.remove('drop-ready'); };
    $$('#payload-bay [data-slot]').forEach(el => {
      el.ondragover = e => { e.preventDefault(); el.classList.add('slot-target'); };
      el.ondragleave = () => el.classList.remove('slot-target');
      if (el.dataset.mounted) el.ondragstart = e => { e.dataTransfer.setData('text/plain', 'slot:' + el.dataset.slot); e.dataTransfer.effectAllowed = 'move'; };
      el.ondrop = e => {
        e.preventDefault(); el.classList.remove('slot-target');
        const raw = e.dataTransfer.getData('text/plain'), target = +el.dataset.slot;
        const slots = Array(6).fill(null); S.d.inst.forEach((x, n) => { slots[n] = x; });
        if (raw.startsWith('slot:')) { const from = +raw.slice(5); if (from !== target && slots[from]) [slots[from], slots[target]] = [slots[target], slots[from]]; }
        else { const id = raw.replace(/^instrument:/, ''); if (INSTR.some(x => x.id === id)) { const from = slots.indexOf(id); if (from >= 0) slots[from] = null; slots[target] = id; } }
        const payload = slots.filter(Boolean);
        if (S.room) { sendRoomAction({ type: 'payload', ids: payload }); return; }
        S.d.inst = payload; S.ready = seats().map(() => false); recompute(); renderTabs(); renderPanel(); refresh();
      };
    });
  }
  const tray = $('#instrument-tray');
  if (tray) { tray.ondragover = e => e.preventDefault(); tray.ondrop = e => { const raw = e.dataTransfer.getData('text/plain'); if (raw.startsWith('slot:')) { e.preventDefault(); const n = +raw.slice(5), payload = S.d.inst.filter((_, i) => i !== n); if (S.room) { sendRoomAction({ type: 'payload', ids: payload }); return; } S.d.inst = payload; S.ready = seats().map(() => false); recompute(); renderTabs(); renderPanel(); refresh(); } }; }
  const life = $('#life'), res = $('#reserve');
  if (life) { life.oninput = () => { $('#lifev').textContent = life.value + ' months'; if (!S.room) { d.life = +life.value; S.ready = seats().map(() => false); recompute(); refresh(); } }; life.onchange = () => { if (S.room) sendRoomAction({ type: 'operation', key: 'life', value: life.value }); }; }
  if (res) { res.oninput = () => { $('#resv').textContent = res.value + '% of build cost'; if (!S.room) { d.reserve = +res.value; S.ready = seats().map(() => false); recompute(); refresh(); } }; res.onchange = () => { if (S.room) sendRoomAction({ type: 'operation', key: 'reserve', value: res.value }); }; }
}

/* ---------- live side panels ---------- */
function meterCell(k, v, ratio, level) { return '<div class="meter"><div class="k"><span>' + k + '</span></div><div class="v">' + v + '</div><div class="bar ' + (level === 'ok' ? '' : level) + '"><i style="width:' + clamp(ratio * 100, 2, 100) + '%"></i></div></div>'; }
const lvl = (bad, warn) => bad ? 'bad' : warn ? 'warn' : 'ok';
function refresh() {
  const m = S.m, sc = S.sc;
  const metricCell = (domain, title, value, ratio, level) => S.room && !canEditDomain(S.players, S.seat, domain) ? meterCell(title, 'Private to ' + ownerOf(domain).name, .22, 'info') : meterCell(title, value, ratio, level);
  $('#meters').innerHTML =
    metricCell('bus', 'Mass', fmt(m.wet) + ' / ' + (m.cap ? fmt(m.cap) : '0') + ' kg', m.cap ? m.wet / m.cap : 1, lvl(m.massMargin < 0, m.massMargin < 0.05)) +
    metricCell('bus', 'Power', fmt(m.loadW) + ' / ' + fmt(m.genW) + ' W', m.genW ? m.loadW / m.genW : 1, lvl(m.powerMargin < 0 || m.battOK < 1, m.powerMargin < 0.1)) +
    metricCell('ops', 'Budget', '$' + fmt(m.cost) + ' / ' + fmt(m.budget) + 'M', m.cost / m.budget, lvl(m.cost > m.budget, m.cost > m.budget * 0.92)) +
    metricCell('comms', 'Data', fmt(m.dataNeed) + ' / ' + fmt(m.downlink) + ' Gb', m.downlink ? m.dataNeed / m.downlink : 1, lvl(m.dataRatio < 0.7, m.dataRatio < 0.95)) +
    metricCell('orbit', 'Schedule', fmt(m.dev, 1) + ' / ' + m.win + ' mo', m.dev / m.win, lvl(m.slip > 0, m.dev > m.win - 3)) +
    metricCell('instruments', 'Science', fmt(m.sciPotential) + ' / ' + sc.target, m.sciPotential / sc.target, m.sciPotential >= sc.target ? 'ok' : m.sciPotential >= sc.target * 0.6 ? 'warn' : 'bad');
  $('#reqs').innerHTML = sc.reqs.length ? reqResults(m, sc).map(r => '<li>' + pillFor(r.pass ? 'ok' : 'bad') + '<span>' + r.text + (r.pass ? '' : '<small class="req-cause">' + MFUI.escapeHtml(r.cause) + '</small>') + '</span></li>').join('') : '<li><span class="mute">No requirements in the sandbox.</span></li>';
  const mb = m.massBreak.filter(x => x.v > 0.01), tot = mb.reduce((s, x) => s + x.v, 0) || 1;
  const checks = designChecks(m, sc);
  let aside = '<div class="card"><h4>Your spacecraft</h4>' + craftSvg(m) + '</div>' +
    '<div class="card"><h4>Mass budget <span class="num" style="float:right;text-transform:none">' + fmt(m.wet) + ' kg</span></h4><div class="stack">' + mb.map(x => '<span style="width:' + (x.v / tot * 100) + '%;background:var(--c' + x.c + ')" title="' + x.k + '"></span>').join('') + '</div><div class="legend">' + mb.map(x => '<span><span><i style="background:var(--c' + x.c + ')"></i>' + x.k + '</span><b>' + fmt(x.v) + '</b></span>').join('') + '</div></div>' +
    '<div class="card"><h4>' + m.orbit.name + '</h4>' + orbitSvg(m) + '<p class="small mute">' + m.orbit.note + '</p></div>' +
    '<div class="card"><h4>Design checks</h4><ul class="checks">' + checks.map(c => '<li>' + pillFor(c.level) + '<span><b>' + c.title + '</b><span class="mute">' + c.detail + '</span></span></li>').join('') + '</ul></div>';
  if (S.players > 1) {
    aside += '<div class="card"><h4>Team goals</h4>' + seats().map((st, i) => '<p class="small" style="margin-top:8px"><b>Player ' + (i + 1) + ' · ' + st.name + '</b></p><ul class="goals">' + seatGoals(st, m, sc).map(g => '<li>' + pillFor(g.pass ? 'ok' : 'warn') + '<span>' + g.text + '</span></li>').join('') + '</ul>').join('') + '<p class="small mute" style="margin-top:8px">Goals pull in different directions. Science wants more instruments, the engineer wants margin. Talk it through, then every player presses Ready.</p></div>';
    const tc = teamConflicts(m, sc), nm = dm => { const o = ownerOf(dm); return o ? 'Player ' + (seats().indexOf(o) + 1) + ' · ' + o.name : dm; };
    const budget = S.room && S.roleBudget;
    const tradeLog = (S.trades || []).slice().reverse().map(t => '<li><span><b>' + (seats()[t.from]?.name || 'Seat') + ' → ' + (seats()[t.to]?.name || 'Seat') + '</b>: ' + t.amount + ' ' + t.resource + (t.offer ? ' · ' + MFUI.escapeHtml(t.offer) : '') + ' <small>' + t.status + '</small></span>' + (S.room && t.to === S.seat && t.status === 'pending' ? '<span class="row"><button class="btn" data-trade="' + t.id + '" data-decision="accept">Accept</button><button class="btn" data-trade="' + t.id + '" data-decision="counter">Counter</button><button class="btn ghost" data-trade="' + t.id + '" data-decision="refuse">Refuse</button></span>' : '') + '</li>').join('');
    aside += '<div class="card"><h4>Negotiation board</h4>' + (tc.length ? '<ul class="checks">' + tc.map(c => '<li>' + pillFor('warn') + '<span><b>' + (nm(c.a) === nm(c.b) ? nm(c.a) : nm(c.a) + ' vs ' + nm(c.b)) + '</b><span class="mute">' + c.text + '</span></span></li>').join('') + '</ul>' : '<p class="small mute">No open conflicts. Your roles are pulling in the same direction.</p>') +
      (budget ? '<p class="small role-budget"><b>Your private role allowance:</b> ' + budget.massKg + ' kg · ' + budget.powerW + ' W · $' + budget.budgetM + 'M. Request a trade if your area needs more.</p>' : '') +
      (S.room ? '<form id="trade-form" class="trade-form"><label>Send to<select name="to">' + seats().map((st, i) => i !== S.seat && S.room.state.roles[i].claimed ? '<option value="' + i + '">Player ' + (i + 1) + ' · ' + st.name + '</option>' : '').join('') + '</select></label><label>Need<input name="amount" type="number" min="1" max="500" value="40" required></label><label>Resource<select name="resource"><option value="power">W power</option><option value="mass">kg mass</option><option value="budget">$M budget</option></select></label><label>Offer<input name="offer" maxlength="120" placeholder="I can reduce payload cost"></label><button class="btn" type="submit">Request trade</button></form>' : '<p class="small mute">Hot-seat negotiation is verbal. Create an online room to log requests and responses.</p>') +
      '<h5>Trade log</h5>' + (tradeLog ? '<ul class="trade-log">' + tradeLog + '</ul>' : '<p class="small mute">No requests yet.</p>') + '</div>';
  }
  $('#aside').innerHTML = aside;
  const tradeForm = $('#trade-form'); if (tradeForm) tradeForm.onsubmit = event => { event.preventDefault(); const form = new FormData(tradeForm); sendRoomAction({ type: 'trade-request', to: +form.get('to'), amount: +form.get('amount'), resource: form.get('resource'), offer: form.get('offer') }); };
  $$('#aside [data-trade]').forEach(button => button.onclick = () => sendRoomAction({ type: 'trade-response', id: +button.dataset.trade, decision: button.dataset.decision, amount: Math.max(1, Math.round(+S.trades.find(t => t.id === +button.dataset.trade)?.amount * 0.8 || 1)), offer: 'Counteroffer' }));
  const blocked = m.cap === 0 || m.massMargin < 0, lm = $('#launchmsg'), lb = $('#launch');
  if (S.players > 1) {
    const n = S.ready.filter(Boolean).length;
    lb.textContent = S.ready[S.seat] ? 'Withdraw ready' : 'Player ' + (S.seat + 1) + ' is ready'; lb.className = 'btn' + (S.ready[S.seat] ? '' : ' primary');
    lm.innerHTML = blocked ? '<b style="color:var(--bad)">The rocket cannot lift this spacecraft.</b> Fix mass before anyone can launch.' : S.room ? n === seats().length ? '<b style="color:var(--good)">Everyone is ready.</b> The server is starting the shared flight.' : n + ' of ' + seats().length + ' players ready. The server launches when every seat is ready.' : n === seats().length ? '<b style="color:var(--good)">Everyone is ready.</b> <button class="btn primary" id="go" style="margin-left:6px">Run launch checks</button>' : n + ' of ' + seats().length + ' players ready. Each player confirms when their area looks right.';
    lb.onclick = () => { if (S.room) { sendRoomAction({ type: 'ready', ready: !S.ready[S.seat] }); return; } S.ready[S.seat] = !S.ready[S.seat]; renderTabs(); refresh(); };
    const go = $('#go'); if (go) go.onclick = () => openLaunch(true);
  } else {
    lb.disabled = blocked; lb.textContent = 'Run launch checks'; lb.className = 'btn primary';
    lm.innerHTML = blocked ? '<b style="color:var(--bad)">The rocket cannot lift this spacecraft.</b> Choose a bigger rocket, a closer orbit or a lighter design.' : 'Ready when you are. You can launch with warnings and learn from what happens.';
    lb.onclick = () => openLaunch();
  }
}

/* ---------- drawings ---------- */
function craftSvg(m, inFlight) {
  const busW = clamp(46 + m.dry / 14, 50, 100), busH = clamp(38 + m.dry / 22, 40, 74), cx = 180, cy = 92, x0 = cx - busW / 2, y0 = cy - busH / 2;
  const wing = clamp(m.ar.w / 1800 * 74 + 16, 20, 92), wh = clamp(14 + m.ar.w / 90, 20, 40);
  const powerColor = m.powerMargin < 0 ? '#ff6e70' : m.powerMargin < .12 ? '#ffc45c' : '#43ddbd';
  const massColor = m.massMargin < 0 ? '#ff6e70' : m.massMargin < .1 ? '#ffc45c' : '#67e8f9';
  const cellCount = m.ar.id === 'ax' ? 8 : m.ar.id === 'as' ? 3 : 5;
  let s = '<svg viewBox="0 0 360 190" role="img" aria-label="Schematic of your spacecraft"><g stroke="var(--mute)" stroke-width="1.2">';
  s += '<path d="M24 92 Q43 22 302 28 L336 92 L302 156 Q43 162 24 92Z" fill="none" stroke="' + massColor + '" stroke-dasharray="5 4" opacity=".65"><title>' + m.launcher.name + ' payload fairing · ' + fmt(m.massMargin * 100) + '% lift margin</title></path>';
  [-1, 1].forEach(sd => {
    const wx = sd < 0 ? x0 - 10 - wing : x0 + busW + 10;
    s += '<line x1="' + (sd < 0 ? x0 : x0 + busW) + '" y1="' + cy + '" x2="' + (sd < 0 ? x0 - 10 : x0 + busW + 10) + '" y2="' + cy + '"/><rect class="array-panel ' + (sd < 0 ? 'array-left' : 'array-right') + '" x="' + wx + '" y="' + (cy - wh / 2) + '" width="' + wing + '" height="' + wh + '" rx="2" fill="' + powerColor + '" fill-opacity=".3" stroke="' + powerColor + '"><title>' + m.ar.name + ' · ' + m.ar.w + ' W · ' + m.ar.mass + ' kg · $' + m.ar.cost + 'M</title></rect>';
    for (let i = 1; i < cellCount; i++) s += '<line x1="' + (wx + wing * i / cellCount) + '" y1="' + (cy - wh / 2) + '" x2="' + (wx + wing * i / cellCount) + '" y2="' + (cy + wh / 2) + '" stroke-opacity=".6"/>';
  });
  s += '<rect x="' + x0 + '" y="' + y0 + '" width="' + busW + '" height="' + busH + '" rx="4" fill="var(--panel2)" stroke="' + massColor + '"><title>' + m.st.name + ' · dry bus ' + fmt(m.dry) + ' kg · $' + m.st.cost + 'M</title></rect>';
  const dish = m.co.id === 'dsh' ? 22 : 0;
  s += '<line x1="' + cx + '" y1="' + y0 + '" x2="' + cx + '" y2="' + (y0 - 14) + '"/><path d="M' + (cx - dish) + ' ' + (y0 - 14) + ' Q' + cx + ' ' + (y0 - 14 - dish * 0.9) + ' ' + (cx + dish) + ' ' + (y0 - 14) + ' Q' + cx + ' ' + (y0 - 14 + dish * 0.25) + ' ' + (cx - dish) + ' ' + (y0 - 14) + '" fill="var(--c3)" fill-opacity=".4"/>';
  if (m.ad.id === 'st') s += '<path d="M' + (x0 - 16) + ' ' + (cy - 4) + 'h10l6 4-6 4h-10z" fill="var(--warn)"><title>Star tracker and fine wheels · ' + m.ad.acc + '° pointing</title></path>';
  else if (m.ad.id === 'rw') s += '<circle cx="' + (x0 - 7) + '" cy="' + cy + '" r="6" fill="none" stroke="var(--warn)"><title>Reaction wheels · ' + m.ad.acc + '° pointing</title></circle>';
  else s += '<path d="M' + (x0 - 5) + ' ' + (cy - 10) + 'v20 M' + (x0 - 9) + ' ' + (cy - 10) + 'h8 M' + (x0 - 9) + ' ' + (cy + 10) + 'h8" stroke="var(--warn)"><title>Magnetorquer rods · ' + m.ad.acc + '° pointing</title></path>';
  const tankW = clamp(m.propKg / 9, 8, 26), tankX = x0 + busW + 12;
  if (m.propKg > .5) s += '<rect x="' + tankX + '" y="' + (cy - 9) + '" width="' + tankW + '" height="18" rx="5" fill="var(--c4)" fill-opacity=".5"><title>Propellant tank · ' + fmt(m.propKg) + ' kg</title></rect>';
  s += m.pr.electric ? '<rect x="' + (cx - 7) + '" y="' + (y0 + busH) + '" width="14" height="6" fill="var(--accent)"><title>Electric ion grid thruster · 450 W</title></rect>' : '<path d="M' + (cx - 7) + ' ' + (y0 + busH) + 'h14l-4 11h-6z" fill="var(--accent)" fill-opacity=".65"><title>' + m.pr.name + ' nozzle</title></path>';
  const n = m.inst.length, iw = Math.min(34, (busW + 40) / Math.max(1, n) - 4);
  const colors = { imaging: 'var(--c2)', radar: 'var(--c3)', ranging: 'var(--warn)', spectro: 'var(--good)', sounder: 'var(--accent)', mag: 'var(--mute)' };
  m.inst.forEach((i, k) => { const x = cx - (n * (iw + 4)) / 2 + k * (iw + 4) + 2, hh = clamp(8 + i.mass / 5, 10, 30), color = colors[i.kind] || 'var(--c2)'; s += '<rect x="' + x + '" y="' + (y0 + busH) + '" width="' + iw + '" height="' + hh + '" rx="2" fill="' + color + '" fill-opacity=".5"><title>' + i.name + ' · ' + i.mass + ' kg · ' + i.power + ' W · $' + i.cost + 'M</title></rect>'; });
  s += '</g><g font-family="IBM Plex Mono, monospace" font-size="9" fill="var(--mute)"><text x="5" y="182">' + m.ar.name.split(' ')[0] + ' · ' + m.ar.w + ' W</text><text x="180" y="182" text-anchor="middle">' + m.inst.length + ' payload · ' + (m.pr.electric ? 'ion grid' : 'nozzle') + '</text><text x="355" y="182" text-anchor="end">' + m.launcher.name + '</text></g>' + (inFlight ? '<path class="orbit-burn-flame" d="M' + (cx - 5) + ' ' + (y0 + busH + 4) + ' Q' + cx + ' ' + (y0 + busH + 34) + ' ' + (cx + 5) + ' ' + (y0 + busH + 4) + 'Z" fill="#ffad4c" opacity="0"/>' : '') + '</svg>';
  return s;
}
function orbitSvg(m) {
  const o = m.orbit, v = o.vis, polar = Math.abs(v.tilt) > 45, rx = polar ? Math.min(v.rx * 44, 96) : Math.min(v.rx * 50, 158), ry = polar ? Math.max(v.ry * 22, 26) : v.ry * 42, cx = 180, cy = 105, b = m.body;
  const dur = clamp(3 + o.period * 0.9, 4, 14), still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pth = 'M' + (cx - rx) + ',' + cy + ' a' + rx + ',' + ry + ' 0 1,0 ' + (2 * rx) + ',0 a' + rx + ',' + ry + ' 0 1,0 ' + (-2 * rx) + ',0';
  return '<svg viewBox="0 0 360 210" role="img" aria-label="' + o.name + ' diagram"><defs><radialGradient id="pg2" cx="35%" cy="30%"><stop offset="0" stop-color="' + b.col[1] + '"/><stop offset="1" stop-color="' + b.col[0] + '"/></radialGradient></defs>' +
    '<g transform="rotate(' + v.tilt + ' ' + cx + ' ' + cy + ')"><path d="' + pth + '" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="4 3"/>' + (still ? '<circle cx="' + (cx + rx) + '" cy="' + cy + '" r="5" fill="var(--accent)"/>' : '<circle r="5" fill="var(--accent)"><animateMotion dur="' + dur + 's" repeatCount="indefinite" path="' + pth + '"/></circle>') + '</g>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="30" fill="url(#pg2)"/><g font-family="IBM Plex Mono, monospace" font-size="10" fill="var(--mute)"><text x="8" y="14">' + o.alt + '</text><text x="8" y="204">period ' + (o.period < 3 ? Math.round(o.period * 60) + ' min' : fmt(o.period, 1) + ' h') + ' · contact ' + o.contact + ' min/day</text></g></svg>';
}
