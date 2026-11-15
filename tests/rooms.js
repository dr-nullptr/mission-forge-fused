'use strict';

process.env.MF_NO_LISTEN = '1';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.MF_SCORE_FILE = path.join(require('node:os').tmpdir(), 'mission-forge-test-scores-' + process.pid + '.json');
const { newRoom, snapshot, applyAction, submitScore, scoreBoard, MF } = require('../server.js');

function response() {
  return { status: 0, body: '', writeHead(status) { this.status = status; }, end(body) { this.body = body || ''; } };
}
function act(room, seat, action) { const res = response(); applyAction(room, seat, action, res); return res; }
function claimSeat(room, seat) { room.seats[seat] = { token: 'test-seat-' + seat, name: MF.SEAT_SETS[room.players][seat].name, connected: true, reclaimTimer: null }; }

const created = newRoom({ players: 2, difficulty: 'standard', scenario: { id: 'coast' } });
const room = created.room; claimSeat(room, 1);
assert.equal(act(room, 0, { type: 'pick', key: 'structure', id: 'lite' }).status, 403, 'science seat cannot edit bus systems');
assert.equal(act(room, 1, { type: 'toggle-instrument', id: 'tir' }).status, 403, 'engineering seat cannot edit instruments');
assert.equal(act(room, 1, { type: 'pick', key: 'structure', id: 'lite' }).status, 200, 'engineering seat can edit bus systems');
assert.equal(room.design.structure, 'lite');
assert.equal(act(room, 0, { type: 'toggle-instrument', id: 'tir' }).status, 200, 'science seat can edit instruments');
assert.ok(room.design.inst.includes('tir'));
assert.equal(act(room, 1, { type: 'operation', key: 'life', value: 28 }).status, 200, 'operations setting is accepted from an owning seat');
assert.equal(room.design.life, 28);
assert.ok(snapshot(room, 0).roleBudget && !snapshot(room, 0).roleBudgets, 'the snapshot includes only this seat’s exact role allowance');
const initialRolePower = [snapshot(room, 0).roleBudget.powerW, snapshot(room, 1).roleBudget.powerW];
assert.equal(act(room, 0, { type: 'trade-request', to: 1, resource: 'power', amount: 60, offer: 'I will trim payload cost.' }).status, 200);
assert.equal(snapshot(room, 1).trades[0].status, 'pending');
assert.equal(act(room, 1, { type: 'trade-response', id: 1, decision: 'accept' }).status, 200);
assert.equal(room.trades[0].status, 'accepted', 'trade decisions are recorded on the server');
assert.equal(snapshot(room, 0).roleBudget.powerW, initialRolePower[0] + 60, 'accepted trades transfer exact power allowance to the requesting role');
assert.equal(snapshot(room, 1).roleBudget.powerW, initialRolePower[1] - 60, 'the donor role loses the traded allowance');
const beforePayload = room.design.inst.slice();
assert.equal(act(room, 0, { type: 'toggle-instrument', id: 'sar' }).status, 409, 'an edit that exceeds the role resource allowance needs a resolved trade');
assert.equal(JSON.stringify(room.design.inst), JSON.stringify(beforePayload), 'a rejected edit does not alter the shared design');
assert.equal(act(room, 0, { type: 'ready', ready: true }).status, 200);
assert.equal(room.phase, 'design', 'one Ready vote does not start the shared flight');
assert.equal(act(room, 1, { type: 'pick', key: 'array', id: 'am' }).status, 200);
assert.equal(room.churn, 1, 'edits after a Ready vote count as coordination churn');
assert.equal(act(room, 1, { type: 'ready', ready: true }).status, 200);
assert.equal(act(room, 0, { type: 'ready', ready: true }).status, 200, 'all players must vote Ready again after churn');
assert.equal(room.phase, 'flight', 'the server starts a flight when all seats are ready');
assert.equal(room.flight.seed, room.seed, 'the server flight uses the room seed');
assert.ok(room.flight.series.length > 1, 'the server computes time-stepped flight state');
assert.ok(room.flight.series.every(p => Number.isFinite(p.battery) && Number.isFinite(p.buffer) && Number.isFinite(p.propellant)));
assert.equal(room.coordination.resolvedTrades, 1);
assert.equal(room.coordination.designChurn, 1);
assert.ok(room.score && room.score.cats.at(-1).k === 'Team coordination');
assert.equal(act(room, 0, { type: 'reopen' }).status, 200);
assert.equal(room.phase, 'design');
assert.deepEqual(snapshot(room).ready, [false, false]);
assert.equal(act(room, 0, { type: 'reset' }).status, 200, 'the host can reset an online room');
assert.equal(JSON.stringify(room.design), JSON.stringify(MF.defaultDesign(room.scenario)));
assert.equal(room.trades.length, 0, 'reset clears old negotiation records');
assert.equal(room.churn, 0, 'reset clears the previous flight churn count');
assert.equal(snapshot(room, 0).roleBudget.powerW, initialRolePower[0], 'reset restores the original role allowance split');

const customOptions = MF.defaultMissionOptions('moon', 'ice', 'cost');
const custom = newRoom({ players: 2, difficulty: 'beginner', scenario: { id: 'custom', body: 'moon', objective: 'ice', options: customOptions } });
claimSeat(custom.room, 1);
assert.equal(custom.room.scenario.objective, 'ice');
assert.equal(custom.room.scenario.body, 'moon');
assert.equal(custom.room.scenario.kindWeight[MF.INSTR.find(i => i.id === custom.room.design.inst[0]).kind], 1, 'custom default selects a full-weight objective instrument');
const differentOptions = Object.assign({}, custom.room.scenario.options, { minLife: 30, budgetCap: custom.room.scenario.budget - 20 });
const differentMission = newRoom({ players: 2, difficulty: 'beginner', scenario: { id: 'custom', body: 'moon', objective: 'ice', options: differentOptions } });
act(custom.room, 0, { type: 'ready', ready: true });
act(custom.room, 1, { type: 'ready', ready: true });
const matched = response();
submitScore({ socket: { remoteAddress: 'test-suite-custom-match' } }, matched, { name: 'Matching room', scenario: { id: 'custom', body: 'moon', objective: 'ice', options: custom.room.scenario.options }, design: custom.room.design, seed: custom.room.seed, difficulty: 'beginner', players: 2, room: { code: custom.room.code, token: custom.token, seat: 0 } });
assert.equal(matched.status, 201, 'the leaderboard accepts the exact shared custom mission');
assert.equal(JSON.parse(matched.body).score.score, custom.room.score.total, 'the verified room score matches the server flight');
const mismatch = response();
submitScore({ socket: { remoteAddress: 'test-suite-custom' } }, mismatch, { name: 'Mismatched options', scenario: { id: 'custom', body: 'moon', objective: 'ice', options: differentMission.room.scenario.options }, design: custom.room.design, seed: custom.room.seed, difficulty: 'beginner', players: 2, room: { code: custom.room.code, token: custom.token, seat: 0 } });
assert.equal(mismatch.status, 409, 'room score verification rejects a custom objective with different requirements');

console.log('--- online room checks');
console.log('server-enforced seat ownership and live shared flight: PASS');
console.log('private role budgets, trade log, churn, and coordination score inputs: PASS');
console.log('room reconnect state includes custom objective and time-series telemetry: PASS');

const scoreRes = response();
submitScore({ socket: { remoteAddress: 'test-suite' } }, scoreRes, { name: '<Crew & Co>', scenario: { id: 'coast', body: 'earth' }, design: MF.defaultDesign(MF.SCENARIOS[0]), seed: 4242, difficulty: 'beginner', players: 1, score: 999999 });
const posted = JSON.parse(scoreRes.body);
assert.equal(scoreRes.status, 201);
assert.ok(posted.score.score <= 1000 && posted.score.score !== 999999, 'the server recalculates the submitted score');
assert.equal(scoreBoard(new URLSearchParams({ scenario: 'coast', difficulty: 'beginner', players: '1' })).length, 1);
assert.ok(/^[a-f0-9]{64}$/.test(posted.score.challengeKey), 'the server creates a stable shared challenge key');
assert.equal(posted.score.name, '<Crew & Co>', 'names are retained as text for escaped rendering');
const boardOptions = MF.defaultMissionOptions('moon', 'ice', 'cost');
const customScenario = MF.buildScenario('moon', 'ice', boardOptions), customScore = response();
submitScore({ socket: { remoteAddress: 'test-suite-custom-board' } }, customScore, { name: 'Ice mission', scenario: { id: 'custom', body: 'moon', objective: 'ice', options: boardOptions }, design: MF.defaultDesign(customScenario), seed: 4243, difficulty: 'beginner', players: 1 });
assert.equal(customScore.status, 201);
assert.equal(scoreBoard(new URLSearchParams({ scenario: customScenario.id, difficulty: 'beginner', players: '1', options: JSON.stringify(customScenario.options) })).length, 1, 'the custom leaderboard filters to exact requirements');
const otherCustomOptions = Object.assign({}, customScenario.options, { budgetCap: customScenario.options.budgetCap - 10 });
assert.equal(scoreBoard(new URLSearchParams({ scenario: customScenario.id, difficulty: 'beginner', players: '1', options: JSON.stringify(otherCustomOptions) })).length, 0, 'custom missions with different requirements have separate boards');
fs.rmSync(process.env.MF_SCORE_FILE, { force: true });
console.log('server-recomputed scores, separate boards, and challenge key: PASS');
