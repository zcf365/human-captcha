import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../server/game/index.mjs';
import {
  createClock,
  createPresetOpponents,
  createSeqRandom,
  EXAMPLE_RANDOM_SEQ,
  mapPlayersBySeat,
  setupFullRoom,
} from './_helpers.mjs';

function assertGameError(fn, expectedStatus, expectedCode) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof Error);
    assert.equal(err.status, expectedStatus, `expected status ${expectedStatus}, got ${err.status} (${err.code}: ${err.message})`);
    assert.equal(err.code, expectedCode, `expected code ${expectedCode}, got ${err.code} (${err.message})`);
    assert.equal(typeof err.message, 'string');
    assert.ok(err.message.length > 0);
    return true;
  });
}

test('T04: create/join validation, FULL/NOT_READY/STALE, cross-room tokens, and role forging', () => {
  const clock = createClock(1_800_000_000_000);
  const game = createGame({
    now: clock.now,
    random: createSeqRandom([0.000123, 0.999888, 0.9, 0.25, 0.3, 0.4, 0.6]),
    opponents: createPresetOpponents(),
    origin: 'http://192.168.1.8:3000',
  });

  // Invalid create parameters -> 400 INVALID
  assertGameError(() => game.create(null), 400, 'INVALID');
  assertGameError(() => game.create([]), 400, 'INVALID');
  assertGameError(() => game.create({ pace: 'turbo' }), 400, 'INVALID');
  assertGameError(() => game.create({ deck: 'q999' }), 400, 'INVALID');
  assertGameError(() => game.create({ deck: 123 }), 400, 'INVALID');

  const room1 = game.create({ pace: 'stage', deck: 'q01' });
  assert.equal(room1.code, '000123');
  const room2 = game.create({ pace: 'normal', deck: 'shuffle' });
  assert.equal(room2.code, '999888');

  // Non-existent room -> 404 ROOM_NOT_FOUND
  assertGameError(() => game.join('000000'), 404, 'ROOM_NOT_FOUND');
  assertGameError(() => game.view('000000', room1.token), 404, 'ROOM_NOT_FOUND');
  assertGameError(() => game.act('000000', room1.token, { id: 'x', game: 1, phase: 'LOBBY', type: 'start' }), 404, 'ROOM_NOT_FOUND');

  // Start with < 4 players -> 409 NOT_READY
  const p1 = game.join(room1.code);
  const p2 = game.join(room1.code);
  const p3 = game.join(room1.code);
  assertGameError(
    () => game.act(room1.code, room1.token, { id: 's-early', game: 1, phase: 'LOBBY', type: 'start' }),
    409,
    'NOT_READY',
  );

  const p4 = game.join(room1.code);
  // 5th player -> 409 FULL
  assertGameError(() => game.join(room1.code), 409, 'FULL');

  // Cross-room token -> 401 UNAUTHORIZED
  assertGameError(() => game.view(room1.code, room2.token), 401, 'UNAUTHORIZED');
  assertGameError(
    () => game.act(room1.code, room2.token, { id: 'x1', game: 1, phase: 'LOBBY', type: 'start' }),
    401,
    'UNAUTHORIZED',
  );
  assertGameError(() => game.view(room2.code, p1.token), 401, 'UNAUTHORIZED');

  // Player forging host start/reset -> 403 FORBIDDEN
  assertGameError(
    () => game.act(room1.code, p1.token, { id: 'forge-1', game: 1, phase: 'LOBBY', type: 'start' }),
    403,
    'FORBIDDEN',
  );
  assertGameError(
    () => game.act(room1.code, p2.token, { id: 'forge-2', game: 1, phase: 'LOBBY', type: 'reset' }),
    403,
    'FORBIDDEN',
  );

  // Host forging player write -> 403 FORBIDDEN
  assertGameError(
    () => game.act(room1.code, room1.token, { id: 'forge-h', game: 1, phase: 'LOBBY', type: 'write', text: 'hi' }),
    403,
    'FORBIDDEN',
  );

  // Start room1 -> join during WRITE should be 409 STALE
  const started = game.act(room1.code, room1.token, { id: 's-ok', game: 1, phase: 'LOBBY', type: 'start' });
  assert.deepStrictEqual(started, { ok: true, rev: 6 });
  assertGameError(() => game.join(room1.code), 409, 'STALE');

  // Idempotent retry of start even after moving to WRITE returns original receipt
  const retryStart = game.act(room1.code, room1.token, { id: 's-ok', game: 1, phase: 'LOBBY', type: 'start' });
  assert.deepStrictEqual(retryStart, { ok: true, rev: 6 });

  // Reusing start's id with different payload -> 409 ID_REUSED
  assertGameError(
    () => game.act(room1.code, room1.token, { id: 's-ok', game: 1, phase: 'LOBBY', type: 'reset' }),
    409,
    'ID_REUSED',
  );

  assert.ok(p3 && p4);
});

test('T04: text sanitization, Unicode code point limits, idempotency, ID_REUSED, ALREADY_SUBMITTED, illegal guess/vote', () => {
  const clock = createClock(1_800_000_000_000);
  const { game, host, players, code } = setupFullRoom({
    clock,
    random: createSeqRandom(EXAMPLE_RANDOM_SEQ),
  });

  game.act(code, host.token, { id: 'start-1', game: 1, phase: 'LOBBY', type: 'start' });
  const bySeat = mapPlayersBySeat(game, code, players);
  const pA = bySeat.get('A').token;
  const pC = bySeat.get('C').token;
  const pD = bySeat.get('D').token;

  // Malformed action envelopes -> 400 INVALID
  assertGameError(() => game.act(code, pA, null), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, []), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: '   ', game: 1, phase: 'WRITE', type: 'write', text: 'ok' }), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: 'a', game: 0, phase: 'WRITE', type: 'write', text: 'ok' }), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: 'a', game: '1', phase: 'WRITE', type: 'write', text: 'ok' }), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: 'a', game: 1, phase: 'BAD', type: 'write', text: 'ok' }), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: 'a', game: 1, phase: 'WRITE', type: 'hack' }), 400, 'INVALID');

  // Empty / whitespace / control-only / >40 code points rejected -> 400 INVALID
  assertGameError(() => game.act(code, pA, { id: 'w-bad1', game: 1, phase: 'WRITE', type: 'write', text: '' }), 400, 'INVALID');
  assertGameError(() => game.act(code, pA, { id: 'w-bad2', game: 1, phase: 'WRITE', type: 'write', text: ' \r\n\t\u0000\u0007 ' }), 400, 'INVALID');
  assertGameError(
    () => game.act(code, pA, { id: 'w-bad3', game: 1, phase: 'WRITE', type: 'write', text: '😀'.repeat(41) }),
    400,
    'INVALID',
  );

  // Exactly 40 emoji code points (80 UTF-16 units) accepted!
  const fortyEmojis = '😀'.repeat(40);
  const rA1 = game.act(code, pA, { id: 'w-a1', game: 1, phase: 'WRITE', type: 'write', text: fortyEmojis });
  assert.deepStrictEqual(rA1, { ok: true, rev: 6 });
  assert.equal(game.view(code, pA).me.text, fortyEmojis);

  // Same id double-click retry -> returns exact cached receipt
  const rA1Retry = game.act(code, pA, { id: 'w-a1', game: 1, phase: 'WRITE', type: 'write', text: fortyEmojis });
  assert.deepStrictEqual(rA1Retry, { ok: true, rev: 6 });

  // Same id with modified payload -> 409 ID_REUSED
  assertGameError(
    () => game.act(code, pA, { id: 'w-a1', game: 1, phase: 'WRITE', type: 'write', text: '改了内容' }),
    409,
    'ID_REUSED',
  );

  // New id duplicate submit in same phase -> 409 ALREADY_SUBMITTED
  assertGameError(
    () => game.act(code, pA, { id: 'w-a2', game: 1, phase: 'WRITE', type: 'write', text: '再交一次' }),
    409,
    'ALREADY_SUBMITTED',
  );

  // Sanitization check: CR/LF/TAB -> space, control chars stripped, angle brackets kept as plain text
  game.act(code, pC, {
    id: 'w-c1',
    game: 1,
    phase: 'WRITE',
    type: 'write',
    text: '  <b>第一行\r\n第二行\t\u0001\u007F结尾</b>  ',
  });
  assert.equal(game.view(code, pC).me.text, '<b>第一行 第二行 结尾</b>');

  // Advance to GUESS
  clock.advance(20_000);

  // Illegal guesses: guess self, invalid seat, invalid reason
  assertGameError(
    () => game.act(code, pA, { id: 'g-self', game: 1, phase: 'GUESS', type: 'guess', target: 'A', reason: 'fake' }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'g-seat', game: 1, phase: 'GUESS', type: 'guess', target: 'G', reason: 'fake' }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'g-reason', game: 1, phase: 'GUESS', type: 'guess', target: 'B', reason: 'lucky' }),
    400,
    'INVALID',
  );

  // Valid guess + idempotent retry + ID_REUSED + ALREADY_SUBMITTED
  const gA = game.act(code, pA, { id: 'g-a1', game: 1, phase: 'GUESS', type: 'guess', target: 'B', reason: 'fake' });
  assert.deepStrictEqual(gA, { ok: true, rev: 7 });
  assert.deepStrictEqual(
    game.act(code, pA, { id: 'g-a1', game: 1, phase: 'GUESS', type: 'guess', target: 'B', reason: 'fake' }),
    { ok: true, rev: 7 },
  );
  assertGameError(
    () => game.act(code, pA, { id: 'g-a1', game: 1, phase: 'GUESS', type: 'guess', target: 'F', reason: 'fake' }),
    409,
    'ID_REUSED',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'g-a2', game: 1, phase: 'GUESS', type: 'guess', target: 'F', reason: 'gut' }),
    409,
    'ALREADY_SUBMITTED',
  );

  // Advance to FOLLOW
  clock.advance(15_000);
  // >30 code points rejected, 30 emoji accepted
  assertGameError(
    () => game.act(code, pA, { id: 'f-long', game: 1, phase: 'FOLLOW', type: 'follow', text: '🎉'.repeat(31) }),
    400,
    'INVALID',
  );
  game.act(code, pA, { id: 'f-ok', game: 1, phase: 'FOLLOW', type: 'follow', text: '🎉'.repeat(30) });
  assert.equal(game.view(code, pA).me.detail, '🎉'.repeat(30));

  // Advance to VOTE
  clock.advance(15_000);

  // Illegal votes: 1 target, 3 targets, duplicate target, self target, invalid seat
  assertGameError(
    () => game.act(code, pA, { id: 'v-1', game: 1, phase: 'VOTE', type: 'vote', targets: ['B'] }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-3', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'C', 'F'] }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-dup', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'B'] }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-self', game: 1, phase: 'VOTE', type: 'vote', targets: ['A', 'B'] }),
    400,
    'INVALID',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-bad', game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'X'] }),
    400,
    'INVALID',
  );

  // Valid vote with reverse order normalized to sorted ['B', 'F']
  const vA = game.act(code, pA, { id: 'v-a1', game: 1, phase: 'VOTE', type: 'vote', targets: ['F', 'B'] });
  assert.deepStrictEqual(vA, { ok: true, rev: 9 });
  assert.deepStrictEqual(game.view(code, pA).me.targets, ['B', 'F']);

  // Retry same id (even in canonical order) succeeds, different targets -> ID_REUSED, new id -> ALREADY_SUBMITTED
  assert.deepStrictEqual(
    game.act(code, pA, { id: 'v-a1', game: 1, phase: 'VOTE', type: 'vote', targets: ['F', 'B'] }),
    { ok: true, rev: 9 },
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-a1', game: 1, phase: 'VOTE', type: 'vote', targets: ['C', 'F'] }),
    409,
    'ID_REUSED',
  );
  assertGameError(
    () => game.act(code, pA, { id: 'v-a2', game: 1, phase: 'VOTE', type: 'vote', targets: ['C', 'F'] }),
    409,
    'ALREADY_SUBMITTED',
  );

  // Advance to REVEAL: verify only valid vote (player A -> B, F) counted, all rejected actions left zero impact
  clock.advance(20_000);
  const reveal = game.view(code, host.token);
  assert.equal(reveal.result.validVotes, 1);
  assert.equal(reveal.result.hits, 2);
  assert.equal(reveal.result.rate, 100);
  assert.equal(reveal.result.allCaught, true);
  assert.deepStrictEqual(reveal.result.hidden, []);
  assert.equal(game.view(code, pD).me.hits, null);
});

test('T04: failed submission does not occupy id; reusing same-game id across phases throws ID_REUSED; prototype keys safe', () => {
  const clock = createClock(1_800_000_000_000);
  const game = createGame({
    now: clock.now,
    random: () => 0.042517, // constant random to also test unique room code collision fallback
    opponents: createPresetOpponents(),
    origin: 'http://192.168.1.8:3000',
  });

  // Prototype keys rejected cleanly
  assertGameError(() => game.create({ deck: '__proto__' }), 400, 'INVALID');
  assertGameError(() => game.create({ deck: 'constructor' }), 400, 'INVALID');
  assertGameError(() => game.join('__proto__'), 404, 'ROOM_NOT_FOUND');
  assertGameError(() => game.view('toString', 'abc'), 404, 'ROOM_NOT_FOUND');

  // Constant random still creates distinct 6-digit room codes without infinite loop
  const r1 = game.create({ pace: 'stage', deck: 'q01' });
  const r2 = game.create({ pace: 'stage', deck: 'q01' });
  assert.equal(r1.code, '042517');
  assert.match(r2.code, /^\d{6}$/);
  assert.notEqual(r1.code, r2.code);

  const players = Array.from({ length: 4 }, () => game.join(r1.code));
  game.act(r1.code, r1.token, { id: 's1', game: 1, phase: 'LOBBY', type: 'start' });

  const p0 = players[0].token;
  // First attempt fails validation (empty text) -> must NOT cache id 'retryable-id'
  assertGameError(
    () => game.act(r1.code, p0, { id: 'retryable-id', game: 1, phase: 'WRITE', type: 'write', text: '   ' }),
    400,
    'INVALID',
  );
  // Fixing payload and reusing 'retryable-id' succeeds
  const okRes = game.act(r1.code, p0, {
    id: 'retryable-id',
    game: 1,
    phase: 'WRITE',
    type: 'write',
    text: '修正后的有效回答',
  });
  assert.deepStrictEqual(okRes, { ok: true, rev: 6 });

  // Advance to GUESS; reusing WRITE's 'retryable-id' for GUESS in same game -> 409 ID_REUSED
  clock.advance(20_000);
  const p0Seat = game.view(r1.code, p0).me.seat;
  const otherSeat = p0Seat === 'A' ? 'B' : 'A';
  assertGameError(
    () =>
      game.act(r1.code, p0, {
        id: 'retryable-id',
        game: 1,
        phase: 'GUESS',
        type: 'guess',
        target: otherSeat,
        reason: 'gut',
      }),
    409,
    'ID_REUSED',
  );
});
