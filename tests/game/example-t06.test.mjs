import test from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL_STAGE_DURATIONS_MS } from '../../server/game/constants.mjs';
import {
  EXAMPLE_RANDOM_SEQ,
  createClock,
  createSeqRandom,
  loadExampleFixture,
  mapPlayersBySeat,
  setupFullRoom,
} from './_helpers.mjs';

test('T06: exact reproduction of tests/fixtures/example.json via deterministic random() without backdoors', () => {
  const fixture = loadExampleFixture();
  const clock = createClock(1_800_000_000_000);
  const { game, host, players, code } = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'stage',
    deck: 'q01',
    origin: 'http://192.168.1.8:3000/',
  });

  assert.equal(code, '042517');

  // Verify LOBBY rev=5 after create(1) + 4 joins(2..5)
  const lobbyView = game.view(code, host.token);
  assert.equal(lobbyView.rev, 5);
  assert.equal(lobbyView.joined, 4);
  assert.equal(lobbyView.phase, 'LOBBY');
  assert.equal(lobbyView.joinUrl, 'http://192.168.1.8:3000/play?code=042517');

  // Start at t = 1800000000000 -> WRITE (rev=6, deadline=1800000020000)
  const startReceipt = game.act(code, host.token, {
    id: 'start-1',
    game: 1,
    phase: 'LOBBY',
    type: 'start',
  });
  assert.deepStrictEqual(startReceipt, { ok: true, rev: 6 });

  const bySeat = mapPlayersBySeat(game, code, players);
  assert.deepStrictEqual([...bySeat.keys()].sort(), ['A', 'C', 'D', 'E']);

  // Human WRITE submissions matching example.json
  const writeAnswers = {
    A: '就怕班里突然没人翻书',
    C: '我同桌突然来一句给我也整点',
    D: '前排回头问谁在吃海苔',
    E: '我以为包装袋已经撕开了，结果还有一层。',
  };
  for (const [seat, text] of Object.entries(writeAnswers)) {
    const res = game.act(code, bySeat.get(seat).token, {
      id: `write-${seat}`,
      game: 1,
      phase: 'WRITE',
      type: 'write',
      text,
    });
    assert.deepStrictEqual(res, { ok: true, rev: 6 });
  }

  // Advance to GUESS boundary: t = 1800000020000 (rev=7, deadline=1800000035000)
  clock.set(1_800_000_020_000);
  const hostGuess = game.view(code, host.token);
  assert.equal(hostGuess.code, fixture.hostGuess.code);
  assert.equal(hostGuess.joinUrl, fixture.hostGuess.joinUrl);
  assert.equal(hostGuess.game, fixture.hostGuess.game);
  assert.equal(hostGuess.rev, fixture.hostGuess.rev);
  assert.equal(hostGuess.phase, 'GUESS');
  assert.equal(hostGuess.deadlineMs, fixture.hostGuess.deadlineMs);
  assert.equal(hostGuess.joined, 4);
  assert.equal(hostGuess.followUp, null);
  assert.equal(hostGuess.cards.length, 6);
  for (const [seat, text] of Object.entries(writeAnswers)) {
    assert.equal(hostGuess.cards.find((c) => c.seat === seat)?.text, text);
  }

  // Human GUESS submissions matching fixture.ballots
  for (const ballot of fixture.ballots) {
    const res = game.act(code, bySeat.get(ballot.seat).token, {
      id: `guess-${ballot.seat}`,
      game: 1,
      phase: 'GUESS',
      type: 'guess',
      target: ballot.guess.target,
      reason: ballot.guess.reason,
    });
    assert.deepStrictEqual(res, { ok: true, rev: 7 });
  }

  // Advance to FOLLOW boundary: t = 1800000035000 (rev=8, deadline=1800000050000)
  clock.set(1_800_000_035_000);
  const hostFollow = game.view(code, host.token);
  assert.equal(hostFollow.phase, 'FOLLOW');
  assert.equal(hostFollow.rev, 8);
  assert.equal(hostFollow.followUp, '那一刻，你手里剩下的东西最后去哪儿了？');

  // Human FOLLOW submissions matching example.json
  const followAnswers = {
    A: '面包塞回袖子里了',
    C: '分了半根火腿肠给他',
    D: '本子里夹着，油透了三页',
    E: '和我一起上完了高数。',
  };
  for (const [seat, text] of Object.entries(followAnswers)) {
    const res = game.act(code, bySeat.get(seat).token, {
      id: `follow-${seat}`,
      game: 1,
      phase: 'FOLLOW',
      type: 'follow',
      text,
    });
    assert.deepStrictEqual(res, { ok: true, rev: 8 });
  }

  // Advance to VOTE boundary: t = 1800000050000 (rev=9, deadline=1800000070000)
  clock.set(1_800_000_050_000);
  const hostVote = game.view(code, host.token);
  assert.equal(hostVote.phase, 'VOTE');
  assert.equal(hostVote.rev, fixture.hostVote.rev);
  assert.equal(hostVote.deadlineMs, fixture.hostVote.deadlineMs);
  assert.equal(hostVote.cards.length, 6);
  for (const [seat, detail] of Object.entries(followAnswers)) {
    assert.equal(hostVote.cards.find((c) => c.seat === seat)?.detail, detail);
  }

  // Human VOTE submissions matching fixture.ballots (test unsorted input order gets normalized)
  for (const ballot of fixture.ballots) {
    const targetsInput = ballot.seat === 'A' ? ['F', 'E'] : ballot.targets;
    const res = game.act(code, bySeat.get(ballot.seat).token, {
      id: `vote-${ballot.seat}`,
      game: 1,
      phase: 'VOTE',
      type: 'vote',
      targets: targetsInput,
    });
    assert.deepStrictEqual(res, { ok: true, rev: 9 });
  }

  // Verify playerAVote matches core fields of example.json
  const playerAVote = game.view(code, bySeat.get('A').token);
  assert.equal(playerAVote.phase, 'VOTE');
  assert.equal(playerAVote.me.seat, fixture.playerAVote.me.seat);
  assert.equal(playerAVote.me.submitted, true);
  assert.deepStrictEqual(playerAVote.me.targets, fixture.playerAVote.me.targets);
  assert.deepStrictEqual(playerAVote.me.guess, fixture.playerAVote.me.guess);

  // Advance to REVEAL boundary: t = 1800000070000 (rev=10, deadline=null)
  clock.set(1_800_000_070_000);
  const hostReveal = game.view(code, host.token);
  assert.equal(hostReveal.phase, 'REVEAL');
  assert.equal(hostReveal.rev, fixture.hostReveal.rev);
  assert.equal(hostReveal.deadlineMs, null);
  assert.deepStrictEqual(hostReveal.result.seats, fixture.hostReveal.result.seats);
  assert.equal(hostReveal.result.validVotes, fixture.hostReveal.result.validVotes);
  assert.equal(hostReveal.result.hits, fixture.hostReveal.result.hits);
  assert.equal(hostReveal.result.rate, fixture.hostReveal.result.rate);
  assert.equal(hostReveal.result.paired, fixture.hostReveal.result.paired);
  assert.equal(hostReveal.result.changed, fixture.hostReveal.result.changed);
  assert.deepStrictEqual(hostReveal.result.framed, fixture.hostReveal.result.framed);
  assert.deepStrictEqual(hostReveal.result.hidden, fixture.hostReveal.result.hidden);
  assert.equal(hostReveal.result.allCaught, fixture.hostReveal.result.allCaught);
  assert.equal(hostReveal.result.source, fixture.hostReveal.result.source);

  // Verify per-player hits are withheld at Stage 1, then revealed accurately at Stage 3
  const expectedHits = { A: 1, C: 2, D: 1, E: 2 };
  for (const seat of Object.keys(expectedHits)) {
    const pStage1 = game.view(code, bySeat.get(seat).token);
    assert.equal(pStage1.result.revealStage, 1);
    assert.equal(pStage1.me.hits, null);
  }
  clock.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  for (const [seat, hits] of Object.entries(expectedHits)) {
    const pView = game.view(code, bySeat.get(seat).token);
    assert.equal(pView.result.revealStage, 3);
    assert.equal(pView.me.seat, seat);
    assert.equal(pView.me.submitted, false);
    assert.equal(pView.me.hits, hits);
  }
});
