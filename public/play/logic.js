/**
 * Human CAPTCHA · Mobile Player Pure Logic Module
 * Shared by public/play/app.js and tests/player/*.test.mjs (no DOM/browser globals required).
 */

export const SEATS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
export const MAX_PLAYERS = 4;
export const MAX_WRITE_LEN = 40;
export const MAX_FOLLOW_LEN = 30;
export const POLL_INTERVAL_MS = 1000;
export const BACKOFF_STEPS_MS = Object.freeze([1000, 2000, 4000]);
export const URGENT_THRESHOLD_SEC = 5;
export const TIMEOUT_FALLBACK_TEXT = '（超时，没写完）';

export const REASONS = Object.freeze([
  Object.freeze({ id: 'neat', label: '太工整', hint: '句式齐整，像标准答案' }),
  Object.freeze({ id: 'fake', label: '像编的', hint: '细节发虚，像临时编造' }),
  Object.freeze({ id: 'joke', label: '太会接梗', hint: '抖机灵过头，像段子手' }),
  Object.freeze({ id: 'gut', label: '纯直觉', hint: '说不清，直觉就是它' }),
]);

export const COUPLE_REASONS = Object.freeze([
  Object.freeze({ id: 'neat', label: '太像TA说话', hint: '语气口吻一眼像熟人本人' }),
  Object.freeze({ id: 'fake', label: '细节太真实', hint: '这个习惯或回忆太具体了' }),
  Object.freeze({ id: 'joke', label: '只有熟人懂', hint: '这绝对是留给我的暗号' }),
  Object.freeze({ id: 'gut', label: '纯默契直觉', hint: '说不清，直觉这就是真同伴' }),
]);

export const REACTION_PRESETS = Object.freeze([
  Object.freeze({ id: 'laugh', emoji: '😂', label: '笑死', text: '笑死我了' }),
  Object.freeze({ id: 'ai', emoji: '🤖', label: '绝对AI', text: '绝对是AI!' }),
  Object.freeze({ id: 'sus', emoji: '🤨', label: '太可疑', text: '太可疑了' }),
  Object.freeze({ id: 'fire', emoji: '🔥', label: '演得好', text: '演得太像' }),
  Object.freeze({ id: 'innocent', emoji: '😱', label: '冤枉啊', text: '冤枉啊!' }),
]);

export function checkChallengeCompliance(challengeId, rawText) {
  const text = String(rawText || '').trim();
  if (!challengeId || challengeId === 'none' || !text) {
    return { ok: true, hint: '' };
  }
  if (challengeId === 'ban_char') {
    const hits = ['我', '的', '了'].filter((ch) => text.includes(ch));
    if (hits.length > 0) {
      return { ok: false, hint: `⚠️ 破戒啦！包含了禁字：${hits.join('、')}` };
    }
    return { ok: true, hint: '完美避开「我/的/了」✓' };
  }
  if (challengeId === 'exact_6') {
    const core = text.replace(/[\p{P}\s]+/gu, '');
    const len = [...core].length;
    if (len !== 6) {
      return { ok: false, hint: `⚠️ 当前有效字数 ${len} 字（需刚好 6 字）` };
    }
    return { ok: true, hint: '刚好 6 字 ✓' };
  }
  if (challengeId === 'question_only') {
    if (!/[?？]$/.test(text)) {
      return { ok: false, hint: '⚠️ 请用反问句并以问号「？」结尾' };
    }
    return { ok: true, hint: '反问句达标 ✓' };
  }
  return { ok: true, hint: '保持正话反说 / 阴阳口吻即可 ✓' };
}

export const REASON_MAP = Object.freeze(
  Object.fromEntries(REASONS.map((r) => [r.id, r]))
);

export const COUPLE_REASON_MAP = Object.freeze(
  Object.fromEntries(COUPLE_REASONS.map((r) => [r.id, r]))
);

export function getReasonsForMode(isCouple = false) {
  return isCouple ? COUPLE_REASONS : REASONS;
}

export function getReasonLabel(reasonId, isCouple = false) {
  const map = isCouple ? COUPLE_REASON_MAP : REASON_MAP;
  return map[reasonId]?.label || reasonId;
}

export const REASON_IDS = Object.freeze(REASONS.map((r) => r.id));

export const PHASE_META = Object.freeze({
  LOBBY: Object.freeze({ label: '等候入座', short: '等候' }),
  WRITE: Object.freeze({ label: '第一轮作答', short: '回答' }),
  GUESS: Object.freeze({ label: '初猜可疑', short: '初猜' }),
  FOLLOW: Object.freeze({ label: '细节追问', short: '追问' }),
  VOTE: Object.freeze({ label: '最终投票', short: '终票' }),
  REVEAL: Object.freeze({ label: '真相揭晓', short: '揭晓' }),
});

export const PHASE_DURATIONS_MS = Object.freeze({
  fast: Object.freeze({ WRITE: 15_000, GUESS: 10_000, FOLLOW: 10_000, VOTE: 15_000 }),
  stage: Object.freeze({ WRITE: 20_000, GUESS: 15_000, FOLLOW: 15_000, VOTE: 20_000 }),
  normal: Object.freeze({ WRITE: 30_000, GUESS: 20_000, FOLLOW: 25_000, VOTE: 30_000 }),
});

/* -------------------------------------------------------------------------- */
/*  Room Code & Query Helpers (T01: Preserve Leading Zeros)                   */
/* -------------------------------------------------------------------------- */

/**
 * Normalizes user room-code input to at most 6 ASCII digits, preserving leading zeros.
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeRoomCodeInput(raw) {
  return String(raw ?? '').replace(/\D+/g, '').slice(0, 6);
}

/**
 * Checks whether a room code is an exact 6-digit string (leading zeros allowed).
 * @param {unknown} code
 * @returns {boolean}
 */
export function isValidRoomCode(code) {
  return typeof code === 'string' && /^\d{6}$/.test(code);
}

/**
 * Extracts ?code=XXXXXX from a URL search string, preserving leading zeros.
 * Returns { raw, normalized, valid }.
 * @param {string} search
 * @returns {{ raw: string | null, normalized: string, valid: boolean }}
 */
export function parseRoomCodeFromSearch(search) {
  const params = new URLSearchParams(typeof search === 'string' ? search : '');
  const raw = params.get('code');
  if (raw === null) {
    return { raw: null, normalized: '', valid: false };
  }
  const trimmed = raw.trim();
  const normalized = normalizeRoomCodeInput(trimmed);
  return {
    raw: trimmed,
    normalized,
    valid: isValidRoomCode(trimmed) && normalized === trimmed,
  };
}

/* -------------------------------------------------------------------------- */
/*  SessionStorage Isolation & Restore-Before-Join (T01, T08, T10)            */
/* -------------------------------------------------------------------------- */

export const STORAGE_ACTIVE_CODE_KEY = 'hc_player_active_code';

/**
 * Storage key for a room-scoped player token.
 * @param {string} code
 * @returns {string}
 */
export function tokenStorageKey(code) {
  return `hc_player_token_${code}`;
}

/**
 * Storage key for a room-scoped pending action/draft snapshot (never stores token).
 * @param {string} code
 * @returns {string}
 */
export function pendingStorageKey(code) {
  return `hc_player_pending_${code}`;
}

/**
 * Creates a room-isolated sessionStorage wrapper.
 * Safely handles unavailable/throwing storage implementations.
 * @param {Storage | null | undefined} storage
 */
export function createSessionStore(storage) {
  const safeGet = (key) => {
    if (!storage) return null;
    try {
      const val = storage.getItem(key);
      return typeof val === 'string' && val.length > 0 ? val : null;
    } catch {
      return null;
    }
  };

  const safeSet = (key, value) => {
    if (!storage) return;
    try {
      storage.setItem(key, value);
    } catch {
      // Ignore quota / privacy-mode errors gracefully.
    }
  };

  const safeRemove = (key) => {
    if (!storage) return;
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage errors.
    }
  };

  return {
    getToken(code) {
      if (!isValidRoomCode(code)) return null;
      return safeGet(tokenStorageKey(code));
    },

    setToken(code, token) {
      if (!isValidRoomCode(code) || typeof token !== 'string' || !token) return;
      safeSet(tokenStorageKey(code), token);
      safeSet(STORAGE_ACTIVE_CODE_KEY, code);
    },

    clearToken(code) {
      if (isValidRoomCode(code)) {
        safeRemove(tokenStorageKey(code));
        safeRemove(pendingStorageKey(code));
        if (safeGet(STORAGE_ACTIVE_CODE_KEY) === code) {
          safeRemove(STORAGE_ACTIVE_CODE_KEY);
        }
      }
    },

    getActiveCode() {
      const code = safeGet(STORAGE_ACTIVE_CODE_KEY);
      return isValidRoomCode(code) ? code : null;
    },

    setActiveCode(code) {
      if (isValidRoomCode(code)) {
        safeSet(STORAGE_ACTIVE_CODE_KEY, code);
      }
    },

    clearActiveCode() {
      safeRemove(STORAGE_ACTIVE_CODE_KEY);
    },

    getPending(code) {
      if (!isValidRoomCode(code)) return null;
      const raw = safeGet(pendingStorageKey(code));
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed === 'object' &&
          typeof parsed.id === 'string' &&
          typeof parsed.signature === 'string' &&
          Number.isInteger(parsed.game) &&
          typeof parsed.phase === 'string'
        ) {
          return parsed;
        }
      } catch {
        // Corrupt pending entry: ignore.
      }
      return null;
    },

    setPending(code, pending) {
      if (!isValidRoomCode(code)) return;
      if (!pending) {
        safeRemove(pendingStorageKey(code));
        return;
      }
      const { id, signature, game, phase, draft } = pending;
      safeSet(
        pendingStorageKey(code),
        JSON.stringify({ id, signature, game, phase, draft: draft ?? null })
      );
    },

    clearPending(code) {
      if (isValidRoomCode(code)) {
        safeRemove(pendingStorageKey(code));
      }
    },
  };
}

/**
 * Determines startup entry plan on page load or QR scan.
 * Critical rule: if a token already exists for the target room code, ALWAYS restore via view() first,
 * NEVER silently call joinRoom() to occupy a second seat!
 *
 * @param {{ search: string, store: ReturnType<typeof createSessionStore> }} params
 * @returns {{
 *   mode: 'restore' | 'entry',
 *   code: string,
 *   token: string | null,
 *   fromQuery: boolean,
 *   fallbackActiveCode: string | null,
 *   invalidQueryCode: boolean,
 * }}
 */
export function resolveStartupPlan({ search, store }) {
  const parsed = parseRoomCodeFromSearch(search);
  const activeCode = store.getActiveCode();
  const activeToken = activeCode ? store.getToken(activeCode) : null;

  if (parsed.raw !== null) {
    if (parsed.valid) {
      const existingToken = store.getToken(parsed.normalized);
      if (existingToken) {
        return {
          mode: 'restore',
          code: parsed.normalized,
          token: existingToken,
          fromQuery: true,
          fallbackActiveCode: null,
          invalidQueryCode: false,
        };
      }
      return {
        mode: 'entry',
        code: parsed.normalized,
        token: null,
        fromQuery: true,
        fallbackActiveCode: activeCode && activeToken && activeCode !== parsed.normalized ? activeCode : null,
        invalidQueryCode: false,
      };
    }

    // Malformed ?code=... in URL: prefill digits if any, never auto-join.
    return {
      mode: 'entry',
      code: parsed.normalized,
      token: null,
      fromQuery: true,
      fallbackActiveCode: activeCode && activeToken ? activeCode : null,
      invalidQueryCode: parsed.raw.length > 0,
    };
  }

  // No ?code in URL: refresh restore from active sessionStorage room if token exists.
  if (activeCode && activeToken) {
    return {
      mode: 'restore',
      code: activeCode,
      token: activeToken,
      fromQuery: false,
      fallbackActiveCode: null,
      invalidQueryCode: false,
    };
  }

  return {
    mode: 'entry',
    code: '',
    token: null,
    fromQuery: false,
    fallbackActiveCode: null,
    invalidQueryCode: false,
  };
}

/* -------------------------------------------------------------------------- */
/*  Text Sanitization & Unicode Code Point Counting (T03)                     */
/* -------------------------------------------------------------------------- */

/**
 * Sanitizes player text matching Contract v1:
 * - Merge newlines (CR/LF/LS/PS) into a single space
 * - Strip C0/C1 control characters (preserving emoji ZWJ / variation selectors and plain HTML-like chars)
 * - Trim leading and trailing whitespace
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizePlayerText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\t+/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .trim();
}

/**
 * Counts Unicode code points (NOT UTF-16 code units).
 * @param {string} str
 * @returns {number}
 */
export function countCodePoints(str) {
  if (typeof str !== 'string' || str.length === 0) return 0;
  return [...str].length;
}

/**
 * Validates WRITE (max 40) or FOLLOW (max 30) draft text.
 * @param {unknown} raw
 * @param {number} maxLen
 * @returns {{
 *   sanitized: string,
 *   count: number,
 *   maxLen: number,
 *   remaining: number,
 *   valid: boolean,
 *   error: 'empty' | 'too_long' | null,
 * }}
 */
export function validateTextDraft(raw, maxLen) {
  const sanitized = sanitizePlayerText(raw);
  const count = countCodePoints(sanitized);
  const remaining = maxLen - count;
  if (count === 0) {
    return { sanitized, count, maxLen, remaining, valid: false, error: 'empty' };
  }
  if (count > maxLen) {
    return { sanitized, count, maxLen, remaining, valid: false, error: 'too_long' };
  }
  return { sanitized, count, maxLen, remaining, valid: true, error: null };
}

/**
 * Formats card reply text safely, returning timeout placeholder when empty/null.
 * @param {unknown} text
 * @returns {{ text: string, isTimeout: boolean }}
 */
export function formatCardReply(text) {
  if (typeof text === 'string' && text.trim().length > 0) {
    return { text, isTimeout: false };
  }
  return { text: TIMEOUT_FALLBACK_TEXT, isTimeout: true };
}

/* -------------------------------------------------------------------------- */
/*  Guess & Vote Selection Rules (T04, UX)                                    */
/* -------------------------------------------------------------------------- */

/**
 * Whether a seat is selectable by the current player (valid A-F and never self).
 * @param {unknown} seat
 * @param {unknown} mySeat
 * @returns {boolean}
 */
export function canSelectSeat(seat, mySeat) {
  return typeof seat === 'string' && SEATS.includes(seat) && seat !== mySeat;
}

/**
 * Validates GUESS selection (target != self, reason in neat/fake/joke/gut).
 * @param {unknown} target
 * @param {unknown} reason
 * @param {unknown} mySeat
 * @returns {boolean}
 */
export function isValidGuessSelection(target, reason, mySeat) {
  return canSelectSeat(target, mySeat) && typeof reason === 'string' && REASON_IDS.includes(reason);
}

/**
 * Toggles a seat in VOTE selection (max 2 unique non-self seats, ordered A-F).
 * @param {string[]} currentTargets
 * @param {string} seat
 * @param {string | null} mySeat
 * @returns {{ targets: string[], status: 'added' | 'removed' | 'self_blocked' | 'max_reached' | 'invalid' }}
 */
export function toggleVoteTarget(currentTargets, seat, mySeat, maxVote = 2) {
  const clean = Array.isArray(currentTargets)
    ? currentTargets.filter((s) => canSelectSeat(s, mySeat))
    : [];

  if (typeof seat !== 'string' || !SEATS.includes(seat)) {
    return { targets: clean, status: 'invalid' };
  }
  if (seat === mySeat) {
    return { targets: clean, status: 'self_blocked' };
  }
  if (clean.includes(seat)) {
    return { targets: clean.filter((s) => s !== seat), status: 'removed' };
  }
  if (maxVote === 1) {
    return { targets: [seat], status: 'added' };
  }
  if (clean.length >= maxVote) {
    return { targets: clean, status: 'max_reached' };
  }
  const next = [...clean, seat].sort((a, b) => SEATS.indexOf(a) - SEATS.indexOf(b));
  return { targets: next, status: 'added' };
}

/**
 * Validates VOTE targets (classic: exactly 2; twist: minVote..maxVote distinct non-self seats).
 */
export function isValidVoteSelection(targets, mySeat, { minVote = 2, maxVote = 2 } = {}) {
  if (!Array.isArray(targets)) return false;
  if (targets.length < minVote || targets.length > maxVote) return false;
  const seen = new Set();
  for (const s of targets) {
    if (!canSelectSeat(s, mySeat) || seen.has(s)) return false;
    seen.add(s);
  }
  return true;
}

/**
 * Formats the VOTE primary submit button label (classic 0/2..2/2 or twist flexible 0..N).
 */
export function formatVoteButtonLabel(targets, submitting = false, { twist = false, maxVote = 2, isCouple = false } = {}) {
  if (submitting) return isCouple ? '正在锁定同伴…' : '正在提交终票…';
  const count = Array.isArray(targets) ? targets.length : 0;
  if (isCouple) {
    return count === 1 ? `锁定真同伴（${targets[0]} 号）` : '请选择 1 席认出你的同伴';
  }
  if (twist) {
    if (count === 0) return '提交终票（0 名 AI · 全员真人）';
    return `提交终票（已选 ${count}/${maxVote} 名 AI）`;
  }
  return `提交终票 ${Math.min(maxVote, count)}/${maxVote}`;
}

/* -------------------------------------------------------------------------- */
/*  Idempotent Action Preparation & Reuse (T04, T10)                          */
/* -------------------------------------------------------------------------- */

/**
 * Builds canonical payload signature so identical retries reuse the same actionId,
 * while modified payloads obtain a fresh actionId (preventing 409 ID_REUSED).
 * @param {object} payload
 * @returns {string}
 */
export function computeActionSignature(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const base = {
    game: payload.game,
    phase: payload.phase,
    type: payload.type,
  };
  if (payload.type === 'write' && payload.drawing) {
    base.drawing = payload.drawing;
  } else if (payload.type === 'write' || payload.type === 'follow') {
    base.text = payload.text;
  } else if (payload.type === 'guess') {
    base.target = payload.target;
    base.reason = payload.reason;
  } else if (payload.type === 'vote') {
    base.targets = Array.isArray(payload.targets) ? [...payload.targets] : [];
  }
  return JSON.stringify(base);
}

/**
 * Prepares an action with idempotent ID reuse across retries of the same payload.
 * @param {{ id: string, signature: string, game: number, phase: string } | null} pending
 * @param {object} payloadWithoutId
 * @param {() => string} generateId
 * @returns {{ action: object, pending: { id: string, signature: string, game: number, phase: string } }}
 */
export function prepareIdempotentAction(pending, payloadWithoutId, generateId) {
  const signature = computeActionSignature(payloadWithoutId);
  const canReuse =
    pending &&
    typeof pending.id === 'string' &&
    pending.id.length > 0 &&
    pending.signature === signature &&
    pending.game === payloadWithoutId.game &&
    pending.phase === payloadWithoutId.phase;

  const id = canReuse ? pending.id : generateId();
  return {
    action: { id, ...payloadWithoutId },
    pending: {
      id,
      signature,
      game: payloadWithoutId.game,
      phase: payloadWithoutId.phase,
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Polling View Guard, Draft Protection & Network Backoff (T08, T10)         */
/* -------------------------------------------------------------------------- */

/**
 * Decides whether an incoming view should be applied without regressing state.
 * Always allows same-rev views so `me` updates and fresh `nowMs` are applied,
 * while blocking older games, older revs, or stale pre-submit polls after submission.
 *
 * @param {object | null} currentView
 * @param {object | null} nextView
 * @returns {boolean}
 */
export function shouldApplyView(currentView, nextView) {
  if (!nextView || typeof nextView !== 'object') return false;
  if (!currentView) return true;
  if (nextView.code !== currentView.code) return true;
  if (typeof nextView.game === 'number' && typeof currentView.game === 'number') {
    if (nextView.game > currentView.game) return true;
    if (nextView.game < currentView.game) return false;
  }
  if (typeof nextView.rev === 'number' && typeof currentView.rev === 'number') {
    if (nextView.rev < currentView.rev) return false;
    if (nextView.rev > currentView.rev) return true;
  }
  // Same game & same rev: do not let an older poll revert submitted=true back to false.
  if (currentView.me?.submitted === true && nextView.me?.submitted === false) {
    return false;
  }
  return true;
}

/**
 * Reconciles local unsaved drafts & pending action when a new server view arrives.
 * Preserves local draft & selections during same (game, phase) while unsubmitted;
 * resets cleanly when game/phase changes or once server confirms submission.
 *
 * @param {{
 *   game: number | null,
 *   phase: string | null,
 *   writeDraft: string,
 *   followDraft: string,
 *   guessTarget: string | null,
 *   guessReason: string | null,
 *   voteTargets: string[],
 *   pendingAction: object | null,
 * }} draftState
 * @param {object} nextView
 */
export function reconcileDraftState(draftState, nextView) {
  const prevGame = draftState.game;
  const prevPhase = draftState.phase;
  const nextGame = nextView.game;
  const nextPhase = nextView.phase;
  const phaseOrGameChanged = prevGame !== nextGame || prevPhase !== nextPhase;
  const mySeat = nextView.me?.seat ?? null;

  const maxVote = nextView.rules?.maxVote ?? 2;
  if (phaseOrGameChanged) {
    // Keep pendingAction ONLY if it matches the new (game, phase) — e.g. restored from sessionStorage on refresh!
    const keepPending =
      draftState.pendingAction &&
      draftState.pendingAction.game === nextGame &&
      draftState.pendingAction.phase === nextPhase &&
      !nextView.me?.submitted;

    return {
      game: nextGame,
      phase: nextPhase,
      writeDraft: keepPending && nextPhase === 'WRITE' ? draftState.writeDraft : '',
      drawingDraft: keepPending && nextPhase === 'WRITE' ? (draftState.drawingDraft ?? null) : null,
      followDraft: keepPending && nextPhase === 'FOLLOW' ? draftState.followDraft : '',
      guessTarget:
        keepPending && nextPhase === 'GUESS' && canSelectSeat(draftState.guessTarget, mySeat)
          ? draftState.guessTarget
          : null,
      guessReason:
        keepPending && nextPhase === 'GUESS' && REASON_IDS.includes(draftState.guessReason)
          ? draftState.guessReason
          : null,
      voteTargets:
        keepPending && nextPhase === 'VOTE'
          ? draftState.voteTargets.filter((s) => canSelectSeat(s, mySeat)).slice(0, maxVote)
          : [],
      pendingAction: keepPending ? draftState.pendingAction : null,
      changedContext: true,
    };
  }

  // Same game and same phase: if server confirms submitted, clear pending action & unsaved drafts for this phase.
  if (nextView.me?.submitted === true) {
    return {
      ...draftState,
      pendingAction: null,
      changedContext: false,
    };
  }

  // Same game, same phase, still unsubmitted: strictly preserve all local drafts & selections!
  // Only sanitize against impossible self-selection if seat just became known.
  const safeGuessTarget = canSelectSeat(draftState.guessTarget, mySeat)
    ? draftState.guessTarget
    : null;
  const safeVoteTargets = Array.isArray(draftState.voteTargets)
    ? draftState.voteTargets.filter((s) => canSelectSeat(s, mySeat)).slice(0, maxVote)
    : [];

  return {
    ...draftState,
    guessTarget: safeGuessTarget,
    voteTargets: safeVoteTargets,
    changedContext: false,
  };
}

/**
 * Returns polling backoff delay in milliseconds:
 * 0 failures -> 1000ms (normal poll)
 * 1 failure  -> 1000ms
 * 2 failures -> 2000ms
 * 3+ failures -> 4000ms (capped)
 * @param {number} consecutiveFailures
 * @returns {number}
 */
export function nextBackoffDelayMs(consecutiveFailures) {
  if (!Number.isFinite(consecutiveFailures) || consecutiveFailures <= 0) {
    return POLL_INTERVAL_MS;
  }
  const idx = Math.min(consecutiveFailures - 1, BACKOFF_STEPS_MS.length - 1);
  return BACKOFF_STEPS_MS[idx];
}

/* -------------------------------------------------------------------------- */
/*  Countdown Interpolation & HUD Copy                                        */
/* -------------------------------------------------------------------------- */

/**
 * Computes interpolated remaining time from server (deadlineMs - nowMs) and client performance.now().
 * @param {{
 *   phase: string,
 *   pace: string,
 *   nowMs: number,
 *   deadlineMs: number | null,
 * }} view
 * @param {number} syncPerfMs
 * @param {number} currentPerfMs
 * @returns {{ remainingMs: number | null, remainingSec: number | null, progress: number | null }}
 */
export function computeCountdown(view, syncPerfMs, currentPerfMs) {
  if (!view || view.deadlineMs === null || typeof view.deadlineMs !== 'number') {
    return { remainingMs: null, remainingSec: null, progress: null };
  }
  const initialRemaining = Math.max(0, view.deadlineMs - view.nowMs);
  const elapsed = Math.max(0, currentPerfMs - syncPerfMs);
  const remainingMs = Math.max(0, initialRemaining - elapsed);
  const remainingSec = Math.ceil(remainingMs / 1000);

  const paceMap = PHASE_DURATIONS_MS[view.pace] || PHASE_DURATIONS_MS.stage;
  const nominalTotal =
    typeof view.rules?.durationsMs?.[view.phase] === 'number'
      ? view.rules.durationsMs[view.phase]
      : view.phase === 'WRITE' && typeof view.rules?.writeDurationMs === 'number'
        ? view.rules.writeDurationMs
        : (paceMap[view.phase] || 20_000);
  const totalMs = Math.max(nominalTotal, initialRemaining, 1);
  const progress = Math.max(0, Math.min(1, remainingMs / totalMs));

  return { remainingMs, remainingSec, progress };
}

/**
 * Determines whether the urgent last-5-seconds warning should appear.
 * @param {object | null} view
 * @param {number | null} remainingSec
 * @returns {boolean}
 */
export function isUrgentCountdown(view, remainingSec) {
  if (!view || view.phase === 'LOBBY' || view.phase === 'REVEAL') return false;
  if (view.me?.submitted) return false;
  if (typeof remainingSec !== 'number') return false;
  return remainingSec > 0 && remainingSec <= URGENT_THRESHOLD_SEC;
}

/**
 * Formats top sticky HUD primary headline.
 * @param {object} view
 * @param {number | null} remainingSec
 * @returns {string}
 */
export function formatHudHeadline(view, remainingSec) {
  if (!view) return '人类验证码';
  if (view.phase === 'LOBBY') {
    if (view.rules?.twist || typeof view.joined !== 'number') {
      return view.lobbyReady ? '准备就绪 · 等待主持人开局' : '已入座 · 等待开局';
    }
    const joined = view.joined;
    const maxP = typeof view.rules?.maxPlayers === 'number' ? view.rules.maxPlayers : MAX_PLAYERS;
    return `等待开局 · ${joined}/${maxP} 已入座`;
  }
  const seat = view.me?.seat || '?';
  if (view.phase === 'REVEAL') {
    return `你是 ${seat} · 本局揭晓`;
  }
  const sec = typeof remainingSec === 'number' ? remainingSec : 0;
  return `你是 ${seat} · 剩余 ${sec} 秒`;
}

/**
 * Formats room mode badge text shown prior to / during game.
 * @param {string} mode
 * @returns {string}
 */
export function formatModeBadge(mode) {
  return mode === 'live' ? '在线模型 · 超时会使用预设' : '预设对手演示';
}

/**
 * Formats actual opponent source label shown on REVEAL.
 * @param {string} source
 * @returns {string}
 */
export function formatResultSource(source) {
  if (source === 'live') return '在线模型';
  if (source === 'mixed') return '在线模型 + 预设回答';
  return '预设对手演示';
}

/**
 * Formats pace label for LOBBY info chip.
 * @param {string} pace
 * @returns {string}
 */
export function formatPaceLabel(pace) {
  if (pace === 'fast') return '极速局 · 50 秒';
  return pace === 'normal' ? '标准局 · 105 秒' : '路演局 · 70 秒';
}

/* -------------------------------------------------------------------------- */
/*  REVEAL Personal Recap & Team Summary Formatting                           */
/* -------------------------------------------------------------------------- */

/**
 * Formats anonymous initial-guess reason counts for a seat into display chips.
 * @param {Record<string, number> | null | undefined} reasons
 * @returns {Array<{ id: string, label: string, count: number }>}
 */
export function formatSeatReasons(reasons, isCouple = false) {
  if (!reasons || typeof reasons !== 'object') return [];
  const list = isCouple ? COUPLE_REASONS : REASONS;
  const items = [];
  for (const r of list) {
    const count = Number(reasons[r.id] || 0);
    if (count > 0) {
      items.push({ id: r.id, label: r.label, count });
    }
  }
  return items;
}

/**
 * Builds structured, safe display model for the REVEAL phase.
 * Strictly obeys 01-game.md & 02-contract.md edge cases (0 validVotes, 0 paired, allCaught, ties).
 *
 * @param {object} view
 */
export function buildRevealModel(view) {
  const result = view?.result;
  const me = view?.me || {};
  const cards = Array.isArray(view?.cards) ? view.cards : [];
  if (!result || !Array.isArray(result.seats)) return null;

  const seatMap = new Map(
    (Array.isArray(result.seats) ? result.seats : []).map((s) => [s.seat, s])
  );
  const cardMap = new Map(cards.map((c) => [c.seat, c]));

  const mySeat = me.seat || null;
  const mySeatResult = mySeat ? seatMap.get(mySeat) : null;
  const myVotesReceived = mySeatResult ? Number(mySeatResult.votes || 0) : 0;

  const isCouple = result.scoringMode === 'couple';
  const isExactSet = result.scoringMode === 'exact_set';
  const botCount = Number(result.botCount ?? 2);
  const expectedVoteCount = isCouple ? 1 : Math.max(1, botCount);
  const hasValidVote = Array.isArray(me.targets) && (isExactSet ? true : me.targets.length === expectedVoteCount);
  const myHits = hasValidVote && typeof me.hits === 'number' ? me.hits : null;
  const myExactMatch = hasValidVote && typeof me.exactMatch === 'boolean' ? me.exactMatch : null;

  let myScoreText;
  let myHitTone;
  if (!hasValidVote) {
    myScoreText = '未投票';
    myHitTone = 'abstain';
  } else if (isCouple) {
    myScoreText = myExactMatch ? '认出真同伴 ✓' : '认成 AI 了 🤖';
    myHitTone = myExactMatch ? 'perfect' : 'miss';
  } else if (isExactSet) {
    myScoreText = myExactMatch ? '集合全中 ✓' : `命中 ${myHits}/${botCount}`;
    myHitTone = myExactMatch ? 'perfect' : (myHits > 0 ? 'partial' : 'miss');
  } else {
    myScoreText = myHits === null ? '未投票' : `命中 ${myHits}/${expectedVoteCount}`;
    myHitTone = myHits === null ? 'abstain' : myHits === expectedVoteCount ? 'perfect' : myHits > 0 ? 'partial' : 'miss';
  }

  const hasGuess = Boolean(me.guess && typeof me.guess.target === 'string');
  const guessReasonLabel = hasGuess ? getReasonLabel(me.guess.reason, isCouple) : null;
  const guessRole = hasGuess ? seatMap.get(me.guess.target)?.role || null : null;

  const changedMind = hasGuess && hasValidVote ? !me.targets.includes(me.guess.target) : null;
  const voteDetails = hasValidVote
    ? me.targets.map((seat) => {
        const role = seatMap.get(seat)?.role || 'human';
        const isHit = isCouple ? (role === 'human' && seat !== mySeat) : role === 'bot';
        return {
          seat,
          role,
          isHit,
          chipText: isCouple
            ? `${seat} · ${isHit ? '真同伴 ✓' : 'AI 冒充者'}`
            : `${seat} · ${isHit ? 'AI ✓' : '真人'}`,
        };
      })
    : [];

  const validVotes = Number(result.validVotes || 0);
  const totalHits = Number(result.hits || 0);
  const teamRateTitle = isCouple ? '双人默契度' : isExactSet ? '集合全中率' : '队伍抓获率';
  const teamRateText =
    validVotes === 0 || result.rate === null || result.rate === undefined
      ? '本轮无人投票'
      : `${result.rate}%`;
  const teamRateSub =
    validVotes === 0
      ? '无人提交终票'
      : isCouple
        ? (result.couple?.outcome === 'mutual'
            ? '双方精准认出彼此 ✓'
            : result.couple?.outcome === 'one_sided'
              ? '1 人认出同伴，1 人被 AI 骗走'
              : '双双把 AI 认成了对方')
        : isExactSet
          ? `${result.exactMatches ?? 0}/${validVotes} 人完全识破 AI 集合`
          : `合计命中 ${totalHits}/${validVotes * expectedVoteCount}（${validVotes} 票）`;

  const paired = Number(result.paired || 0);
  const changed = Number(result.changed || 0);
  const teamChangedText = paired === 0 ? '暂无' : `${changed}/${paired} 人`;
  const teamChangedSub =
    paired === 0
      ? '无同时完成初猜与终票的玩家'
      : isCouple
        ? `追问后有 ${changed}/${paired} 人改选了心仪席位`
        : `追问后有 ${changed}/${paired} 人放过了初嫌`;

  const framedList = validVotes > 0 && Array.isArray(result.framed) ? result.framed : [];
  const hiddenList = validVotes > 0 && Array.isArray(result.hidden) ? result.hidden : [];
  const allCaught = validVotes > 0 && Boolean(result.allCaught);
  const totalHumans = typeof result.humanCount === 'number'
    ? result.humanCount
    : (Array.isArray(result.seats) ? result.seats.filter((s) => s.role === 'human').length : validVotes);
  const allHumansVoted = totalHumans > 0 && validVotes >= totalHumans;

  const framedTitle = isCouple ? '互认连线' : '最冤真人';
  const framedText = isCouple
    ? ((result.couple?.pairs || []).map((p) => `${p.seat}→${p.picked || '弃'}${p.foundPartner ? '✓' : '🤖'}`).join(' / ') || '暂无')
    : (validVotes === 0 ? '暂无' : framedList.length > 0 ? framedList.join('、') : '无人被冤枉');

  const hiddenHeading = isCouple
    ? '最像真人的 AI'
    : result.twistType === 'all_human'
      ? '反转结局'
      : allCaught
        ? (allHumansVoted ? '全员看穿' : '投票者全中')
        : '最会藏';
  const hiddenText = isCouple
    ? (hiddenList.length > 0 ? hiddenList.join('、') : '全部识破')
    : result.twistType === 'all_human'
      ? (validVotes === 0 ? '本轮无人投票' : result.exactMatches > 0 ? '有人识破全真' : (allHumansVoted ? '全员互疑' : '投票者互疑'))
      : validVotes === 0
        ? '暂无'
        : allCaught
          ? '全部 AI 已被识破'
          : hiddenList.length > 0
            ? hiddenList.join('、')
            : '暂无';

  const sourceLabel = result.twistType === 'all_human'
    ? '0 名 AI（全员真人）'
    : formatResultSource(result.source);
  const isPresetSource = result.source === 'preset';

  let twistBanner = null;
  if (isCouple && result.couple) {
    const oc = result.couple.outcome;
    if (oc === 'mutual') {
      twistBanner = {
        title: '✨ 双向认出 · 100% 默契通关！',
        desc: `你们在 ${botCount} 名 AI 冒充者中一眼锁死了彼此！AI 根本骗不了你们！`,
        tone: 'duo',
      };
    } else if (oc === 'one_sided') {
      const okP = result.couple.pairs?.find((p) => p.foundPartner);
      const fooledP = result.couple.pairs?.find((p) => !p.foundPartner);
      twistBanner = {
        title: '⚡ 单向认出 · 有人把 AI 当熟人了！',
        desc: `${okP?.seat || '?'} 号一眼认出了真同伴，但 ${fooledP?.seat || '?'} 号居然把 AI 席位 ${fooledP?.picked || '?'} 认成了你！`,
        tone: 'duo-warn',
      };
    } else if (oc === 'both_fooled') {
      twistBanner = {
        title: '🤖 AI 冒充大获全胜！',
        desc: '两位人类双双把 AI 冒充者认成了彼此！赶紧互相看看口供复盘！',
        tone: 'duo-warn',
      };
    }
  } else if (result.twistType === 'all_human') {
    twistBanner = { title: '⚡ 反转真相：本局全员真人！', desc: `整个房间 0 名 AI（${result.humanCount ?? ''} 位全是真人），大家都在真人之间找嫌疑人！`, tone: 'human' };
  } else if (result.twistType === 'solo_human') {
    twistBanner = { title: '⚡ 反转真相：整个房间只有你一个真人！', desc: `除你之外的 ${botCount} 个席位全部由服务器扮演！`, tone: 'ai' };
  } else if (result.twistType === 'custom_twist') {
    twistBanner = { title: '⚡ 反转真相：隐藏配比揭晓！', desc: `本局真实阵容为 ${result.humanCount} 位真人 + ${botCount} 名 AI！`, tone: 'ai' };
  }

  const sparkCard = isCouple ? (result.couple?.sparkCard || '') : '';

  let telepathyBanner = null;
  const tele = result.telepathy;
  if (tele && (tele.syncCount > 0 || tele.clashCount > 0 || view?.rules?.isTelepathy)) {
    const parts = [];
    if (tele.syncCount > 0) {
      const p = tele.humanSyncPairs[0];
      parts.push(`真人同频：${p.seats[0]} 号 & ${p.seats[1]} 号都想到了「${p.texts[0]}」！`);
    }
    if (tele.clashCount > 0) {
      const c = tele.humanBotClashes[0];
      parts.push(`人机撞车：${c.humanSeat} 号居然跟 AI（${c.botSeat} 号）一起写了「${c.humanText}」！`);
    }
    if (tele.clashCount > 0 && tele.syncCount > 0) {
      telepathyBanner = {
        title: '🧠 心灵感应大爆发：同频 + 撞车 AI！',
        desc: parts.join(' '),
        tone: 'duo',
      };
    } else if (tele.clashCount > 0) {
      telepathyBanner = {
        title: '😱 脑电波撞车 AI！',
        desc: parts[0],
        tone: 'duo-warn',
      };
    } else if (tele.syncCount > 0) {
      telepathyBanner = {
        title: '🧠 心灵感应同频成功！',
        desc: parts[0],
        tone: 'duo',
      };
    } else {
      telepathyBanner = {
        title: '🧠 心灵感应局 · 脑洞各奔东西！',
        desc: '本局每位玩家的直觉词都完美错开，没有撞车也没有同频！',
        tone: 'ai',
      };
    }
  }

  const activeSeatOrder = Array.isArray(result.seats) && result.seats.length > 0
    ? result.seats.map((s) => s.seat)
    : SEATS.slice(0, 6);

  const undercoverList = Array.isArray(result.undercovers) && result.undercovers.length > 0
    ? result.undercovers
    : (result.undercover ? [result.undercover] : []);
  const undercoverMap = new Map(undercoverList.map((u) => [u.seat, u]));

  const revealCards = activeSeatOrder.map((seat) => {
    const s = seatMap.get(seat) || { seat, role: 'human', votes: 0, reasons: {} };
    const c = cardMap.get(seat) || { seat, text: null, detail: null, drawing: null };
    const role = s.role === 'bot' ? 'bot' : 'human';
    const isMe = seat === mySeat;
    const votedByMe = hasValidVote && me.targets.includes(seat);
    const guessedByMe = hasGuess && me.guess.target === seat;
    const uEntry = undercoverMap.get(seat) || null;
    const badges = [];
    if (isCouple) {
      if (role === 'human' && !isMe) {
        badges.push({ type: 'caught', label: '👥 真正的同伴' });
      }
      if (role === 'bot' && hiddenList.includes(seat)) {
        badges.push({ type: 'hidden', label: '最像真人的 AI' });
      }
    } else {
      if (uEntry) {
        badges.push({
          type: 'undercover',
          label: uEntry.success ? '🕵️ 秘密卧底 · 成功!' : '🕵️ 秘密卧底 · 未达标',
        });
      } else if (framedList.includes(seat)) {
        badges.push({ type: 'framed', label: '最冤真人' });
      }
      if (role === 'bot' && allCaught) {
        badges.push({ type: 'caught', label: allHumansVoted ? '全员看穿' : '投票者全中' });
      } else if (role === 'bot' && hiddenList.includes(seat)) {
        badges.push({ type: 'hidden', label: '最会藏' });
      }
    }

    return {
      seat,
      role,
      roleLabel: isCouple
        ? (role === 'bot' ? 'AI 冒充者' : (isMe ? '我（真人）' : '真同伴'))
        : (role === 'bot' ? (isPresetSource ? 'AI · 预设对手' : 'AI 对手') : '真人'),
      votes: Number(s.votes || 0),
      reasons: formatSeatReasons(s.reasons, isCouple),
      textReply: formatCardReply(c.text),
      detailReply: formatCardReply(c.detail),
      drawing: c.drawing || null,
      challengeBroken: Boolean(c.challengeBroken),
      duelScore: typeof result.aiCommentary?.scores?.[seat] === 'number' ? result.aiCommentary.scores[seat] : null,
      isMe,
      votedByMe,
      guessedByMe,
      isUndercover: Boolean(uEntry),
      badges,
    };
  });

  const myUndercoverResult = mySeat && undercoverMap.has(mySeat)
    ? { ...undercoverMap.get(mySeat) }
    : null;

  const botSeats = revealCards.filter((c) => c.role === 'bot').map((c) => c.seat);
  let verdictHero;
  if (myUndercoverResult) {
    verdictHero = myUndercoverResult.success
      ? {
          tone: 'undercover',
          title: '🕵️ 卧底伪装成功！',
          sub: `你成功骗到 ${myUndercoverResult.votes} 票（达标 ≥${myUndercoverResult.targetVotes} 票），全场都被你带偏了！`,
        }
      : {
          tone: 'partial',
          title: '🕵️ 卧底任务未达标',
          sub: `本局获 ${myUndercoverResult.votes}/${myUndercoverResult.targetVotes} 票，下一局演得再像机器一点！`,
        };
  } else if (isCouple) {
    verdictHero = !hasValidVote
      ? { tone: 'abstain', title: '⏱️ 本轮未锁定同伴', sub: '看看下面哪一席才是你真正的同伴！' }
      : myExactMatch
        ? { tone: 'perfect', title: '✨ 眼神锁定 · 认出真同伴！', sub: `在 ${botCount} 名 AI 冒充者中精准锁住了对方！` }
        : { tone: 'miss', title: '🤖 糟了，把 AI 认成同伴了！', sub: '快下滑对比两轮口供，看看 AI 演得有多像！' };
  } else if (!hasValidVote) {
    verdictHero = {
      tone: 'abstain',
      title: '⏱️ 本轮未提交终票',
      sub: botSeats.length > 0 ? `本局隐藏 AI 为 ${botSeats.join('、')} 号，快来复盘口供！` : '本局竟然全员都是真人！',
    };
  } else if (myHitTone === 'perfect') {
    verdictHero = {
      tone: 'perfect',
      title: '🏆 火眼金睛 · 满分识破！',
      sub: botSeats.length > 0 ? `你精准锁定全部 AI（${botSeats.join('、')} 号），零误伤！` : '你一眼看穿本局全员真人，全场清醒担当！',
    };
  } else if (myHitTone === 'partial') {
    verdictHero = {
      tone: 'partial',
      title: `🎯 ${myScoreText} · 差一点全中`,
      sub: botSeats.length > 0 ? `本局全部 AI 席位：${botSeats.join('、')} 号，快看看是谁藏住了！` : '下滑查看全场身份翻牌！',
    };
  } else {
    verdictHero = {
      tone: 'miss',
      title: '😅 被 AI 完美骗过去了！',
      sub: botSeats.length > 0 ? `真正的 AI 其实是 ${botSeats.join('、')} 号，下滑看看破绽藏在哪！` : '其实本局全员都是真人，大家都在互相怀疑！',
    };
  }

  return {
    isCouple,
    botSeats,
    verdictHero,
    twistBanner,
    telepathyBanner,
    roleplayMask: result.roleplayMask || view?.rules?.roleplayMask || null,
    aiCommentary: result.aiCommentary || null,
    aiCommentaryPending: Boolean(result.aiCommentaryPending),
    sparkCard,
    undercover: result.undercover || null,
    me: {
      seat: mySeat || '?',
      scoreText: myScoreText,
      hitTone: myHitTone,
      votesReceived: myVotesReceived,
      votesReceivedText: isCouple
        ? (myVotesReceived > 0 ? '✨ 对面也一眼认出了你！' : '🙈 对面刚才没认出你…')
        : `被 ${myVotesReceived} 人投为 AI`,
      isFramed: mySeat ? framedList.includes(mySeat) : false,
      myUndercoverResult,
      career: me.career || null,
      hasGuess,
      guessTarget: hasGuess ? me.guess.target : null,
      guessReasonLabel,
      guessRole,
      hasValidVote,
      voteDetails,
      changedMind,
      changedMindBadge:
        changedMind === true ? '追问后改主意' : changedMind === false ? '坚持初猜' : null,
    },
    team: {
      validVotes,
      rateTitle: teamRateTitle,
      rateText: teamRateText,
      rateSub: teamRateSub,
      changedText: teamChangedText,
      changedSub: teamChangedSub,
      framedTitle,
      framedText,
      hiddenHeading,
      hiddenText,
      allCaught,
      sourceLabel,
    },
    cards: revealCards,
    rematchNotice: '主持人点击「再来一局」后将自动保留你的座位并重新洗牌',
  };
}

/* -------------------------------------------------------------------------- */
/*  User-Friendly API Error Mapping                                           */
/* -------------------------------------------------------------------------- */

/**
 * Translates contract error codes into clear Chinese player messages.
 * @param {unknown} err
 * @returns {{ code: string, status: number, message: string, isAuthLoss: boolean, isNetwork: boolean, isStale: boolean }}
 */
export function classifyApiError(err) {
  const code = typeof err?.code === 'string' ? err.code : 'UNKNOWN';
  const status = typeof err?.status === 'number' ? err.status : 0;
  const rawMsg = typeof err?.message === 'string' ? err.message.trim() : '';

  const isAuthLoss =
    status === 401 ||
    code === 'UNAUTHORIZED' ||
    status === 404 ||
    code === 'ROOM_NOT_FOUND';
  const isNetwork = status === 0 || code === 'NETWORK_ERROR' || status >= 500;
  const isStale = code === 'STALE';

  let message;
  switch (code) {
    case 'UNAUTHORIZED':
      message = '原会话已失效，请重新入座';
      break;
    case 'ROOM_NOT_FOUND':
      message = '房间不存在或已过期，请核对 6 位房间码';
      break;
    case 'FULL':
      message = '房间人数已满，请等待下一场或换房';
      break;
    case 'NOT_READY':
      message = '该房间已开局或暂不可加入';
      break;
    case 'STALE':
      message = '阶段已切换，已自动同步最新画面';
      break;
    case 'ALREADY_SUBMITTED':
      message = '你已锁定本阶段操作，无需重复提交';
      break;
    case 'ID_REUSED':
      message = '提交编号发生冲突，已同步最新状态，请重试';
      break;
    case 'TOO_LARGE':
      message = '提交内容超出大小限制，请精简后再试';
      break;
    case 'RATE_LIMIT':
      message = '操作过于频繁，请稍候 1–2 秒后再试';
      break;
    case 'NETWORK_ERROR':
      message = '网络连接异常，请稍候或点击重试';
      break;
    case 'INVALID':
      message = rawMsg || '输入内容不符合规则，请检查后重试';
      break;
    default:
      if (status === 401) {
        message = '原会话已失效，请重新入座';
      } else if (status === 404) {
        message = '房间不存在或已过期，请核对 6 位房间码';
      } else {
        message = rawMsg || '请求失败，请稍后重试';
      }
  }

  return { code, status, message, isAuthLoss, isNetwork, isStale };
}
