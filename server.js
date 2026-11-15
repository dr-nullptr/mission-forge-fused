'use strict';

/* Dependency-free static server plus small in-memory SSE rooms for live team play. */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const root = path.resolve(__dirname);
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon'
};
const port = Number(process.env.PORT || 8000), host = process.env.HOST || '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be a whole number between 1 and 65535.');
  process.exit(1);
}

const dataSource = fs.readFileSync(path.join(root, 'src/data.js'), 'utf8');
const modelSource = fs.readFileSync(path.join(root, 'src/model.js'), 'utf8');
const MF = vm.runInNewContext(dataSource + '\n' + modelSource + '\n({ BODIES, SCENARIOS, OBJECTIVES, DIFFS, SEAT_SETS, INSTR, STRUCT, ARRAY, BATT, ADCS, PROP, COMM, OBC, TEAMS, LAUNCHERS, ORBITS, buildScenario, sandboxScenario, defaultMissionOptions, defaultDesign, evaluate, simulate, scoreMission, seatGoals, teamConflicts, designChecks, reqResults, canEditDomain, domainOfKey: key => ({ inst: "instruments", structure: "bus", array: "bus", battery: "bus", adcs: "bus", prop: "bus", comm: "comms", obc: "comms", orbit: "orbit", launcher: "orbit", team: "ops" })[key] })');
const rooms = new Map();
const roomMaxAgeMs = 4 * 60 * 60 * 1000;
const scoreFile = path.resolve(process.env.MF_SCORE_FILE || path.join(root, 'scores.json'));
let scoreRows = [];
const scoreRate = new Map();
try {
  const saved = JSON.parse(fs.readFileSync(scoreFile, 'utf8'));
  if (Array.isArray(saved)) scoreRows = saved.filter(x => x && typeof x.name === 'string' && Number.isFinite(x.score)).slice(0, 3000);
} catch { /* Read-only hosts start with an empty in-memory board. */ }

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function fail(res, status, message) { json(res, status, { error: message }); }
function readJson(req, res, done) {
  let raw = '';
  req.on('data', chunk => {
    raw += chunk;
    if (raw.length > 65536) { fail(res, 413, 'Request body is too large.'); req.destroy(); }
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    try { done(JSON.parse(raw || '{}')); } catch { fail(res, 400, 'Request body must be valid JSON.'); }
  });
}
function randomCode() { return crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase(); }
function roleOf(room, seat) { return MF.SEAT_SETS[room.players][seat]; }
function scenarioFrom(meta) {
  const item = meta && typeof meta === 'object' ? meta : {};
  if (item.id === 'custom' || item.objective) return MF.buildScenario(item.body, item.objective, item.options);
  if (item.id === 'sandbox') return MF.sandboxScenario(item.body);
  return MF.SCENARIOS.find(x => x.id === item.id) || MF.SCENARIOS[0];
}
function roomModel(room) { return MF.evaluate(room.design, room.scenario, room.difficulty); }
function roleUse(room, metrics) {
  const m = metrics || roomModel(room), use = MF.SEAT_SETS[room.players].map(() => ({ massKg: 0, powerW: 0, budgetM: 0 }));
  const owner = domain => MF.SEAT_SETS[room.players].findIndex(role => role.domains.includes(domain));
  const add = (domain, field, value) => { const seat = owner(domain); if (seat >= 0) use[seat][field] += value || 0; };
  const sum = (a, key) => a.reduce((n, x) => n + (+x[key] || 0), 0);
  add('instruments', 'massKg', sum(m.inst, 'mass')); add('instruments', 'powerW', sum(m.inst, 'power')); add('instruments', 'budgetM', sum(m.inst, 'cost'));
  add('bus', 'massKg', sum(m.massBreak.filter(x => ['Power', 'Pointing & engine', 'Structure'].includes(x.k)), 'v'));
  add('bus', 'powerW', m.ad.power + (m.pr.power || 0) + 20 + .015 * m.dry);
  add('bus', 'budgetM', m.st.cost + m.ar.cost + m.ba.cost + m.ad.cost + m.pr.cost);
  add('comms', 'massKg', m.co.mass + m.ob.mass); add('comms', 'powerW', m.co.power * .5 + m.ob.power); add('comms', 'budgetM', m.co.cost + m.ob.cost);
  add('orbit', 'massKg', m.propKg); add('orbit', 'budgetM', m.launcher.cost);
  add('ops', 'budgetM', m.opsCost + m.reserveAmt + m.slipCost + m.integ);
  return use;
}
function initialRoleBudgets(players, scenario, difficulty) {
  const shares = { massKg: { 2: [.35, .65], 3: [.3, .4, .3], 4: [.25, .25, .2, .3] }, powerW: { 2: [.35, .65], 3: [.25, .5, .25], 4: [.2, .3, .2, .3] }, budgetM: { 2: [.4, .6], 3: [.3, .35, .35], 4: [.25, .25, .2, .3] } };
  const initial = MF.defaultDesign(scenario), m = MF.evaluate(initial, scenario, difficulty), o = MF.ORBITS[scenario.body].find(x => x.id === initial.orbit), l = MF.LAUNCHERS.find(x => x.id === initial.launcher);
  return Array.from({ length: players }, (_, i) => ({
    massKg: Math.round((l.cap[o.dest] || 0) * shares.massKg[players][i]),
    powerW: Math.round(m.genW * shares.powerW[players][i]),
    budgetM: Math.round(scenario.budget * difficulty.budgetMul * shares.budgetM[players][i])
  }));
}
function snapshot(room, viewerSeat) {
  return {
    code: room.code, players: room.players,
    roles: MF.SEAT_SETS[room.players].map((role, i) => ({ name: role.name, domains: role.domains, claimed: !!room.seats[i], connected: !!(room.seats[i] && room.seats[i].connected) })),
    scenario: { id: room.scenario.custom ? 'custom' : room.scenario.id, body: room.scenario.body, objective: room.scenario.objective || null, options: room.scenario.custom ? room.scenario.options : null },
    difficulty: room.difficulty.id, design: room.design, ready: room.ready.slice(), seed: room.seed,
    phase: room.phase, launchError: room.launchError || '',
    roleBudget: Number.isInteger(viewerSeat) ? room.roleBudgets[viewerSeat] : null,
    trades: room.trades, coordination: room.coordination || null, score: room.score || null,
    flight: room.flight || null, updated: room.updated
  };
}
function broadcast(room) {
  room.updated = Date.now();
  for (const client of room.clients) { try { client.write('event: state\ndata: ' + JSON.stringify(snapshot(room, client.mfSeat)) + '\n\n'); } catch { room.clients.delete(client); } }
}
function newRoom(meta) {
  const players = Math.max(2, Math.min(4, Math.floor(+meta.players || 2)));
  const scenario = scenarioFrom(meta.scenario);
  const difficulty = MF.DIFFS[meta.difficulty] || MF.DIFFS.standard;
  let code = randomCode();
  while (rooms.has(code)) code = randomCode();
  const token = crypto.randomBytes(24).toString('base64url');
  const room = {
    code, players, scenario, difficulty, design: MF.defaultDesign(scenario), ready: Array(players).fill(false),
    seats: Array(players).fill(null), clients: new Set(), seed: crypto.randomInt(1, 1000000), phase: 'design',
    created: Date.now(), updated: Date.now(), flight: null, launchError: '',
    trades: [], nextTradeId: 1, churn: 0, coordination: null, score: null,
    roleBudgets: initialRoleBudgets(players, scenario, difficulty)
  };
  room.hostToken = token;
  room.seats[0] = { token, name: MF.SEAT_SETS[players][0].name, connected: true, reclaimTimer: null };
  rooms.set(code, room);
  return { room, token, seat: 0 };
}
function launchRoom(room, nextSeed) {
  const m = roomModel(room);
  if (m.cap === 0 || m.massMargin < 0) {
    room.ready.fill(false); room.phase = 'design'; room.flight = null;
    room.launchError = 'The rocket cannot lift this design. Read the server-checked mass warning and make a change.';
    broadcast(room); return false;
  }
  if (nextSeed) room.seed = crypto.randomInt(1, 1000000);
  room.launchError = '';
  const conflicts = room.players > 1 ? MF.teamConflicts(m, room.scenario).length : 0;
  const resolvedTrades = room.trades.filter(t => t.status === 'accepted' || t.status === 'refused').length;
  const coordinationPenalty = room.players > 1 ? Math.max(0, Math.min(100, conflicts * 18 + room.churn * 5 - resolvedTrades * 12)) : 0;
  room.coordination = { unresolvedConflicts: conflicts, designChurn: room.churn, resolvedTrades, penalty: coordinationPenalty };
  room.phase = 'flight';
  room.flight = MF.simulate(room.design, room.scenario, room.difficulty, m, room.seed);
  const goals = [].concat.apply([], MF.SEAT_SETS[room.players].map(st => MF.seatGoals(st, m, room.scenario)));
  room.score = MF.scoreMission(m, room.flight, room.scenario, goals, coordinationPenalty, room.players);
  broadcast(room); return true;
}
function roomFor(url, res) {
  const code = (url.pathname.split('/')[2] || '').toUpperCase(), room = rooms.get(code);
  if (!room || Date.now() - room.created > roomMaxAgeMs) { if (room) rooms.delete(code); fail(res, 404, 'Room not found or expired.'); return null; }
  return room;
}
function authenticatedSeat(room, token, seatValue, res) {
  const seat = Number(seatValue), claim = room.seats[seat];
  if (!Number.isInteger(seat) || !claim || typeof token !== 'string' || claim.token !== token) { fail(res, 401, 'This room seat is not yours. Rejoin with its private reconnect token.'); return null; }
  return seat;
}
function allowedPart(key, id, room) {
  const arrays = { structure: MF.STRUCT, array: MF.ARRAY, battery: MF.BATT, adcs: MF.ADCS, prop: MF.PROP, comm: MF.COMM, obc: MF.OBC, team: MF.TEAMS, launcher: MF.LAUNCHERS };
  const parts = key === 'orbit' ? MF.ORBITS[room.scenario.body] : arrays[key];
  return Array.isArray(parts) && parts.some(x => x.id === id && (x.tier || 1) <= room.difficulty.maxTier);
}
function setPayload(room, ids) {
  if (!Array.isArray(ids) || ids.length > 6 || ids.some(id => typeof id !== 'string' || !MF.INSTR.some(p => p.id === id && (p.tier || 1) <= room.difficulty.maxTier)) || new Set(ids).size !== ids.length) return false;
  room.design.inst = ids.slice(); return true;
}
function applyAction(room, seat, action, res) {
  const role = roleOf(room, seat), type = action && action.type;
  if (!action || typeof action !== 'object') { fail(res, 400, 'Invalid action.'); return; }
  if (type === 'ready') {
    if (room.phase !== 'design') { fail(res, 409, 'This room is no longer in the design phase.'); return; }
    room.ready[seat] = !!action.ready; room.launchError = '';
    if (room.ready.every(Boolean)) launchRoom(room, false); else broadcast(room);
    json(res, 200, { ok: true }); return;
  }
  if (type === 'reopen') {
    if (room.phase !== 'flight' && room.phase !== 'report') { fail(res, 409, 'The room is already open for design.'); return; }
    room.phase = 'design'; room.flight = null; room.ready.fill(false); room.launchError = ''; broadcast(room); json(res, 200, { ok: true }); return;
  }
  if (type === 'again') {
    if (seat !== 0 || room.seats[0].token !== room.hostToken) { fail(res, 403, 'Only the room host can start another shared flight.'); return; }
    if (room.phase !== 'flight' && room.phase !== 'report') { fail(res, 409, 'Finish a flight before starting another.'); return; }
    launchRoom(room, true); json(res, 200, { ok: true }); return;
  }
  if (type === 'report') {
    if (room.phase !== 'flight') { fail(res, 409, 'There is no active flight report to open.'); return; }
    room.phase = 'report'; broadcast(room); json(res, 200, { ok: true }); return;
  }
  if (type === 'trade-request') {
    if (room.phase !== 'design') { fail(res, 409, 'Trade requests close when the shared flight starts.'); return; }
    const to = Number(action.to), resource = action.resource;
    if (!Number.isInteger(to) || to < 0 || to >= room.players || to === seat || !['mass', 'power', 'budget'].includes(resource)) { fail(res, 400, 'Choose a teammate and a valid resource.'); return; }
    const amount = Math.max(1, Math.min(500, Number(action.amount) || 0));
    const offer = String(action.offer || '').replace(/[<>\u0000-\u001f]/g, '').slice(0, 120);
    room.trades.push({ id: room.nextTradeId++, from: seat, to, resource, amount, offer, status: 'pending', created: Date.now() });
    room.trades = room.trades.slice(-40); broadcast(room); json(res, 200, { ok: true }); return;
  }
  if (type === 'trade-response') {
    if (room.phase !== 'design') { fail(res, 409, 'Trade responses close when the shared flight starts.'); return; }
    const trade = room.trades.find(t => t.id === +action.id);
    if (!trade || trade.to !== seat || trade.status !== 'pending') { fail(res, 403, 'Only the addressed teammate can respond to a pending request.'); return; }
    if (action.decision === 'accept') trade.status = 'accepted';
    else if (action.decision === 'refuse') trade.status = 'refused';
    else if (action.decision === 'counter') {
      trade.status = 'countered';
      const amount = Math.max(1, Math.min(500, Number(action.amount) || trade.amount));
      room.trades.push({ id: room.nextTradeId++, from: seat, to: trade.from, resource: trade.resource, amount, offer: String(action.offer || 'Counteroffer').replace(/[<>\u0000-\u001f]/g, '').slice(0, 120), status: 'pending', created: Date.now(), parent: trade.id });
      room.trades = room.trades.slice(-40);
    } else { fail(res, 400, 'Choose accept, counter, or refuse.'); return; }
    if (action.decision === 'accept') {
      const field = trade.resource === 'mass' ? 'massKg' : trade.resource === 'power' ? 'powerW' : 'budgetM';
      if (room.roleBudgets[seat][field] - trade.amount < roleUse(room)[seat][field]) { trade.status = 'pending'; fail(res, 409, 'Your seat does not have that much uncommitted allowance to trade.'); return; }
      room.roleBudgets[seat][field] -= trade.amount; room.roleBudgets[trade.from][field] += trade.amount;
    }
    broadcast(room); json(res, 200, { ok: true }); return;
  }
  if (type === 'launch') {
    if (room.phase !== 'design') { fail(res, 409, 'This room is not in the launch phase.'); return; }
    if (room.players > 1 && !room.ready.every(Boolean)) { fail(res, 409, 'Every seat must be ready before launch.'); return; }
    launchRoom(room, false); json(res, 200, { ok: true }); return;
  }
  if (type === 'reset') {
    if (seat !== 0 || room.seats[0].token !== room.hostToken) { fail(res, 403, 'Only the original room host can reset the design.'); return; }
    room.design = MF.defaultDesign(room.scenario); room.roleBudgets = initialRoleBudgets(room.players, room.scenario, room.difficulty);
    room.ready.fill(false); room.phase = 'design'; room.flight = null; room.launchError = ''; room.trades = []; room.nextTradeId = 1; room.churn = 0; room.coordination = null; room.score = null;
    broadcast(room); json(res, 200, { ok: true }); return;
  }
  if (room.phase !== 'design' || room.ready[seat]) { fail(res, 409, 'Withdraw your Ready vote before editing.'); return; }
  const churnEdit = room.ready.some(Boolean);
  const before = JSON.parse(JSON.stringify(room.design)), beforeUse = roleUse(room);
  if (type === 'pick') {
    const key = action.key, domain = MF.domainOfKey(key);
    if (!domain || !MF.canEditDomain(room.players, seat, domain)) { fail(res, 403, 'Your seat cannot edit this design area.'); return; }
    if (!allowedPart(key, action.id, room)) { fail(res, 400, 'That part is unavailable for this mission or difficulty.'); return; }
    room.design[key] = action.id;
  } else if (type === 'toggle-instrument') {
    if (!MF.canEditDomain(room.players, seat, 'instruments')) { fail(res, 403, 'Your seat cannot edit instruments.'); return; }
    const part = MF.INSTR.find(x => x.id === action.id && (x.tier || 1) <= room.difficulty.maxTier);
    if (!part) { fail(res, 400, 'That instrument is unavailable.'); return; }
    const index = room.design.inst.indexOf(part.id);
    if (index >= 0) room.design.inst.splice(index, 1); else if (room.design.inst.length < 6) room.design.inst.push(part.id); else { fail(res, 409, 'Payload is full.'); return; }
  } else if (type === 'payload') {
    if (!MF.canEditDomain(room.players, seat, 'instruments')) { fail(res, 403, 'Your seat cannot edit instruments.'); return; }
    if (!setPayload(room, action.ids)) { fail(res, 400, 'Payload must contain up to six unique instruments available at this difficulty.'); return; }
  } else if (type === 'operation') {
    if (!MF.canEditDomain(room.players, seat, 'ops')) { fail(res, 403, 'Your seat cannot edit operations.'); return; }
    if (action.key === 'life') room.design.life = Math.max(6, Math.min(36, Math.round(+action.value || 6)));
    else if (action.key === 'reserve') room.design.reserve = Math.max(0, Math.min(25, Math.round(+action.value || 0)));
    else { fail(res, 400, 'Unknown operations setting.'); return; }
  } else { fail(res, 400, 'Unknown room action.'); return; }
  const afterUse = roleUse(room);
  const over = afterUse.map((u, i) => Object.keys(u).find(k => u[k] > room.roleBudgets[i][k] + 1e-6 && u[k] > beforeUse[i][k] + 1e-6) ? { seat: i, resource: Object.keys(u).find(k => u[k] > room.roleBudgets[i][k] + 1e-6 && u[k] > beforeUse[i][k] + 1e-6) } : null).find(Boolean);
  if (over) {
    room.design = before;
    fail(res, 409, 'This edit exceeds ' + roleOf(room, over.seat).name + '’s ' + (over.resource === 'budgetM' ? 'budget' : over.resource === 'powerW' ? 'power' : 'mass') + ' allowance. Request and resolve a trade first.'); return;
  }
  if (churnEdit) room.churn++;
  room.ready.fill(false); room.launchError = ''; broadcast(room); json(res, 200, { ok: true });
}

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
function persistScores() {
  const temp = scoreFile + '.tmp';
  try { fs.writeFileSync(temp, JSON.stringify(scoreRows), 'utf8'); fs.renameSync(temp, scoreFile); }
  catch { try { fs.unlinkSync(temp); } catch { /* Persistence is optional on read-only hosts. */ } }
}
function scoreBoard(query) {
  const scenario = String(query.get('scenario') || ''), difficulty = String(query.get('difficulty') || ''), players = Number(query.get('players') || 0), challenge = String(query.get('challenge') || '');
  let options = null;
  if (scenario.startsWith('custom:')) { try { options = stable(JSON.parse(query.get('options') || 'null')); } catch { options = null; } }
  return scoreRows.filter(r => (!scenario || r.scenario === scenario) && (!scenario.startsWith('custom:') || (options !== null && stable(r.scenarioOptions || null) === options)) && (!difficulty || r.difficulty === difficulty) && (!players || r.players === players) && (!challenge || r.challengeKey === challenge))
    .sort((a, b) => b.score - a.score || a.created - b.created).slice(0, 50);
}
function submitScore(req, res, body) {
  const now = Date.now(), ip = req.socket.remoteAddress || 'unknown', recent = (scoreRate.get(ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 8) { fail(res, 429, 'Score submissions are limited to eight per minute.'); return; }
  recent.push(now); scoreRate.set(ip, recent);
  const meta = body.scenario || {}, preset = MF.SCENARIOS.some(s => s.id === meta.id), bodyOk = Object.prototype.hasOwnProperty.call(MF.BODIES, meta.body);
  const missionOk = meta.id === 'custom' ? bodyOk && MF.OBJECTIVES.some(o => o.id === meta.objective) : meta.id === 'sandbox' ? bodyOk : preset;
  if (!missionOk) { fail(res, 400, 'Unknown mission scenario.'); return; }
  const scenario = scenarioFrom(meta), difficulty = MF.DIFFS[body.difficulty];
  const players = Math.floor(+body.players), seed = Math.floor(+body.seed);
  if (!difficulty || players < 1 || players > 4 || !Number.isInteger(seed) || seed < 1 || seed > 1000000 || !body.design || typeof body.design !== 'object') { fail(res, 400, 'Score submission needs a valid mission, design, seed, difficulty, and crew size.'); return; }
  const base = MF.defaultDesign(scenario), d = Object.assign({}, base), partLists = { structure: MF.STRUCT, array: MF.ARRAY, battery: MF.BATT, adcs: MF.ADCS, prop: MF.PROP, comm: MF.COMM, obc: MF.OBC, team: MF.TEAMS, launcher: MF.LAUNCHERS };
  for (const key of Object.keys(partLists)) {
    if (body.design[key] == null) continue;
    const candidate = partLists[key].find(p => p.id === body.design[key] && (p.tier || 1) <= difficulty.maxTier);
    if (!candidate) { fail(res, 400, 'Design contains a part unavailable at this difficulty.'); return; }
    d[key] = candidate.id;
  }
  const orbit = MF.ORBITS[scenario.body].find(o => o.id === body.design.orbit);
  if (body.design.orbit != null && !orbit) { fail(res, 400, 'Design contains an invalid trajectory.'); return; }
  if (orbit) d.orbit = orbit.id;
  if (body.design.inst != null && (!Array.isArray(body.design.inst) || body.design.inst.length > 6 || new Set(body.design.inst).size !== body.design.inst.length || body.design.inst.some(id => !MF.INSTR.some(p => p.id === id && (p.tier || 1) <= difficulty.maxTier)))) { fail(res, 400, 'Design contains invalid instruments.'); return; }
  if (Array.isArray(body.design.inst)) d.inst = body.design.inst.slice();
  d.life = Math.max(6, Math.min(36, Math.round(+body.design.life || base.life)));
  d.reserve = Math.max(0, Math.min(25, Math.round(+body.design.reserve || 0)));
  const m = MF.evaluate(d, scenario, difficulty), sim = MF.simulate(d, scenario, difficulty, m, seed);
  const goals = [].concat.apply([], MF.SEAT_SETS[players].map(st => MF.seatGoals(st, m, scenario)));
  let penalty = players > 1 ? Math.min(100, MF.teamConflicts(m, scenario).length * 18) : 0;
  if (body.room && typeof body.room === 'object') {
    const shared = rooms.get(String(body.room.code || '').toUpperCase()), seat = Math.floor(+body.room.seat);
    if (!shared || !shared.seats[seat] || shared.seats[seat].token !== body.room.token || !['flight', 'report'].includes(shared.phase)) { fail(res, 401, 'Online room could not verify this result.'); return; }
    const sameScenario = shared.scenario.id === scenario.id && shared.scenario.body === scenario.body && shared.scenario.objective === scenario.objective && stable(shared.scenario.options || null) === stable(scenario.custom ? scenario.options : null);
    if (!sameScenario || shared.players !== players || shared.difficulty.id !== difficulty.id || shared.seed !== seed || stable(shared.design) !== stable(d)) { fail(res, 409, 'Room result does not match the shared design or seed.'); return; }
    penalty = shared.coordination ? shared.coordination.penalty : 0;
  }
  const result = MF.scoreMission(m, sim, scenario, goals, penalty, players);
  const challengeKey = crypto.createHash('sha256').update(stable({ scenario: { id: scenario.custom ? 'custom' : scenario.id, body: scenario.body, objective: scenario.objective || null, options: scenario.custom ? scenario.options : null }, difficulty: difficulty.id, players, design: d, seed })).digest('hex');
  const name = String(body.name || 'Anonymous').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32) || 'Anonymous';
  const row = { name, scenario: scenario.id, scenarioOptions: scenario.custom ? scenario.options : null, scenarioName: scenario.name, difficulty: difficulty.id, players, score: result.total, grade: result.grade.g, science: Math.round(sim.science * 10) / 10, seed, challengeKey, created: now };
  scoreRows.push(row); scoreRows.sort((a, b) => b.score - a.score || a.created - b.created); scoreRows = scoreRows.slice(0, 3000); persistScores();
  json(res, 201, { ok: true, score: row, challengeBoard: scoreBoard(new URLSearchParams({ challenge: challengeKey })) });
}

function handleApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/scores') { json(res, 200, { scores: scoreBoard(url.searchParams) }); return true; }
  if (req.method === 'POST' && url.pathname === '/api/scores') { readJson(req, res, body => submitScore(req, res, body)); return true; }
  if (req.method === 'POST' && url.pathname === '/room') {
    readJson(req, res, body => {
      if (!Number.isFinite(+body.players) || +body.players < 2 || +body.players > 4) { fail(res, 400, 'Online rooms need two to four seats.'); return; }
      const created = newRoom(body);
      json(res, 201, { code: created.room.code, token: created.token, seat: created.seat, state: snapshot(created.room, 0) });
    });
    return true;
  }
  const eventMatch = url.pathname.match(/^\/room\/([A-Z0-9]+)\/events$/i);
  if (req.method === 'GET' && eventMatch) {
    const room = roomFor(url, res); if (!room) return true;
    const token = url.searchParams.get('token'), seat = authenticatedSeat(room, token, url.searchParams.get('seat'), res); if (seat == null) return true;
    const claim = room.seats[seat]; clearTimeout(claim.reclaimTimer); claim.reclaimTimer = null;
    if (claim.stream && !claim.stream.writableEnded) claim.stream.end();
    claim.connected = true;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    claim.stream = res;
    res.write('retry: 2500\n'); res.mfSeat = seat; room.clients.add(res); res.write('event: state\ndata: ' + JSON.stringify(snapshot(room, seat)) + '\n\n');
    const heartbeat = setInterval(() => { if (!res.writableEnded) res.write(': keepalive\n\n'); }, 20000);
    res.on('close', () => {
      clearInterval(heartbeat); room.clients.delete(res);
      if (claim.stream !== res) return;
      claim.stream = null; claim.connected = false; room.ready[seat] = false;
      claim.reclaimTimer = setTimeout(() => {
        if (claim.connected) return;
        room.seats[seat] = null; room.ready[seat] = false;
        if (room.ready.every(Boolean)) room.ready.fill(false);
        broadcast(room);
      }, 60000);
      broadcast(room);
    });
    return true;
  }
  const joinMatch = url.pathname.match(/^\/room\/([A-Z0-9]+)\/join$/i);
  if (req.method === 'POST' && joinMatch) {
    const room = roomFor(url, res); if (!room) return true;
    readJson(req, res, body => {
      const seatNumber = Number(body.seat), previous = room.seats[seatNumber];
      if (Number.isInteger(seatNumber) && previous && typeof body.token === 'string' && previous.token === body.token) {
        clearTimeout(previous.reclaimTimer); previous.reclaimTimer = null; previous.connected = true;
        json(res, 200, { code: room.code, token: previous.token, seat: seatNumber, state: snapshot(room, seatNumber) }); broadcast(room); return;
      }
      if (body.token) { fail(res, 401, 'Reconnect token expired or does not match this seat.'); return; }
      const free = room.seats.findIndex(x => !x);
      if (free < 0) { fail(res, 409, 'All room seats are already claimed.'); return; }
      const token = crypto.randomBytes(24).toString('base64url');
      room.seats[free] = { token, name: roleOf(room, free).name, connected: true, reclaimTimer: null };
      if (free === 0) room.hostToken = token;
      room.ready[free] = false; broadcast(room);
      json(res, 201, { code: room.code, token, seat: free, state: snapshot(room, free) });
    });
    return true;
  }
  const actionMatch = url.pathname.match(/^\/room\/([A-Z0-9]+)\/action$/i);
  if (req.method === 'POST' && actionMatch) {
    const room = roomFor(url, res); if (!room) return true;
    readJson(req, res, body => {
      const seat = authenticatedSeat(room, body.token, body.seat, res); if (seat == null) return;
      applyAction(room, seat, body.action, res);
    });
    return true;
  }
  if (url.pathname.startsWith('/room')) { fail(res, 404, 'Room endpoint not found.'); return true; }
  return false;
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://' + (req.headers.host || 'localhost')); }
  catch { fail(res, 400, 'Invalid request URL.'); return; }
  if (handleApi(req, res, url)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Method not allowed'); return; }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Invalid request path'); return; }
  let file = path.resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Forbidden'); return; }
  if (file === root || pathname.endsWith('/')) file = path.join(file, 'index.html');
  fs.stat(file, (statError, stat) => {
    if (statError || !stat.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': stat.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(file);
    stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end('Could not read file'); });
    stream.pipe(res);
  });
});
server.on('error', error => { console.error('Could not start the local server: ' + error.message); process.exitCode = 1; });
if (require.main === module && process.env.MF_NO_LISTEN !== '1') server.listen(port, host, () => console.log('Mission Forge is running at http://' + host + ':' + port));
module.exports = { server, rooms, newRoom, snapshot, applyAction, launchRoom, submitScore, scoreBoard, MF };
