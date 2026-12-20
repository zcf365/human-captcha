import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../server/game/index.mjs';
import {
  createClock,
  createPresetOpponents,
  createSeqRandom,
  loadQuestionsBank,
} from './_helpers.mjs';

test('T08: multi-room isolation, 3 consecutive rematches, no back-to-back question repeats, stale game submissions & late bots never pollute next game', async () => {
  const clock = createClock(1_800_000_000_000);
  const bank = loadQuestionsBank();

  const deferredByCall = [];
  const opponents = createPresetOpponents(bank, {
    mode: 'live',
    generate: (question, signal) =>
      new Promise((resolve) => {
        deferredByCall.push({ questionId: question.id, signal, resolve });
      }),
  });

  // Pseudo-random LCG for deterministic yet varied shuffles/draws
  let seed = 42;
  const detRandom = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const game = createGame({
    now: clock.now,
    random: detRandom,
    opponents,
    origin: 'http://192.168.1.8:3000',
  });

  // Create two independent rooms
  const room1 = game.create({ pace: 'stage', deck: 'q01' });
  const room2 = game.create({ pace: 'normal', deck: 'q02' });
  assert.notEqual(room1.code, room2.code);

  const r1Players = Array.from({ length: 4 }, () => game.join(room1.code));
  const r2Players = Array.from({ length: 4 }, () => game.join(room2.code));

  // Start room1 only -> room2 stays in LOBBY
  game.act(room1.code, room1.token, { id: 'r1-s1', game: 1, phase: 'LOBBY', type: 'start' });
  assert.equal(game.view(room1.code, room1.token).phase, 'WRITE');
  assert.equal(game.view(room2.code, room2.token).phase, 'LOBBY');
  assert.equal(game.view(room2.code, room2.token).joined, 4);

  // Room1 Game 1: play to REVEAL, remember question & deferred bot handle
  const g1Question = game.view(room1.code, room1.token).question;
  assert.equal(g1Question, bank.find((q) => q.id === 'q01').question);
  const g1BotCall = deferredByCall[0];
  assert.equal(g1BotCall.signal.aborted, false);

  game.act(room1.code, r1Players[0].token, {
    id: 'r1-g1-w0',
    game: 1,
    phase: 'WRITE',
    type: 'write',
    text: '第一局回答',
  });

  clock.advance(70_000); // Room1 -> REVEAL, g1 bot signal aborted!
  const g1Reveal = game.view(room1.code, room1.token);
  assert.equal(g1Reveal.phase, 'REVEAL');
  assert.equal(g1BotCall.signal.aborted, true);
  assert.equal(game.view(room2.code, room2.token).phase, 'LOBBY');

  // Rematch to Game 2 (plus verify idempotent retry of cross-game rematch!)
  const rematch1 = game.act(room1.code, room1.token, {
    id: 'r1-rm1',
    game: 1,
    phase: 'REVEAL',
    type: 'rematch',
  });
  assert.equal(rematch1.ok, true);
  const rematch1Retry = game.act(room1.code, room1.token, {
    id: 'r1-rm1',
    game: 1,
    phase: 'REVEAL',
    type: 'rematch',
  });
  assert.deepStrictEqual(rematch1Retry, rematch1);

  // Reusing cross-game rematch id with mutated payload -> ID_REUSED
  assert.throws(
    () =>
      game.act(room1.code, room1.token, {
        id: 'r1-rm1',
        game: 1,
        phase: 'LOBBY',
        type: 'reset',
      }),
    (err) => err.status === 409 && err.code === 'ID_REUSED',
  );

  // In Game 2 LOBBY: players preserved, all previous round data cleared
  const g2Lobby = game.view(room1.code, room1.token);
  assert.equal(g2Lobby.game, 2);
  assert.equal(g2Lobby.phase, 'LOBBY');
  assert.equal(g2Lobby.joined, 4);
  assert.equal(g2Lobby.question, null);
  assert.deepStrictEqual(g2Lobby.cards, []);
  assert.equal(g2Lobby.result, null);
  for (const p of r1Players) {
    const me = game.view(room1.code, p.token).me;
    assert.deepStrictEqual(
      {
        seat: me.seat,
        submitted: me.submitted,
        text: me.text,
        drawing: me.drawing,
        detail: me.detail,
        guess: me.guess,
        targets: me.targets,
        hits: me.hits,
        exactMatch: me.exactMatch,
        mission: me.mission,
        usedAssist: me.usedAssist,
      },
      {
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
      },
    );
    assert.equal(me.career.games, 1);
  }

  // Start Game 2
  game.act(room1.code, room1.token, { id: 'r1-s2', game: 2, phase: 'LOBBY', type: 'start' });
  const g2Question = game.view(room1.code, room1.token).question;
  assert.notEqual(g2Question, g1Question, 'Game 2 must not repeat Game 1 fixed question');

  // Delayed Game 1 bot finally resolves during Game 2 WRITE -> MUST be discarded!
  g1BotCall.resolve({
    pairs: [
      { text: '污染第一局迟到AI零', detail: '污染第一局迟到追问零' },
      { text: '污染第一局迟到AI一', detail: '污染第一局迟到追问一' },
    ],
    source: 'live',
  });
  await Promise.resolve();
  await Promise.resolve();

  // Delayed Game 1 player submission arrives during Game 2 WRITE -> MUST fail with 409 STALE and not pollute Game 2
  assert.throws(
    () =>
      game.act(room1.code, r1Players[0].token, {
        id: 'r1-g1-late-write',
        game: 1,
        phase: 'WRITE',
        type: 'write',
        text: '旧局延迟写入',
      }),
    (err) => err.status === 409 && err.code === 'STALE',
  );
  // Even retrying Game 1's old successful action id in Game 2 must throw 409 STALE
  assert.throws(
    () =>
      game.act(room1.code, r1Players[0].token, {
        id: 'r1-g1-w0',
        game: 1,
        phase: 'WRITE',
        type: 'write',
        text: '第一局回答',
      }),
    (err) => err.status === 409 && err.code === 'STALE',
  );
  assert.equal(game.view(room1.code, r1Players[0].token).me.text, null);

  // Advance Game 2 to REVEAL and verify zero Game 1 bot pollution
  clock.advance(70_000);
  const g2Reveal = game.view(room1.code, room1.token);
  assert.equal(g2Reveal.game, 2);
  assert.equal(g2Reveal.phase, 'REVEAL');
  assert.equal(g2Reveal.result.source, 'preset');
  assert.equal(JSON.stringify(g2Reveal).includes('污染第一局'), false);

  // Rematch to Game 3 and play to REVEAL
  game.act(room1.code, room1.token, { id: 'r1-rm2', game: 2, phase: 'REVEAL', type: 'rematch' });
  game.act(room1.code, room1.token, { id: 'r1-s3', game: 3, phase: 'LOBBY', type: 'start' });
  const g3Question = game.view(room1.code, room1.token).question;
  assert.notEqual(g3Question, g2Question);
  assert.notEqual(g3Question, g1Question);

  clock.advance(70_000);
  assert.equal(game.view(room1.code, room1.token).phase, 'REVEAL');

  // Room 2 can still start independently and get its own fixed q02
  game.act(room2.code, room2.token, { id: 'r2-s1', game: 1, phase: 'LOBBY', type: 'start' });
  assert.equal(game.view(room2.code, room2.token).question, bank.find((q) => q.id === 'q02').question);
});

test('T08: deck exhaustion reshuffles and never repeats consecutive questions (2-question and 16-question banks)', () => {
  // 2-question bank over 8 consecutive games -> must strictly alternate with zero consecutive repeats
  const fullBank = loadQuestionsBank();
  const tinyBank = fullBank.slice(0, 2);
  const clock = createClock(1_800_000_000_000);
  const game = createGame({
    now: clock.now,
    random: createSeqRandom([0.111111], 0), // constant 0 for picks would repeat without anti-repeat logic!
    opponents: createPresetOpponents(tinyBank),
    origin: 'http://192.168.1.8:3000',
  });

  const host = game.create({ pace: 'stage', deck: 'shuffle' });
  for (let i = 0; i < 4; i += 1) game.join(host.code);

  const seenQuestions = [];
  for (let round = 1; round <= 8; round += 1) {
    game.act(host.code, host.token, { id: `s-${round}`, game: round, phase: 'LOBBY', type: 'start' });
    const q = game.view(host.code, host.token).question;
    if (seenQuestions.length > 0) {
      assert.notEqual(q, seenQuestions[seenQuestions.length - 1], `round ${round} repeated previous question`);
    }
    seenQuestions.push(q);
    clock.advance(70_000);
    game.act(host.code, host.token, { id: `rm-${round}`, game: round, phase: 'REVEAL', type: 'rematch' });
  }

  // Full 16-question bank over 20 consecutive games: first 16 are all distinct, and 17th != 16th
  const clock16 = createClock(1_800_000_000_000);
  const game16 = createGame({
    now: clock16.now,
    random: createSeqRandom([0.222222], 0),
    opponents: createPresetOpponents(fullBank),
    origin: 'http://192.168.1.8:3000',
  });
  const host16 = game16.create({ pace: 'stage', deck: 'q01' });
  for (let i = 0; i < 4; i += 1) game16.join(host16.code);

  const history16 = [];
  for (let round = 1; round <= 20; round += 1) {
    game16.act(host16.code, host16.token, { id: `s16-${round}`, game: round, phase: 'LOBBY', type: 'start' });
    const q = game16.view(host16.code, host16.token).question;
    if (history16.length > 0) {
      assert.notEqual(q, history16[history16.length - 1]);
    }
    history16.push(q);
    clock16.advance(70_000);
    game16.act(host16.code, host16.token, { id: `rm16-${round}`, game: round, phase: 'REVEAL', type: 'rematch' });
  }
  assert.equal(new Set(history16.slice(0, 16)).size, 16, 'all 16 questions must be dealt once before reshuffling');
});
