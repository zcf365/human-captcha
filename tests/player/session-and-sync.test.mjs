import test from 'node:test';
import assert from 'node:assert/strict';

import {
  tokenStorageKey,
  pendingStorageKey,
  STORAGE_ACTIVE_CODE_KEY,
  createSessionStore,
  resolveStartupPlan,
  prepareIdempotentAction,
  shouldApplyView,
  reconcileDraftState,
  nextBackoffDelayMs,
  classifyApiError,
} from '../../public/play/logic.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  T01 & T08: Multi-Room sessionStorage Isolation & Restore-Before-Join      */
/* -------------------------------------------------------------------------- */

test('T01: QR scan with existing room token always restores first (never silently joins)', () => {
  const raw = createMemoryStorage();
  const store = createSessionStore(raw);

  store.setToken('042517', 'tok_room_a_secret');
  assert.equal(raw.getItem(tokenStorageKey('042517')), 'tok_room_a_secret');
  assert.equal(raw.getItem(STORAGE_ACTIVE_CODE_KEY), '042517');

  // Re-scanning QR /play?code=042517 must restore existing seat
  const planScanSame = resolveStartupPlan({ search: '?code=042517', store });
  assert.equal(planScanSame.mode, 'restore');
  assert.equal(planScanSame.code, '042517');
  assert.equal(planScanSame.token, 'tok_room_a_secret');
  assert.equal(planScanSame.fromQuery, true);

  // Scanning a DIFFERENT room /play?code=001234 has no token -> entry screen with fallback link to 042517
  const planScanOther = resolveStartupPlan({ search: '?code=001234', store });
  assert.equal(planScanOther.mode, 'entry');
  assert.equal(planScanOther.code, '001234');
  assert.equal(planScanOther.token, null);
  assert.equal(planScanOther.fallbackActiveCode, '042517');

  // Joining second room stores isolated token without overwriting first room token
  store.setToken('001234', 'tok_room_b_secret');
  assert.equal(store.getToken('042517'), 'tok_room_a_secret');
  assert.equal(store.getToken('001234'), 'tok_room_b_secret');
  assert.equal(store.getActiveCode(), '001234');

  // Clearing expired token for 001234 preserves 042517 token untouched
  store.clearToken('001234');
  assert.equal(store.getToken('001234'), null);
  assert.equal(store.getActiveCode(), null);
  assert.equal(store.getToken('042517'), 'tok_room_a_secret');

  // Re-visiting ?code=042517 still restores room 042517 cleanly
  const planBackToA = resolveStartupPlan({ search: '?code=042517', store });
  assert.equal(planBackToA.mode, 'restore');
  assert.equal(planBackToA.code, '042517');
  assert.equal(planBackToA.token, 'tok_room_a_secret');
});

test('T10: Refreshing /play without query string restores active session from sessionStorage', () => {
  const raw = createMemoryStorage();
  const store = createSessionStore(raw);

  // Clean fresh tab -> entry screen
  const freshPlan = resolveStartupPlan({ search: '', store });
  assert.equal(freshPlan.mode, 'entry');
  assert.equal(freshPlan.code, '');

  // After joining room 000789, refreshing /play restores active room & token
  store.setToken('000789', 'tok_789');
  const refreshPlan = resolveStartupPlan({ search: '', store });
  assert.equal(refreshPlan.mode, 'restore');
  assert.equal(refreshPlan.code, '000789');
  assert.equal(refreshPlan.token, 'tok_789');
  assert.equal(refreshPlan.fromQuery, false);

  // Pending action snapshot persists without ever storing the auth token
  store.setPending('000789', {
    id: 'act_abc',
    signature: '{"game":1,"phase":"WRITE","type":"write","text":"hi"}',
    game: 1,
    phase: 'WRITE',
    draft: { text: 'hi' },
  });
  const storedRaw = raw.getItem(pendingStorageKey('000789'));
  assert.ok(storedRaw && !storedRaw.includes('tok_789'));
  assert.equal(store.getPending('000789').id, 'act_abc');
});

/* -------------------------------------------------------------------------- */
/*  T10: Polling View Guard, Draft Protection & Cross-Phase Recovery          */
/* -------------------------------------------------------------------------- */

test('T10: shouldApplyView updates me on identical rev while rejecting stale responses', () => {
  const vWriteUnsub = {
    code: '042517',
    game: 1,
    rev: 5,
    phase: 'WRITE',
    me: { seat: 'A', submitted: false, text: null },
  };
  const vWriteSubSameRev = {
    code: '042517',
    game: 1,
    rev: 5,
    phase: 'WRITE',
    me: { seat: 'A', submitted: true, text: '面包塞袖子里了' },
  };
  const vOlderRev = { ...vWriteUnsub, rev: 4 };
  const vOlderGame = { ...vWriteSubSameRev, game: 0, rev: 99 };
  const vNextGame = { code: '042517', game: 2, rev: 1, phase: 'LOBBY', me: { seat: null, submitted: false } };

  // Same rev with updated `me.submitted: false -> true` MUST be applied
  assert.equal(shouldApplyView(vWriteUnsub, vWriteSubSameRev), true);
  // Stale poll with `submitted: false` after `submitted: true` at same rev MUST NOT revert UI
  assert.equal(shouldApplyView(vWriteSubSameRev, vWriteUnsub), false);
  // Older rev rejected
  assert.equal(shouldApplyView(vWriteUnsub, vOlderRev), false);
  // Older game rejected (T08)
  assert.equal(shouldApplyView(vWriteSubSameRev, vOlderGame), false);
  // Rematch game 2 accepted even if rev resets
  assert.equal(shouldApplyView(vWriteSubSameRev, vNextGame), true);
});

test('T10: reconcileDraftState preserves unsaved drafts/selections on polls and clears across phases', () => {
  let draft = {
    game: 1,
    phase: 'WRITE',
    writeDraft: '正在输入到一半的句子',
    followDraft: '',
    guessTarget: null,
    guessReason: null,
    voteTargets: [],
    pendingAction: { id: 'act_1', signature: 'sig1', game: 1, phase: 'WRITE' },
  };

  // Poll arrives in same (game=1, phase=WRITE), unsubmitted -> draft & pendingAction preserved!
  const afterPoll1 = reconcileDraftState(draft, {
    game: 1,
    phase: 'WRITE',
    me: { seat: 'A', submitted: false },
  });
  assert.equal(afterPoll1.writeDraft, '正在输入到一半的句子');
  assert.deepEqual(afterPoll1.pendingAction, draft.pendingAction);
  assert.equal(afterPoll1.changedContext, false);

  // Poll confirms submitted -> clears pendingAction
  const afterSubmitted = reconcileDraftState(afterPoll1, {
    game: 1,
    phase: 'WRITE',
    me: { seat: 'A', submitted: true, text: '正在输入到一半的句子' },
  });
  assert.equal(afterSubmitted.pendingAction, null);

  // Background tab returns 2 phases later (WRITE -> VOTE) -> old drafts wiped cleanly!
  const afterCrossPhase = reconcileDraftState(afterPoll1, {
    game: 1,
    phase: 'VOTE',
    me: { seat: 'A', submitted: false },
  });
  assert.equal(afterCrossPhase.phase, 'VOTE');
  assert.equal(afterCrossPhase.writeDraft, '');
  assert.equal(afterCrossPhase.pendingAction, null);
  assert.equal(afterCrossPhase.changedContext, true);

  // User picks 2 vote targets -> poll arrives -> selections untouched!
  const votingDraft = {
    ...afterCrossPhase,
    voteTargets: ['B', 'F'],
  };
  const afterVotePoll = reconcileDraftState(votingDraft, {
    game: 1,
    phase: 'VOTE',
    me: { seat: 'A', submitted: false },
  });
  assert.deepEqual(afterVotePoll.voteTargets, ['B', 'F']);

  // Host clicks rematch (game 1 -> game 2 LOBBY) -> all old selections cleared!
  const afterRematch = reconcileDraftState(afterVotePoll, {
    game: 2,
    phase: 'LOBBY',
    me: { seat: null, submitted: false },
  });
  assert.equal(afterRematch.game, 2);
  assert.equal(afterRematch.phase, 'LOBBY');
  assert.deepEqual(afterRematch.voteTargets, []);
});

/* -------------------------------------------------------------------------- */
/*  T04 & T10: Idempotent actionId Reuse, Backoff & Error Classification      */
/* -------------------------------------------------------------------------- */

test('T10: prepareIdempotentAction reuses actionId on identical retry and rotates on edited payload', () => {
  let seq = 0;
  const genId = () => `act_${++seq}`;

  const payload1 = { game: 1, phase: 'VOTE', type: 'vote', targets: ['B', 'F'] };
  const first = prepareIdempotentAction(null, payload1, genId);
  assert.equal(first.action.id, 'act_1');
  assert.equal(seq, 1);

  // Network drop: retry with exact same payload MUST reuse act_1 (no duplicate vote / no ID_REUSED)
  const retrySame = prepareIdempotentAction(first.pending, payload1, genId);
  assert.equal(retrySame.action.id, 'act_1');
  assert.equal(seq, 1);

  // User edits selection before retry -> new actionId generated so server never rejects with ID_REUSED
  const payloadEdited = { game: 1, phase: 'VOTE', type: 'vote', targets: ['E', 'F'] };
  const retryEdited = prepareIdempotentAction(first.pending, payloadEdited, genId);
  assert.equal(retryEdited.action.id, 'act_2');
  assert.equal(seq, 2);

  // Next phase -> fresh actionId
  const payloadNextPhase = { game: 2, phase: 'WRITE', type: 'write', text: '新的一局' };
  const nextGame = prepareIdempotentAction(retryEdited.pending, payloadNextPhase, genId);
  assert.equal(nextGame.action.id, 'act_3');
});

test('T10: backoff schedule follows 1s -> 2s -> 4s cap and error classifier maps contract codes', () => {
  assert.equal(nextBackoffDelayMs(0), 1000);
  assert.equal(nextBackoffDelayMs(1), 1000);
  assert.equal(nextBackoffDelayMs(2), 2000);
  assert.equal(nextBackoffDelayMs(3), 4000);
  assert.equal(nextBackoffDelayMs(4), 4000);
  assert.equal(nextBackoffDelayMs(99), 4000);

  const err401 = classifyApiError({ code: 'UNAUTHORIZED', status: 401, message: 'bad token' });
  assert.equal(err401.isAuthLoss, true);
  assert.equal(err401.message, '原会话已失效，请重新入座');

  const err404 = classifyApiError({ code: 'ROOM_NOT_FOUND', status: 404, message: 'not found' });
  assert.equal(err404.isAuthLoss, true);

  const errStale = classifyApiError({ code: 'STALE', status: 409, message: 'stale' });
  assert.equal(errStale.isStale, true);
  assert.equal(errStale.isAuthLoss, false);

  const errNet = classifyApiError({ code: 'NETWORK_ERROR', status: 0, message: 'offline' });
  assert.equal(errNet.isNetwork, true);
  assert.equal(errNet.isAuthLoss, false);
});
