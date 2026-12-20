import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/index.mjs';
import { REVEAL_STAGE_DURATIONS_MS } from '../server/game/constants.mjs';
import { createOpponents } from '../server/opponents/index.mjs';
import { createGame } from '../server/game/index.mjs';
import {
  toggleVoteTarget,
  isValidVoteSelection,
  formatVoteButtonLabel,
  buildRevealModel,
} from '../public/play/logic.js';
import {
  formatModeOrSource,
  formatTwistHeadline,
  formatRevealSummary,
} from '../public/host/format.js';

async function startServer(options = {}) {
  let clock = options.startMs ?? 1_800_000_000_000;
  const app = createApp({
    loadEnvFile: false,
    env: options.env ?? {},
    now: () => clock,
    random: options.random,
    fetchImpl: options.fetchImpl,
    origin: options.origin ?? 'https://human-captcha-cn.app.workbuddy.host',
    rateLimit: { max: 500, windowMs: 10_000 },
    tickIntervalMs: 0,
  });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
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

async function reqJson(baseUrl, path, { method = 'GET', token, headers = {}, body } = {}) {
  const h = { ...headers };
  if (token) h['X-Session-Token'] = token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

test('WorkBuddy deploy invariants: X-Session-Token, DEPLOY_ORIGIN fallback, joinId dedupe, leave, /solo, strict static boundary', async (t) => {
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());

  // Static pages & v2-v5 assets return 200
  for (const p of ['/', '/solo', '/duo', '/duo/app.js', '/host', '/play', '/shared/sketch.js', '/shared/sfx.js', '/arena.css', '/solo.js']) {
    const r = await fetch(`${srv.baseUrl}${p}`);
    assert.equal(r.status, 200, `Expected 200 for ${p}`);
  }
  // Sensitive paths strictly 404
  for (const bad of ['/.env', '/server/http.mjs', '/server/opponents/questions.json', '/server/opponents/extras.mjs', '/server/opponents/duo-llm.mjs', '/package.json']) {
    const r = await fetch(`${srv.baseUrl}${bad}`);
    assert.equal(r.status, 404, `Expected 404 for ${bad}`);
  }

  // Create room & verify X-Session-Token works even when Authorization is overwritten by reverse proxy
  const h = await reqJson(srv.baseUrl, '/api/rooms', { method: 'POST', body: { pace: 'stage', deck: 'q17' } });
  assert.equal(h.status, 200);
  const { code, token: hostToken } = h.json;

  const viewOverwrittenAuth = await reqJson(srv.baseUrl, `/api/rooms/${code}/view`, {
    headers: {
      'X-Session-Token': hostToken,
      Authorization: 'Bearer proxy-share-gate-token-should-be-ignored',
    },
  });
  assert.equal(viewOverwrittenAuth.status, 200);
  // Configured PUBLIC_PLAYER_URL must preserve public sharecode while writing room code and never leaking tokens!
  assert.equal(
    viewOverwrittenAuth.json.joinUrl,
    `https://human-captcha-cn.app.workbuddy.host/play?code=${code}&sharecode=6NKQBP5C2X`,
  );

  // joinId deduplication
  const joinId = '11111111-2222-3333-4444-555555555555';
  const j1 = await reqJson(srv.baseUrl, `/api/rooms/${code}/join`, { method: 'POST', body: { joinId } });
  const j2 = await reqJson(srv.baseUrl, `/api/rooms/${code}/join`, { method: 'POST', body: { joinId } });
  assert.equal(j1.status, 200);
  assert.equal(j2.status, 200);
  assert.equal(j1.json.token, j2.json.token);

  // leave releases seat
  const leaveRes = await reqJson(srv.baseUrl, `/api/rooms/${code}/act`, {
    method: 'POST',
    token: j1.json.token,
    body: { type: 'leave', game: 1 },
  });
  assert.equal(leaveRes.status, 200);
  const vAfter = await reqJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: hostToken });
  assert.equal(vAfter.json.joined, 0);
});

test('v5 Bank contains 16 base + 12 viral + 12 duo + 8 telepathy + 8 mimic + 8 duel text + 8 drawing puzzles (72 total) with 6 unique replies per text question', () => {
  const opp = createOpponents({ env: {} });
  assert.equal(opp.mode, 'preset');
  assert.equal(opp.bank.length, 72);
  assert.equal(opp.bank[0].id, 'q01');
  assert.ok(opp.bank.find((q) => q.id === 'q17' && q.question.includes('中国学生')));
  assert.ok(opp.bank.find((q) => q.id === 'q18' && q.question.includes('早八')));
  assert.ok(opp.bank.find((q) => q.id === 'c01' && q.category === 'couple'));
  assert.ok(opp.bank.find((q) => q.id === 't01' && q.category === 'telepathy'));
  assert.ok(opp.bank.find((q) => q.id === 'm01' && q.category === 'mimic'));
  assert.ok(opp.bank.find((q) => q.id === 'u01' && q.category === 'duel'));
  const d01 = opp.bank.find((q) => q.id === 'd01');
  assert.ok(d01 && d01.format === 'draw' && d01.question.includes('蚊子'));
  assert.equal(d01.pairs.length, 2);
  assert.ok(Array.isArray(d01.pairs[0].drawing.strokes) && d01.pairs[0].drawing.strokes.length >= 5);

  // Every single one of the 64 text questions MUST produce 6 completely unique, on-topic replies!
  const allText = opp.bank.filter((q) => q.format === 'text');
  assert.equal(allText.length, 64);
  for (const q of allText) {
    const six = opp.getPresetReplies(q, 6, 'mixed');
    assert.equal(six.length, 6, `${q.id} should return 6 replies`);
    assert.equal(new Set(six.map((r) => r.text)).size, 6, `${q.id} must have 6 distinct reply texts`);
  }

  // Anti-repetition excludeTexts shifts away from previously shown texts
  const q10 = opp.bank.find((q) => q.id === 'q10');
  const firstTwo = opp.getPresetReplies(q10, 2, 'standard');
  const exclude = new Set(firstTwo.map((r) => r.text.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '')));
  const nextTwo = opp.getPresetReplies(q10, 2, 'standard', { excludeTexts: exclude });
  assert.ok(nextTwo.every((r) => !firstTwo.some((f) => f.text === r.text)), 'excludeTexts must prevent repeating replies');

  // Clumsy preset style & 5-bot draw pool
  const clumsy = opp.getPresetReplies(opp.bank.find((q) => q.id === 'q17'), 2, 'clumsy');
  assert.equal(clumsy.length, 2);
  const fiveBots = opp.getPresetReplies(d01, 5, 'standard');
  assert.equal(fiveBots.length, 5);
  assert.ok(fiveBots.every((b) => Array.isArray(b.drawing?.strokes) && b.drawing.strokes.length > 0));
});

test('v2 Drawing CAPTCHA round (d01 mosquito) + Undercover Secret Mission end-to-end', async (t) => {
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());

  const { json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', format: 'draw', deck: 'd01', variant: 'classic', undercover: true },
  });
  const players = [];
  for (let i = 0; i < 4; i += 1) {
    const j = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} });
    players.push({ token: j.json.token });
  }

  const startRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-draw', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(startRes.status, 200);

  // Verify host NEVER sees undercover seat before REVEAL, and exactly 1 human player gets me.mission!
  const hostWrite = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(hostWrite.json.rules.format, 'draw');
  assert.equal(hostWrite.json.rules.writeDurationMs, 35_000);
  assert.equal(hostWrite.text.includes('undercoverSeat'), false);
  assert.equal(hostWrite.text.includes('act_like_ai'), false);

  let undercoverCount = 0;
  let undercoverSeat = null;
  for (let i = 0; i < 4; i += 1) {
    const pv = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[i].token });
    players[i].seat = pv.json.me.seat;
    if (pv.json.me.mission) {
      undercoverCount += 1;
      undercoverSeat = pv.json.me.seat;
      assert.equal(pv.json.me.mission.type, 'act_like_ai');
    }
  }
  assert.equal(undercoverCount, 1, 'Exactly 1 human player must receive the undercover mission');

  // Invalid drawing (out-of-bounds coord & empty strokes) must be rejected with 400
  const badDraw = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: players[0].token,
    body: { id: 'bad-d', game: 1, phase: 'WRITE', type: 'write', drawing: { strokes: [[[0.1, 0.2], [1.5, 0.2]]] } },
  });
  assert.equal(badDraw.status, 400);

  // Valid normalized vector strokes from all 4 players
  for (let i = 0; i < 4; i += 1) {
    const wRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: {
        id: `draw-${i}`,
        game: 1,
        phase: 'WRITE',
        type: 'write',
        drawing: {
          strokes: [
            [[0.2, 0.5], [0.5, 0.45], [0.8, 0.52]],
            [[0.45, 0.45], [0.52, 0.25], [0.65, 0.3]],
          ],
        },
      },
    });
    assert.equal(wRes.status, 200);
  }

  // Advance 35s -> GUESS
  srv.advance(35_000);
  const hostGuess = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(hostGuess.json.phase, 'GUESS');
  assert.equal(hostGuess.json.cards.length, 6);
  assert.equal(hostGuess.json.cards.every((c) => Array.isArray(c.drawing?.strokes)), true);

  // Advance GUESS (15s) -> FOLLOW -> players submit followUp text -> VOTE (15s)
  srv.advance(15_000);
  for (let i = 0; i < 4; i += 1) {
    await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: { id: `f-${i}`, game: 1, phase: 'FOLLOW', type: 'follow', text: `蚊子细节${i}` },
    });
  }
  srv.advance(15_000);

  // Have 2 other humans vote FOR the undercoverSeat so undercover succeeds!
  for (let i = 0; i < 4; i += 1) {
    const mySeat = players[i].seat;
    const others = ['A', 'B', 'C', 'D', 'E', 'F'].filter((s) => s !== mySeat);
    const targets = mySeat !== undercoverSeat
      ? [undercoverSeat, others.find((s) => s !== undercoverSeat)]
      : [others[0], others[1]];
    const vRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: { id: `v-${i}`, game: 1, phase: 'VOTE', type: 'vote', targets },
    });
    assert.equal(vRes.status, 200);
  }

  // Advance VOTE (20s) -> REVEAL
  srv.advance(20_000);
  const rev = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(rev.json.phase, 'REVEAL');
  assert.equal(rev.json.result.undercover.seat, undercoverSeat);
  assert.equal(rev.json.result.undercover.votes, 3);
  assert.equal(rev.json.result.undercover.success, true);
});

test('v2 Twist Mode: all_human (0 AI, 0-vote exact set match) and solo_human (1 human + 5 AI)', async (t) => {
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());

  // 1) All-human twist (4 humans, 0 AI)
  const { json: hAll } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', variant: 'all_human', deck: 'q17' },
  });
  const pAll = [];
  for (let i = 0; i < 4; i += 1) {
    const j = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/join`, { method: 'POST', body: {} });
    pAll.push({ token: j.json.token });
  }
  await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/act`, {
    method: 'POST',
    token: hAll.token,
    body: { id: 'start-all', game: 1, phase: 'LOBBY', type: 'start' },
  });

  // Before REVEAL, twistType ('all_human') MUST NOT leak in view!
  const midAll = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/view`, { token: hAll.token });
  assert.equal(midAll.json.rules.twist, true);
  assert.equal(midAll.json.rules.minVote, 0);
  assert.equal(midAll.text.includes('all_human'), false);

  // Jump to VOTE (20+15+15 = 50s)
  srv.advance(50_000);
  // Player 0 votes [] (0 AI -> exact match!), Player 1 votes 1 human (wrong)
  const v0 = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/act`, {
    method: 'POST',
    token: pAll[0].token,
    body: { id: 'va0', game: 1, phase: 'VOTE', type: 'vote', targets: [] },
  });
  assert.equal(v0.status, 200);
  const p1View = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/view`, { token: pAll[1].token });
  const otherSeat = ['A', 'B', 'C', 'D'].find((s) => s !== p1View.json.me.seat);
  const v1 = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/act`, {
    method: 'POST',
    token: pAll[1].token,
    body: { id: 'va1', game: 1, phase: 'VOTE', type: 'vote', targets: [otherSeat] },
  });
  assert.equal(v1.status, 200);

  srv.advance(20_000);
  const revAll = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/view`, { token: hAll.token });
  assert.equal(revAll.json.result.twistType, 'all_human');
  assert.equal(revAll.json.result.botCount, 0);
  assert.equal(revAll.json.result.scoringMode, 'exact_set');
  assert.equal(revAll.json.result.exactMatches, 1);
  assert.equal(revAll.json.result.rate, 50);

  // 2) Solo-human twist (1 human + 5 AI)
  const { json: hSolo } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', variant: 'solo_human', deck: 'q18' },
  });
  const jSolo = await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/join`, { method: 'POST', body: {} });
  // 2nd player rejected because solo_human maxPlayers === 1
  const jSolo2 = await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/join`, { method: 'POST', body: {} });
  assert.equal(jSolo2.status, 409);

  await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/act`, {
    method: 'POST',
    token: hSolo.token,
    body: { id: 'start-solo', game: 1, phase: 'LOBBY', type: 'start' },
  });
  const soloMid = await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/view`, { token: jSolo.json.token });
  assert.equal(soloMid.text.includes('solo_human'), false);
  const loneSeat = soloMid.json.me.seat;

  srv.advance(50_000);
  const allOtherFive = ['A', 'B', 'C', 'D', 'E', 'F'].filter((s) => s !== loneSeat);
  const vSolo = await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/act`, {
    method: 'POST',
    token: jSolo.json.token,
    body: { id: 'v-solo', game: 1, phase: 'VOTE', type: 'vote', targets: allOtherFive },
  });
  assert.equal(vSolo.status, 200);

  srv.advance(20_000);
  const revSolo = await reqJson(srv.baseUrl, `/api/rooms/${hSolo.code}/view`, { token: hSolo.token });
  assert.equal(revSolo.json.result.twistType, 'solo_human');
  assert.equal(revSolo.json.result.botCount, 5);
  assert.equal(revSolo.json.result.exactMatches, 1);
  assert.equal(revSolo.json.result.rate, 100);
  assert.equal(revSolo.json.result.allCaught, true);
});

test('v2 Frontend logic helpers handle flexible twist votes, undercover, and host reveal formatting', () => {
  assert.equal(isValidVoteSelection([], 'A', { minVote: 0, maxVote: 5 }), true);
  assert.equal(isValidVoteSelection(['B', 'C', 'D', 'E', 'F'], 'A', { minVote: 0, maxVote: 5 }), true);
  assert.equal(toggleVoteTarget(['B', 'C'], 'D', 'A', 5).targets.length, 3);
  assert.equal(formatVoteButtonLabel([], false, { twist: true, maxVote: 5 }), '提交终票（0 名 AI · 全员真人）');

  const twistHead = formatTwistHeadline({
    twistType: 'all_human',
    seats: [{ seat: 'A', role: 'human', votes: 2 }, { seat: 'B', role: 'human', votes: 1 }],
  });
  assert.ok(twistHead.badge.includes('全员真人'));
  assert.ok(twistHead.text.includes('3 票'));

  const modeBadge = formatModeOrSource({
    phase: 'LOBBY',
    mode: 'preset',
    rules: { format: 'draw', twist: false, botStyle: 'clumsy', undercoverEnabled: true },
    result: null,
  });
  assert.ok(modeBadge.text.includes('绘画局') && modeBadge.text.includes('含卧底'));

  const sum = formatRevealSummary({
    validVotes: 4,
    hits: 6,
    rate: 75,
    paired: 4,
    changed: 2,
    framed: ['E'],
    hidden: ['B'],
    allCaught: false,
    source: 'preset',
    scoringMode: 'classic',
    undercover: { seat: 'E', votes: 3, targetVotes: 2, success: true },
  });
  assert.equal(sum.framedTitle, '秘密卧底');
  assert.ok(sum.framedText.includes('伪装成功'));

  const mobileRev = buildRevealModel({
    cards: [{ seat: 'A', text: 'x', detail: 'y' }, { seat: 'B', text: 'x', detail: 'y' }],
    me: { seat: 'A', targets: [], hits: 0, exactMatch: true, guess: null },
    result: {
      seats: [
        { seat: 'A', role: 'human', votes: 0, reasons: {} },
        { seat: 'B', role: 'human', votes: 0, reasons: {} },
      ],
      validVotes: 1,
      hits: 0,
      rate: 100,
      paired: 0,
      changed: 0,
      framed: [],
      hidden: [],
      allCaught: true,
      source: 'preset',
      scoringMode: 'exact_set',
      twistType: 'all_human',
      botCount: 0,
      exactMatches: 1,
      undercover: null,
    },
  });
  assert.equal(mobileRev.me.scoreText, '集合全中 ✓');
  assert.ok(mobileRev.twistBanner.title.includes('全员真人'));
});


test('v2.5 Custom counts (3..8 seats A-H), mixed botStyle, 2 undercovers, custom timers & custom host prompt', async (t) => {
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());

  // Invalid total seats (1 human + 1 bot = 2 < 3, and 6 human + 6 bot = 12 > 8) rejected with 400
  const tooSmall = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { humanCount: 1, botCount: 1 },
  });
  assert.equal(tooSmall.status, 400);
  const tooBig = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { humanCount: 6, botCount: 6 },
  });
  assert.equal(tooBig.status, 400);

  // 3 humans + 5 AI = 8 seats (A-H), exact 5-bot vote, mixed AI style, 2 undercovers, custom 12s timers, custom prompt!
  const { status, json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: {
      pace: 'fast',
      format: 'text',
      humanCount: 3,
      botCount: 5,
      twist: false,
      botStyle: 'mixed',
      undercoverCount: 2,
      deck: 'custom',
      customPrompt: {
        question: '黑客松通宵写代码，凌晨三点你最崩溃的是什么？',
        followUp: '当时你桌上离键盘最近的东西是什么？',
      },
      timers: { writeSec: 12, guessSec: 10, followSec: 11, voteSec: 14 },
    },
  });
  assert.equal(status, 200);

  const players = [];
  for (let i = 0; i < 3; i += 1) {
    const j = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} });
    assert.equal(j.status, 200);
    players.push({ token: j.json.token });
  }
  // 4th player rejected (maxPlayers = 3)
  const extra = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} });
  assert.equal(extra.status, 409);

  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-8', game: 1, phase: 'LOBBY', type: 'start' },
  });

  const hv = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(hv.json.question, '黑客松通宵写代码，凌晨三点你最崩溃的是什么？');
  assert.equal(hv.json.rules.seatCount, 8);
  assert.equal(hv.json.rules.expectedBots, 5);
  assert.equal(hv.json.rules.durationsMs.WRITE, 12_000);
  assert.equal(hv.json.rules.durationsMs.VOTE, 14_000);

  // Exactly 2 of the 3 humans receive secret undercover mission!
  let uCount = 0;
  for (const p of players) {
    const pv = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p.token });
    p.seat = pv.json.me.seat;
    if (pv.json.me.mission) uCount += 1;
  }
  assert.equal(uCount, 2);

  // Advance custom timers: WRITE 12s + GUESS 10s + FOLLOW 11s = 33s -> VOTE
  srv.advance(33_000);
  const hVote = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(hVote.json.phase, 'VOTE');
  assert.equal(hVote.json.followUp, '当时你桌上离键盘最近的东西是什么？');
  assert.deepEqual(hVote.json.cards.map((c) => c.seat), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

  // In non-twist 5-bot room, voting only 2 seats must fail (400), voting 5 seats succeeds!
  const all8 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const p0Others = all8.filter((s) => s !== players[0].seat);
  const badVote = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: players[0].token,
    body: { id: 'bad-v', game: 1, phase: 'VOTE', type: 'vote', targets: p0Others.slice(0, 2) },
  });
  assert.equal(badVote.status, 400);

  for (let i = 0; i < 3; i += 1) {
    const others = all8.filter((s) => s !== players[i].seat);
    const okVote = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: { id: `ok-v-${i}`, game: 1, phase: 'VOTE', type: 'vote', targets: others.slice(0, 5) },
    });
    assert.equal(okVote.status, 200);
  }

  srv.advance(14_000);
  const rev = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(rev.json.phase, 'REVEAL');
  assert.equal(rev.json.result.humanCount, 3);
  assert.equal(rev.json.result.botCount, 5);
  assert.equal(rev.json.result.undercovers.length, 2);
  assert.equal(rev.json.result.seats.length, 8);

  // Mobile button label for 5 bots
  assert.equal(formatVoteButtonLabel(['A', 'B', 'C'], false, { twist: false, maxVote: 5 }), '提交终票 3/5');
});

test('v3 Couple / Two-Human Partner-Finding Mode (mutual match, one-sided AI impostor & sparkCard)', async (t) => {
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());

  const { status, json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'fast', variant: 'couple', botCount: 4, deck: 'c01' },
  });
  assert.equal(status, 200);

  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const p2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  // 3rd human rejected because couple mode is strictly 2 humans
  const p3 = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} });
  assert.equal(p3.status, 409);

  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-c1', game: 1, phase: 'LOBBY', type: 'start' },
  });

  const v1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  const v2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p2.token })).json;
  assert.equal(v1.rules.isCouple, true);
  assert.equal(v1.rules.voteTarget, 'partner');
  assert.equal(v1.rules.minVote, 1);
  assert.equal(v1.rules.maxVote, 1);

  const s1 = v1.me.seat;
  const s2 = v2.me.seat;
  assert.notEqual(s1, s2);

  // Advance fast timers: WRITE 15s + GUESS 10s + FOLLOW 10s = 35s -> VOTE
  srv.advance(35_000);

  // Voting 2 seats must fail (couple mode is strictly 1 seat!)
  const botSeats = ['A', 'B', 'C', 'D', 'E', 'F'].filter((s) => s !== s1 && s !== s2);
  const badTwo = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'bad-c2', game: 1, phase: 'VOTE', type: 'vote', targets: [s2, botSeats[0]] },
  });
  assert.equal(badTwo.status, 400);

  // Game 1: One-sided outcome! p1 finds s2 (partner), p2 gets tricked by botSeats[0]!
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'vc1', game: 1, phase: 'VOTE', type: 'vote', targets: [s2] },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p2.token,
    body: { id: 'vc2', game: 1, phase: 'VOTE', type: 'vote', targets: [botSeats[0]] },
  });

  srv.advance(15_000);
  const rev1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(rev1.phase, 'REVEAL');
  assert.equal(rev1.result.scoringMode, 'couple');
  assert.equal(rev1.result.rate, 50);
  assert.equal(rev1.result.couple.outcome, 'one_sided');
  assert.deepEqual(rev1.result.hidden, [botSeats[0]]);
  assert.ok(rev1.result.couple.sparkCard.length > 8);

  // Verify host & mobile formatters for Duo Mode
  const headline = formatTwistHeadline(rev1.result);
  assert.ok(headline.badge.includes('单向认出'));
  const summary = formatRevealSummary(rev1.result);
  assert.equal(summary.rateTitle, '双人默契度');
  assert.ok(summary.sparkCard.length > 8);

  const p1Stage1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(p1Stage1.result.revealStage, 1);
  assert.equal(buildRevealModel(p1Stage1), null);
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const p1Rev = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  const mobileModel = buildRevealModel(p1Rev);
  assert.equal(mobileModel.isCouple, true);
  assert.ok(mobileModel.me.scoreText.includes('认出真同伴'));
  assert.ok(mobileModel.sparkCard.length > 8);
  // Single-select toggle smoothly replaces selection
  assert.deepEqual(toggleVoteTarget(['B'], 'C', 'A', 1).targets, ['C']);
  assert.equal(formatVoteButtonLabel(['C'], false, { isCouple: true, maxVote: 1 }), '锁定真同伴（C 号）');
});

test('v3.1 WorkBuddy Cloud SDK adapter: aborts cleanly without returning truncated ok, preserves caller messages', async () => {
  const { callWorkBuddyCloud } = await import('../server/opponents/workbuddy-sdk.mjs');
  const ac = new AbortController();
  ac.abort();
  const msgs = [{ role: 'user', content: 'hi' }];
  const res = await callWorkBuddyCloud({
    endpoint: 'https://example.invalid',
    publishableKey: 'pk_test',
    model: 'hy4flash-free',
    bodyObj: { messages: msgs, temperature: 0.95, max_tokens: 120 },
    abortSignal: ac.signal,
  });
  assert.equal(res.ok, false);
  assert.equal(res.content, null);
  assert.equal(msgs.length, 1, 'Caller messages array must not be mutated');
});

test('v3 Live AI: WorkBuddy keyless gateway auto-detect, real-time question generation, 4-bot batch replies & zero key leakage', async (t) => {
  let callCount = 0;
  const mockFetch = async (url, init) => {
    callCount += 1;
    const reqBody = JSON.parse(init.body);
    const sys = reqBody.messages?.[0]?.content || '';
    // Connectivity test
    if (reqBody.max_tokens === 8) {
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '好' } }] }) };
    }
    // Live Question Generation
    if (sys.includes('出题导演')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: '```json\n{"question":"深夜两点突然停电了，你摸黑先找哪样东西？","followUp":"找到之后你干的第一件事是什么？"}\n```',
            },
          }],
        }),
      };
    }
    // Batch 4-bot replies!
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              replies: [
                { text: '先摸枕头底下确认手机还有几格电', detail: '打开手电筒照了一圈天花板压惊' },
                { text: '光脚踩地板先找眼镜，没眼镜啥也干不了', detail: '顺手拉开窗帘看对面楼是不是也黑了' },
                { text: '先去摸床头柜那瓶喝了一半的矿泉水', detail: '发了条消息问对门室友是不是跳闸了' },
                { text: '直接原地把被子拉过头顶先躺平五秒', detail: '听着冰箱嗡嗡声停了才慢悠悠起身' },
              ],
            }),
          },
        }],
      }),
    };
  };

  // 1) Test WorkBuddy keyless env auto-detection (no API key needed!)
  const srv = await startServer({
    env: {
      WORKBUDDY_AI_ENDPOINT: 'http://127.0.0.1:3456/v1',
      WORKBUDDY_AI_MODEL: 'deepseek-chat',
    },
    fetchImpl: mockFetch,
  });
  t.after(() => srv.close());

  const statusRes = await reqJson(srv.baseUrl, '/api/ai/status');
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json.configured, true);
  assert.equal(statusRes.json.source, 'workbuddy_env');
  assert.equal(statusRes.json.keyless, true);
  assert.equal(statusRes.text.includes('apiKey'), false);

  // 2) SSRF metadata URL must be blocked cleanly
  const ssrfTest = await reqJson(srv.baseUrl, '/api/ai/test', {
    method: 'POST',
    body: { aiConfig: { endpoint: 'http://169.254.169.254/latest/meta-data', allowNoKey: true } },
  });
  assert.equal(ssrfTest.status, 200);
  // Note: because override is unsafe it falls back to env OR if no env, fails; verify direct resolveLiveConfig blocks SSRF!
  const oppNoEnv = createOpponents({ env: {}, fetchImpl: mockFetch });
  const ssrfBlocked = await oppNoEnv.testConnection({ endpoint: 'http://169.254.169.254/v1', allowNoKey: true });
  assert.equal(ssrfBlocked.ok, false);

  // 3) Live Question preview API works
  const qRes = await reqJson(srv.baseUrl, '/api/ai/generate-question', {
    method: 'POST',
    body: { theme: 'couple', format: 'text' },
  });
  assert.equal(qRes.status, 200);
  assert.equal(qRes.json.ok, true);
  assert.equal(qRes.json.question.question, '深夜两点突然停电了，你摸黑先找哪样东西？');

  // 4) Couple room with autoAiQuestion + private room apiKey -> auto-generates live question AND 4 live bot replies with ZERO key leakage!
  const { json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: {
      pace: 'fast',
      variant: 'couple',
      botCount: 4,
      deck: 'ai_auto',
      autoAiQuestion: true,
      aiConfig: { endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-SUPER-SECRET-TEST-KEY' },
    },
  });
  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const p2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;

  const startRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-live', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(startRes.status, 200);

  // Allow microtask/promise for async 4-bot batch generation to settle
  await new Promise((r) => setTimeout(r, 40));

  const hostView = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  const p1View = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token });
  assert.equal(hostView.json.question, '深夜两点突然停电了，你摸黑先找哪样东西？');
  assert.equal(hostView.json.rules.questionSource, 'ai');
  assert.equal(hostView.text.includes('sk-SUPER-SECRET-TEST-KEY'), false, 'Host view MUST NEVER leak apiKey');
  assert.equal(p1View.text.includes('sk-SUPER-SECRET-TEST-KEY'), false, 'Player view MUST NEVER leak apiKey');

  // Advance to GUESS & check all 4 live AI replies replaced preset replies!
  srv.advance(15_000);
  const guessView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  const cardTexts = guessView.cards.map((c) => c.text);
  assert.ok(cardTexts.includes('先摸枕头底下确认手机还有几格电'));
  assert.ok(cardTexts.includes('直接原地把被子拉过头顶先躺平五秒'));
  assert.ok(callCount >= 3);
});

test('v4 Default DeepSeek model, Roleplay Mask & Rule Challenge compliance detection', async (t) => {
  const { checkChallengeCompliance } = await import('../public/play/logic.js');

  // Verify WorkBuddy cloud env defaults to DeepSeek (deepseek-v4.1-flash) when WORKBUDDY_AI_MODEL is unset
  const srvCloud = await startServer({
    env: {
      WORKBUDDY_AI_ENDPOINT: 'https://cloud.example.invalid',
      WORKBUDDY_AI_PUBLISHABLE_KEY: 'pk_test_123',
    },
  });
  t.after(() => srvCloud.close());
  const st = await reqJson(srvCloud.baseUrl, '/api/ai/status');
  assert.equal(st.status, 200);
  assert.equal(st.json.source, 'workbuddy_cloud');
  assert.equal(st.json.model, 'deepseek-v4.1-flash');

  // Client & server challenge compliance checks
  assert.equal(checkChallengeCompliance('ban_char', '我今天吃了面').ok, false);
  assert.equal(checkChallengeCompliance('ban_char', '今天中午吃拉面').ok, true);
  assert.equal(checkChallengeCompliance('exact_6', '今天天气真好').ok, true);
  assert.equal(checkChallengeCompliance('exact_6', '今天真好').ok, false);
  assert.equal(checkChallengeCompliance('question_only', '难道不是吗？').ok, true);
  assert.equal(checkChallengeCompliance('question_only', '确实如此。').ok, false);

  // Roleplay Mask + ban_char challenge room end-to-end
  const srv = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X',
    },
  });
  t.after(() => srv.close());
  const { status, json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'fast', variant: 'roleplay', challenge: 'ban_char', humanCount: 2, botCount: 2, deck: 'q17' },
  });
  assert.equal(status, 200);
  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const p2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;

  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-rp', game: 1, phase: 'LOBBY', type: 'start' },
  });

  const v1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  const v2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p2.token })).json;
  assert.equal(v1.rules.isRoleplay, true);
  assert.ok(v1.rules.roleplayMask?.id && v1.rules.roleplayMask?.badge);
  assert.equal(v1.rules.challenge?.id, 'ban_char');

  // p1 breaks ban_char ("我/的/了"), p2 obeys ban_char
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'w-rp1', game: 1, phase: 'WRITE', type: 'write', text: '我真的受不了这个尴尬场面' },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p2.token,
    body: { id: 'w-rp2', game: 1, phase: 'WRITE', type: 'write', text: '本喵全程面无表情装高冷' },
  });

  srv.advance(15_000);
  const guessView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(guessView.phase, 'GUESS');
  const card1 = guessView.cards.find((c) => c.seat === v1.me.seat);
  const card2 = guessView.cards.find((c) => c.seat === v2.me.seat);
  assert.equal(card1.challengeBroken, true);
  assert.equal(Boolean(card2.challengeBroken), false);
});

test('v4 Telepathy Mind-Sync, Human-Bot Clash, Anonymous Danmaku Reactions & Multi-Round Career Stats', async (t) => {
  const srv = await startServer({ random: () => 0 });
  t.after(() => srv.close());

  const { status, json: host } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'fast', variant: 'telepathy', humanCount: 2, botCount: 2, deck: 't01' },
  });
  assert.equal(status, 200);
  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const p2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;

  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-t1', game: 1, phase: 'LOBBY', type: 'start' },
  });

  const v1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  const v2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p2.token })).json;
  assert.equal(v1.rules.isTelepathy, true);

  // Pick one of the room's bot replies so both humans sync with each other AND clash with that AI!
  const internalRoom = srv.app.game.room(host.code);
  const sampleBotSeat = [...internalRoom.botSeats][0];
  const botWord = internalRoom.seats[sampleBotSeat].text;

  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'wt1', game: 1, phase: 'WRITE', type: 'write', text: botWord },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p2.token,
    body: { id: 'wt2', game: 1, phase: 'WRITE', type: 'write', text: `肯定是${botWord}呀` },
  });

  // Reaction blocked during WRITE (409)
  const rWriteBlocked = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/react`, {
    method: 'POST',
    token: p1.token,
    body: { reactionId: 'ai' },
  });
  assert.equal(rWriteBlocked.status, 409);

  // Advance WRITE (15s) -> GUESS, then test live anonymous danmaku reactions!
  srv.advance(15_000);
  const r1 = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/react`, {
    method: 'POST',
    token: p1.token,
    body: { reactionId: 'ai' },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.json.ok, true);
  assert.equal(r1.json.seq, 1);
  // Immediate rapid-fire within 1s is gracefully throttled
  const rSpam = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/react`, {
    method: 'POST',
    token: p1.token,
    body: { reactionId: 'laugh' },
  });
  assert.equal(rSpam.status, 200);
  assert.equal(rSpam.json.throttled, true);
  // Host view sees reaction cleanly with no seat/token leak
  const hReactView = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(hReactView.json.reactions.length, 1);
  assert.equal(hReactView.json.reactions[0].id, 'ai');
  assert.equal(hReactView.json.reactions[0].emoji, '🤖');
  assert.equal('seat' in hReactView.json.reactions[0], false);
  assert.equal('actor' in hReactView.json.reactions[0], false);

  // Advance GUESS (10s) + FOLLOW (10s) = 20s -> VOTE
  srv.advance(20_000);
  // Old reaction expired after 20s (>6.5s)
  const hVoteView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(hVoteView.reactions.length, 0);

  const all4 = ['A', 'B', 'C', 'D'];
  const bots = all4.filter((s) => s !== v1.me.seat && s !== v2.me.seat);
  // Both humans correctly pick the 2 bots!
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'vt1', game: 1, phase: 'VOTE', type: 'vote', targets: bots },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p2.token,
    body: { id: 'vt2', game: 1, phase: 'VOTE', type: 'vote', targets: bots },
  });

  srv.advance(15_000);
  const revHost = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(revHost.phase, 'REVEAL');
  assert.ok(revHost.result.telepathy.syncCount >= 1, 'Expected Human↔Human telepathy sync');
  assert.ok(revHost.result.telepathy.clashCount >= 1, 'Expected Human↔AI telepathy clash');

  const headline = formatTwistHeadline(revHost.result);
  assert.ok(headline && headline.badge.includes('撞车 AI'));

  const revP1Stage1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(revP1Stage1.result.revealStage, 1);
  assert.equal(revP1Stage1.me.career.games, 0);
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const revP1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(revP1.me.career.games, 1);
  assert.equal(revP1.me.career.totalHits, 2);
  assert.equal(revP1.me.career.perfectGames, 1);
  const mobileRev = buildRevealModel(revP1);
  assert.ok(mobileRev.telepathyBanner && mobileRev.telepathyBanner.title.includes('心灵感应'));
  assert.equal(mobileRev.me.career.games, 1);

  // Rematch -> Round 2 -> verify career accumulates across rematches!
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rematch-t2', game: 1, phase: 'REVEAL', type: 'rematch' },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-t2', game: 2, phase: 'LOBBY', type: 'start' },
  });
  const r2v1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  const r2v2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p2.token })).json;
  srv.advance(35_000);
  const bots2 = all4.filter((s) => s !== r2v1.me.seat && s !== r2v2.me.seat);
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: p1.token,
    body: { id: 'vt2-1', game: 2, phase: 'VOTE', type: 'vote', targets: bots2 },
  });
  srv.advance(15_000);
  const rev2P1Stage1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(rev2P1Stage1.result.revealStage, 1);
  assert.equal(rev2P1Stage1.me.career.games, 1);
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const rev2P1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(rev2P1.me.career.games, 2);
  assert.equal(rev2P1.me.career.totalHits, 4);
  assert.equal(rev2P1.me.career.perfectGames, 2);
});

test('v5 Multiplayer Mimic & Duel modes + Player Write Assist (1x/round) + Live DeepSeek AI Judge Reveal', async (t) => {
  const mockFetch = async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    const sys = reqBody.messages?.[0]?.content || '';
    if (sys.includes('灵感助手')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ suggestions: ['外星哥放我走我帮你们点外卖', '留我太费星际Wi-Fi流量了'] }) } }],
        }),
      };
    }
    if (sys.includes('毒舌搞笑 AI 裁判')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                headline: '全员嘴硬之王对决！',
                mvpSeat: 'A',
                mvpTitle: '嘴强王者',
                mvpReason: '逻辑清奇直接把外星人听沉默了',
                scores: { A: 95, B: 88, C: 82 },
                roasts: [
                  { seat: 'A', text: '这波外卖谈判直接拿捏星际胃' },
                  { seat: 'B', text: '嘴硬程度高达九成，很有潜力' },
                  { seat: 'C', text: '虽然是 AI 但演得相当卖力' },
                ],
                duoVerdict: '两位人类口才拉满，AI 踢馆选手甘拜下风！',
              }),
            },
          }],
        }),
      };
    }
    // Batch bot reply
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ replies: [{ text: '我体内全是冰美式留我亏大了', detail: '我朋友圈都没人赞哪泄得了密' }] }) } }],
      }),
    };
  };

  const srv = await startServer({
    env: { WORKBUDDY_AI_ENDPOINT: 'http://127.0.0.1:3456/v1', WORKBUDDY_AI_MODEL: 'deepseek-v4.1-flash' },
    fetchImpl: mockFetch,
  });
  t.after(() => srv.close());

  // 1) Mimic room: 2 humans + 3 AI = 5 seats, partner-finding rules
  const { status: mSt, json: mHost } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'fast', variant: 'mimic', deck: 'm01' },
  });
  assert.equal(mSt, 200);
  const mp1 = (await reqJson(srv.baseUrl, `/api/rooms/${mHost.code}/join`, { method: 'POST', body: {} })).json;
  const mp2 = (await reqJson(srv.baseUrl, `/api/rooms/${mHost.code}/join`, { method: 'POST', body: {} })).json;
  await reqJson(srv.baseUrl, `/api/rooms/${mHost.code}/act`, {
    method: 'POST',
    token: mHost.token,
    body: { id: 'start-m', game: 1, phase: 'LOBBY', type: 'start' },
  });
  const mv = (await reqJson(srv.baseUrl, `/api/rooms/${mHost.code}/view`, { token: mp1.token })).json;
  assert.equal(mv.rules.isMimic, true);
  assert.equal(mv.rules.voteTarget, 'partner');
  assert.equal(mv.rules.seatCount, 5);
  assert.ok(mv.question.includes('灵魂模仿'));

  // 2) Duel room: 2 humans + 1 hidden AI = 3 seats + Write Assist + Live AI Judge commentary!
  const { status: dSt, json: dHost } = await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'fast', variant: 'duel', deck: 'u01' },
  });
  assert.equal(dSt, 200);
  const dp1 = (await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/join`, { method: 'POST', body: {} })).json;
  const dp2 = (await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/join`, { method: 'POST', body: {} })).json;
  await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/act`, {
    method: 'POST',
    token: dHost.token,
    body: { id: 'start-d', game: 1, phase: 'LOBBY', type: 'start' },
  });

  // Player 1 uses AI Write Assist (1st succeeds with live suggestions, 2nd blocked with 429!)
  const a1 = await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/ai-assist`, {
    method: 'POST',
    token: dp1.token,
    body: { draft: '' },
  });
  assert.equal(a1.status, 200);
  assert.equal(a1.json.source, 'live');
  assert.equal(a1.json.suggestions.length, 2);

  const a2 = await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/ai-assist`, {
    method: 'POST',
    token: dp1.token,
    body: { draft: '' },
  });
  assert.equal(a2.status, 429);

  // Submit answers & advance to REVEAL
  await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/act`, {
    method: 'POST',
    token: dp1.token,
    body: { id: 'wd1', game: 1, phase: 'WRITE', type: 'write', text: a1.json.suggestions[0] },
  });
  await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/act`, {
    method: 'POST',
    token: dp2.token,
    body: { id: 'wd2', game: 1, phase: 'WRITE', type: 'write', text: '抓我回去会拉低星际智商平均线' },
  });
  srv.advance(50_000); // WRITE 15 + GUESS 10 + FOLLOW 10 + VOTE 15 = 50s -> REVEAL
  await new Promise((r) => setTimeout(r, 40));

  const dRev = (await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/view`, { token: dHost.token })).json;
  assert.equal(dRev.phase, 'REVEAL');
  // V6.1 Privacy boundary: multiplayer room REVEAL commentary is strictly local template ('preset') and never uploads human answers
  assert.equal(dRev.result.aiCommentary?.source, 'preset');
  assert.ok(['A', 'B', 'C'].includes(dRev.result.aiCommentary?.mvpSeat));
  assert.equal(typeof dRev.result.aiCommentary?.scores?.A, 'number');
  assert.ok(formatTwistHeadline(dRev.result)?.badge.includes('号'));

  const dp1Stage1 = (await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/view`, { token: dp1.token })).json;
  assert.equal(dp1Stage1.result.revealStage, 1);
  assert.equal(buildRevealModel(dp1Stage1), null);
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const dp1Rev = (await reqJson(srv.baseUrl, `/api/rooms/${dHost.code}/view`, { token: dp1.token })).json;
  const mobileRev = buildRevealModel(dp1Rev);
  assert.ok(typeof mobileRev.aiCommentary?.mvpTitle === 'string' && mobileRev.aiCommentary.mvpTitle.length > 0);
  assert.equal(typeof mobileRev.cards.find((c) => c.seat === 'A')?.duelScore, 'number');
});

test('v5 /api/duo/* Instant 2-Player LLM Playground APIs (Prompt, Duel Judge, Mimic Impostors, Telepathy & Story)', async (t) => {
  const mockFetch = async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    const sys = reqBody.messages?.[0]?.content || '';
    if (sys.includes('创意出题导演')) {
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ prompt: '半夜三点外卖送错了两份螺蛳粉怎么处理？' }) } }] }) };
    }
    if (sys.includes('隐藏 AI 踢馆选手')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                aiReply: '直接当场开播深夜吃播回本',
                scores: { p1: 92, p2: 84, ai: 89 },
                winner: 'p1',
                verdict: '玩家 1 凭借离谱脑洞力压 AI 踢馆选手夺冠！',
                roasts: { p1: '逻辑鬼才', p2: '稍微保守了一点', ai: '差三分就能反杀人类' },
              }),
            },
          }],
        }),
      };
    }
    if (sys.includes('高仿假答案')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                fakes: ['先刷二十分钟外卖软件最后还是点炒饭', '嘴上说早睡结果凌晨一点在看吃播'],
                roast: '两条假线索极其逼真，快看搭子会不会翻车！',
              }),
            },
          }],
        }),
      };
    }
    if (sys.includes('AI 读心术') || sys.includes('语义默契测评')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                syncScore: 91,
                title: '⚡ 咖啡因双胞胎',
                analysis: '瑞幸和冰美式本质上是同款熬夜续命神器！',
                funComment: '建议你们直接合买一张咖啡月卡！',
              }),
            },
          }],
        }),
      };
    }
    // Story director
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: JSON.stringify({
              story: '小明把辣条塞进拖鞋嘴里，拖鞋打了个辣嗝吐出密码，小红顺手拿拖鞋当对讲机呼叫了海底捞服务员！',
              cliffhanger: '电梯门突然打开，门口站着三只举着捞面的机械臂……你们怎么办？',
              p1Badge: '🌶️ 辣条谈判官',
              p2Badge: '📞 拖鞋通讯兵',
              chaosScore: 96,
            }),
          },
        }],
      }),
    };
  };

  const srv = await startServer({
    env: { WORKBUDDY_AI_ENDPOINT: 'http://127.0.0.1:3456/v1', WORKBUDDY_AI_MODEL: 'deepseek-v4.1-flash' },
    fetchImpl: mockFetch,
  });
  t.after(() => srv.close());

  const pr = await reqJson(srv.baseUrl, '/api/duo/prompt', { method: 'POST', body: { gameType: 'duel', recent: [] } });
  assert.equal(pr.status, 200);
  assert.equal(pr.json.source, 'live');
  assert.ok(pr.json.prompt.includes('螺蛳粉'));

  const dj = await reqJson(srv.baseUrl, '/api/duo/duel-judge', {
    method: 'POST',
    body: { prompt: pr.json.prompt, p1Name: '小明', p1Text: '喊室友一起深夜嗦粉', p2Name: '小红', p2Text: '联系骑手退回一份' },
  });
  assert.equal(dj.status, 200);
  assert.equal(dj.json.source, 'live');
  assert.equal(dj.json.winner, 'p1');
  assert.equal(dj.json.scores.p1, 92);

  const mg = await reqJson(srv.baseUrl, '/api/duo/mimic-generate', {
    method: 'POST',
    body: { prompt: '假装对面点外卖', p1Name: '小明', p2Name: '小红', realClue: '每次都点微辣不要葱' },
  });
  assert.equal(mg.status, 200);
  assert.equal(mg.json.source, 'live');
  assert.equal(mg.json.cards.length, 3);
  assert.equal(mg.json.cards.filter((c) => c.isReal).length, 1);

  const tj = await reqJson(srv.baseUrl, '/api/duo/telepathy-judge', {
    method: 'POST',
    body: { prompt: '熬夜续命神器', p1Name: '小明', p1Text: '瑞幸', p2Name: '小红', p2Text: '冰美式' },
  });
  assert.equal(tj.status, 200);
  assert.equal(tj.json.source, 'live');
  assert.equal(tj.json.syncScore, 91);

  const sd = await reqJson(srv.baseUrl, '/api/duo/story-direct', {
    method: 'POST',
    body: { scene: '被困电梯', p1Name: '小明', p1Action: '喂拖鞋辣条', p2Name: '小红', p2Action: '拿拖鞋当对讲机', chapter: 1 },
  });
  assert.equal(sd.status, 200);
  assert.equal(sd.json.source, 'live');
  assert.equal(sd.json.chaosScore, 96);
  assert.ok(sd.json.story.includes('拖鞋'));
});

test('v6 Solo DeepSeek Examiner (/api/solo/interrogate), Duo Bomb Minefield (HMAC token) & Upgraded Duo Modes', async (t) => {
  const mockFetch = async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    const sys = reqBody.messages?.[0]?.content || '';
    const usr = reqBody.messages?.[1]?.content || '';
    if (sys.includes('审讯') || sys.includes('安检官')) {
      if (usr.includes('第一轮图灵审讯')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ examinerReply: '立刻说一件你上次点外卖最社死的事！', quickHints: ['忘记拿筷子', '穿睡衣撞见熟人'] }) } }],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                delta: 38,
                reason: '太真实太丢人，AI 编不出这细节！',
                examinerReply: '行吧，穿拖鞋下楼反锁门外确实只有真人类干得出来，认证放行！',
                quickHints: [],
                rankTitle: '👑 纯血野生人类 S+',
                stampComment: '懒散又嘴硬，100% 碳基人类认证通过！',
              }),
            },
          }],
        }),
      };
    }
    if (sys.includes('藏雷大师')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ theme: '火锅必点菜', mineRule: '不能说任何肉类', mineHint: '⚠️ 暗雷线索：本局忌荤腥！' }) } }],
        }),
      };
    }
    if (sys.includes('词海拆弹')) {
      const isBoom = usr.includes('肥牛');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                status: isBoom ? 'boom' : 'safe',
                comment: isBoom ? '肥牛精准踩中忌荤腥暗雷！' : '土豆片稳稳拆弹，引信加速！',
              }),
            },
          }],
        }),
      };
    }
    if (sys.includes('高仿假答案')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ fakes: ['假线索一', '假线索二', '假线索三'], roast: '4选1地狱难度开启！' }) } }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{}' } }] }),
    };
  };

  const srv = await startServer({
    env: { WORKBUDDY_AI_ENDPOINT: 'http://127.0.0.1:3456/v1', WORKBUDDY_AI_MODEL: 'deepseek-v4.1-flash' },
    fetchImpl: mockFetch,
  });
  t.after(() => srv.close());

  // 1) Solo Live DeepSeek Human Verification Examiner
  const sStart = await reqJson(srv.baseUrl, '/api/solo/interrogate', {
    method: 'POST',
    body: { persona: 'roast', action: 'start' },
  });
  assert.equal(sStart.status, 200);
  assert.equal(sStart.json.source, 'live');
  assert.equal(sStart.json.trustScore, 50);
  assert.equal(sStart.json.finished, false);

  const sReply = await reqJson(srv.baseUrl, '/api/solo/interrogate', {
    method: 'POST',
    body: {
      persona: 'roast',
      action: 'reply',
      history: [{ role: 'ai', text: sStart.json.examinerReply }],
      userReply: '穿着拖鞋下楼拿外卖结果大门啪一声锁上了哈哈',
      trustScore: 70,
      round: 1,
    },
  });
  assert.equal(sReply.status, 200);
  assert.equal(sReply.json.source, 'live');
  assert.equal(sReply.json.finished, true);
  assert.equal(sReply.json.verdict.passed, true);
  assert.ok(sReply.json.verdict.rankTitle.includes('人类'));

  // 2) Duo Bomb Minefield (HMAC-signed token cannot be tampered!)
  const bStart = await reqJson(srv.baseUrl, '/api/duo/bomb-start', { method: 'POST', body: {} });
  assert.equal(bStart.status, 200);
  assert.equal(bStart.json.source, 'live');
  assert.equal(bStart.json.theme, '火锅必点菜');
  assert.ok(bStart.json.secretToken.includes('.'));
  // Ensure mineRule is NOT leaked in start response!
  assert.equal('mineRule' in bStart.json, false);

  // Tampered token rejected with 400
  const bTamper = await reqJson(srv.baseUrl, '/api/duo/bomb-step', {
    method: 'POST',
    body: { secretToken: 'tampered.sig', word: '土豆片' },
  });
  assert.equal(bTamper.status, 400);

  // Safe word passes
  const bSafe = await reqJson(srv.baseUrl, '/api/duo/bomb-step', {
    method: 'POST',
    body: { secretToken: bStart.json.secretToken, word: '土豆片', usedWords: [], round: 1 },
  });
  assert.equal(bSafe.status, 200);
  assert.equal(bSafe.json.status, 'safe');
  assert.equal(bSafe.json.mineRule, null);

  // Repeat word rejected as invalid
  const bDup = await reqJson(srv.baseUrl, '/api/duo/bomb-step', {
    method: 'POST',
    body: { secretToken: bStart.json.secretToken, word: '土豆片', usedWords: ['土豆片'], round: 2 },
  });
  assert.equal(bDup.status, 200);
  assert.equal(bDup.json.status, 'invalid');

  // Mine hit -> boom + reveals hidden mineRule!
  const bBoom = await reqJson(srv.baseUrl, '/api/duo/bomb-step', {
    method: 'POST',
    body: { secretToken: bStart.json.secretToken, word: '肥牛卷', usedWords: ['土豆片'], round: 2 },
  });
  assert.equal(bBoom.status, 200);
  assert.equal(bBoom.json.status, 'boom');
  assert.equal(bBoom.json.mineRule, '不能说任何肉类');

  // 3) Mimic Hell Mode (4 cards: 1 real + 3 AI impostors)
  const mHell = await reqJson(srv.baseUrl, '/api/duo/mimic-generate', {
    method: 'POST',
    body: { prompt: '假装对面点外卖', p1Name: 'A', p2Name: 'B', realClue: '每次点微辣不要葱', fakeCount: 3 },
  });
  assert.equal(mHell.status, 200);
  assert.equal(mHell.json.cards.length, 4);
  assert.equal(mHell.json.cards.filter((c) => c.isReal).length, 1);
});
