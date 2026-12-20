import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../server/game/index.mjs';
import {
  createClock,
  createPresetOpponents,
  createSeqRandom,
  EXAMPLE_RANDOM_SEQ,
  loadQuestionsBank,
} from './_helpers.mjs';

const THIRTY_MIN_MS = 30 * 60 * 1000;

test('T09: LOBBY reset invalidates all old player tokens, bumps game/rev, supports idempotent retry and re-joining', () => {
  const clock = createClock(1_800_000_000_000);
  const game = createGame({
    now: clock.now,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    opponents: createPresetOpponents(),
    origin: 'http://192.168.1.8:3000',
  });

  const host = game.create({ pace: 'stage', deck: 'q01' });
  const oldPlayers = [game.join(host.code), game.join(host.code), game.join(host.code)];

  const before = game.view(host.code, host.token);
  assert.equal(before.joined, 3);
  assert.equal(before.game, 1);
  assert.equal(before.rev, 4);

  const resetReceipt = game.act(host.code, host.token, {
    id: 'reset-1',
    game: 1,
    phase: 'LOBBY',
    type: 'reset',
  });
  assert.deepStrictEqual(resetReceipt, { ok: true, rev: 5 });

  // Idempotent retry of cross-game reset returns original receipt
  assert.deepStrictEqual(
    game.act(host.code, host.token, { id: 'reset-1', game: 1, phase: 'LOBBY', type: 'reset' }),
    { ok: true, rev: 5 },
  );
  // Modified payload with same reset id -> ID_REUSED
  assert.throws(
    () => game.act(host.code, host.token, { id: 'reset-1', game: 1, phase: 'LOBBY', type: 'start' }),
    (err) => err.status === 409 && err.code === 'ID_REUSED',
  );

  const after = game.view(host.code, host.token);
  assert.equal(after.code, host.code);
  assert.equal(after.joined, 0);
  assert.equal(after.game, 2);
  assert.equal(after.rev, 5);

  // All old player tokens immediately rejected with 401 UNAUTHORIZED
  for (const p of oldPlayers) {
    assert.throws(
      () => game.view(host.code, p.token),
      (err) => err.status === 401 && err.code === 'UNAUTHORIZED',
    );
    assert.throws(
      () => game.act(host.code, p.token, { id: 'old-act', game: 2, phase: 'LOBBY', type: 'write', text: 'hi' }),
      (err) => err.status === 401 && err.code === 'UNAUTHORIZED',
    );
  }

  // 4 new players can join and start fixed first question q01 cleanly
  for (let i = 0; i < 4; i += 1) game.join(host.code);
  const started = game.act(host.code, host.token, {
    id: 'start-after-reset',
    game: 2,
    phase: 'LOBBY',
    type: 'start',
  });
  assert.equal(started.ok, true);
  assert.equal(game.view(host.code, host.token).question, loadQuestionsBank()[0].question);
});

test('T09: 30-minute idle eviction, activity renewal rules, and aborting pending bot generation on eviction', () => {
  const clock = createClock(1_800_000_000_000);
  const signals = [];
  const opponents = createPresetOpponents(loadQuestionsBank(), {
    mode: 'live',
    generate: (_q, signal) => {
      signals.push(signal);
      return new Promise(() => {}); // stays pending forever
    },
  });

  const game = createGame({
    now: clock.now,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    opponents,
    origin: 'http://192.168.1.8:3000',
  });

  const host = game.create({ pace: 'stage', deck: 'q01' });

  // Advance 29m59.999s -> tick() does NOT renew, room still alive
  clock.advance(THIRTY_MIN_MS - 1);
  game.tick();

  // Unauthorized view does NOT renew activity
  assert.throws(
    () => game.view(host.code, 'invalid-token'),
    (err) => err.status === 401 && err.code === 'UNAUTHORIZED',
  );

  // Advance 1ms -> exactly 30m since creation -> room evicted!
  clock.advance(1);
  assert.throws(
    () => game.view(host.code, host.token),
    (err) => err.status === 404 && err.code === 'ROOM_NOT_FOUND',
  );

  // Test valid view renews activity and keeps room alive past initial 30m
  const host2 = game.create({ pace: 'stage', deck: 'q01' });
  clock.advance(20 * 60 * 1000);
  assert.equal(game.view(host2.code, host2.token).phase, 'LOBBY'); // renews at +20m
  clock.advance(20 * 60 * 1000); // +40m total, only 20m since last valid view -> still alive!
  for (let i = 0; i < 4; i += 1) game.join(host2.code); // join also renews
  game.act(host2.code, host2.token, { id: 's2', game: 1, phase: 'LOBBY', type: 'start' });
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, false);

  // Idle for 30m during active game -> evicted and pending bot signal aborted!
  clock.advance(THIRTY_MIN_MS);
  game.tick();
  assert.equal(signals[0].aborted, true);
  assert.throws(
    () => game.view(host2.code, host2.token),
    (err) => err.status === 404 && err.code === 'ROOM_NOT_FOUND',
  );
});

test('T09: async bot generation - timely atomic swap, late discard after WRITE, sync/async error fallback, bad payload guard', async () => {
  const bank = loadQuestionsBank();

  // Case 1: Timely mixed replacement during WRITE -> atomic swap both seats, no rev bump, result.source='mixed'
  {
    const clock = createClock(1_800_000_000_000);
    let resolveGen;
    const game = createGame({
      now: clock.now,
      random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
      opponents: createPresetOpponents(bank, {
        mode: 'live',
        generate: () =>
          new Promise((r) => {
            resolveGen = r;
          }),
      }),
      origin: 'http://192.168.1.8:3000',
    });
    const host = game.create({ pace: 'stage', deck: 'q01' });
    for (let i = 0; i < 4; i += 1) game.join(host.code);

    const startRes = game.act(host.code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
    assert.equal(startRes.rev, 6);

    clock.advance(5_000); // still inside WRITE (5s < 20s)
    resolveGen({
      pairs: [
        { text: '在线甲的新回答', detail: '在线甲的新追问' },
        { text: '预设乙的替代回答', detail: '预设乙的替代追问' },
      ],
      source: 'mixed',
    });
    await Promise.resolve();
    await Promise.resolve();

    // Still in WRITE, rev must NOT bump
    assert.equal(game.view(host.code, host.token).rev, 6);

    // Advance to VOTE & REVEAL: B=bot0, F=bot1 carry swapped texts/details, source='mixed'
    clock.advance(45_000); // t0 + 50_000 = VOTE
    const voteView = game.view(host.code, host.token);
    assert.equal(voteView.cards.find((c) => c.seat === 'B').text, '在线甲的新回答');
    assert.equal(voteView.cards.find((c) => c.seat === 'B').detail, '在线甲的新追问');
    assert.equal(voteView.cards.find((c) => c.seat === 'F').text, '预设乙的替代回答');
    assert.equal(voteView.cards.find((c) => c.seat === 'F').detail, '预设乙的替代追问');

    clock.advance(20_000); // REVEAL
    assert.equal(game.view(host.code, host.token).result.source, 'mixed');
  }

  // Case 2: Late bot resolution arriving at exact WRITE deadline (even before tick!) -> discarded, preset kept
  {
    const clock = createClock(1_800_000_000_000);
    let resolveGen;
    let capturedSignal;
    const game = createGame({
      now: clock.now,
      random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
      opponents: createPresetOpponents(bank, {
        mode: 'live',
        generate: (_q, signal) => {
          capturedSignal = signal;
          return new Promise((r) => {
            resolveGen = r;
          });
        },
      }),
      origin: 'http://192.168.1.8:3000',
    });
    const host = game.create({ pace: 'stage', deck: 'q01' });
    for (let i = 0; i < 4; i += 1) game.join(host.code);

    game.act(host.code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });

    // Advance clock to exact WRITE deadline WITHOUT calling tick() yet
    clock.advance(20_000);
    resolveGen({
      pairs: [
        { text: '迟到答案绝不能出现', detail: '迟到追问绝不能出现' },
        { text: '迟到答案二', detail: '迟到追问二' },
      ],
      source: 'live',
    });
    await Promise.resolve();
    await Promise.resolve();

    const guessView = game.view(host.code, host.token);
    assert.equal(guessView.phase, 'GUESS');
    assert.equal(capturedSignal.aborted, true);
    assert.equal(guessView.cards.find((c) => c.seat === 'B').text, bank[0].pairs[0].text);
    assert.equal(guessView.cards.find((c) => c.seat === 'F').text, bank[0].pairs[1].text);

    clock.advance(50_000); // REVEAL
    assert.equal(game.view(host.code, host.token).result.source, 'preset');
  }

  // Case 3: Async rejection, synchronous throw, and invalid payload never block start and keep preset fallback
  for (const mode of ['reject', 'sync-throw', 'bad-payload']) {
    const clock = createClock(1_800_000_000_000);
    const game = createGame({
      now: clock.now,
      random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
      opponents: createPresetOpponents(bank, {
        mode: 'live',
        generate: () => {
          if (mode === 'reject') return Promise.reject(new Error('network boom'));
          if (mode === 'sync-throw') throw new Error('sync boom');
          return Promise.resolve({ pairs: [{ text: '', detail: 'x' }], source: 'live' });
        },
      }),
      origin: 'http://192.168.1.8:3000',
    });
    const host = game.create({ pace: 'stage', deck: 'q01' });
    for (let i = 0; i < 4; i += 1) game.join(host.code);

    const started = game.act(host.code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
    assert.deepStrictEqual(started, { ok: true, rev: 6 });

    await Promise.resolve();
    await Promise.resolve();

    clock.advance(70_000); // REVEAL
    const reveal = game.view(host.code, host.token);
    assert.equal(reveal.phase, 'REVEAL');
    assert.equal(reveal.result.source, 'preset');
    assert.equal(reveal.cards.find((c) => c.seat === 'B').text, bank[0].pairs[0].text);
    assert.equal(reveal.cards.find((c) => c.seat === 'F').detail, bank[0].pairs[1].detail);
  }

  // Case 4: Mutating question argument inside opponents.generate() cannot corrupt room question or preset fallback
  {
    const clock = createClock(1_800_000_000_000);
    const game = createGame({
      now: clock.now,
      random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
      opponents: createPresetOpponents(bank, {
        mode: 'live',
        generate: (questionArg) => {
          questionArg.question = 'MUTATED QUESTION';
          questionArg.followUp = 'MUTATED FOLLOWUP';
          questionArg.pairs[0].text = 'MUTATED PAIR';
          return new Promise(() => {});
        },
      }),
      origin: 'http://192.168.1.8:3000',
    });
    const host = game.create({ pace: 'stage', deck: 'q01' });
    for (let i = 0; i < 4; i += 1) game.join(host.code);
    game.act(host.code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });

    clock.advance(50_000); // VOTE
    const v = game.view(host.code, host.token);
    assert.equal(v.question, bank[0].question);
    assert.equal(v.followUp, bank[0].followUp);
    assert.equal(v.cards.find((c) => c.seat === 'B').text, bank[0].pairs[0].text);
  }
});
