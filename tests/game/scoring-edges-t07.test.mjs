import test from 'node:test';
import assert from 'node:assert/strict';
import { REVEAL_STAGE_DURATIONS_MS } from '../../server/game/constants.mjs';
import {
  createClock,
  createSeqRandom,
  EXAMPLE_RANDOM_SEQ,
  mapPlayersBySeat,
  setupFullRoom,
} from './_helpers.mjs';

function startStandardGame() {
  const clock = createClock(1_800_000_000_000);
  const ctx = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
    pace: 'stage',
    deck: 'q01',
  });
  ctx.game.act(ctx.code, ctx.host.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });
  const bySeat = mapPlayersBySeat(ctx.game, ctx.code, ctx.players);
  return { ...ctx, bySeat };
}

test('T07: all players abstain (validVotes=0) -> no NaN, no division by zero, no false titles, timeout placeholders shown', () => {
  const { game, clock, host, bySeat, code } = startStandardGame();

  // No one writes, guesses, follows, or votes -> advance straight through all phases
  clock.advance(20_000); // GUESS
  const guessView = game.view(code, host.token);
  for (const humanSeat of ['A', 'C', 'D', 'E']) {
    const card = guessView.cards.find((c) => c.seat === humanSeat);
    assert.equal(card.text, '（超时，没写完）');
    assert.equal(game.view(code, bySeat.get(humanSeat).token).me.text, null);
  }
  for (const botSeat of ['B', 'F']) {
    const card = guessView.cards.find((c) => c.seat === botSeat);
    assert.notEqual(card.text, '（超时，没写完）');
  }

  clock.advance(15_000); // FOLLOW
  clock.advance(15_000); // VOTE
  const voteView = game.view(code, host.token);
  for (const humanSeat of ['A', 'C', 'D', 'E']) {
    const card = voteView.cards.find((c) => c.seat === humanSeat);
    assert.equal(card.text, '（超时，没写完）');
    assert.equal(card.detail, '（超时，没写完）');
    assert.equal(game.view(code, bySeat.get(humanSeat).token).me.detail, null);
  }

  clock.advance(20_000); // REVEAL
  const reveal = game.view(code, host.token);
  assert.deepStrictEqual(
    {
      seats: reveal.result.seats,
      validVotes: reveal.result.validVotes,
      hits: reveal.result.hits,
      rate: reveal.result.rate,
      paired: reveal.result.paired,
      changed: reveal.result.changed,
      framed: reveal.result.framed,
      hidden: reveal.result.hidden,
      allCaught: reveal.result.allCaught,
      source: reveal.result.source,
    },
    {
      seats: [
        { seat: 'A', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
        { seat: 'B', role: 'bot', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
        { seat: 'C', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
        { seat: 'D', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
        { seat: 'E', role: 'human', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
        { seat: 'F', role: 'bot', votes: 0, reasons: { neat: 0, fake: 0, joke: 0, gut: 0 } },
      ],
      validVotes: 0,
      hits: 0,
      rate: null,
      paired: 0,
      changed: 0,
      framed: [],
      hidden: [],
      allCaught: false,
      source: 'preset',
    },
  );

  for (const humanSeat of ['A', 'C', 'D', 'E']) {
    assert.equal(game.view(code, bySeat.get(humanSeat).token).me.hits, null);
  }
});

test('T07: missed write/follow does not block guessing or voting; one voter abstains adjusts denominator', () => {
  const { game, clock, host, bySeat, code } = startStandardGame();

  // Only A writes; C, D, E miss WRITE
  game.act(code, bySeat.get('A').token, { id: 'wa', game: 1, phase: 'WRITE', type: 'write', text: '只有我写了' });

  clock.advance(20_000); // GUESS
  // Everyone including those who missed WRITE can still guess
  game.act(code, bySeat.get('A').token, { id: 'ga', game: 1, phase: 'GUESS', type: 'guess', target: 'B', reason: 'neat' });
  game.act(code, bySeat.get('C').token, { id: 'gc', game: 1, phase: 'GUESS', type: 'guess', target: 'D', reason: 'fake' });
  game.act(code, bySeat.get('E').token, { id: 'ge', game: 1, phase: 'GUESS', type: 'guess', target: 'F', reason: 'gut' });
  // D misses GUESS

  clock.advance(15_000); // FOLLOW
  // C missed WRITE, still submits FOLLOW
  game.act(code, bySeat.get('C').token, { id: 'fc', game: 1, phase: 'FOLLOW', type: 'follow', text: '追问我补上了' });

  clock.advance(15_000); // VOTE
  const voteCards = game.view(code, host.token).cards;
  assert.equal(voteCards.find((c) => c.seat === 'C').text, '（超时，没写完）');
  assert.equal(voteCards.find((c) => c.seat === 'C').detail, '追问我补上了');
  assert.equal(voteCards.find((c) => c.seat === 'A').text, '只有我写了');
  assert.equal(voteCards.find((c) => c.seat === 'A').detail, '（超时，没写完）');

  // 3 players vote, E abstains from VOTE (even though E guessed F!)
  // A votes [B, F] -> 2 hits; guessed B (kept -> not changed)
  // C votes [B, D] -> 1 hit; guessed D (kept -> not changed)
  // D votes [A, B] -> 1 hit; no guess (not paired)
  game.act(code, bySeat.get('A').token, { id: 'va', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'F'] });
  game.act(code, bySeat.get('C').token, { id: 'vc', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'D'] });
  game.act(code, bySeat.get('D').token, { id: 'vd', game: 1, phase: 'VOTE', type: 'vote', targets: ['A', 'B'] });

  clock.advance(20_000); // REVEAL
  const { result } = game.view(code, host.token);
  assert.equal(result.validVotes, 3);
  assert.equal(result.hits, 4);
  // Math.round(100 * 4 / (2 * 3)) = Math.round(66.666...) = 67
  assert.equal(result.rate, 67);
  assert.equal(result.paired, 2); // A and C had both guess & vote
  assert.equal(result.changed, 0);
  // Human votes: A=1, C=0, D=1, E=0 -> tied framed ['A', 'D']
  assert.deepStrictEqual(result.framed, ['A', 'D']);
  // Bot votes: B=3, F=1 -> not allCaught, hidden is ['F']
  assert.equal(result.allCaught, false);
  assert.deepStrictEqual(result.hidden, ['F']);
  // E's guess for F still counted in reasons; player hits withheld at Stage 1 and unlocked at Stage 3
  assert.equal(result.seats.find((s) => s.seat === 'F').reasons.gut, 1);
  assert.equal(game.view(code, bySeat.get('A').token).me.hits, null);
  clock.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  assert.equal(game.view(code, bySeat.get('E').token).me.hits, null);
  assert.equal(game.view(code, bySeat.get('A').token).me.hits, 2);
  assert.equal(game.view(code, bySeat.get('C').token).me.hits, 1);
  assert.equal(game.view(code, bySeat.get('D').token).me.hits, 1);
});

test('T07: all valid voters catch both bots -> allCaught=true, hidden=[], framed=[], rate=100', () => {
  const { game, clock, host, bySeat, code } = startStandardGame();

  clock.advance(50_000); // jump to VOTE
  for (const seat of ['A', 'C', 'D', 'E']) {
    game.act(code, bySeat.get(seat).token, {
      id: `v-${seat}`,
      game: 1,
      phase: 'VOTE',
      type: 'vote',
      targets: ['B', 'F'],
    });
  }

  clock.advance(20_000); // REVEAL
  const { result } = game.view(code, host.token);
  assert.equal(result.validVotes, 4);
  assert.equal(result.hits, 8);
  assert.equal(result.rate, 100);
  assert.equal(result.allCaught, true);
  assert.deepStrictEqual(result.hidden, []);
  assert.deepStrictEqual(result.framed, []);
});

test('T07: zero hits -> bots tied at 0 votes are both hidden, humans tied at top are both framed', () => {
  const { game, clock, host, bySeat, code } = startStandardGame();

  clock.advance(50_000); // VOTE
  // No one picks B or F!
  // A -> C, D
  // C -> A, E
  // D -> A, C
  // E -> C, D
  // Votes: A=2, B=0, C=3, D=2, E=1, F=0 -> wait let's make a clean tie: A=2, C=2, D=2, E=2
  game.act(code, bySeat.get('A').token, { id: 'va', game: 1, phase: 'VOTE', type: 'vote', targets: ['C', 'D'] });
  game.act(code, bySeat.get('C').token, { id: 'vc', game: 1, phase: 'VOTE', type: 'vote', targets: ['D', 'E'] });
  game.act(code, bySeat.get('D').token, { id: 'vd', game: 1, phase: 'VOTE', type: 'vote', targets: ['A', 'E'] });
  game.act(code, bySeat.get('E').token, { id: 've', game: 1, phase: 'VOTE', type: 'vote', targets: ['A', 'C'] });

  clock.advance(20_000); // REVEAL
  const { result } = game.view(code, host.token);
  assert.equal(result.validVotes, 4);
  assert.equal(result.hits, 0);
  assert.equal(result.rate, 0);
  assert.equal(result.allCaught, false);
  assert.deepStrictEqual(result.framed, ['A', 'C', 'D', 'E']);
  assert.deepStrictEqual(result.hidden, ['B', 'F']);
  clock.advance(REVEAL_STAGE_DURATIONS_MS[1] + REVEAL_STAGE_DURATIONS_MS[2]);
  for (const seat of ['A', 'C', 'D', 'E']) {
    assert.equal(game.view(code, bySeat.get(seat).token).me.hits, 0);
  }
});
