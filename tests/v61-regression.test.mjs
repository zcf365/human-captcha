import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createApp } from '../server/index.mjs';
import { REVEAL_STAGE_DURATIONS_MS } from '../server/game/constants.mjs';
import { buildPlayerJoinUrl, sanitizePublicPlayerBaseUrl } from '../server/config.mjs';
import {
  parseRoomCodeFromSearch,
  formatHudHeadline,
  buildRevealModel,
} from '../public/play/logic.js';
import {
  formatRevealVerdictBanner,
} from '../public/host/format.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

async function startServer(options = {}) {
  let clock = options.startMs ?? 1_820_000_000_000;
  const app = createApp({
    loadEnvFile: false,
    env: options.env ?? {},
    now: () => clock,
    random: options.random,
    fetchImpl: options.fetchImpl,
    origin: options.origin,
    publicPlayerUrl: options.publicPlayerUrl,
    qrLib: options.qrLib,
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

async function reqJson(baseUrl, urlPath, { method = 'GET', token, headers = {}, body } = {}) {
  const h = { ...headers };
  if (token) h['X-Session-Token'] = token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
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

test('V6.1-1 QR & Join URL: configurable public player entry preserves sharecode, strips tokens, never overrides local origins', async (t) => {
  // 1) Pure URL sanitization strips secrets/tokens/old room codes while keeping safe share params
  const sanitized = sanitizePublicPlayerBaseUrl(
    'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X&shareId=abc123&token=SECRET&hostToken=HOST&code=111111#frag',
  );
  assert.equal(sanitized, 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=6NKQBP5C2X&shareId=abc123');
  const joined = buildPlayerJoinUrl(sanitized, '007312');
  assert.equal(
    joined,
    'https://human-captcha-cn.app.workbuddy.host/play?code=007312&sharecode=6NKQBP5C2X&shareId=abc123',
  );
  assert.equal(joined.includes('SECRET'), false);
  assert.equal(joined.includes('HOST'), false);

  // Leading zeros survive regardless of query param ordering
  assert.deepEqual(parseRoomCodeFromSearch('?code=007312&sharecode=6NKQBP5C2X'), {
    raw: '007312',
    normalized: '007312',
    valid: true,
  });
  assert.deepEqual(parseRoomCodeFromSearch('?sharecode=6NKQBP5C2X&code=007312'), {
    raw: '007312',
    normalized: '007312',
    valid: true,
  });

  // 2) Explicit PUBLIC_PLAYER_URL -> view.joinUrl AND /qr encode the exact same URL with sharecode
  let qrEncodedText = '';
  const srvPublic = await startServer({
    env: {
      PUBLIC_PLAYER_URL: 'https://human-captcha-cn.app.workbuddy.host/play?sharecode=CUSTOMSHARE9&token=NEVER_LEAK',
    },
    qrLib: {
      toBuffer: async (text) => {
        qrEncodedText = text;
        return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      },
    },
  });
  t.after(() => srvPublic.close());

  const h1 = (await reqJson(srvPublic.baseUrl, '/api/rooms', { method: 'POST', body: { pace: 'stage' } })).json;
  const v1 = (await reqJson(srvPublic.baseUrl, `/api/rooms/${h1.code}/view`, { token: h1.token })).json;
  const expectedUrl = `https://human-captcha-cn.app.workbuddy.host/play?code=${h1.code}&sharecode=CUSTOMSHARE9`;
  assert.equal(v1.joinUrl, expectedUrl);

  const qrRes = await fetch(`${srvPublic.baseUrl}/api/rooms/${h1.code}/qr`, {
    headers: { 'X-Session-Token': h1.token },
  });
  assert.equal(qrRes.status, 200);
  assert.equal(qrRes.headers.get('content-type'), 'image/png');
  assert.equal(qrEncodedText, expectedUrl);
  assert.equal(qrEncodedText.includes(h1.token), false);
  assert.equal(qrEncodedText.includes('NEVER_LEAK'), false);

  // 3) Local / LAN environment without PUBLIC_PLAYER_URL or WorkBuddy cloud MUST NOT be hijacked by WorkBuddy domain
  const srvLocal = await startServer({
    origin: 'http://192.168.10.22:3000',
    env: {},
  });
  t.after(() => srvLocal.close());

  const h2 = (await reqJson(srvLocal.baseUrl, '/api/rooms', { method: 'POST', body: { pace: 'stage' } })).json;
  const v2 = (await reqJson(srvLocal.baseUrl, `/api/rooms/${h2.code}/view`, { token: h2.token })).json;
  assert.equal(v2.joinUrl, `http://192.168.10.22:3000/play?code=${h2.code}`);
  assert.equal(v2.joinUrl.includes('workbuddy.host'), false);

  // 4) WorkBuddy cloud runtime fallback (when reverse proxy rewrites Host to 127.0.0.1 and PUBLIC_PLAYER_URL is omitted)
  const srvWb = await startServer({
    env: {
      WORKBUDDY_AI_ENDPOINT: 'https://cloud.example/v1',
      WORKBUDDY_AI_PUBLISHABLE_KEY: 'pub-demo-key',
    },
  });
  t.after(() => srvWb.close());

  const h3 = (await reqJson(srvWb.baseUrl, '/api/rooms', { method: 'POST', body: { pace: 'stage' } })).json;
  const v3 = (await reqJson(srvWb.baseUrl, `/api/rooms/${h3.code}/view`, { token: h3.token })).json;
  assert.equal(
    v3.joinUrl,
    `https://human-captcha-cn.app.workbuddy.host/play?code=${h3.code}&sharecode=6NKQBP5C2X`,
  );
});

test('V6.1-2 AI Commentary Privacy: multiplayer rooms NEVER send human answers, follow-ups, or seat labels to external LLM', async (t) => {
  const capturedPayloads = [];
  const mockFetch = async (_url, init) => {
    const bodyText = String(init?.body || '');
    capturedPayloads.push(bodyText);
    return {
      ok: false,
      status: 503,
      json: async () => ({ error: 'simulated outage' }),
    };
  };

  const srv = await startServer({
    env: {
      LLM_API_URL: 'https://mock-llm.local/v1/chat/completions',
      LLM_API_KEY: 'sk-test-privacy-check',
      LLM_MODEL: 'deepseek-v4.1-flash',
    },
    fetchImpl: mockFetch,
  });
  t.after(() => srv.close());

  const host = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', deck: 'q01' },
  })).json;

  const players = [];
  for (let i = 0; i < 4; i += 1) {
    players.push((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json);
  }

  // Start room (WRITE triggers bot opponent generation — allowed, question-only!)
  const startRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'start-priv', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(startRes.status, 200);

  const CANARY_FIRST = 'QA_CANARY_FIRST_SECRET_4910';
  const CANARY_FOLLOW = 'QA_CANARY_FOLLOW_SECRET_8231';

  for (let i = 0; i < players.length; i += 1) {
    const wr = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: {
        id: `w-${i}`,
        game: 1,
        phase: 'WRITE',
        type: 'write',
        text: i === 0 ? CANARY_FIRST : `普通人类首答样本${i}`,
      },
    });
    assert.equal(wr.status, 200);
  }

  // Advance to GUESS -> FOLLOW
  srv.advance(20_000);
  srv.advance(15_000);

  for (let i = 0; i < players.length; i += 1) {
    const fl = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
      method: 'POST',
      token: players[i].token,
      body: {
        id: `f-${i}`,
        game: 1,
        phase: 'FOLLOW',
        type: 'follow',
        text: i === 0 ? CANARY_FOLLOW : `普通人类追问样本${i}`,
      },
    });
    assert.equal(fl.status, 200);
  }

  const callsBeforeReveal = capturedPayloads.length;
  // Advance FOLLOW -> VOTE -> REVEAL
  srv.advance(15_000);
  srv.advance(20_000);
  await new Promise((resolve) => setTimeout(resolve, 60));

  const revealView = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(revealView.phase, 'REVEAL');
  assert.equal(revealView.result.aiCommentaryPending, false);
  assert.equal(revealView.result.aiCommentary?.source, 'preset');
  assert.ok(typeof revealView.result.aiCommentary?.headline === 'string' && revealView.result.aiCommentary.headline.length > 0);

  // ZERO new LLM calls on REVEAL!
  assert.equal(capturedPayloads.length, callsBeforeReveal, 'REVEAL must not invoke external LLM for room commentary');

  // Assert ZERO captured LLM payloads anywhere in the game contain human answers or follow-ups!
  const allSent = capturedPayloads.join('\n');
  assert.equal(allSent.includes(CANARY_FIRST), false, 'Human first answer leaked to external LLM');
  assert.equal(allSent.includes(CANARY_FOLLOW), false, 'Human follow-up answer leaked to external LLM');
  assert.equal(allSent.includes('普通人类首答样本'), false, 'Other human answers leaked to external LLM');
  assert.equal(allSent.includes('普通人类追问样本'), false, 'Other human follow-ups leaked to external LLM');
});

test('V6.1-3 Twist Mode Lobby Zero-Leak: players see readiness only and cannot infer bot count from joined/minPlayers/seatCount', async (t) => {
  const srv = await startServer({ origin: 'http://127.0.0.1:3000' });
  t.after(() => srv.close());

  const host = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', humanCount: 3, botCount: 2, twist: true, deck: 'q01' },
  })).json;

  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const p2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;

  // Before 3rd player joins: player sees lobbyReady=false and ZERO count hints
  const pViewNotReady = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(pViewNotReady.phase, 'LOBBY');
  assert.equal(pViewNotReady.lobbyReady, false);
  assert.equal(pViewNotReady.joined, null);
  assert.equal(pViewNotReady.rules.twist, true);
  assert.equal(pViewNotReady.rules.expectedBots, null);
  assert.equal(pViewNotReady.rules.minPlayers, null);
  assert.equal(pViewNotReady.rules.maxPlayers, null);
  assert.equal(pViewNotReady.rules.seatCount, null);
  assert.equal(pViewNotReady.rules.maxVote, null);
  assert.equal(formatHudHeadline(pViewNotReady, null), '已入座 · 等待开局');

  // 3rd player joins: lobbyReady flips true, counts STILL hidden from players
  const p3 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json;
  const pViewReady = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p3.token })).json;
  assert.equal(pViewReady.lobbyReady, true);
  assert.equal(pViewReady.joined, null);
  assert.equal(pViewReady.rules.minPlayers, null);
  assert.equal(pViewReady.rules.maxPlayers, null);
  assert.equal(pViewReady.rules.seatCount, null);
  assert.equal(formatHudHeadline(pViewReady, null), '准备就绪 · 等待主持人开局');

  // Host view retains private counts for control
  const hLobby = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  assert.equal(hLobby.joined, 3);
  assert.equal(hLobby.lobbyReady, true);
  assert.equal(hLobby.rules.minPlayers, 3);

  // Start game: WRITE/GUESS/FOLLOW/VOTE still hide joined/minPlayers/maxPlayers/expectedBots from players
  const st = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'st-tw', game: 1, phase: 'LOBBY', type: 'start' },
  });
  assert.equal(st.status, 200);

  const pWrite = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(pWrite.phase, 'WRITE');
  assert.equal(pWrite.joined, null);
  assert.equal(pWrite.rules.expectedBots, null);
  assert.equal(pWrite.rules.minPlayers, null);
  assert.equal(pWrite.rules.maxPlayers, null);

  // Advance to REVEAL Stage 1: player view still withholds twist counts until Stage 3
  srv.advance(70_000);
  const pRevealStage1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(pRevealStage1.phase, 'REVEAL');
  assert.equal(pRevealStage1.result.revealStage, 1);
  assert.equal(pRevealStage1.joined, null);
  assert.equal('humanCount' in pRevealStage1.result, false);
  assert.equal('botCount' in pRevealStage1.result, false);
  assert.equal('twistType' in pRevealStage1.result, false);

  // Advance to REVEAL Stage 3: truth is revealed cleanly
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const pReveal = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: p1.token })).json;
  assert.equal(pReveal.phase, 'REVEAL');
  assert.equal(pReveal.result.revealStage, 3);
  assert.equal(pReveal.result.humanCount, 3);
  assert.equal(pReveal.result.botCount, 2);
  assert.equal(pReveal.result.twistType, 'custom_twist');
});

test('V6.1-4 Default test runner fails loudly (non-zero exit) when 0 test files match', () => {
  const res = spawnSync(
    process.execPath,
    [path.join(PROJECT_ROOT, 'scripts', 'run-tests.mjs'), 'tests/__nonexistent_empty_dir__'],
    { cwd: PROJECT_ROOT, encoding: 'utf8' },
  );
  assert.notEqual(res.status, 0, 'Test runner MUST exit non-zero when 0 tests match');
  assert.match(`${res.stdout}\n${res.stderr}`, /0 test files matched/i);
});

test('V6.1-5 Offline model status display, zero external CDN analytics script, and unified V6.1 version copy', async (t) => {
  const srv = await startServer({ env: {} });
  t.after(() => srv.close());

  const st = await reqJson(srv.baseUrl, '/api/ai/status');
  assert.equal(st.status, 200);
  assert.equal(st.json.configured, false);

  const indexHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('cdn.jsdelivr.net'), false, 'index.html must not load external jsDelivr analytics script');
  assert.equal(indexHtml.includes('DeepSeek 实时驱动'), false, 'index.html must not hardcode live DeepSeek pill statically');
  assert.ok(indexHtml.includes('/api/ai/status'), 'index.html must probe /api/ai/status dynamically');
  assert.ok(/V6\.[12]/.test(indexHtml), 'index.html must display unified V6.x version label');

  const soloHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'solo.html'), 'utf8');
  assert.equal(soloHtml.includes('AI 实时审讯'), false, 'solo.html must not hardcode live AI interrogation before probing status');
  assert.ok(soloHtml.includes('soloAiBadge'), 'solo.html must include dynamic engine badge');

  const hostAppJs = fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'host', 'app.js'), 'utf8');
  assert.equal(hostAppJs.includes('控制台 v5'), false, 'host/app.js must not keep stale v5 title');
  assert.equal(hostAppJs.includes('HOST STUDIO V5'), false, 'host/app.js must not keep stale V5 studio banner');
  assert.ok(/V6\.[12]/.test(hostAppJs), 'host/app.js must display unified V6.x copy');
  assert.ok(hostAppJs.includes('roadshowLaunchBtn'), 'host/app.js must provide one-click roadshow launch mode');
});

test('V6.1-6 Upgraded Identity Reveal helpers: universal verdict banner & mobile personal reveal hero', () => {
  const classicResult = {
    seats: [
      { seat: 'A', role: 'human', votes: 2, reasons: { neat: 1, fake: 0, joke: 0, gut: 0 } },
      { seat: 'B', role: 'bot', votes: 3, reasons: { neat: 2, fake: 1, joke: 0, gut: 0 } },
      { seat: 'C', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
      { seat: 'D', role: 'human', votes: 1, reasons: { neat: 0, fake: 0, joke: 0, gut: 1 } },
      { seat: 'E', role: 'bot', votes: 2, reasons: { neat: 0, fake: 2, joke: 0, gut: 0 } },
      { seat: 'F', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
    ],
    validVotes: 4,
    hits: 5,
    rate: 63,
    paired: 4,
    changed: 1,
    framed: ['A'],
    hidden: ['E'],
    allCaught: false,
    source: 'preset',
    scoringMode: 'classic',
    twistType: null,
    humanCount: 4,
    botCount: 2,
  };

  const banner = formatRevealVerdictBanner(classicResult);
  assert.ok(banner);
  assert.ok(banner.badge.includes('B、E'));
  assert.ok(banner.text.includes('63%'));

  const mobilePerfect = buildRevealModel({
    game: 1,
    phase: 'REVEAL',
    cards: classicResult.seats.map((s) => ({ seat: s.seat, text: '示例回答', detail: '示例追问' })),
    me: { seat: 'C', targets: ['B', 'E'], hits: 2, exactMatch: true, guess: { target: 'B', reason: 'neat' } },
    result: classicResult,
  });
  assert.deepEqual(mobilePerfect.botSeats, ['B', 'E']);
  assert.equal(mobilePerfect.verdictHero.tone, 'perfect');
  assert.ok(mobilePerfect.verdictHero.title.includes('满分识破'));
});
