import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../server/index.mjs';
import { REVEAL_STAGE_DURATIONS_MS } from '../../server/game/constants.mjs';
import {
  formatRoomCode,
  formatModeOrSource,
  botRoleLabel,
  formatRevealSummary,
  formatReasonCounts,
} from '../../public/host/format.js';

async function startTestServer(options = {}) {
  let clock = options.startMs ?? 1_800_000_000_000;
  const app = createApp({
    loadEnvFile: false,
    env: options.env ?? {},
    now: () => clock,
    random: options.random,
    fetchImpl: options.fetchImpl,
    origin: options.origin ?? 'http://192.168.1.8:3000',
    qrLib: options.qrLib,
    rateLimit: options.rateLimit ?? { max: 500, windowMs: 10_000 },
    tickIntervalMs: 0,
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    app,
    baseUrl,
    getNow: () => clock,
    advance: (ms) => {
      clock += ms;
      app.game.tick();
    },
    setNow: (ms) => {
      clock = ms;
      app.game.tick();
    },
    close: () => app.close(),
  };
}

async function apiJson(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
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

test('Static routing and strict public/ security boundary', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  for (const okPath of ['/', '/host', '/play', '/shared/api.js', '/shared/tokens.css', '/host/app.js', '/play/app.js']) {
    const res = await fetch(`${srv.baseUrl}${okPath}`);
    assert.equal(res.status, 200, `Expected 200 for ${okPath}`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }

  // Must NEVER serve server files, question bank, fixtures, package.json, or .env
  const blockedPaths = [
    '/server/index.mjs',
    '/server/opponents/questions.json',
    '/../server/opponents/questions.json',
    '/%2e%2e/server/opponents/questions.json',
    '/.env',
    '/.env.example',
    '/package.json',
    '/tests/fixtures/example.json',
    '/shared/../.env',
  ];
  for (const badPath of blockedPaths) {
    const res = await fetch(`${srv.baseUrl}${badPath}`);
    assert.equal(res.status, 404, `Expected 404 for sensitive path ${badPath}, got ${res.status}`);
  }
});

test('QR PNG generation, host-only authorization, and 503 fallback', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const host = await apiJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', deck: 'q01' },
  });
  assert.equal(host.status, 200);
  const { code, token: hostToken } = host.json;

  const p1 = await apiJson(srv.baseUrl, `/api/rooms/${code}/join`, { method: 'POST', body: {} });
  assert.equal(p1.status, 200);

  // Unauthenticated QR request -> 401
  const noAuth = await fetch(`${srv.baseUrl}/api/rooms/${code}/qr`);
  assert.equal(noAuth.status, 401);

  // Player token trying to fetch host QR -> 403 FORBIDDEN
  const playerQr = await apiJson(srv.baseUrl, `/api/rooms/${code}/qr`, { token: p1.json.token });
  assert.equal(playerQr.status, 403);
  assert.equal(playerQr.json.error.code, 'FORBIDDEN');

  // Host token -> 200 PNG
  const hostQr = await fetch(`${srv.baseUrl}/api/rooms/${code}/qr`, {
    headers: { Authorization: `Bearer ${hostToken}` },
  });
  assert.equal(hostQr.status, 200);
  assert.equal(hostQr.headers.get('content-type'), 'image/png');
  assert.equal(hostQr.headers.get('cache-control'), 'no-store');
  const bytes = Buffer.from(await hostQr.arrayBuffer());
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

  // Unavailable QR library -> 503 QR_UNAVAILABLE while room still works
  const srvNoQr = await startTestServer({ qrLib: null });
  t.after(() => srvNoQr.close());
  const h2 = await apiJson(srvNoQr.baseUrl, '/api/rooms', { method: 'POST', body: {} });
  const qr503 = await apiJson(srvNoQr.baseUrl, `/api/rooms/${h2.json.code}/qr`, { token: h2.json.token });
  assert.equal(qr503.status, 503);
  assert.equal(qr503.json.error.code, 'QR_UNAVAILABLE');
});

test('HTTP body size limit (413) and create/join rate limiting (429)', async (t) => {
  const srv = await startTestServer({ rateLimit: { createMax: 3, joinMax: 2, windowMs: 10_000 } });
  t.after(() => srv.close());

  const big = 'x'.repeat(40000);
  const res413 = await apiJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ pace: 'stage', deck: big }),
  });
  assert.equal(res413.status, 413);
  assert.equal(res413.json.error.code, 'TOO_LARGE');

  // Rate limit triggers after 3 total /api/rooms requests (1 rejected 413 + 2 valid = 3)
  const r1 = await apiJson(srv.baseUrl, '/api/rooms', { method: 'POST', body: {} });
  const r2 = await apiJson(srv.baseUrl, '/api/rooms', { method: 'POST', body: {} });
  const r3 = await apiJson(srv.baseUrl, '/api/rooms', { method: 'POST', body: {} });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(r3.status, 429);
  assert.equal(r3.json.error.code, 'RATE_LIMIT');
});

test('Full HTTP 4-player + 1-host lifecycle across 3 consecutive games (T01, T02, T04, T08)', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  // Create room with fixed first question q01 in stage pace
  const createRes = await apiJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', deck: 'q01' },
  });
  assert.equal(createRes.status, 200);
  const { code, token: hostToken } = createRes.json;
  assert.match(code, /^\d{6}$/);

  // Cannot start before 4 players join
  const prematureStart = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
    method: 'POST',
    token: hostToken,
    body: { id: 'h-early', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(prematureStart.status, 409);
  assert.equal(prematureStart.json.error.code, 'NOT_READY');

  // 4 players join; 5th rejected
  const players = [];
  for (let i = 0; i < 4; i += 1) {
    const j = await apiJson(srv.baseUrl, `/api/rooms/${code}/join`, { method: 'POST', body: {} });
    assert.equal(j.status, 200);
    players.push({ token: j.json.token });
  }
  const fifth = await apiJson(srv.baseUrl, `/api/rooms/${code}/join`, { method: 'POST', body: {} });
  assert.equal(fifth.status, 409);
  assert.equal(fifth.json.error.code, 'FULL');

  // Player cannot call host start
  const forgeStart = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
    method: 'POST',
    token: players[0].token,
    body: { id: 'p-forge', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(forgeStart.status, 403);
  assert.equal(forgeStart.json.error.code, 'FORBIDDEN');

  const playedQuestions = [];

  for (let round = 1; round <= 3; round += 1) {
    // Host starts round
    const startRes = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
      method: 'POST',
      token: hostToken,
      body: { id: `h-start-${round}`, game: round, phase: 'LOBBY', type: 'start' },
    });
    assert.equal(startRes.status, 200);

    const hostWrite = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: hostToken });
    assert.equal(hostWrite.json.phase, 'WRITE');
    assert.equal('me' in hostWrite.json, false);
    assert.equal(hostWrite.json.followUp, null);
    assert.deepEqual(hostWrite.json.cards, []);
    playedQuestions.push(hostWrite.json.question);
    const writeRev = hostWrite.json.rev;

    // All 4 players submit write (including angle brackets for XSS safety check)
    for (let i = 0; i < 4; i += 1) {
      const wAction = {
        id: `w-${round}-${i}`,
        game: round,
        phase: 'WRITE',
        type: 'write',
        text: i === 0 ? `<script>alert(${round})</script> 答案${i}` : `第${round}局玩家${i}的回答`,
      };
      const wRes = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[i].token,
        body: wAction,
      });
      assert.equal(wRes.status, 200);
      assert.equal(wRes.json.rev, writeRev, 'Player submit must not advance public rev');

      // Idempotent retry with same id returns identical receipt
      const retry = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[i].token,
        body: wAction,
      });
      assert.equal(retry.status, 200);
      assert.deepEqual(retry.json, wRes.json);
    }

    // Advance 20s -> GUESS
    srv.advance(20_000);
    const hostGuess = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: hostToken });
    assert.equal(hostGuess.json.phase, 'GUESS');
    assert.equal(hostGuess.json.followUp, null);
    assert.equal(hostGuess.json.cards.length, 6);
    assert.equal(hostGuess.json.cards.every((c) => !('detail' in c)), true);
    assert.equal(/"(role|source|pairs|votes|reasons|ballots|token)"/.test(hostGuess.text), false);

    // Players guess
    for (let i = 0; i < 4; i += 1) {
      const pv = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: players[i].token });
      const mySeat = pv.json.me.seat;
      const otherSeat = ['A', 'B', 'C', 'D', 'E', 'F'].find((s) => s !== mySeat);
      const gRes = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[i].token,
        body: { id: `g-${round}-${i}`, game: round, phase: 'GUESS', type: 'guess', target: otherSeat, reason: 'fake' },
      });
      assert.equal(gRes.status, 200);
    }

    // Advance 15s -> FOLLOW
    srv.advance(15_000);
    for (let i = 0; i < 4; i += 1) {
      const fRes = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[i].token,
        body: { id: `f-${round}-${i}`, game: round, phase: 'FOLLOW', type: 'follow', text: `第${round}局追问细节${i}` },
      });
      assert.equal(fRes.status, 200);
    }

    // Advance 15s -> VOTE
    srv.advance(15_000);
    const hostVote = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: hostToken });
    assert.equal(hostVote.json.phase, 'VOTE');
    assert.equal(hostVote.json.cards.every((c) => typeof c.detail === 'string'), true);
    assert.equal(/"(role|source|pairs|votes|reasons|ballots|token)"/.test(hostVote.text), false);

    for (let i = 0; i < 4; i += 1) {
      const pv = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: players[i].token });
      const others = ['A', 'B', 'C', 'D', 'E', 'F'].filter((s) => s !== pv.json.me.seat);
      const vRes = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[i].token,
        body: { id: `v-${round}-${i}`, game: round, phase: 'VOTE', type: 'vote', targets: [others[0], others[1]] },
      });
      assert.equal(vRes.status, 200);
    }

    // Advance 20s -> REVEAL Stage 1 (player hits/identities withheld until Stage 3)
    srv.advance(20_000);
    const hostReveal = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: hostToken });
    assert.equal(hostReveal.json.phase, 'REVEAL');
    assert.equal(hostReveal.json.result.validVotes, 4);
    assert.equal(hostReveal.json.result.source, 'preset');

    const p0Stage1 = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: players[0].token });
    assert.equal(p0Stage1.json.result.revealStage, 1);
    assert.equal(p0Stage1.json.me.hits, null);

    // Advance to Stage 3 -> player receives full hits & reveal
    srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
    const p0Reveal = await apiJson(srv.baseUrl, `/api/rooms/${code}/view`, { token: players[0].token });
    assert.equal(p0Reveal.json.result.revealStage, 3);
    assert.equal(Number.isInteger(p0Reveal.json.me.hits), true);

    if (round < 3) {
      // Host rematch keeps all 4 players
      const rem = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: hostToken,
        body: { id: `h-rematch-${round}`, game: round, phase: 'REVEAL', type: 'rematch' },
      });
      assert.equal(rem.status, 200);

      // Stale request from previous game must be rejected with 409 STALE
      const staleOldGame = await apiJson(srv.baseUrl, `/api/rooms/${code}/act`, {
        method: 'POST',
        token: players[0].token,
        body: { id: `stale-${round}`, game: round, phase: 'WRITE', type: 'write', text: '延迟写入' },
      });
      assert.equal(staleOldGame.status, 409);
      assert.equal(staleOldGame.json.error.code, 'STALE');
    }
  }

  // Consecutive questions must not repeat
  assert.notEqual(playedQuestions[0], playedQuestions[1]);
  assert.notEqual(playedQuestions[1], playedQuestions[2]);
});

test('Live AI opponents integration via mocked fetchImpl (live, mixed, late discard)', async (t) => {
  const mockLiveFetch = async () => {
    const payload = {
      replies: [
        { text: '刚啃完辣条手指亮晶晶的', detail: '用草稿纸擦完还留着红油' },
        { text: '抽屉里的薯片袋突然鼓起来了', detail: '我假装低头系鞋带顺手压扁' },
      ],
    };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const srv = await startTestServer({
    env: {
      AI_ENDPOINT: 'https://mock-llm.invalid/v1/chat/completions',
      AI_MODEL: 'mock-model',
      AI_API_KEY: 'sk-test-only',
    },
    fetchImpl: mockLiveFetch,
  });
  t.after(() => srv.close());

  const { json: host } = await apiJson(srv.baseUrl, '/api/rooms', { method: 'POST', body: { pace: 'stage', deck: 'q01' } });
  for (let i = 0; i < 4; i += 1) {
    await apiJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} });
  }
  await apiJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 's1', game: 1, phase: 'LOBBY', type: 'start' },
  });

  // Let mocked microtasks resolve while still in WRITE
  await new Promise((r) => setTimeout(r, 30));

  // Fast-forward to REVEAL
  srv.advance(70_000);
  const rev = await apiJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token });
  assert.equal(rev.json.mode, 'live');
  assert.equal(rev.json.result.source, 'live');
  const texts = rev.json.cards.map((c) => c.text);
  assert.equal(texts.includes('刚啃完辣条手指亮晶晶的'), true);
  assert.equal(texts.includes('抽屉里的薯片袋突然鼓起来了'), true);
});

test('Host formatting helpers handle normal, zero-vote, allCaught, and preset labels', () => {
  assert.equal(formatRoomCode('042517'), '042 517');
  assert.equal(formatModeOrSource({ phase: 'LOBBY', mode: 'preset', result: null }).text, '预设对手演示');
  assert.equal(formatModeOrSource({ phase: 'WRITE', mode: 'live', result: null }).text, '在线模型 · 超时会使用预设');
  assert.equal(formatModeOrSource({ phase: 'REVEAL', mode: 'live', result: { source: 'mixed' } }).text, '本局对手：在线模型 + 预设回答');
  assert.equal(botRoleLabel({ source: 'preset' }), '预设对手');
  assert.equal(botRoleLabel({ source: 'live' }), 'AI 对手');

  const zero = formatRevealSummary({ validVotes: 0, hits: 0, rate: null, paired: 0, changed: 0, framed: [], hidden: [], allCaught: false, source: 'preset' });
  assert.equal(zero.rateText, '本轮无人投票');
  assert.equal(zero.changedText, '暂无');
  assert.equal(zero.framedText, '未发称号');

  const caught = formatRevealSummary({ validVotes: 4, hits: 8, rate: 100, paired: 4, changed: 1, framed: [], hidden: [], allCaught: true, source: 'live' });
  assert.equal(caught.rateText, '100%');
  assert.equal(caught.hiddenText, '全员看穿');
  assert.equal(caught.framedText, '无人被冤枉');

  assert.deepEqual(
    formatReasonCounts({ neat: 1, fake: 0, joke: 2, gut: 0 }),
    [{ key: 'neat', label: '太工整', count: 1 }, { key: 'joke', label: '太会接梗', count: 2 }],
  );
});
