import test from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../server/index.mjs';
import { REVEAL_STAGE_DURATIONS_MS } from '../server/game/constants.mjs';

async function startServer(options = {}) {
  let clock = options.startMs ?? 1_830_000_000_000;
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

test('V6.2-1 Synchronized 3-Act Reveal: shared stage, host manual/skip/replay, forbidden for player, and auto-advance on host drop', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  const host = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', deck: 'q01' },
  })).json;

  const players = [];
  for (let i = 0; i < 4; i += 1) {
    players.push((await reqJson(srv.baseUrl, `/api/rooms/${host.code}/join`, { method: 'POST', body: {} })).json);
  }
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 's1', game: 1, phase: 'LOBBY', type: 'start' },
  });

  // Jump exactly to REVEAL entry (70_000ms) -> BOTH host and player start synchronized at revealStage = 1
  srv.advance(70_000);
  const h1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: host.token })).json;
  const p1 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[0].token })).json;
  assert.equal(h1.phase, 'REVEAL');
  assert.equal(h1.result.revealStage, 1);
  assert.equal(p1.result.revealStage, 1);
  assert.equal(typeof h1.result.revealNextAtMs, 'number');

  // Non-host player attempting reveal_next or reveal_skip MUST be 403 FORBIDDEN
  const badSkip = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: players[0].token,
    body: { id: 'p-skip', game: 1, phase: 'REVEAL', type: 'reveal_skip' },
  });
  assert.equal(badSkip.status, 403);
  assert.equal(badSkip.json.error.code, 'FORBIDDEN');

  // Host clicks reveal_next -> BOTH host and player advance to stage 2 immediately
  const nextRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rn-1', game: 1, phase: 'REVEAL', type: 'reveal_next' },
  });
  assert.equal(nextRes.status, 200);
  assert.equal(nextRes.json.revealStage, 2);
  const pStage2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[0].token })).json;
  assert.equal(pStage2.result.revealStage, 2);

  // Host clicks reveal_skip -> jumps directly to stage 3, revealNextAtMs cleared
  const skipRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rs-1', game: 1, phase: 'REVEAL', type: 'reveal_skip' },
  });
  assert.equal(skipRes.status, 200);
  assert.equal(skipRes.json.revealStage, 3);
  const pStage3 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[0].token })).json;
  assert.equal(pStage3.result.revealStage, 3);
  assert.equal(pStage3.result.revealNextAtMs, null);

  // Host clicks reveal_replay -> resets BOTH host and player back to stage 1
  const replayRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'rr-1', game: 1, phase: 'REVEAL', type: 'reveal_replay' },
  });
  assert.equal(replayRes.status, 200);
  assert.equal(replayRes.json.revealStage, 1);

  // Simulate Host disconnect / timeout: ZERO host actions, ONLY server clock advancing!
  srv.advance(REVEAL_STAGE_DURATIONS_MS[1]);
  const pAuto2 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[0].token })).json;
  assert.equal(pAuto2.result.revealStage, 2, 'Server clock must auto-advance stage 1 -> 2 when host drops');

  srv.advance(REVEAL_STAGE_DURATIONS_MS[2]);
  const pAuto3 = (await reqJson(srv.baseUrl, `/api/rooms/${host.code}/view`, { token: players[0].token })).json;
  assert.equal(pAuto3.result.revealStage, 3, 'Server clock must auto-advance stage 2 -> 3 when host drops');
  assert.equal(pAuto3.result.revealNextAtMs, null);
});

test('V6.2-2 Online Write Assist privacy: prompt-only generation NEVER forwards player draft text to external LLM', async (t) => {
  const capturedBodies = [];
  const mockFetch = async (_url, init) => {
    capturedBodies.push(String(init?.body || ''));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestions: ['塑料袋一捏就咔嚓响，全班瞬间安静', '我假装低头翻书，其实手心全是汗'],
              }),
            },
          },
        ],
      }),
    };
  };

  const srv = await startServer({
    env: {
      AI_ENDPOINT: 'https://api.mock-assist.example/v1/chat/completions',
      AI_API_KEY: 'sk-test-assist',
      AI_MODEL: 'deepseek-v4.1-flash',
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
  await reqJson(srv.baseUrl, `/api/rooms/${host.code}/act`, {
    method: 'POST',
    token: host.token,
    body: { id: 'st-assist', game: 1, phase: 'LOBBY', type: 'start' },
  });

  const DRAFT_SECRET = 'QA_PRIVATE_DRAFT_MUST_NOT_UPLOAD_5512';
  const assistRes = await reqJson(srv.baseUrl, `/api/rooms/${host.code}/ai-assist`, {
    method: 'POST',
    token: players[0].token,
    body: { draft: DRAFT_SECRET },
  });
  assert.equal(assistRes.status, 200);
  assert.equal(assistRes.json.source, 'live');
  assert.equal(assistRes.json.suggestions.length, 2);

  const allPayloadText = capturedBodies.join('\n');
  assert.equal(allPayloadText.includes(DRAFT_SECRET), false, 'Write assist MUST NOT forward player draft to external LLM');
});

test('V6.2-3 Zero-vote guard: validVotes=0 skips MVP award, while active empty [] votes in all_human twist are recognized cleanly', async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());

  // Case A: Classic/twist room where NOBODY votes (validVotes === 0)
  const hZero = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', humanCount: 3, botCount: 2, twist: true, deck: 'q01' },
  })).json;
  for (let i = 0; i < 3; i += 1) {
    await reqJson(srv.baseUrl, `/api/rooms/${hZero.code}/join`, { method: 'POST', body: {} });
  }
  await reqJson(srv.baseUrl, `/api/rooms/${hZero.code}/act`, {
    method: 'POST',
    token: hZero.token,
    body: { id: 'st-z', game: 1, phase: 'LOBBY', type: 'start' },
  });
  srv.advance(75_000); // Skip straight to REVEAL stage 3 with 0 votes

  const revZero = (await reqJson(srv.baseUrl, `/api/rooms/${hZero.code}/view`, { token: hZero.token })).json;
  assert.equal(revZero.phase, 'REVEAL');
  assert.equal(revZero.result.validVotes, 0);
  assert.equal(revZero.result.allCaught, false);
  assert.equal(revZero.result.aiCommentary.mvpSeat, null, 'Zero votes must skip MVP seat');
  assert.equal(revZero.result.aiCommentary.mvpTitle, '', 'Zero votes must not award 人类鉴别大师');
  assert.ok(revZero.result.aiCommentary.headline.includes('无人提交终票'));
  assert.deepEqual(revZero.result.aiCommentary.roasts, []);

  // Case B: All-human twist room where a player ACTIVELY submits [] (0 AI) -> validVotes=1, exactMatches=1 -> valid清醒MVP!
  const hAll = (await reqJson(srv.baseUrl, '/api/rooms', {
    method: 'POST',
    body: { pace: 'stage', variant: 'all_human', deck: 'q02' },
  })).json;
  const allP = [];
  for (let i = 0; i < 4; i += 1) {
    allP.push((await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/join`, { method: 'POST', body: {} })).json);
  }
  await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/act`, {
    method: 'POST',
    token: hAll.token,
    body: { id: 'st-all', game: 1, phase: 'LOBBY', type: 'start' },
  });
  srv.advance(50_000); // WRITE 20 + GUESS 15 + FOLLOW 15 -> VOTE
  const voterView = (await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/view`, { token: allP[0].token })).json;
  const voterSeat = voterView.me.seat;
  const voteEmpty = await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/act`, {
    method: 'POST',
    token: allP[0].token,
    body: { id: 'v-empty', game: 1, phase: 'VOTE', type: 'vote', targets: [] },
  });
  assert.equal(voteEmpty.status, 200);
  srv.advance(25_000); // VOTE -> REVEAL stage 3

  const revAll = (await reqJson(srv.baseUrl, `/api/rooms/${hAll.code}/view`, { token: hAll.token })).json;
  assert.equal(revAll.result.validVotes, 1);
  assert.equal(revAll.result.exactMatches, 1);
  assert.equal(revAll.result.twistType, 'all_human');
  assert.equal(revAll.result.aiCommentary.mvpSeat, voterSeat, 'Active empty [] vote in all_human must award the exact voter seat');
  assert.deepEqual(revAll.result.aiCommentary.mvpSeats, [voterSeat]);
  assert.ok(revAll.result.aiCommentary.mvpTitle.includes('全真'));
});
