import test from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../server/index.mjs';
import { REVEAL_STAGE_DURATIONS_MS } from '../server/game/constants.mjs';
import { formatRevealSummary, formatRevealVerdictBanner } from '../public/host/format.js';
import { buildRevealModel } from '../public/play/logic.js';

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}

async function startServer(options = {}) {
  let clock = options.startMs ?? 1_840_000_000_000;
  const app = createApp({
    loadEnvFile: false,
    env: options.env ?? {},
    now: () => clock,
    random: options.random,
    fetchImpl: options.fetchImpl,
    origin: options.origin ?? 'http://127.0.0.1:3000',
    rateLimit: { max: 500, windowMs: 10_000 },
    tickIntervalMs: 0,
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  return {
    app,
    baseUrl: `http://127.0.0.1:${port}`,
    advance: (ms) => {
      clock += ms;
      app.game.tick();
    },
    close: () => app.close(),
  };
}

async function reqJson(baseUrl, urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers['X-Session-Token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json() };
}

async function setupRoom(srv, createBody, humanCount = 4) {
  const host = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: createBody,
  })).json;
  const players = [];
  for (let i = 0; i < humanCount; i += 1) {
    players.push((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json);
  }
  const start = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-1', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(start.status, 200);

  const bySeat = new Map();
  for (const p of players) {
    const v = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p.token })).json;
    bySeat.set(v.me.seat, p);
  }
  const allSeats = [...srv.app.game.room(host.code).activeSeats];
  const botSeats = [...srv.app.game.room(host.code).botSeats].sort();
  const humanSeats = [...bySeat.keys()].sort();
  return { host, players, bySeat, allSeats, botSeats, humanSeats };
}

const FORBIDDEN_PENDING_RESULT_KEYS = [
  'seats',
  'role',
  'votes',
  'reasons',
  'validVotes',
  'hits',
  'rate',
  'paired',
  'changed',
  'framed',
  'hidden',
  'allCaught',
  'source',
  'twistType',
  'humanCount',
  'botCount',
  'exactMatches',
  'undercover',
  'undercovers',
  'couple',
  'telepathy',
  'aiCommentary',
  'aiCommentaryPending',
  'mvpSeat',
  'mvpSeats',
  'mvpTitle',
  'mvpReason',
  'roasts',
  'scores',
];

function collectAllKeys(obj, out = new Set()) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (const item of obj) collectAllKeys(item, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    out.add(k);
    collectAllKeys(v, out);
  }
  return out;
}

test('V6.2.1 T01: all_human twist awards 「全真清醒担当」 strictly to the sole active [] voter (never abstainer A)', async (t) => {
  const srv = await startServer({ random: createSeededRandom(101) });
  t.after(() => srv.close());

  const { host, bySeat, humanSeats } = await setupRoom(srv, {
    variant: 'all_human',
    pace: 'stage',
    deck: 'q02',
  }, 4);
  const soleVoterSeat = humanSeats.at(-1); // 'D'
  assert.equal(soleVoterSeat, 'D');

  srv.advance(50_000); // -> VOTE
  const voteRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: bySeat.get(soleVoterSeat).token,
    body: { id: 'v-sole-empty', game: 1, phase: 'VOTE', type: 'vote', targets: [] },
  });
  assert.equal(voteRes.status, 200);

  srv.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]); // -> REVEAL Stage 3
  const hostView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  const r = hostView.result;
  assert.equal(r.validVotes, 1);
  assert.equal(r.exactMatches, 1);
  assert.equal(r.allCaught, true);
  assert.equal(r.aiCommentary.mvpTitle, '🧠 全真清醒担当');
  assert.equal(r.aiCommentary.mvpSeat, soleVoterSeat);
  assert.deepEqual(r.aiCommentary.mvpSeats, [soleVoterSeat]);
  assert.equal(r.aiCommentary.mvpReason.includes('全员看穿'), false);
  assert.equal(r.aiCommentary.mvpReason.includes('全员主动'), false);
  assert.equal(r.aiCommentary.headline.includes('全员识破'), false);

  const voterReveal = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(soleVoterSeat).token })).json;
  assert.deepEqual(voterReveal.me.targets, []);
  assert.equal(voterReveal.me.exactMatch, true);

  const abstainerA = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get('A').token })).json;
  assert.equal(abstainerA.me.targets, null);
  assert.equal(abstainerA.me.exactMatch, null);
  assert.notEqual(r.aiCommentary.mvpSeat, 'A');
});

test('V6.2.1 T02: classic room awards 「人类鉴别大师」 strictly to the sole exact-match voter without false 全员 copy', async (t) => {
  const srv = await startServer({ random: createSeededRandom(202) });
  t.after(() => srv.close());

  const { host, bySeat, humanSeats, botSeats } = await setupRoom(srv, {
    variant: 'classic',
    pace: 'stage',
    deck: 'q02',
  }, 4);
  const soleVoterSeat = humanSeats.at(-1);
  const firstHumanSeat = humanSeats[0];
  assert.notEqual(soleVoterSeat, firstHumanSeat);

  srv.advance(50_000); // -> VOTE
  const voteRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: bySeat.get(soleVoterSeat).token,
    body: { id: 'v-sole-classic', game: 1, phase: 'VOTE', type: 'vote', targets: botSeats },
  });
  assert.equal(voteRes.status, 200);

  srv.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]); // -> REVEAL Stage 3
  const hostView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  const r = hostView.result;
  assert.equal(r.validVotes, 1);
  assert.equal(r.exactMatches, 1);
  assert.equal(r.hits, 2);
  assert.equal(r.allCaught, true);
  assert.equal(r.aiCommentary.mvpTitle, '🔥 人类鉴别大师');
  assert.equal(r.aiCommentary.mvpSeat, soleVoterSeat);
  assert.deepEqual(r.aiCommentary.mvpSeats, [soleVoterSeat]);
  assert.notEqual(r.aiCommentary.mvpSeat, firstHumanSeat);

  // Must NEVER use 「全员」 phrasing when 3 of 4 humans abstained
  assert.equal(r.aiCommentary.mvpReason.includes('全员'), false);
  assert.equal(r.aiCommentary.headline.includes('全员'), false);

  const summary = formatRevealSummary(r);
  assert.notEqual(summary.hiddenText, '全员看穿');
  const banner = formatRevealVerdictBanner(r);
  assert.equal(banner.text.includes('1/4'), true);

  const voterReveal = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(soleVoterSeat).token })).json;
  assert.deepEqual(voterReveal.me.targets, botSeats);
  assert.equal(voterReveal.me.exactMatch, true);
  const mobileModel = buildRevealModel(voterReveal);
  assert.notEqual(mobileModel.team.hiddenHeading, '全员看穿');
  for (const botCard of mobileModel.cards.filter((c) => c.role === 'bot')) {
    assert.equal(botCard.badges.some((b) => b.label === '全员看穿'), false);
  }
});

test('V6.2.1 T03: abstainers (targets === null) NEVER win recognition-correct awards even with 0 received votes', async (t) => {
  const srv = await startServer({ random: createSeededRandom(303) });
  t.after(() => srv.close());

  const { host, bySeat, humanSeats, botSeats } = await setupRoom(srv, {
    variant: 'classic',
    pace: 'stage',
    deck: 'q01',
  }, 4);
  const abstainers = humanSeats.slice(0, 3);
  const voter = humanSeats[3];

  srv.advance(50_000);
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: bySeat.get(voter).token,
    body: { id: 'v-only', game: 1, phase: 'VOTE', type: 'vote', targets: botSeats },
  });
  srv.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);

  const r = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json.result;
  assert.deepEqual(r.aiCommentary.mvpSeats, [voter]);
  for (const aSeat of abstainers) {
    assert.equal(r.aiCommentary.mvpSeats.includes(aSeat), false, `Abstainer ${aSeat} must NEVER receive recognition MVP`);
    const av = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(aSeat).token })).json;
    assert.equal(av.me.targets, null);
    assert.equal(av.me.hits, null);
    assert.equal(av.me.exactMatch, null);
  }
});

test('V6.2.1 T04: multi-winner ties award co-MVPs fairly (partial tie omits 全员, full 4/4 tie allows 全员)', async (t) => {
  // Part A: 2 of 4 humans exact-match in classic -> co-MVP ['X', 'Y'], no 「全员」
  const srvA = await startServer({ random: createSeededRandom(404) });
  t.after(() => srvA.close());
  const ctxA = await setupRoom(srvA, { variant: 'classic', pace: 'stage', deck: 'q01' }, 4);
  const tiedTwo = [ctxA.humanSeats[1], ctxA.humanSeats[3]].sort();

  srvA.advance(50_000);
  for (const seat of tiedTwo) {
    await reqJson(srvA.baseUrl, `/api/rooms/${ctxA.host.code}/act`, {
      method: 'POST',
      token: ctxA.bySeat.get(seat).token,
      body: { id: `vt-${seat}`, game: 1, phase: 'VOTE', type: 'vote', targets: ctxA.botSeats },
    });
  }
  srvA.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const rA = (await reqJson(srvA.baseUrl, `/api/rooms/${ctxA.host.code}/view`, { token: ctxA.host.token })).json.result;
  assert.equal(rA.validVotes, 2);
  assert.equal(rA.exactMatches, 2);
  assert.deepEqual(rA.aiCommentary.mvpSeats, tiedTwo);
  assert.equal(rA.aiCommentary.mvpSeat, tiedTwo.join('、'));
  assert.equal(rA.aiCommentary.mvpTitle, '🔥 人类鉴别大师');
  assert.ok(rA.aiCommentary.mvpReason.includes('并列'));
  assert.equal(rA.aiCommentary.mvpReason.includes('全员'), false);

  // Part B: all 4 of 4 humans exact-match -> all 4 co-win and 「全员」 wording is accurate
  const srvB = await startServer({ random: createSeededRandom(405) });
  t.after(() => srvB.close());
  const ctxB = await setupRoom(srvB, { variant: 'classic', pace: 'stage', deck: 'q02' }, 4);
  srvB.advance(50_000);
  for (const seat of ctxB.humanSeats) {
    await reqJson(srvB.baseUrl, `/api/rooms/${ctxB.host.code}/act`, {
      method: 'POST',
      token: ctxB.bySeat.get(seat).token,
      body: { id: `va-${seat}`, game: 1, phase: 'VOTE', type: 'vote', targets: ctxB.botSeats },
    });
  }
  srvB.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const rB = (await reqJson(srvB.baseUrl, `/api/rooms/${ctxB.host.code}/view`, { token: ctxB.host.token })).json.result;
  assert.equal(rB.validVotes, 4);
  assert.deepEqual(rB.aiCommentary.mvpSeats, ctxB.humanSeats);
  assert.equal(rB.aiCommentary.mvpSeat, ctxB.humanSeats.join('、'));
  assert.ok(rB.aiCommentary.mvpReason.includes('全员'));
});

test('V6.2.1 T05: team collectively catches all AI with 0 individual exact matches -> NEVER fabricates personal exact-match honor', async (t) => {
  // Case A: Custom twist 4H + 2AI where p0 votes [bot0] and p1 votes [bot1] -> both AI caught, 0 framed, 0 exactMatches -> no MVP
  const srvA = await startServer({ random: createSeededRandom(505) });
  t.after(() => srvA.close());
  const ctxA = await setupRoom(srvA, { humanCount: 4, botCount: 2, twist: true, pace: 'stage', deck: 'q01' }, 4);

  srvA.advance(50_000);
  await reqJson(srvA.baseUrl, `/api/rooms/${ctxA.host.code}/act`, {
    method: 'POST',
    token: ctxA.bySeat.get(ctxA.humanSeats[0]).token,
    body: { id: 'tw-0', game: 1, phase: 'VOTE', type: 'vote', targets: [ctxA.botSeats[0]] },
  });
  await reqJson(srvA.baseUrl, `/api/rooms/${ctxA.host.code}/act`, {
    method: 'POST',
    token: ctxA.bySeat.get(ctxA.humanSeats[1]).token,
    body: { id: 'tw-1', game: 1, phase: 'VOTE', type: 'vote', targets: [ctxA.botSeats[1]] },
  });
  srvA.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);

  const rA = (await reqJson(srvA.baseUrl, `/api/rooms/${ctxA.host.code}/view`, { token: ctxA.host.token })).json.result;
  assert.equal(rA.validVotes, 2);
  assert.equal(rA.exactMatches, 0);
  assert.equal(rA.hits, 2);
  assert.deepEqual(rA.framed, []);
  assert.equal(rA.aiCommentary.mvpSeat, null);
  assert.deepEqual(rA.aiCommentary.mvpSeats, []);
  assert.equal(rA.aiCommentary.mvpTitle, '');
  assert.ok(rA.aiCommentary.headline.includes('团队合力识破全部 AI'));

  // Case B: Classic 4H + 2AI where p0 votes [bot0, human1] and p2 votes [bot1, human3] -> every bot has 1 vote, 0 exactMatches
  const srvB = await startServer({ random: createSeededRandom(506) });
  t.after(() => srvB.close());
  const ctxB = await setupRoom(srvB, { variant: 'classic', pace: 'stage', deck: 'q02' }, 4);
  const [h0, h1, h2, h3] = ctxB.humanSeats;

  srvB.advance(50_000);
  await reqJson(srvB.baseUrl, `/api/rooms/${ctxB.host.code}/act`, {
    method: 'POST',
    token: ctxB.bySeat.get(h0).token,
    body: { id: 'cl-0', game: 1, phase: 'VOTE', type: 'vote', targets: [ctxB.botSeats[0], h1] },
  });
  await reqJson(srvB.baseUrl, `/api/rooms/${ctxB.host.code}/act`, {
    method: 'POST',
    token: ctxB.bySeat.get(h2).token,
    body: { id: 'cl-1', game: 1, phase: 'VOTE', type: 'vote', targets: [ctxB.botSeats[1], h3] },
  });
  srvB.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);

  const rB = (await reqJson(srvB.baseUrl, `/api/rooms/${ctxB.host.code}/view`, { token: ctxB.host.token })).json.result;
  assert.equal(rB.exactMatches, 0);
  assert.notEqual(rB.aiCommentary.mvpTitle, '🔥 人类鉴别大师');
  assert.equal(rB.aiCommentary.mvpTitle, '😭 最佳背锅人类');
  assert.deepEqual(rB.aiCommentary.mvpSeats, [h1, h3].sort());
});

test('V6.2.1 T06 & T07: zero votes skips recognition MVP, and active [] vote is strictly distinguished from null abstention', async (t) => {
  const srv = await startServer({ random: createSeededRandom(607) });
  t.after(() => srv.close());

  // Room 1: all_human with 0 voters (all targets === null)
  const zCtx = await setupRoom(srv, { variant: 'all_human', pace: 'stage', deck: 'q01' }, 4);
  srv.advance(70_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const rZero = (await reqJson(srv.baseUrl, `/api/rooms/${zCtx.host.code}/view`, { token: zCtx.host.token })).json.result;
  assert.equal(rZero.validVotes, 0);
  assert.equal(rZero.exactMatches, 0);
  assert.equal(rZero.aiCommentary.mvpSeat, null);
  assert.deepEqual(rZero.aiCommentary.mvpSeats, []);
  assert.equal(rZero.aiCommentary.mvpTitle, '');
  assert.ok(rZero.aiCommentary.headline.includes('无人提交终票'));

  // Room 2: all_human with 1 active [] voter (seat C) + 3 abstainers (null)
  const aCtx = await setupRoom(srv, { variant: 'all_human', pace: 'stage', deck: 'q02' }, 4);
  const chosen = aCtx.humanSeats[2]; // 'C'
  srv.advance(50_000);
  await reqJson(srv.baseUrl, `/api/rooms/${aCtx.host.code}/act`, {
    method: 'POST',
    token: aCtx.bySeat.get(chosen).token,
    body: { id: 'v-c-empty', game: 1, phase: 'VOTE', type: 'vote', targets: [] },
  });
  srv.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const rActive = (await reqJson(srv.baseUrl, `/api/rooms/${aCtx.host.code}/view`, { token: aCtx.host.token })).json.result;
  assert.equal(rActive.validVotes, 1);
  assert.equal(rActive.exactMatches, 1);
  assert.equal(rActive.aiCommentary.mvpSeat, chosen);
  assert.deepEqual(rActive.aiCommentary.mvpSeats, [chosen]);
  assert.equal(rActive.aiCommentary.mvpTitle, '🧠 全真清醒担当');

  const pChosen = (await reqJson(srv.baseUrl, `/api/rooms/${aCtx.host.code}/view`, { token: aCtx.bySeat.get(chosen).token })).json;
  assert.deepEqual(pChosen.me.targets, []);
  assert.equal(pChosen.me.exactMatch, true);
  for (const s of aCtx.humanSeats.filter((x) => x !== chosen)) {
    const pAbstain = (await reqJson(srv.baseUrl, `/api/rooms/${aCtx.host.code}/view`, { token: aCtx.bySeat.get(s).token })).json;
    assert.equal(pAbstain.me.targets, null);
    assert.equal(pAbstain.me.exactMatch, null);
  }
});

test('V6.2.1 T08, T09, T10, T11: Stage 1 & Stage 2 strictly isolate player payloads (including career & twist counts), Stage 3 unlocks, refresh & replay never leak', async (t) => {
  const srv = await startServer({ random: createSeededRandom(809) });
  t.after(() => srv.close());

  // Use custom twist (3 humans + 2 AI) to verify BOTH score/role isolation AND twist count isolation!
  const { host, bySeat, humanSeats, botSeats } = await setupRoom(srv, {
    humanCount: 3,
    botCount: 2,
    twist: true,
    pace: 'stage',
    deck: 'q01',
  }, 3);
  const voter = humanSeats[2];
  const voterToken = bySeat.get(voter).token;

  srv.advance(50_000); // -> VOTE
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: voterToken,
    body: { id: 'v-iso', game: 1, phase: 'VOTE', type: 'vote', targets: botSeats },
  });

  // Enter REVEAL Stage 1
  srv.advance(20_000);

  // T08: Stage 1 player view MUST withhold identities, scores, MVP, commentary, twist counts, AND career delta
  const pS1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pS1.phase, 'REVEAL');
  assert.equal(pS1.result.revealStage, 1);
  assert.equal(pS1.result.locked, true);
  assert.equal(pS1.result.stageStatus, 'votes_locked');
  assert.equal(pS1.me.hits, null);
  assert.equal(pS1.me.exactMatch, null);
  assert.deepEqual(pS1.me.targets, botSeats, 'Player keeps seeing their own locked ballot');
  assert.deepEqual(pS1.me.career, { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 }, 'Career MUST NOT leak hits/perfectGames in Stage 1');
  assert.equal(pS1.joined, null, 'Twist room joined count MUST remain hidden in Stage 1');
  assert.equal(pS1.rules.minPlayers, null, 'Twist room minPlayers MUST remain hidden in Stage 1');

  const s1ResultKeys = collectAllKeys(pS1.result);
  for (const forbidden of FORBIDDEN_PENDING_RESULT_KEYS) {
    assert.equal(s1ResultKeys.has(forbidden), false, `Stage 1 player result must NOT leak "${forbidden}"`);
  }
  assert.equal(buildRevealModel(pS1), null);

  // T11 (Part 1): Simulated browser refresh during Stage 1 -> identical isolated view, zero leak
  const pS1Refresh = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pS1Refresh.result.revealStage, 1);
  assert.equal(pS1Refresh.me.hits, null);
  assert.equal(pS1Refresh.me.career.games, 0);
  assert.equal('seats' in pS1Refresh.result, false);

  // Host still gets full big-screen data in Stage 1
  const hS1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(hS1.result.revealStage, 1);
  assert.equal(Array.isArray(hS1.result.seats), true);
  assert.equal(hS1.result.seats.length, 5);

  // T09: Host advances to Stage 2 -> player STILL gets strictly isolated payload
  const nextRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rn-iso', game: 1, phase: 'REVEAL', type: 'reveal_next' },
  });
  assert.equal(nextRes.status, 200);
  assert.equal(nextRes.json.revealStage, 2);

  const pS2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pS2.result.revealStage, 2);
  assert.equal(pS2.result.stageStatus, 'flipping_cards');
  assert.equal(pS2.me.hits, null);
  assert.equal(pS2.me.exactMatch, null);
  assert.deepEqual(pS2.me.career, { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 }, 'Career MUST NOT leak in Stage 2');
  assert.equal(pS2.joined, null);
  const s2ResultKeys = collectAllKeys(pS2.result);
  for (const forbidden of FORBIDDEN_PENDING_RESULT_KEYS) {
    assert.equal(s2ResultKeys.has(forbidden), false, `Stage 2 player result must NOT leak "${forbidden}"`);
  }

  // T10: Host skips to Stage 3 -> player receives full result, identities, score, MVP, twist truth & updated career
  const skipRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rs-iso', game: 1, phase: 'REVEAL', type: 'reveal_skip' },
  });
  assert.equal(skipRes.status, 200);
  assert.equal(skipRes.json.revealStage, 3);

  const pS3 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pS3.result.revealStage, 3);
  assert.equal(pS3.result.revealNextAtMs, null);
  assert.equal(pS3.joined, 3);
  assert.equal(pS3.result.humanCount, 3);
  assert.equal(pS3.result.botCount, 2);
  assert.equal(pS3.result.twistType, 'custom_twist');
  assert.equal(pS3.result.seats.length, 5);
  assert.equal(pS3.result.aiCommentary.mvpSeat, voter);
  assert.deepEqual(pS3.result.aiCommentary.mvpSeats, [voter]);
  assert.equal(pS3.me.hits, 2);
  assert.equal(pS3.me.exactMatch, true);
  assert.deepEqual(pS3.me.career, { games: 1, totalHits: 2, perfectGames: 1, framedCount: 0 });
  const model = buildRevealModel(pS3);
  assert.ok(model !== null && model.me.hitTone === 'perfect');

  // T11 (Part 2): Host replays reveal -> Stage 1 re-isolates player payload AND returning to Stage 3 does NOT double-increment career!
  const replayRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rr-iso', game: 1, phase: 'REVEAL', type: 'reveal_replay' },
  });
  assert.equal(replayRes.status, 200);
  const pAfterReplay = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pAfterReplay.result.revealStage, 1);
  assert.equal(pAfterReplay.me.hits, null);
  assert.equal(pAfterReplay.me.career.games, 0);
  assert.equal('seats' in pAfterReplay.result, false);

  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const pAfterReplayEnd = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: voterToken })).json;
  assert.equal(pAfterReplayEnd.result.revealStage, 3);
  assert.equal(pAfterReplayEnd.me.hits, 2);
  assert.deepEqual(pAfterReplayEnd.me.career, { games: 1, totalHits: 2, perfectGames: 1, framedCount: 0 });
});

test('V6.2.1 T12: host replay, skip, manual step, forbidden player guard, and clock auto-advance work end-to-end', async (t) => {
  const srv = await startServer({ random: createSeededRandom(1212) });
  t.after(() => srv.close());

  const { host, bySeat, humanSeats, botSeats } = await setupRoom(srv, {
    variant: 'classic',
    pace: 'stage',
    deck: 'q01',
  }, 4);
  const voter = humanSeats[0];
  srv.advance(50_000);
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: bySeat.get(voter).token,
    body: { id: 'v-12', game: 1, phase: 'VOTE', type: 'vote', targets: botSeats },
  });
  srv.advance(20_000); // Stage 1

  // Player forbidden from controlling reveal stage
  const forbidden = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: bySeat.get(voter).token,
    body: { id: 'bad-next', game: 1, phase: 'REVEAL', type: 'reveal_next' },
  });
  assert.equal(forbidden.status, 403);

  // Auto-advance 1 -> 2 -> 3 strictly by server clock
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1]);
  assert.equal((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(voter).token })).json.result.revealStage, 2);
  srv.advance(REVEAL_STAGE_DURATIONS_MS[2]);
  const stage3 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(voter).token })).json;
  assert.equal(stage3.result.revealStage, 3);
  assert.equal(stage3.me.hits, 2);

  // Replay -> manual step -> skip
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rep-12', game: 1, phase: 'REVEAL', type: 'reveal_replay' },
  });
  assert.equal((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json.result.revealStage, 1);
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'nxt-12', game: 1, phase: 'REVEAL', type: 'reveal_next' },
  });
  assert.equal((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json.result.revealStage, 2);
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'skp-12', game: 1, phase: 'REVEAL', type: 'reveal_skip' },
  });
  assert.equal((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: bySeat.get(voter).token })).json.result.revealStage, 3);
});

test('V6.2.1 T13: randomized seat permutations always attribute MVP to exact voter seat(s) across 10 seeds', async (t) => {
  const seenWinnerSeats = new Set();
  for (let i = 0; i < 10; i += 1) {
    const variant = i % 2 === 0 ? 'all_human' : 'classic';
    const srv = await startServer({ random: createSeededRandom(1300 + i * 37) });
    try {
      const { host, bySeat, humanSeats, botSeats } = await setupRoom(srv, {
        variant,
        pace: 'stage',
        deck: 'q02',
      }, 4);
      const pickedIdx = (i + 1) % humanSeats.length;
      const targetVoter = humanSeats[pickedIdx];
      seenWinnerSeats.add(targetVoter);
      const targets = variant === 'all_human' ? [] : botSeats;

      srv.advance(50_000);
      await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
        method: 'POST',
        token: bySeat.get(targetVoter).token,
        body: { id: `v-seed-${i}`, game: 1, phase: 'VOTE', type: 'vote', targets },
      });
      srv.advance(20_000 + REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);

      const r = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json.result;
      assert.equal(r.aiCommentary.mvpSeat, targetVoter, `Seed ${i} (${variant}): expected MVP ${targetVoter}, got ${r.aiCommentary.mvpSeat}`);
      assert.deepEqual(r.aiCommentary.mvpSeats, [targetVoter]);
      for (const nonVoter of humanSeats.filter((s) => s !== targetVoter)) {
        assert.notEqual(r.aiCommentary.mvpSeat, nonVoter);
      }
    } finally {
      await srv.close();
    }
  }
  assert.ok(seenWinnerSeats.size >= 4, `Expected diverse winning seats across seeds, got ${[...seenWinnerSeats].join(',')}`);
});
