import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_WRITE_LEN,
  MAX_FOLLOW_LEN,
  TIMEOUT_FALLBACK_TEXT,
  normalizeRoomCodeInput,
  isValidRoomCode,
  parseRoomCodeFromSearch,
  sanitizePlayerText,
  countCodePoints,
  validateTextDraft,
  formatCardReply,
  canSelectSeat,
  isValidGuessSelection,
  toggleVoteTarget,
  isValidVoteSelection,
  formatVoteButtonLabel,
  computeCountdown,
  isUrgentCountdown,
  formatHudHeadline,
  formatModeBadge,
  formatResultSource,
  buildRevealModel,
} from '../../public/play/logic.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_PATH = path.resolve(__dirname, '..', 'fixtures', 'example.json');
const example = JSON.parse(fs.readFileSync(EXAMPLE_PATH, 'utf8'));

/* -------------------------------------------------------------------------- */
/*  T01: Room Code Handling (Leading Zeros Preserved)                         */
/* -------------------------------------------------------------------------- */

test('T01: room code normalization and validation preserve leading zeros', () => {
  assert.equal(normalizeRoomCodeInput('042517'), '042517');
  assert.equal(normalizeRoomCodeInput('000001'), '000001');
  assert.equal(normalizeRoomCodeInput('000000'), '000000');
  assert.equal(normalizeRoomCodeInput(' 04-25 17abc99 '), '042517');
  assert.equal(normalizeRoomCodeInput('abc'), '');

  assert.equal(isValidRoomCode('042517'), true);
  assert.equal(isValidRoomCode('000000'), true);
  assert.equal(isValidRoomCode('42517'), false);
  assert.equal(isValidRoomCode('0425178'), false);
  assert.equal(isValidRoomCode('04251a'), false);
  assert.equal(isValidRoomCode(''), false);

  const qValid = parseRoomCodeFromSearch('?code=042517');
  assert.deepEqual(qValid, { raw: '042517', normalized: '042517', valid: true });

  const qLeadingZeros = parseRoomCodeFromSearch('?foo=1&code=000042');
  assert.deepEqual(qLeadingZeros, { raw: '000042', normalized: '000042', valid: true });

  const qShort = parseRoomCodeFromSearch('?code=0425');
  assert.deepEqual(qShort, { raw: '0425', normalized: '0425', valid: false });

  const qNone = parseRoomCodeFromSearch('');
  assert.deepEqual(qNone, { raw: null, normalized: '', valid: false });
});

/* -------------------------------------------------------------------------- */
/*  T03: Text Sanitization, Unicode Code Point Counting & Plain-Text Safety   */
/* -------------------------------------------------------------------------- */

test('T03: Chinese, emoji, empty strings, control chars, newlines, and <script> plain text', () => {
  // Chinese & mixed text
  assert.equal(countCodePoints('上课偷偷吃东西'), 7);
  assert.equal(sanitizePlayerText('  上课偷偷吃东西  '), '上课偷偷吃东西');

  // Emoji are 1 code point each (2 UTF-16 code units each)
  const emojis = '😂👍🎉🚀';
  assert.equal(emojis.length, 8);
  assert.equal(countCodePoints(emojis), 4);

  // Empty, whitespace-only, and control-char-only strings are rejected
  assert.equal(validateTextDraft('', MAX_WRITE_LEN).valid, false);
  assert.equal(validateTextDraft('   \n\r\t  ', MAX_WRITE_LEN).error, 'empty');
  assert.equal(validateTextDraft('\u0000\u0007\u001b\u007f\u009f', MAX_WRITE_LEN).error, 'empty');

  // Newlines merged into single spaces, control chars stripped
  assert.equal(
    sanitizePlayerText('第一行\r\n\r\n第二行\n第三行\u0007!'),
    '第一行 第二行 第三行!'
  );

  // Exact boundary 40 for WRITE (Chinese and 40 astral emoji = 80 UTF-16 units)
  const zh40 = '字'.repeat(40);
  const zh41 = '字'.repeat(41);
  const emoji40 = '😂'.repeat(40);
  const emoji41 = '😂'.repeat(41);
  assert.equal(validateTextDraft(zh40, MAX_WRITE_LEN).valid, true);
  assert.equal(validateTextDraft(zh40, MAX_WRITE_LEN).count, 40);
  assert.equal(validateTextDraft(zh41, MAX_WRITE_LEN).valid, false);
  assert.equal(validateTextDraft(zh41, MAX_WRITE_LEN).error, 'too_long');
  assert.equal(validateTextDraft(emoji40, MAX_WRITE_LEN).valid, true);
  assert.equal(validateTextDraft(emoji40, MAX_WRITE_LEN).count, 40);
  assert.equal(validateTextDraft(emoji41, MAX_WRITE_LEN).valid, false);

  // Exact boundary 30 for FOLLOW
  const follow30 = '追'.repeat(30);
  const follow31 = '追'.repeat(31);
  const emoji30 = '🔥'.repeat(30);
  assert.equal(validateTextDraft(follow30, MAX_FOLLOW_LEN).valid, true);
  assert.equal(validateTextDraft(follow30, MAX_FOLLOW_LEN).remaining, 0);
  assert.equal(validateTextDraft(follow31, MAX_FOLLOW_LEN).valid, false);
  assert.equal(validateTextDraft(follow31, MAX_FOLLOW_LEN).error, 'too_long');
  assert.equal(validateTextDraft(emoji30, MAX_FOLLOW_LEN).valid, true);

  // HTML / XSS strings stay untouched as safe plain text
  const xss = '<script>alert("xss")</script>';
  const checked = validateTextDraft(`  ${xss}\n`, MAX_WRITE_LEN);
  assert.equal(checked.valid, true);
  assert.equal(checked.sanitized, xss);
  assert.equal(checked.count, [...xss].length);

  // Timeout fallback text
  assert.deepEqual(formatCardReply(null), { text: TIMEOUT_FALLBACK_TEXT, isTimeout: true });
  assert.deepEqual(formatCardReply('   '), { text: TIMEOUT_FALLBACK_TEXT, isTimeout: true });
  assert.deepEqual(formatCardReply(xss), { text: xss, isTimeout: false });
});

/* -------------------------------------------------------------------------- */
/*  GUESS & VOTE Selection Validation (T04)                                   */
/* -------------------------------------------------------------------------- */

test('GUESS and VOTE rules prohibit self-selection and enforce exact counts/reasons', () => {
  assert.equal(canSelectSeat('A', 'A'), false);
  assert.equal(canSelectSeat('B', 'A'), true);
  assert.equal(canSelectSeat('Z', 'A'), false);

  // GUESS validation
  assert.equal(isValidGuessSelection('B', 'fake', 'A'), true);
  assert.equal(isValidGuessSelection('A', 'fake', 'A'), false);
  assert.equal(isValidGuessSelection('B', null, 'A'), false);
  assert.equal(isValidGuessSelection('B', 'unknown', 'A'), false);
  assert.equal(isValidGuessSelection(null, 'neat', 'A'), false);

  // VOTE toggle & max 2 rule
  let r = toggleVoteTarget([], 'A', 'A');
  assert.equal(r.status, 'self_blocked');
  assert.deepEqual(r.targets, []);

  r = toggleVoteTarget([], 'F', 'A');
  assert.equal(r.status, 'added');
  assert.deepEqual(r.targets, ['F']);
  assert.equal(formatVoteButtonLabel(r.targets), '提交终票 1/2');
  assert.equal(isValidVoteSelection(r.targets, 'A'), false);

  r = toggleVoteTarget(r.targets, 'B', 'A');
  assert.equal(r.status, 'added');
  assert.deepEqual(r.targets, ['B', 'F']); // sorted A-F
  assert.equal(formatVoteButtonLabel(r.targets), '提交终票 2/2');
  assert.equal(isValidVoteSelection(r.targets, 'A'), true);

  // 3rd seat rejected until one is unchecked
  const r3 = toggleVoteTarget(r.targets, 'E', 'A');
  assert.equal(r3.status, 'max_reached');
  assert.deepEqual(r3.targets, ['B', 'F']);

  // Deselect one
  const r4 = toggleVoteTarget(r.targets, 'B', 'A');
  assert.equal(r4.status, 'removed');
  assert.deepEqual(r4.targets, ['F']);

  // Invalid vote shapes
  assert.equal(formatVoteButtonLabel([]), '提交终票 0/2');
  assert.equal(formatVoteButtonLabel(['B', 'F'], true), '正在提交终票…');
  assert.equal(isValidVoteSelection(['B', 'B'], 'A'), false);
  assert.equal(isValidVoteSelection(['A', 'B'], 'A'), false);
  assert.equal(isValidVoteSelection(['B', 'C', 'D'], 'A'), false);
});

/* -------------------------------------------------------------------------- */
/*  Countdown Interpolation, Urgent Warning & HUD Formatting                  */
/* -------------------------------------------------------------------------- */

test('Countdown interpolates with performance.now and flags final 5 seconds when unsubmitted', () => {
  const writeView = {
    phase: 'WRITE',
    pace: 'stage',
    nowMs: 1_000_000,
    deadlineMs: 1_018_000,
    joined: 4,
    mode: 'preset',
    me: { seat: 'C', submitted: false },
  };

  const t0 = computeCountdown(writeView, 5000, 5000);
  assert.equal(t0.remainingSec, 18);
  assert.equal(formatHudHeadline(writeView, t0.remainingSec), '你是 C · 剩余 18 秒');
  assert.equal(isUrgentCountdown(writeView, t0.remainingSec), false);

  // 13.4s later -> 4.6s remaining -> ceil = 5s -> URGENT!
  const tUrgent = computeCountdown(writeView, 5000, 18_400);
  assert.equal(tUrgent.remainingSec, 5);
  assert.equal(isUrgentCountdown(writeView, tUrgent.remainingSec), true);

  // Once submitted, urgent banner turns off
  const submittedView = { ...writeView, me: { seat: 'C', submitted: true } };
  assert.equal(isUrgentCountdown(submittedView, 3), false);

  // Past deadline clamps cleanly to 0
  const tOver = computeCountdown(writeView, 5000, 30_000);
  assert.equal(tOver.remainingMs, 0);
  assert.equal(tOver.remainingSec, 0);
  assert.equal(tOver.progress, 0);

  // LOBBY and REVEAL HUD headlines
  assert.equal(
    formatHudHeadline({ phase: 'LOBBY', joined: 3, deadlineMs: null, me: { seat: null } }, null),
    '等待开局 · 3/4 已入座'
  );
  assert.equal(
    formatHudHeadline({ phase: 'REVEAL', joined: 4, deadlineMs: null, me: { seat: 'C' } }, null),
    '你是 C · 本局揭晓'
  );

  // Mode and source labels match contract
  assert.equal(formatModeBadge('preset'), '预设对手演示');
  assert.equal(formatModeBadge('live'), '在线模型 · 超时会使用预设');
  assert.equal(formatResultSource('live'), '在线模型');
  assert.equal(formatResultSource('mixed'), '在线模型 + 预设回答');
  assert.equal(formatResultSource('preset'), '预设对手演示');
});

/* -------------------------------------------------------------------------- */
/*  REVEAL Personal Recap & Team Overview (Fixture + Edge Cases)              */
/* -------------------------------------------------------------------------- */

test('REVEAL model matches example.json fixture accurately for player A', () => {
  const playerAReveal = {
    ...example.hostReveal,
    me: {
      ...example.playerAVote.me,
      submitted: false,
      hits: 1,
    },
  };

  const model = buildRevealModel(playerAReveal);
  assert.ok(model);

  // Personal stats
  assert.equal(model.me.seat, 'A');
  assert.equal(model.me.scoreText, '命中 1/2');
  assert.equal(model.me.hitTone, 'partial');
  assert.equal(model.me.votesReceived, 0);
  assert.equal(model.me.votesReceivedText, '被 0 人投为 AI');
  assert.equal(model.me.guessTarget, 'B');
  assert.equal(model.me.guessReasonLabel, '像编的');
  assert.equal(model.me.changedMind, true);
  assert.equal(model.me.changedMindBadge, '追问后改主意');

  // Team stats
  assert.equal(model.team.rateText, '75%');
  assert.equal(model.team.changedText, '2/4 人');
  assert.equal(model.team.framedText, 'E');
  assert.equal(model.team.hiddenHeading, '最会藏');
  assert.equal(model.team.hiddenText, 'B、F');
  assert.equal(model.team.sourceLabel, '预设对手演示');

  // 6 cards A-F
  assert.deepEqual(model.cards.map((c) => c.seat), ['A', 'B', 'C', 'D', 'E', 'F']);
  const cardB = model.cards.find((c) => c.seat === 'B');
  const cardE = model.cards.find((c) => c.seat === 'E');
  const cardF = model.cards.find((c) => c.seat === 'F');
  assert.equal(cardB.roleLabel, 'AI · 预设对手');
  assert.equal(cardB.votes, 3);
  assert.deepEqual(cardB.badges, [{ type: 'hidden', label: '最会藏' }]);
  assert.deepEqual(cardB.reasons, [{ id: 'fake', label: '像编的', count: 1 }]);

  assert.equal(cardE.roleLabel, '真人');
  assert.equal(cardE.votes, 2);
  assert.equal(cardE.votedByMe, true);
  assert.deepEqual(cardE.badges, [{ type: 'framed', label: '最冤真人' }]);
  assert.deepEqual(cardE.reasons, [
    { id: 'neat', label: '太工整', count: 1 },
    { id: 'gut', label: '纯直觉', count: 1 },
  ]);

  assert.equal(cardF.votedByMe, true);
  assert.deepEqual(cardF.reasons, [{ id: 'joke', label: '太会接梗', count: 1 }]);
});

test('REVEAL edge cases: zero validVotes, allCaught, and mixed/live sources', () => {
  // Zero valid votes (everyone abstained)
  const zeroView = {
    ...example.hostReveal,
    me: {
      seat: 'A',
      submitted: false,
      text: null,
      detail: null,
      guess: null,
      targets: null,
      hits: null,
    },
    result: {
      ...example.hostReveal.result,
      seats: example.hostReveal.result.seats.map((s) => ({
        ...s,
        votes: 0,
        reasons: { neat: 0, fake: 0, joke: 0, gut: 0 },
      })),
      validVotes: 0,
      hits: 0,
      rate: null,
      paired: 0,
      changed: 0,
      framed: [],
      hidden: [],
      allCaught: false,
      source: 'mixed',
    },
  };

  const zeroModel = buildRevealModel(zeroView);
  assert.equal(zeroModel.me.scoreText, '未投票');
  assert.equal(zeroModel.me.changedMind, null);
  assert.equal(zeroModel.me.changedMindBadge, null);
  assert.equal(zeroModel.team.rateText, '本轮无人投票');
  assert.equal(zeroModel.team.changedText, '暂无');
  assert.equal(zeroModel.team.framedText, '暂无');
  assert.equal(zeroModel.team.hiddenHeading, '最会藏');
  assert.equal(zeroModel.team.hiddenText, '暂无');
  assert.equal(zeroModel.team.sourceLabel, '在线模型 + 预设回答');
  assert.ok(zeroModel.cards.every((c) => c.badges.length === 0));

  // All caught (live mode)
  const caughtView = {
    ...example.hostReveal,
    me: {
      seat: 'C',
      submitted: false,
      text: 'ok',
      detail: 'ok2',
      guess: { target: 'B', reason: 'neat' },
      targets: ['B', 'F'],
      hits: 2,
    },
    result: {
      ...example.hostReveal.result,
      validVotes: 4,
      hits: 8,
      rate: 100,
      paired: 4,
      changed: 0,
      framed: [],
      hidden: [],
      allCaught: true,
      source: 'live',
    },
  };

  const caughtModel = buildRevealModel(caughtView);
  assert.equal(caughtModel.me.scoreText, '命中 2/2');
  assert.equal(caughtModel.me.hitTone, 'perfect');
  assert.equal(caughtModel.me.changedMind, false);
  assert.equal(caughtModel.me.changedMindBadge, '坚持初猜');
  assert.equal(caughtModel.team.hiddenHeading, '全员看穿');
  assert.equal(caughtModel.team.sourceLabel, '在线模型');
  const botB = caughtModel.cards.find((c) => c.seat === 'B');
  assert.equal(botB.roleLabel, 'AI 对手');
  assert.deepEqual(botB.badges, [{ type: 'caught', label: '全员看穿' }]);
});
