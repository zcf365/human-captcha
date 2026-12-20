import test from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL_STAGE_DURATIONS_MS } from '../../server/game/constants.mjs';
import {
  collectAllObjectKeys,
  createClock,
  createPresetOpponents,
  createSeqRandom,
  loadQuestionsBank,
  mapPlayersBySeat,
  setupFullRoom,
} from './_helpers.mjs';

const FORBIDDEN_PRE_REVEAL_KEYS = [
  'role',
  'source',
  'pairs',
  'votes',
  'reasons',
  'ballots',
  'token',
  'hostToken',
  'botSeats',
  'botSource',
  'players',
  'receipts',
  'questionId',
  'apiKey',
  'aiConfig',
  'botCount',
  'twistType',
];

const PUBLIC_KEYS = [
  'code',
  'joinUrl',
  'game',
  'rev',
  'pace',
  'phase',
  'nowMs',
  'deadlineMs',
  'joined',
  'lobbyReady',
  'mode',
  'rules',
  'question',
  'followUp',
  'cards',
  'reactions',
  'result',
];

const ME_KEYS_LOBBY = ['seat', 'submitted', 'text', 'drawing', 'detail', 'guess', 'targets', 'hits', 'exactMatch', 'mission', 'usedAssist', 'career'];
const ME_KEYS_ACTIVE = ['seat', 'submitted', 'text', 'drawing', 'detail', 'guess', 'targets', 'hits', 'exactMatch', 'usedAssist', 'career', 'mission'];

function assertNoLeak(view, { isHost, phase, forbiddenSecrets = [] }) {
  const keys = Object.keys(view);
  if (isHost) {
    assert.equal('me' in view, false, `host view in ${phase} must never have "me" key`);
    assert.deepStrictEqual(keys, PUBLIC_KEYS);
  } else {
    assert.equal('me' in view, true, `player view in ${phase} must have "me" key`);
    assert.deepStrictEqual(keys, [...PUBLIC_KEYS, 'me']);
    assert.deepStrictEqual(Object.keys(view.me), phase === 'LOBBY' ? ME_KEYS_LOBBY : ME_KEYS_ACTIVE);
  }

  const allKeys = collectAllObjectKeys(view);
  if (phase !== 'REVEAL') {
    for (const forbidden of FORBIDDEN_PRE_REVEAL_KEYS) {
      assert.equal(allKeys.has(forbidden), false, `key "${forbidden}" leaked in phase ${phase}`);
    }
    assert.equal(view.result, null, `result must be null in ${phase}`);
  } else {
    for (const secretKey of ['pairs', 'ballots', 'token', 'hostToken', 'botSeats', 'botSource', 'players', 'receipts']) {
      assert.equal(allKeys.has(secretKey), false, `internal key "${secretKey}" leaked in REVEAL`);
    }
  }

  if (phase === 'LOBBY' || phase === 'WRITE') {
    assert.deepStrictEqual(view.cards, []);
  }
  if (phase === 'GUESS' || phase === 'FOLLOW') {
    assert.equal(view.cards.length, 6);
    for (const card of view.cards) {
      assert.deepStrictEqual(Object.keys(card), ['seat', 'text']);
      assert.equal('detail' in card, false, `card must not contain detail key in ${phase}`);
    }
  }
  if (phase === 'VOTE' || phase === 'REVEAL') {
    assert.equal(view.cards.length, 6);
    for (const card of view.cards) {
      assert.deepStrictEqual(Object.keys(card), ['seat', 'text', 'detail']);
    }
  }

  const serialized = JSON.stringify(view);
  for (const secret of forbiddenSecrets) {
    assert.equal(
      serialized.includes(secret),
      false,
      `secret "${secret}" leaked in serialized view during ${phase}`,
    );
  }
}

test('T02: strict view whitelist, zero information leakage across all phases, rev never reveals submission pace', async () => {
  const clock = createClock(1_800_000_000_000);
  const bank = loadQuestionsBank();
  const q01 = bank.find((q) => q.id === 'q01');
  const q02 = bank.find((q) => q.id === 'q02');

  let resolveBot;
  const botPromise = new Promise((r) => {
    resolveBot = r;
  });

  const opponents = createPresetOpponents(bank, {
    mode: 'live',
    generate: () => botPromise,
  });

  const { game, host, players, code } = setupFullRoom({
    clock,
    opponents,
    pace: 'stage',
    deck: 'q01',
  });

  const allTokens = [host.token, ...players.map((p) => p.token)];

  // Token entropy check: >= 128 bits (24 random bytes base64url = 32 chars) and independent of random()
  for (const token of allTokens) {
    assert.ok(typeof token === 'string' && token.length >= 32);
    assert.match(token, /^[A-Za-z0-9_-]+$/);
  }
  assert.equal(new Set(allTokens).size, 5);

  // LOBBY checks
  const hostLobby = game.view(code, host.token);
  assertNoLeak(hostLobby, {
    isHost: true,
    phase: 'LOBBY',
    forbiddenSecrets: [...allTokens, q01.question, q01.followUp, q01.pairs[0].text, q02.question],
  });
  assert.equal(hostLobby.question, null);
  assert.equal(hostLobby.followUp, null);
  assert.equal(hostLobby.deadlineMs, null);
  assert.equal(hostLobby.mode, 'live');

  for (const p of players) {
    const pv = game.view(code, p.token);
    assertNoLeak(pv, {
      isHost: false,
      phase: 'LOBBY',
      forbiddenSecrets: [...allTokens, q01.question, q01.followUp],
    });
    assert.deepStrictEqual(pv.me, {
      seat: null,
      submitted: false,
      text: null,
      drawing: null,
      detail: null,
      guess: null,
      targets: null,
      hits: null,
      exactMatch: null,
      mission: null,
      usedAssist: false,
      career: { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 },
    });
  }

  // Start -> WRITE (rev=6)
  game.act(code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  const bySeat = mapPlayersBySeat(game, code, players);

  const secretA = '私有甲答案只有我能看';
  const secretC = '私有丙答案别人绝不可见';
  const liveBot0Text = '在线生成的AI第一句零';
  const liveBot0Detail = '在线生成的AI追问零';
  const liveBot1Text = '在线生成的AI第一句一';
  const liveBot1Detail = '在线生成的AI追问一';

  // Player A submits in WRITE: rev MUST stay 6!
  const wA = game.act(code, bySeat.get('A').token, {
    id: 'w-a',
    game: 1,
    phase: 'WRITE',
    type: 'write',
    text: secretA,
  });
  assert.equal(wA.rev, 6);

  // Resolve live bots during WRITE: rev MUST stay 6, mode stays 'live', cards stay []
  resolveBot({
    pairs: [
      { text: liveBot0Text, detail: liveBot0Detail },
      { text: liveBot1Text, detail: liveBot1Detail },
    ],
    source: 'live',
  });
  await Promise.resolve();
  await Promise.resolve();

  const hostWrite = game.view(code, host.token);
  assert.equal(hostWrite.rev, 6);
  assertNoLeak(hostWrite, {
    isHost: true,
    phase: 'WRITE',
    forbiddenSecrets: [
      ...allTokens,
      secretA,
      q01.followUp,
      q01.pairs[0].text,
      q01.pairs[0].detail,
      liveBot0Text,
      liveBot0Detail,
      liveBot1Text,
      liveBot1Detail,
      q02.question,
    ],
  });

  // Player C must not see Player A's text or bot answers during WRITE
  const pCWrite = game.view(code, bySeat.get('C').token);
  assert.equal(pCWrite.rev, 6);
  assert.equal(pCWrite.me.submitted, false);
  assertNoLeak(pCWrite, {
    isHost: false,
    phase: 'WRITE',
    forbiddenSecrets: [...allTokens, secretA, q01.followUp, liveBot0Text, liveBot0Detail],
  });

  // Player A sees own text & submitted=true
  const pAWrite = game.view(code, bySeat.get('A').token);
  assert.equal(pAWrite.me.submitted, true);
  assert.equal(pAWrite.me.text, secretA);

  // Player C submits in WRITE: rev STILL 6
  const wC = game.act(code, bySeat.get('C').token, {
    id: 'w-c',
    game: 1,
    phase: 'WRITE',
    type: 'write',
    text: secretC,
  });
  assert.equal(wC.rev, 6);

  // Advance to GUESS (rev=7)
  clock.advance(20_000);
  const hostGuess = game.view(code, host.token);
  assert.equal(hostGuess.rev, 7);
  assertNoLeak(hostGuess, {
    isHost: true,
    phase: 'GUESS',
    forbiddenSecrets: [...allTokens, q01.followUp, liveBot0Detail, liveBot1Detail, q01.pairs[0].detail],
  });

  // Player A submits guess: rev MUST stay 7, Player C must NOT see Player A's guess
  const gA = game.act(code, bySeat.get('A').token, {
    id: 'g-a',
    game: 1,
    phase: 'GUESS',
    type: 'guess',
    target: 'B',
    reason: 'fake',
  });
  assert.equal(gA.rev, 7);

  const pCGuess = game.view(code, bySeat.get('C').token);
  assert.equal(pCGuess.rev, 7);
  assert.equal(pCGuess.me.submitted, false);
  assert.equal(pCGuess.me.guess, null);
  assertNoLeak(pCGuess, {
    isHost: false,
    phase: 'GUESS',
    forbiddenSecrets: [...allTokens, q01.followUp, liveBot0Detail, liveBot1Detail],
  });

  // Advance to FOLLOW (rev=8)
  clock.advance(15_000);
  const secretDetailA = '甲的追问秘密';
  const fA = game.act(code, bySeat.get('A').token, {
    id: 'f-a',
    game: 1,
    phase: 'FOLLOW',
    type: 'follow',
    text: secretDetailA,
  });
  assert.equal(fA.rev, 8);

  // In FOLLOW, other players and host must NOT see Player A's detail or bot details
  const hostFollow = game.view(code, host.token);
  assert.equal(hostFollow.rev, 8);
  assertNoLeak(hostFollow, {
    isHost: true,
    phase: 'FOLLOW',
    forbiddenSecrets: [...allTokens, secretDetailA, liveBot0Detail, liveBot1Detail],
  });
  const pCFollow = game.view(code, bySeat.get('C').token);
  assertNoLeak(pCFollow, {
    isHost: false,
    phase: 'FOLLOW',
    forbiddenSecrets: [...allTokens, secretDetailA, liveBot0Detail, liveBot1Detail],
  });

  // Advance to VOTE (rev=9)
  clock.advance(15_000);
  const vA = game.act(code, bySeat.get('A').token, {
    id: 'v-a',
    game: 1,
    phase: 'VOTE',
    type: 'vote',
    targets: ['B', 'F'],
  });
  assert.equal(vA.rev, 9);

  const hostVote = game.view(code, host.token);
  assert.equal(hostVote.rev, 9);
  assertNoLeak(hostVote, {
    isHost: true,
    phase: 'VOTE',
    forbiddenSecrets: [...allTokens],
  });

  const pCVote = game.view(code, bySeat.get('C').token);
  assert.equal(pCVote.me.targets, null);
  assert.equal(pCVote.me.hits, null);
  assertNoLeak(pCVote, {
    isHost: false,
    phase: 'VOTE',
    forbiddenSecrets: [...allTokens],
  });

  // Mutating returned view object must not corrupt internal state
  hostVote.cards[0].text = 'TAMPERED';
  pCVote.me.seat = 'Z';
  assert.notEqual(game.view(code, host.token).cards[0].text, 'TAMPERED');
  assert.equal(game.view(code, bySeat.get('C').token).me.seat, 'C');

  // Advance to REVEAL Stage 1 (rev=10)
  clock.advance(20_000);
  const hostReveal = game.view(code, host.token);
  assert.equal(hostReveal.rev, 10);
  assert.equal(hostReveal.result.source, 'live');
  assertNoLeak(hostReveal, {
    isHost: true,
    phase: 'REVEAL',
    forbiddenSecrets: [...allTokens],
  });

  // At Stage 1, player view MUST withhold hits, exactMatch, roles, and full result
  const pARevealStage1 = game.view(code, bySeat.get('A').token);
  assertNoLeak(pARevealStage1, {
    isHost: false,
    phase: 'REVEAL',
    forbiddenSecrets: [...allTokens],
  });
  assert.equal(pARevealStage1.result.revealStage, 1);
  assert.equal(pARevealStage1.me.hits, null);
  assert.equal(pARevealStage1.me.exactMatch, null);
  assert.equal('seats' in pARevealStage1.result, false);

  // Advance to Stage 3 -> full player result & hits unlock
  clock.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  const pAReveal = game.view(code, bySeat.get('A').token);
  assertNoLeak(pAReveal, {
    isHost: false,
    phase: 'REVEAL',
    forbiddenSecrets: [...allTokens],
  });
  assert.equal(pAReveal.result.revealStage, 3);
  assert.equal(pAReveal.me.hits, 2);
  assert.equal(pAReveal.me.submitted, false);
});

test('T02: tokens are unaffected even when injected random() is completely constant', () => {
  const clock = createClock(1_800_000_000_000);
  const { host, players } = setupFullRoom({
    clock,
    random: () => 0.123456,
  });

  const tokens = [host.token, ...players.map((p) => p.token)];
  assert.equal(new Set(tokens).size, 5, 'all 5 tokens must be unique cryptographically');
});
