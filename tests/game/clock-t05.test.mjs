import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createClock,
  createSeqRandom,
  EXAMPLE_RANDOM_SEQ,
  mapPlayersBySeat,
  setupFullRoom,
} from './_helpers.mjs';

test('T05: exact boundary -1ms / 0ms / +1ms transitions and stale rejection for stage pace (70s)', () => {
  const t0 = 1_800_000_000_000;
  const clock = createClock(t0);
  const { game, host, players, code } = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'stage',
    deck: 'q01',
  });

  game.act(code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  const bySeat = mapPlayersBySeat(game, code, players);
  const pA = bySeat.get('A').token;
  const pC = bySeat.get('C').token;

  // 1ms before WRITE deadline -> still WRITE, submission succeeds
  clock.set(t0 + 19_999);
  assert.equal(game.view(code, host.token).phase, 'WRITE');
  game.act(code, pA, { id: 'w-a', game: 1, phase: 'WRITE', type: 'write', text: '压哨提交' });

  // Exact WRITE deadline (t0 + 20_000) -> already GUESS, expired WRITE throws STALE
  clock.set(t0 + 20_000);
  assert.throws(
    () => game.act(code, pC, { id: 'w-c-late', game: 1, phase: 'WRITE', type: 'write', text: '超时提交' }),
    (err) => err.status === 409 && err.code === 'STALE',
  );
  const guessView = game.view(code, host.token);
  assert.equal(guessView.phase, 'GUESS');
  assert.equal(guessView.rev, 7);
  assert.equal(guessView.deadlineMs, t0 + 35_000);

  // 1ms after GUESS deadline (t0 + 35_001) -> FOLLOW, next deadline computed from prevDeadline (t0 + 35_000 + 15_000 = t0 + 50_000)
  clock.set(t0 + 35_001);
  const followView = game.view(code, host.token);
  assert.equal(followView.phase, 'FOLLOW');
  assert.equal(followView.rev, 8);
  assert.equal(followView.deadlineMs, t0 + 50_000);

  // 1ms before FOLLOW deadline -> still FOLLOW
  clock.set(t0 + 49_999);
  assert.equal(game.view(code, host.token).phase, 'FOLLOW');

  // Exact FOLLOW deadline -> VOTE (deadline = t0 + 70_000)
  clock.set(t0 + 50_000);
  const voteView = game.view(code, host.token);
  assert.equal(voteView.phase, 'VOTE');
  assert.equal(voteView.rev, 9);
  assert.equal(voteView.deadlineMs, t0 + 70_000);

  // 1ms before VOTE deadline -> still VOTE
  clock.set(t0 + 69_999);
  assert.equal(game.view(code, host.token).phase, 'VOTE');
  game.act(code, pA, { id: 'v-a', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'F'] });

  // Exact VOTE deadline -> REVEAL (deadline = null)
  clock.set(t0 + 70_000);
  const revealView = game.view(code, host.token);
  assert.equal(revealView.phase, 'REVEAL');
  assert.equal(revealView.rev, 10);
  assert.equal(revealView.deadlineMs, null);
  assert.equal(revealView.result.validVotes, 1);

  // Repeated ticks in REVEAL do not re-settle or bump rev
  clock.advance(10_000);
  game.tick();
  clock.advance(10_000);
  game.tick();
  const revealAfterTicks = game.view(code, host.token);
  assert.equal(revealAfterTicks.phase, 'REVEAL');
  assert.equal(revealAfterTicks.rev, 10);
  assert.equal(revealView.result.revealStage, 1);
  assert.equal(revealAfterTicks.result.revealStage, 3);
  assert.equal(revealAfterTicks.result.revealNextAtMs, null);
  const { revealStage: _s1, revealNextAtMs: _n1, ...scoreBefore } = revealView.result;
  const { revealStage: _s2, revealNextAtMs: _n2, ...scoreAfter } = revealAfterTicks.result;
  assert.deepStrictEqual(scoreAfter, scoreBefore);
});

test('T05: normal pace durations (30s / 20s / 25s / 30s = 105s)', () => {
  const t0 = 1_900_000_000_000;
  const clock = createClock(t0);
  const { game, host, code } = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'normal',
    deck: 'q01',
  });

  game.act(code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  assert.equal(game.view(code, host.token).deadlineMs, t0 + 30_000);

  clock.set(t0 + 30_000);
  const g = game.view(code, host.token);
  assert.equal(g.phase, 'GUESS');
  assert.equal(g.deadlineMs, t0 + 50_000);

  clock.set(t0 + 50_000);
  const f = game.view(code, host.token);
  assert.equal(f.phase, 'FOLLOW');
  assert.equal(f.deadlineMs, t0 + 75_000);

  clock.set(t0 + 75_000);
  const v = game.view(code, host.token);
  assert.equal(v.phase, 'VOTE');
  assert.equal(v.deadlineMs, t0 + 105_000);

  clock.set(t0 + 105_000);
  const r = game.view(code, host.token);
  assert.equal(r.phase, 'REVEAL');
  assert.equal(r.deadlineMs, null);
  assert.equal(r.rev, 10);
});

test('T05: single huge clock jump skips multiple phases cleanly and settles each phase once', () => {
  const t0 = 1_800_000_000_000;
  const clock = createClock(t0);
  const { game, host, code } = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'stage',
    deck: 'q01',
  });

  game.act(code, host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  assert.equal(game.view(code, host.token).rev, 6);

  // Jump from WRITE directly into middle of VOTE (t0 + 55_000 -> skips GUESS and FOLLOW)
  clock.set(t0 + 55_000);
  const voteView = game.view(code, host.token);
  assert.equal(voteView.phase, 'VOTE');
  assert.equal(voteView.rev, 9); // 6 -> 7(GUESS) -> 8(FOLLOW) -> 9(VOTE)
  assert.equal(voteView.deadlineMs, t0 + 70_000);

  // Jump directly past VOTE into REVEAL (staying under 30min idle timeout)
  clock.set(t0 + 120_000);
  const revealView = game.view(code, host.token);
  assert.equal(revealView.phase, 'REVEAL');
  assert.equal(revealView.rev, 10);
  assert.equal(revealView.deadlineMs, null);
  assert.equal(revealView.result.validVotes, 0);

  // Also test jumping directly from WRITE to REVEAL in one single leap
  const clock2 = createClock(t0);
  const setup2 = setupFullRoom({
    clock: clock2,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'stage',
    deck: 'q01',
  });
  setup2.game.act(setup2.code, setup2.host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  clock2.set(t0 + 500_000); // +500s (< 1800s idle)
  const jumped = setup2.game.view(setup2.code, setup2.host.token);
  assert.equal(jumped.phase, 'REVEAL');
  assert.equal(jumped.rev, 10);
  assert.equal(jumped.deadlineMs, null);
  assert.equal(jumped.result.rate, null);
});
