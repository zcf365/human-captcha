/**
 * Human CAPTCHA · Mobile Player Frontend Controller
 * Strict plain-text rendering via textContent and DOM nodes only.
 * Connects to /shared/api.js and ./logic.js.
 */

import { joinRoom, view as fetchRoomView, act as sendRoomAction, sendReaction, requestWriteAssist, actionId, buildHomeUrl } from '../shared/api.js';
import { createSketchPad, renderDrawing } from '../shared/sketch.js';
import {
  MAX_PLAYERS,
  MAX_WRITE_LEN,
  MAX_FOLLOW_LEN,
  REASONS,
  REASON_MAP,
  REACTION_PRESETS,
  checkChallengeCompliance,
  getReasonsForMode,
  getReasonLabel,
  PHASE_META,
  normalizeRoomCodeInput,
  isValidRoomCode,
  createSessionStore,
  resolveStartupPlan,
  validateTextDraft,
  formatCardReply,
  canSelectSeat,
  isValidGuessSelection,
  toggleVoteTarget,
  isValidVoteSelection,
  formatVoteButtonLabel,
  prepareIdempotentAction,
  shouldApplyView,
  reconcileDraftState,
  nextBackoffDelayMs,
  computeCountdown,
  isUrgentCountdown,
  formatHudHeadline,
  formatModeBadge,
  formatResultSource,
  formatPaceLabel,
  buildRevealModel,
  classifyApiError,
} from './logic.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  grid: [
    'M3 3h7v7H3z',
    'M14 3h7v7h-7z',
    'M3 14h7v7H3z',
    'M14 14h7v7h-7z',
  ],
  check: ['M5 13l4 4L19 7'],
  eyeOff: [
    'M3 3l18 18',
    'M10.58 10.58A3 3 0 0 0 13.42 13.42',
    'M9.88 5.09A9.77 9.77 0 0 1 12 4.85c5 0 9.27 3.11 11 7.15a12.7 12.7 0 0 1-2.16 3.19',
    'M6.61 6.61A12.9 12.9 0 0 0 1 12c1.73 4.04 6 7.15 11 7.15 1.61 0 3.14-.33 4.53-.92',
  ],
  lock: [
    'M7 11V7a5 5 0 0 1 10 0v4',
    'M5 11h14v10H5z',
  ],
  alert: [
    'M12 9v4',
    'M12 17h.01',
    'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
  ],
  spark: [
    'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z',
  ],
};

function createSvgIcon(name, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', extraClass ? `inline-icon ${extraClass}` : 'inline-icon');

  const paths = ICON_PATHS[name] || [];
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

/**
 * Safe DOM element builder — assigns text strictly via textContent / createTextNode.
 */
function el(tag, options = {}, ...children) {
  const node = document.createElement(tag);
  if (options && typeof options === 'object') {
    for (const [key, val] of Object.entries(options)) {
      if (val === undefined || val === null || val === false) continue;
      if (key === 'className') {
        node.className = String(val);
      } else if (key === 'text') {
        node.textContent = String(val);
      } else if (key === 'attrs' && typeof val === 'object') {
        for (const [ak, av] of Object.entries(val)) {
          if (av !== undefined && av !== null && av !== false) {
            node.setAttribute(ak, String(av));
          }
        }
      } else if (key === 'on' && typeof val === 'object') {
        for (const [ev, handler] of Object.entries(val)) {
          if (typeof handler === 'function') {
            node.addEventListener(ev, handler);
          }
        }
      } else if (key in node) {
        node[key] = val;
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }

  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (Array.isArray(child)) {
      for (const nested of child) {
        if (nested) node.appendChild(nested);
      }
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

/* -------------------------------------------------------------------------- */
/*  DOM References                                                            */
/* -------------------------------------------------------------------------- */

const dom = {
  app: document.getElementById('app'),
  hud: document.getElementById('hud'),
  hudHeadline: document.getElementById('hud-headline'),
  hudCode: document.getElementById('hud-code'),
  hudPhase: document.getElementById('hud-phase'),
  hudMode: document.getElementById('hud-mode'),
  hudProgressTrack: document.getElementById('hud-progress-track'),
  hudProgressBar: document.getElementById('hud-progress-bar'),
  netBanner: document.getElementById('net-banner'),
  netBannerText: document.getElementById('net-banner-text'),
  urgentBanner: document.getElementById('urgent-banner'),
  urgentBannerText: document.getElementById('urgent-banner-text'),
  toast: document.getElementById('toast'),
  toastText: document.getElementById('toast-text'),
  stage: document.getElementById('stage'),
  dock: document.getElementById('action-dock'),
  dockInner: document.getElementById('action-dock-inner'),
};

const store = createSessionStore(
  typeof window !== 'undefined' ? window.sessionStorage : null
);

/* -------------------------------------------------------------------------- */
/*  Application State                                                         */
/* -------------------------------------------------------------------------- */

const state = {
  screen: 'entry', // 'entry' | 'restoring' | 'restore_failed' | 'room'
  code: '',
  token: null,
  view: null,
  syncPerfMs: 0,

  // Entry UI state
  entryCode: '',
  entryFromQuery: false,
  entryNotice: null, // { tone: 'danger' | 'info', text: string } | null
  fallbackActiveCode: null,
  joining: false,
  restoreCode: '',
  restoreToken: null,

  // Draft & interactive selection state (protected across polls!)
  draft: {
    game: null,
    phase: null,
    writeDraft: '',
    drawingDraft: null,
    followDraft: '',
    guessTarget: null,
    guessReason: null,
    voteTargets: [],
    pendingAction: null,
  },
  activeSketchPad: null,
  sketchCleanups: [],
  isComposing: false,
  submitting: false,
  submitError: null,
  confirmingLeave: false,
  lastReactAtMs: 0,
  assistLoading: false,
  assistSuggestions: [],
  assistSource: '',

  // Polling & timing
  pollTimer: null,
  pollInFlight: false,
  pollGeneration: 0,
  needsImmediatePoll: false,
  consecutiveNetErrors: 0,
  viewEpoch: 0,
  countdownTimer: null,
  deadlineTriggeredKey: '',
  toastTimer: null,

  // Structural render key to avoid destroying inputs/scroll during polling
  lastRenderKey: '',

  // Live DOM handles for incremental updates without re-rendering inputs/cards
  refs: {
    textarea: null,
    counter: null,
    tip: null,
    dockSubmitBtn: null,
    dockStatus: null,
    dockStatusMain: null,
    cardMap: new Map(),
    reasonBtnMap: new Map(),
    reasonSection: null,
    entryInput: null,
    entrySubmitBtn: null,
  },
};

/* -------------------------------------------------------------------------- */
/*  Helpers: URL, Toast, Network Strip                                        */
/* -------------------------------------------------------------------------- */

function syncUrlRoomCode(code) {
  try {
    const url = new URL(window.location.href);
    if (isValidRoomCode(code)) {
      url.searchParams.set('code', code);
    } else {
      url.searchParams.delete('code');
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  } catch {
    // Ignore history API restrictions.
  }
}

function showToast(message, tone = 'default', durationMs = 2600) {
  if (!message) return;
  if (state.toastTimer) {
    window.clearTimeout(state.toastTimer);
    state.toastTimer = null;
  }
  dom.toastText.textContent = message;
  dom.toast.className = 'toast';
  if (tone === 'error') dom.toast.classList.add('is-error');
  if (tone === 'success') dom.toast.classList.add('is-success');
  dom.toast.hidden = false;

  state.toastTimer = window.setTimeout(() => {
    dom.toast.hidden = true;
    state.toastTimer = null;
  }, durationMs);
}

function updateNetworkBanner() {
  if (state.screen === 'room' && state.consecutiveNetErrors > 0) {
    const nextSec = Math.round(nextBackoffDelayMs(state.consecutiveNetErrors) / 1000);
    dom.netBannerText.textContent = `网络连接异常，将在 ${nextSec} 秒后自动重连…`;
    dom.netBanner.hidden = false;
  } else {
    dom.netBanner.hidden = true;
  }
}

function setDockMode(mode) {
  // mode: 'none' | 'normal' | 'tall'
  dom.app.classList.toggle('has-dock', mode === 'normal' || mode === 'tall');
  dom.app.classList.toggle('has-dock-tall', mode === 'tall');
  dom.dock.hidden = mode === 'none';
}

/* -------------------------------------------------------------------------- */
/*  Session Lifecycle: Restore, Join, Expire, Leave                           */
/* -------------------------------------------------------------------------- */

function stopPolling() {
  state.pollGeneration += 1;
  state.pollInFlight = false;
  state.needsImmediatePoll = false;
  if (state.pollTimer) {
    window.clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  if (state.countdownTimer) {
    window.clearInterval(state.countdownTimer);
    state.countdownTimer = null;
  }
  state.consecutiveNetErrors = 0;
  updateNetworkBanner();
}

function resetLocalDrafts() {
  state.draft = {
    game: null,
    phase: null,
    writeDraft: '',
    followDraft: '',
    guessTarget: null,
    guessReason: null,
    voteTargets: [],
    pendingAction: null,
  };
  state.isComposing = false;
  state.submitting = false;
  state.submitError = null;
  state.confirmingLeave = false;
  state.deadlineTriggeredKey = '';
}

function enterEntryScreen({ code = '', notice = null, fromQuery = false } = {}) {
  stopPolling();
  state.screen = 'entry';
  state.code = '';
  state.token = null;
  state.view = null;
  state.joining = false;
  state.entryCode = normalizeRoomCodeInput(code);
  state.entryFromQuery = fromQuery;
  state.entryNotice = notice;
  const activeCode = store.getActiveCode();
  const activeToken = activeCode ? store.getToken(activeCode) : null;
  state.fallbackActiveCode =
    activeCode && activeToken && activeCode !== state.entryCode ? activeCode : null;

  resetLocalDrafts();
  dom.hud.hidden = true;
  dom.urgentBanner.hidden = true;
  setDockMode('none');
  state.lastRenderKey = '';
  renderCurrentScreen();
}

function handleSessionExpired(expiredCode, message = '原会话已失效，请重新入座') {
  if (isValidRoomCode(expiredCode)) {
    store.clearToken(expiredCode);
  }
  enterEntryScreen({
    code: expiredCode || '',
    notice: { tone: 'danger', text: message },
    fromQuery: false,
  });
}

function hydratePendingFromStorage(code, viewData) {
  const saved = store.getPending(code);
  if (!saved || !viewData) return;
  if (saved.game !== viewData.game || saved.phase !== viewData.phase) {
    store.clearPending(code);
    return;
  }
  if (viewData.me?.submitted) {
    store.clearPending(code);
    return;
  }

  state.draft.pendingAction = {
    id: saved.id,
    signature: saved.signature,
    game: saved.game,
    phase: saved.phase,
  };
  const d = saved.draft;
  if (d && typeof d === 'object') {
    if (viewData.phase === 'WRITE' && typeof d.text === 'string') {
      state.draft.writeDraft = d.text;
    } else if (viewData.phase === 'FOLLOW' && typeof d.text === 'string') {
      state.draft.followDraft = d.text;
    } else if (viewData.phase === 'GUESS') {
      if (canSelectSeat(d.target, viewData.me?.seat)) state.draft.guessTarget = d.target;
      if (typeof d.reason === 'string' && REASON_MAP[d.reason]) state.draft.guessReason = d.reason;
    } else if (viewData.phase === 'VOTE' && Array.isArray(d.targets)) {
      state.draft.voteTargets = d.targets
        .filter((s) => canSelectSeat(s, viewData.me?.seat))
        .slice(0, 2);
    }
  }
}

function enterRoomWithView(code, token, initialView) {
  stopPolling();
  state.screen = 'room';
  state.code = code;
  state.token = token;
  state.view = null;
  state.lastRenderKey = '';
  state.viewEpoch += 1;
  resetLocalDrafts();

  store.setToken(code, token);
  syncUrlRoomCode(code);
  hydratePendingFromStorage(code, initialView);

  applyServerView(initialView);
  startPollingLoop();
  startCountdownTicker();
}

async function attemptRestoreSession(code, token) {
  stopPolling();
  state.screen = 'restoring';
  state.restoreCode = code;
  state.restoreToken = token;
  dom.hud.hidden = true;
  dom.urgentBanner.hidden = true;
  setDockMode('none');
  state.lastRenderKey = '';
  renderCurrentScreen();

  try {
    const viewData = await fetchRoomView(code, token);
    if (!viewData || typeof viewData !== 'object' || !('me' in viewData)) {
      handleSessionExpired(code, '原会话已失效，请重新入座');
      return;
    }
    enterRoomWithView(code, token, viewData);
  } catch (err) {
    const classified = classifyApiError(err);
    if (classified.isAuthLoss) {
      // 401 or 404: clear invalid token and prompt explicit re-join (NEVER silently joinRoom!)
      handleSessionExpired(code, '原会话已失效，请重新入座');
      return;
    }
    // Transient network error on startup restore: preserve token so player does not lose their seat!
    state.screen = 'restore_failed';
    state.lastRenderKey = '';
    renderCurrentScreen();
  }
}

async function handleJoinSubmit(ev) {
  if (ev) ev.preventDefault();
  if (state.joining) return;

  const code = normalizeRoomCodeInput(state.entryCode);
  state.entryCode = code;
  if (!isValidRoomCode(code)) {
    state.entryNotice = { tone: 'danger', text: '请输入完整的 6 位数字房间码（保留前导零）' };
    state.lastRenderKey = '';
    renderCurrentScreen();
    return;
  }

  // Anti-duplicate-seat guard: if this tab already holds a token for this room, restore first!
  const existingToken = store.getToken(code);
  if (existingToken) {
    await attemptRestoreSession(code, existingToken);
    return;
  }

  state.joining = true;
  state.entryNotice = null;
  syncEntryButtonState();

  try {
    const joined = await joinRoom(code);
    const finalCode = isValidRoomCode(joined?.code) ? joined.code : code;
    const token = joined?.token;
    if (typeof token !== 'string' || !token) {
      throw new Error('服务端未返回有效会话凭证');
    }
    store.setToken(finalCode, token);
    syncUrlRoomCode(finalCode);
    try {
      const viewData = await fetchRoomView(finalCode, token);
      enterRoomWithView(finalCode, token, viewData);
    } catch (viewErr) {
      const classified = classifyApiError(viewErr);
      if (classified.isAuthLoss) {
        handleSessionExpired(finalCode, '原会话已失效，请重新入座');
      } else {
        // Seat is already claimed and token is saved; allow clean retry without double-joining!
        state.restoreCode = finalCode;
        state.restoreToken = token;
        state.screen = 'restore_failed';
        state.lastRenderKey = '';
        renderCurrentScreen();
      }
    }
  } catch (err) {
    const classified = classifyApiError(err);
    state.entryNotice = { tone: 'danger', text: classified.message };
    state.joining = false;
    state.lastRenderKey = '';
    renderCurrentScreen();
  } finally {
    state.joining = false;
  }
}

async function handleLeaveRoom() { if(!state.view)return;try{await sendRoomAction(state.code,state.token,{game:state.view.game,phase:'LOBBY',type:'leave',id:actionId()});sessionStorage.removeItem('join:'+state.code)}catch{triggerImmediatePoll();showToast('退出未确认，请稍后重试');return}
  const prevCode = state.code;
  if (isValidRoomCode(prevCode)) {
    store.clearToken(prevCode);
  }
  syncUrlRoomCode('');
  enterEntryScreen({
    code: '',
    notice: { tone: 'info', text: '已退出房间，可输入新的 6 位房间码入座' },
  });
}

/* -------------------------------------------------------------------------- */
/*  Single-Channel Non-Concurrent Polling & Backoff                           */
/* -------------------------------------------------------------------------- */

function startPollingLoop() {
  const gen = state.pollGeneration;
  scheduleNextPoll(gen, nextBackoffDelayMs(0));
}

function scheduleNextPoll(gen, delayMs) {
  if (gen !== state.pollGeneration) return;
  if (state.pollTimer) {
    window.clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  state.pollTimer = window.setTimeout(() => {
    state.pollTimer = null;
    runSinglePoll(gen);
  }, delayMs);
}

function triggerImmediatePoll() {
  if (state.screen !== 'room' || !state.code || !state.token) return;
  const gen = state.pollGeneration;
  if (state.pollInFlight) {
    state.needsImmediatePoll = true;
    return;
  }
  if (state.pollTimer) {
    window.clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
  runSinglePoll(gen);
}

async function runSinglePoll(gen) {
  if (gen !== state.pollGeneration || state.screen !== 'room' || !state.code || !state.token) {
    return;
  }
  if (state.pollInFlight) {
    state.needsImmediatePoll = true;
    return;
  }

  state.pollInFlight = true;
  const reqCode = state.code;
  const reqToken = state.token;
  const reqEpoch = state.viewEpoch;

  try {
    const nextView = await fetchRoomView(reqCode, reqToken);
    if (gen !== state.pollGeneration) return;

    state.consecutiveNetErrors = 0;
    updateNetworkBanner();

    if (reqEpoch === state.viewEpoch) {
      applyServerView(nextView);
    } else {
      // A newer action completed while this poll was in flight — fetch one clean post-action view.
      state.needsImmediatePoll = true;
    }
  } catch (err) {
    if (gen !== state.pollGeneration) return;
    const classified = classifyApiError(err);
    if (classified.isAuthLoss) {
      handleSessionExpired(reqCode, '原会话已失效，请重新入座');
      return;
    }
    state.consecutiveNetErrors += 1;
    updateNetworkBanner();
  } finally {
    state.pollInFlight = false;
    if (gen === state.pollGeneration && state.screen === 'room' && state.code && state.token) {
      if (state.needsImmediatePoll) {
        state.needsImmediatePoll = false;
        runSinglePoll(gen);
      } else {
        const inPendingReveal = state.view?.phase === 'REVEAL' && Number(state.view?.result?.revealStage ?? 3) < 3;
        const pollDelay = state.consecutiveNetErrors === 0 && inPendingReveal
          ? 400
          : nextBackoffDelayMs(state.consecutiveNetErrors);
        scheduleNextPoll(gen, pollDelay);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Applying Server Views & Preserving Drafts                                 */
/* -------------------------------------------------------------------------- */

function applyServerView(nextView) {
  if (!shouldApplyView(state.view, nextView)) {
    return;
  }

  const prevView = state.view;
  state.view = nextView;
  state.syncPerfMs = performance.now();

  const reconciled = reconcileDraftState(state.draft, nextView);
  state.draft = {
    game: reconciled.game,
    phase: reconciled.phase,
    writeDraft: reconciled.writeDraft,
    drawingDraft: reconciled.drawingDraft ?? null,
    followDraft: reconciled.followDraft,
    guessTarget: reconciled.guessTarget,
    guessReason: reconciled.guessReason,
    voteTargets: reconciled.voteTargets,
    pendingAction: reconciled.pendingAction,
  };

  if (reconciled.changedContext) { state.submitId=null;state.submitting=false;
    state.submitError = null;
    state.confirmingLeave = false;
    state.deadlineTriggeredKey = '';
    state.assistLoading = false;
    state.assistSuggestions = [];
    state.assistSource = '';
    if (!state.draft.pendingAction) {
      store.clearPending(state.code);
    }
  } else if (nextView.me?.submitted) {
    state.submitError = null;
    store.clearPending(state.code);
  }

  updateHudAndCountdown();
  renderCurrentScreen();

  if (
    prevView &&
    (prevView.phase !== nextView.phase || prevView.game !== nextView.game)
  ) {
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // Ignore scroll errors.
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Countdown Interpolation Loop                                              */
/* -------------------------------------------------------------------------- */

function startCountdownTicker() {
  if (state.countdownTimer) {
    window.clearInterval(state.countdownTimer);
  }
  state.countdownTimer = window.setInterval(() => {
    if (state.screen === 'room' && state.view) {
      updateHudAndCountdown();
    }
  }, 200);
}

function updateHudAndCountdown() {
  const v = state.view;
  if (state.screen !== 'room' || !v) {
    dom.hud.hidden = true;
    dom.urgentBanner.hidden = true;
    return;
  }

  dom.hud.hidden = false;
  const { remainingMs, remainingSec, progress } = computeCountdown(
    v,
    state.syncPerfMs,
    performance.now()
  );

  dom.hudHeadline.textContent = formatHudHeadline(v, remainingSec);
  dom.hudCode.textContent = `#${v.code}`;

  const phaseInfo = PHASE_META[v.phase] || { label: v.phase || '' };
  dom.hudPhase.textContent = phaseInfo.label;
  dom.hudMode.textContent =
    v.phase === 'REVEAL' && v.result?.source
      ? formatResultSource(v.result.source)
      : formatModeBadge(v.mode);

  const urgent = isUrgentCountdown(v, remainingSec);
  dom.hud.classList.toggle('is-lobby', v.phase === 'LOBBY');
  dom.hud.classList.toggle('is-reveal', v.phase === 'REVEAL');
  dom.hud.classList.toggle('is-urgent', urgent);
  dom.dock.classList.toggle('is-urgent', urgent);

  if (progress !== null) {
    dom.hudProgressTrack.hidden = false;
    dom.hudProgressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
  } else {
    dom.hudProgressTrack.hidden = true;
  }

  if (urgent) {
    dom.urgentBannerText.textContent = `最后 ${remainingSec} 秒，请尽快提交！`;
    dom.urgentBanner.hidden = false;
  } else if (
    remainingMs === 0 &&
    v.deadlineMs !== null &&
    v.phase !== 'LOBBY' &&
    v.phase !== 'REVEAL'
  ) {
    dom.urgentBannerText.textContent = '本阶段计时已到，正在同步下一阶段…';
    dom.urgentBanner.hidden = false;
    const key = `${v.game}:${v.phase}:${v.deadlineMs}`;
    if (state.deadlineTriggeredKey !== key) {
      state.deadlineTriggeredKey = key;
      triggerImmediatePoll();
    }
  } else {
    dom.urgentBanner.hidden = true;
  }
}

/* -------------------------------------------------------------------------- */
/*  Idempotent Action Submission                                              */
/* -------------------------------------------------------------------------- */

async function submitPlayerAction(payloadWithoutId, draftSnapshot) {
  if (state.submitting || state.screen !== 'room' || !state.code || !state.token || !state.view) {
    return;
  }
  if (state.view.me?.submitted) return;

  const { action, pending } = prepareIdempotentAction(
    state.draft.pendingAction,
    payloadWithoutId,
    actionId
  );

  // Persist pending actionId & draft BEFORE sending so network drops/refreshes reuse the exact id!
  state.draft.pendingAction = pending;
  store.setPending(state.code, { ...pending, draft: draftSnapshot });

  state.submitting = true; state.submitId=action.id;
  state.submitError = null;
  syncActivePhaseControls();

  const submitCode = state.code;
  const submitToken = state.token;

  try {
    await sendRoomAction(submitCode, submitToken, action); if(state.submitId!==action.id)return;
    if (state.code !== submitCode || state.screen !== 'room') return;

    state.draft.pendingAction = null;
    store.clearPending(submitCode);
    state.submitError = null;
    state.viewEpoch += 1;

    // Immediately pull the latest view so `me.submitted` reflects locked state without waiting for 1s poll.
    try {
      const freshView = await fetchRoomView(submitCode, submitToken);
      if (state.code === submitCode && state.screen === 'room') {
        state.consecutiveNetErrors = 0;
        updateNetworkBanner();
        applyServerView(freshView);
      }
    } catch {
      triggerImmediatePoll();
    }
  } catch (err) {
    if (state.code !== submitCode || state.screen !== 'room') return;
    if(state.submitId!==action.id)return; const classified = classifyApiError(err);

    if (classified.isAuthLoss) {
      handleSessionExpired(submitCode, '原会话已失效，请重新入座');
      return;
    }

    if (classified.isStale || classified.code === 'ALREADY_SUBMITTED') {
      state.draft.pendingAction = null;
      store.clearPending(submitCode);
      state.submitError = null;
      showToast(classified.message, 'default');
      triggerImmediatePoll();
      return;
    }

    if (classified.code === 'ID_REUSED') {
      state.draft.pendingAction = null;
      store.clearPending(submitCode);
      state.submitError = classified.message;
      showToast(classified.message, 'error');
      triggerImmediatePoll();
      return;
    }

    if (classified.isNetwork) {
      // Preserve draft AND pendingAction (exact same actionId) for safe idempotent retry!
      state.submitError = '网络异常，已保留内容，请点击重试';
      showToast(state.submitError, 'error', 3200);
      return;
    }

    // Validation or rate-limit errors: preserve user draft so they can adjust or retry.
    if (classified.code === 'INVALID' || classified.code === 'TOO_LARGE') {
      state.draft.pendingAction = null;
      store.clearPending(submitCode);
    }
    state.submitError = classified.message;
    showToast(classified.message, 'error', 3000);
  } finally {
    if(state.submitId===action.id)state.submitting = false;
    syncActivePhaseControls();
  }
}

/* -------------------------------------------------------------------------- */
/*  Rendering Dispatcher                                                      */
/* -------------------------------------------------------------------------- */

function computeRenderKey() {
  if (state.screen === 'entry') {
    return `entry:${state.entryFromQuery}:${state.entryNotice?.tone || ''}:${state.entryNotice?.text || ''}:${state.fallbackActiveCode || ''}`;
  }
  if (state.screen === 'restoring') {
    return `restoring:${state.restoreCode}`;
  }
  if (state.screen === 'restore_failed') {
    return `restore_failed:${state.restoreCode}`;
  }

  const v = state.view;
  if (!v) return 'empty';

  const submitted = Boolean(v.me?.submitted);
  const mySeat = v.me?.seat || '';

  const maskId = v.rules?.roleplayMask?.id || '';
  const challengeId = v.rules?.challenge?.id || '';

  if (v.phase === 'LOBBY') {
    return `LOBBY:${v.game}:${v.joined}:${Boolean(v.lobbyReady)}:${Boolean(v.rules?.twist)}:${v.mode}:${v.pace}:${challengeId}:${v.rules?.isRoleplay}:${v.rules?.isTelepathy}:${state.confirmingLeave}`;
  }
  if (v.phase === 'WRITE') {
    return `WRITE:${v.game}:${submitted}:${maskId}:${challengeId}:${v.question || ''}:${v.me?.text || ''}`;
  }
  if (v.phase === 'GUESS') {
    const cardsSig = (v.cards || []).map((c) => `${c.seat}:${c.text || ''}:${c.challengeBroken ? '1' : '0'}`).join('|');
    const guessSig = v.me?.guess ? `${v.me.guess.target}:${v.me.guess.reason}` : '';
    return `GUESS:${v.game}:${submitted}:${mySeat}:${maskId}:${challengeId}:${v.question || ''}:${guessSig}:${cardsSig}`;
  }
  if (v.phase === 'FOLLOW') {
    return `FOLLOW:${v.game}:${submitted}:${mySeat}:${maskId}:${challengeId}:${v.question || ''}:${v.followUp || ''}:${v.me?.text || ''}:${v.me?.detail || ''}`;
  }
  if (v.phase === 'VOTE') {
    const cardsSig = (v.cards || [])
      .map((c) => `${c.seat}:${c.text || ''}:${c.detail || ''}:${c.challengeBroken ? '1' : '0'}`)
      .join('|');
    const targetsSig = Array.isArray(v.me?.targets) ? v.me.targets.join(',') : '';
    return `VOTE:${v.game}:${submitted}:${mySeat}:${maskId}:${challengeId}:${v.question || ''}:${v.followUp || ''}:${targetsSig}:${cardsSig}`;
  }
  if (v.phase === 'REVEAL') {
    return `REVEAL:${v.game}:${v.rev}:${v.result?.revealStage ?? 3}:${mySeat}:${state.confirmingLeave}`;
  }
  return `UNKNOWN:${v.phase}`;
}

function renderCurrentScreen() {
  dom.stage.setAttribute('data-screen', state.screen || '');
  dom.stage.setAttribute('data-phase', state.screen === 'room' ? (state.view?.phase || '') : '');
  dom.stage.setAttribute(
    'data-reveal-stage',
    state.screen === 'room' && state.view?.phase === 'REVEAL'
      ? String(state.view?.result?.revealStage ?? 3)
      : ''
  );
  dom.stage.setAttribute('data-my-seat', state.screen === 'room' ? (state.view?.me?.seat || '') : '');

  const key = computeRenderKey();
  if (key === state.lastRenderKey) {
    syncActivePhaseControls();
    return;
  }
  state.lastRenderKey = key;
  resetDomRefs();

  if (state.screen === 'entry') {
    renderEntryView();
    return;
  }
  if (state.screen === 'restoring') {
    renderRestoringView();
    return;
  }
  if (state.screen === 'restore_failed') {
    renderRestoreFailedView();
    return;
  }

  const v = state.view;
  if (!v) return;

  switch (v.phase) {
    case 'LOBBY':
      renderLobbyView(v);
      break;
    case 'WRITE':
      renderWriteView(v);
      break;
    case 'GUESS':
      renderGuessView(v);
      break;
    case 'FOLLOW':
      renderFollowView(v);
      break;
    case 'VOTE':
      renderVoteView(v);
      break;
    case 'REVEAL':
      renderRevealView(v);
      break;
    default:
      renderFallbackPhaseView(v);
      break;
  }
}

function resetDomRefs() {
  if (state.activeSketchPad) {
    try {
      state.activeSketchPad.destroy();
    } catch {
      // ignore
    }
    state.activeSketchPad = null;
  }
  for (const fn of state.sketchCleanups) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  state.sketchCleanups = [];

  state.refs = {
    textarea: null,
    counter: null,
    tip: null,
    dockSubmitBtn: null,
    dockStatus: null,
    dockStatusMain: null,
    cardMap: new Map(),
    reasonBtnMap: new Map(),
    reasonSection: null,
    entryInput: null,
    entrySubmitBtn: null,
  };
}

function syncActivePhaseControls() {
  if (state.screen === 'entry') {
    syncEntryButtonState();
    return;
  }
  if (state.screen !== 'room' || !state.view) return;
  const phase = state.view.phase;
  if (phase === 'WRITE' && !state.view.me?.submitted) {
    if (state.view.rules?.format === 'draw') {
      syncDrawControls();
    } else {
      syncComposerControls(MAX_WRITE_LEN, 'write');
    }
  } else if (phase === 'FOLLOW' && !state.view.me?.submitted) {
    syncComposerControls(MAX_FOLLOW_LEN, 'follow');
  } else if (phase === 'GUESS' && !state.view.me?.submitted) {
    syncGuessControls();
  } else if (phase === 'VOTE' && !state.view.me?.submitted) {
    syncVoteControls();
  }
}

/* -------------------------------------------------------------------------- */
/*  Screen 0: Entry & Session Restore                                         */
/* -------------------------------------------------------------------------- */

function syncEntryButtonState() {
  const btn = state.refs.entrySubmitBtn;
  if (!btn) return;
  const ready = isValidRoomCode(state.entryCode);
  btn.disabled = !ready || state.joining;
  btn.textContent = state.joining ? '正在入座…' : '加入房间';
}

function renderEntryView() {
  setDockMode('none');
  const shell = el('div', { className: 'entry-shell stage-enter' });

  const topNav = el(
    'div',
    { className: 'entry-topnav' },
    el('a', {
      className: 'play-back-home',
      text: '← 首页',
      attrs: { href: buildHomeUrl(), 'data-action': 'back-home' },
    })
  );
  shell.appendChild(topNav);

  const hero = el(
    'section',
    { className: 'brand-hero' },
    el('h1', { className: 'brand-title', text: '人类验证码' })
  );
  shell.appendChild(hero);

  if (state.entryNotice) {
    const alertBox = el(
      'div',
      {
        className: `alert-box ${state.entryNotice.tone === 'danger' ? 'is-danger' : 'is-info'}`,
        attrs: { role: state.entryNotice.tone === 'danger' ? 'alert' : 'status' },
      },
      createSvgIcon('alert'),
      el('span', { text: state.entryNotice.text })
    );
    shell.appendChild(alertBox);
  }

  const input = el('input', {
    id: 'room-code-input',
    className: 'code-input',
    type: 'text',
    value: state.entryCode,
    placeholder: '000000',
    attrs: {
      inputmode: 'numeric',
      pattern: '[0-9]*',
      autocomplete: 'one-time-code',
      'aria-label': '6 位数字房间码',
      enterkeyhint: 'go',
    },
    on: {
      input: (e) => {
        const cleaned = normalizeRoomCodeInput(e.target.value);
        if (e.target.value !== cleaned) {
          e.target.value = cleaned;
        }
        state.entryCode = cleaned;
        syncEntryButtonState();
      },
    },
  });
  state.refs.entryInput = input;

  const submitBtn = el('button', {
    className: 'btn btn-primary',
    type: 'submit',
    text: '加入房间',
    attrs: { 'data-action': 'join-room' },
  });
  state.refs.entrySubmitBtn = submitBtn;

  const form = el(
    'form',
    {
      className: 'panel entry-form',
      on: { submit: handleJoinSubmit },
    },
    el(
      'label',
      { className: 'field-label', attrs: { for: 'room-code-input' } },
      el('span', { text: '房间码' })
    ),
    input,
    submitBtn,
    el('p', {
      className: 'entry-hint',
      text: '匿名投屏 · 赛后复盘不发送给外部模型',
    })
  );
  shell.appendChild(form);

  if (state.fallbackActiveCode) {
    const savedCode = state.fallbackActiveCode;
    const resumeBtn = el('button', {
      className: 'btn btn-secondary',
      type: 'button',
      text: `返回已入座的房间 ${savedCode}`,
      on: {
        click: () => {
          const tok = store.getToken(savedCode);
          if (tok) {
            attemptRestoreSession(savedCode, tok);
          }
        },
      },
    });
    shell.appendChild(resumeBtn);
  }

  dom.stage.replaceChildren(shell);
  syncEntryButtonState();
}

function renderRestoringView() {
  setDockMode('none');
  const card = el(
    'section',
    { className: 'entry-shell stage-enter' },
    el(
      'div',
      { className: 'panel restore-card' },
      el('div', { className: 'spinner', attrs: { 'aria-hidden': 'true' } }),
      el('h2', {
        className: 'lobby-title',
        text: `正在恢复房间 ${state.restoreCode}`,
      }),
      el('p', {
        className: 'instruction-line',
        text: '正在验证本页原有席位，不会重复占座…',
      })
    )
  );
  dom.stage.replaceChildren(card);
}

function renderRestoreFailedView() {
  setDockMode('none');
  const card = el(
    'section',
    { className: 'entry-shell stage-enter' },
    el(
      'div',
      { className: 'entry-topnav' },
      el('a', {
        className: 'play-back-home',
        text: '← 首页',
        attrs: { href: buildHomeUrl(), 'data-action': 'back-home' },
      })
    ),
    el(
      'div',
      { className: 'panel restore-card' },
      createSvgIcon('alert', 'inline-icon-lg'),
      el('h2', {
        className: 'lobby-title',
        text: `暂时无法连回房间 ${state.restoreCode}`,
      }),
      el('p', {
        className: 'instruction-line',
        text: '你的原席位凭证已安全保留在当前标签页，待网络恢复后点重试即可回到原席位。',
      }),
      el('button', {
        className: 'btn btn-primary',
        type: 'button',
        text: '重新连接原席位',
        on: {
          click: () => {
            if (state.restoreCode && state.restoreToken) {
              attemptRestoreSession(state.restoreCode, state.restoreToken);
            }
          },
        },
      }),
      el('button', {
        className: 'btn btn-secondary',
        type: 'button',
        text: '输入其他房间码',
        on: {
          click: () => {
            enterEntryScreen({ code: state.restoreCode });
          },
        },
      })
    )
  );
  dom.stage.replaceChildren(card);
}

/* -------------------------------------------------------------------------- */
/*  Phase 1: LOBBY                                                            */
/* -------------------------------------------------------------------------- */

function renderLobbyView(v) {
  setDockMode('none');
  const rules = v.rules || { minPlayers: MAX_PLAYERS, maxPlayers: MAX_PLAYERS, twist: false, format: 'text' };
  const isTwist = Boolean(rules.twist);
  const maxPlayers = typeof rules.maxPlayers === 'number' ? rules.maxPlayers : MAX_PLAYERS;
  const minPlayers = typeof rules.minPlayers === 'number' ? rules.minPlayers : MAX_PLAYERS;
  const joined = typeof v.joined === 'number' ? Math.max(0, Math.min(maxPlayers, v.joined)) : null;
  const isReady = typeof v.lobbyReady === 'boolean' ? v.lobbyReady : (joined !== null && joined >= minPlayers);

  const lights = [];
  if (!isTwist && joined !== null) {
    for (let i = 1; i <= maxPlayers; i += 1) {
      const occupied = i <= joined;
      lights.push(
        el(
          'div',
          {
            className: `seat-light ${occupied ? 'is-occupied' : ''}`,
            attrs: { 'aria-label': `席位 ${i} ${occupied ? '已入座' : '等待中'}` },
          },
          el('span', { className: 'seat-light-led', attrs: { 'aria-hidden': 'true' } }),
          el('span', { text: occupied ? '已入座' : '等待中' })
        )
      );
    }
  }

  const modeLabel = rules.isMimic
    ? '灵魂模仿秀'
    : rules.isDuel
      ? '嘴强王者'
      : rules.isCouple
        ? '双人寻真'
        : rules.isRoleplay
          ? '角色面具'
          : rules.isTelepathy
            ? '心灵感应'
            : rules.format === 'draw'
              ? '绘画局'
              : isTwist
                ? '反转局'
                : '';

  const statusBadgeText = isTwist || joined === null
    ? (isReady ? '已就绪' : '已入座')
    : `${joined} / ${maxPlayers}`;

  const heroPanel = el(
    'section',
    { className: 'panel lobby-hero stage-enter' },
    el(
      'div',
      { className: 'lobby-top-meta' },
      el('span', { className: 'lobby-round-label', text: `第 ${v.game} 局` }),
      modeLabel ? el('span', { className: 'pill pill-muted', text: modeLabel }) : null
    ),
    el(
      'div',
      { className: 'lobby-status-row' },
      el('h2', { className: 'lobby-title', text: '已入座' }),
      el('span', { className: 'lobby-count-big', text: statusBadgeText })
    ),
    lights.length > 0
      ? el('div', { className: 'seat-lights' }, ...lights)
      : el(
          'div',
          { className: 'twist-ready-strip' },
          el('span', { className: `seat-light-led ${isReady ? 'is-ready' : ''}`, attrs: { 'aria-hidden': 'true' } }),
          el('span', { text: isReady ? '已就绪，等待开局' : '等待其他玩家' })
        ),
    el('p', {
      className: 'lobby-quiet-note',
      text: '开局后代号随机洗牌，请勿报出你的字母',
    })
  );

  const leaveBox = el('section', { className: 'leave-box is-minimal' });
  if (!state.confirmingLeave) {
    leaveBox.appendChild(
      el('button', {
        className: 'btn btn-quiet-text',
        type: 'button',
        text: '退出房间',
        attrs: { 'data-action': 'leave-room' },
        on: {
          click: () => {
            state.confirmingLeave = true;
            renderCurrentScreen();
          },
        },
      })
    );
  } else {
    leaveBox.appendChild(
      el(
        'div',
        { className: 'btn-inline-row' },
        el('button', {
          className: 'btn btn-secondary',
          type: 'button',
          text: '取消',
          on: {
            click: () => {
              state.confirmingLeave = false;
              renderCurrentScreen();
            },
          },
        }),
        el('button', {
          className: 'btn btn-danger-ghost',
          type: 'button',
          text: '确认退出',
          attrs: { 'data-action': 'confirm-leave' },
          on: { click: handleLeaveRoom },
        })
      )
    );
  }

  dom.stage.replaceChildren(heroPanel, leaveBox);
}

/* -------------------------------------------------------------------------- */
/*  Phase 2 & 4: WRITE & FOLLOW (IME-Friendly Composer + Locked Confirmation) */
/* -------------------------------------------------------------------------- */

function syncComposerControls(maxLen, mode) {
  const raw = mode === 'write' ? state.draft.writeDraft : state.draft.followDraft;
  const check = validateTextDraft(raw, maxLen);

  if (state.refs.counter) {
    state.refs.counter.textContent = `${check.count} / ${maxLen}`;
    state.refs.counter.classList.toggle('is-near', check.valid && check.remaining <= 5);
    state.refs.counter.classList.toggle('is-over', check.error === 'too_long');
  }
  if (state.refs.textarea) {
    state.refs.textarea.classList.toggle('is-over', check.error === 'too_long');
  }
  if (state.refs.tip) {
    const activeChallenge = mode === 'write' ? state.view?.rules?.challenge : null;
    if (check.error === 'too_long') {
      state.refs.tip.textContent = `超出 ${-check.remaining} 字，请精简后再锁定`;
      state.refs.tip.classList.add('is-over');
      state.refs.tip.classList.remove('is-ok');
    } else if (activeChallenge && activeChallenge.id !== 'none' && check.sanitized.length > 0) {
      const ruleCheck = checkChallengeCompliance(activeChallenge.id, check.sanitized);
      state.refs.tip.textContent = ruleCheck.hint || `遵守挑战：${activeChallenge.short}`;
      state.refs.tip.classList.toggle('is-over', !ruleCheck.ok);
      state.refs.tip.classList.toggle('is-ok', ruleCheck.ok);
    } else if (activeChallenge && activeChallenge.id !== 'none') {
      state.refs.tip.textContent = `⚡ 本局规则挑战：${activeChallenge.desc}`;
      state.refs.tip.classList.remove('is-over');
      state.refs.tip.classList.remove('is-ok');
    } else {
      state.refs.tip.textContent = '';
      state.refs.tip.classList.remove('is-over');
      state.refs.tip.classList.remove('is-ok');
    }
  }
  if (state.refs.dockStatus && state.refs.dockStatusMain) {
    if (state.submitError) {
      state.refs.dockStatus.hidden = false;
      state.refs.dockStatus.classList.add('is-error');
      state.refs.dockStatusMain.textContent = state.submitError;
    } else if (check.error === 'too_long') {
      state.refs.dockStatus.hidden = false;
      state.refs.dockStatus.classList.add('is-error');
      state.refs.dockStatusMain.textContent = `超出 ${-check.remaining} 字`;
    } else {
      state.refs.dockStatus.hidden = true;
      state.refs.dockStatus.classList.remove('is-error');
      state.refs.dockStatusMain.textContent = '';
    }
  }
  if (state.refs.dockSubmitBtn) {
    const label = mode === 'write' ? '锁定回答' : '锁定追问';
    state.refs.dockSubmitBtn.disabled = !check.valid || state.submitting;
    state.refs.dockSubmitBtn.textContent = state.submitting ? '正在锁定…' : label;
  }
}

function buildComposerSection({ mode, maxLen, placeholder }) {
  const initialDraft = mode === 'write' ? state.draft.writeDraft : state.draft.followDraft;

  const textarea = el('textarea', {
    id: `${mode}-textarea`,
    className: 'reply-textarea',
    rows: 3,
    value: initialDraft,
    placeholder,
    attrs: {
      'aria-label': mode === 'write' ? '第一轮回答输入框' : '追问回答输入框',
      autocomplete: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
    },
    on: {
      compositionstart: () => {
        state.isComposing = true;
      },
      compositionend: (e) => {
        state.isComposing = false;
        if (mode === 'write') state.draft.writeDraft = e.target.value;
        else state.draft.followDraft = e.target.value;
        syncComposerControls(maxLen, mode);
      },
      input: (e) => {
        if (mode === 'write') state.draft.writeDraft = e.target.value;
        else state.draft.followDraft = e.target.value;
        syncComposerControls(maxLen, mode);
      },
      blur: (e) => {
        state.isComposing = false;
        if (mode === 'write') state.draft.writeDraft = e.target.value;
        else state.draft.followDraft = e.target.value;
        syncComposerControls(maxLen, mode);
      },
      focus: () => {
        window.setTimeout(() => {
          try {
            textarea.scrollIntoView({ block: 'center', behavior: 'smooth' });
          } catch {
            // Ignore scrollIntoView errors.
          }
        }, 120);
      },
    },
  });
  state.refs.textarea = textarea;

  const tip = el('span', { className: 'composer-tip' });
  const counter = el('span', { className: 'char-counter', attrs: { 'aria-live': 'polite' } });
  state.refs.tip = tip;
  state.refs.counter = counter;

  const panelChildren = [
    textarea,
    el('div', { className: 'composer-meta' }, tip, counter),
  ];

  // Optional 1x/round DeepSeek Write Assist (or Undercover AI-disguise helper!)
  if (mode === 'write') {
    const isUndercover = Boolean(state.view?.me?.mission);
    const alreadyUsed = Boolean(state.view?.me?.usedAssist);
    const assistWrap = el('div', { className: 'assist-wrap' });
    const chipsBox = el('div', { className: 'assist-chips' });

    const renderAssistChips = () => {
      chipsBox.replaceChildren();
      if (state.assistSuggestions.length === 0) return;
      chipsBox.appendChild(
        el('div', {
          className: 'assist-chips-label',
          text: state.assistSource === 'live' ? '⚡ DeepSeek 实时灵感（点击直接填入输入框）：' : '💡 灵感建议（点击直接填入输入框）：',
        })
      );
      for (const s of state.assistSuggestions) {
        chipsBox.appendChild(
          el('button', {
            className: 'assist-chip',
            type: 'button',
            text: s,
            on: {
              click: () => {
                if (!state.refs.textarea) return;
                state.refs.textarea.value = s;
                state.draft.writeDraft = s;
                syncComposerControls(maxLen, mode);
                showToast('已填入灵感，你可以自由微调后再锁定！', 'success', 1800);
              },
            },
          })
        );
      }
    };

    const isLiveRoom = state.view?.mode === 'live';
    const defaultAssistLabel = isUndercover ? '卧底灵感' : '✨ 灵感';

    const assistBtn = el('button', {
      id: 'writeAssistBtn',
      className: `assist-btn ${isUndercover ? 'is-undercover' : ''}`,
      type: 'button',
      disabled: alreadyUsed || state.assistLoading || state.assistSuggestions.length > 0,
      attrs: {
        'data-action': 'write-assist',
        'aria-label': '按题面生成灵感（不上传已输入内容，限 1 次）',
      },
      text: state.assistLoading
        ? '生成中…'
        : (alreadyUsed || state.assistSuggestions.length > 0)
          ? '已生成灵感'
          : defaultAssistLabel,
      on: {
        click: async () => {
          if (state.assistLoading || !state.code || !state.token) return;
          state.assistLoading = true;
          assistBtn.disabled = true;
          assistBtn.textContent = '生成中…';
          try {
            // Privacy boundary: NEVER upload player's textarea draft; prompt-only inspiration!
            const res = await requestWriteAssist(state.code, state.token, '');
            state.assistSuggestions = Array.isArray(res?.suggestions) ? res.suggestions : [];
            state.assistSource = res?.source || 'preset';
            assistBtn.textContent = '已生成灵感';
            renderAssistChips();
          } catch (err) {
            const classified = classifyApiError(err);
            showToast(classified.message || '暂时无法获取灵感', 'error', 2200);
            assistBtn.disabled = false;
            assistBtn.textContent = defaultAssistLabel;
          } finally {
            state.assistLoading = false;
          }
        },
      },
    });
    renderAssistChips();
    assistWrap.appendChild(assistBtn);
    assistWrap.appendChild(chipsBox);
    panelChildren.push(assistWrap);
  }

  const panel = el(
    'section',
    { className: 'panel composer-panel' },
    ...panelChildren
  );

  // Build fixed thumb dock
  setDockMode('normal');
  const statusMain = el('span', { className: 'dock-status-main' });
  const statusRow = el('div', { className: 'dock-status' }, statusMain);
  const submitBtn = el('button', {
    className: 'btn btn-primary',
    type: 'button',
    text: mode === 'write' ? '锁定回答' : '锁定追问',
    attrs: { 'data-action': mode === 'write' ? 'submit-write' : 'submit-follow' },
    on: {
      click: () => {
        const liveVal = state.refs.textarea ? state.refs.textarea.value : '';
        if (mode === 'write') state.draft.writeDraft = liveVal;
        else state.draft.followDraft = liveVal;
        state.isComposing = false;
        const validated = validateTextDraft(liveVal, maxLen);
        if (!validated.valid || !state.view) return;
        submitPlayerAction(
          {
            game: state.view.game,
            phase: state.view.phase,
            type: mode,
            text: validated.sanitized,
          },
          { text: liveVal }
        );
      },
    },
  });

  state.refs.dockStatus = statusRow;
  state.refs.dockStatusMain = statusMain;
  state.refs.dockSubmitBtn = submitBtn;
  dom.dockInner.replaceChildren(statusRow, submitBtn);

  syncComposerControls(maxLen, mode);
  return panel;
}

function buildMissionCard(v) {
  const m = v?.me?.mission;
  if (!m) return null;
  return el(
    'section',
    { className: 'panel mission-card stage-enter' },
    el('div', { className: 'mission-eyebrow', text: 'TOP SECRET · 仅你可见' }),
    el('div', { className: 'mission-title', text: m.title }),
    el('p', { className: 'mission-desc', text: m.desc })
  );
}

function buildArcadeRuleCards(v, phase) {
  const cards = [];
  const mask = v?.rules?.roleplayMask;
  if (mask) {
    cards.push(
      el(
        'section',
        { className: 'panel arcade-mask-card stage-enter' },
        el('div', { className: 'arcade-eyebrow', text: 'ROLEPLAY MASK · 全员戴面具作答' }),
        el('div', { className: 'arcade-title', text: `${mask.badge}（${mask.name}）` }),
        el('p', { className: 'arcade-desc', text: mask.rule })
      )
    );
  }
  const ch = v?.rules?.challenge;
  if (ch && ch.id !== 'none' && v?.rules?.format !== 'draw' && phase === 'WRITE') {
    cards.push(
      el(
        'section',
        { className: 'panel arcade-challenge-card stage-enter' },
        el('div', { className: 'arcade-eyebrow is-challenge', text: 'RULE CHALLENGE · 本局规则挑战' }),
        el('div', { className: 'arcade-title is-challenge', text: ch.label }),
        el('p', { className: 'arcade-desc', text: `${ch.desc}（破戒仍可提交，但口供卡会被贴上「⚠️ 破戒」红标！）` })
      )
    );
  }
  return cards;
}

function buildReactionBar(v) {
  if (!v || !state.code || !state.token) return null;
  const bar = el('section', { className: 'panel reaction-bar stage-enter' });
  bar.appendChild(
    el(
      'div',
      { className: 'reaction-head' },
      el('span', { className: 'reaction-title', text: '匿名弹幕' })
    )
  );
  const grid = el('div', { className: 'reaction-grid' });
  for (const r of REACTION_PRESETS) {
    const btn = el(
      'button',
      {
        className: 'reaction-btn',
        type: 'button',
        attrs: { 'data-reaction': r.id, 'aria-label': `发送弹幕 ${r.text}` },
        on: {
          click: async (ev) => {
            const now = Date.now();
            if (now - state.lastReactAtMs < 1100) {
              showToast('弹幕冷却中，1 秒后再发射～', 'default', 1200);
              return;
            }
            state.lastReactAtMs = now;
            const targetBtn = ev.currentTarget;
            targetBtn.classList.add('is-fired');
            window.setTimeout(() => targetBtn.classList.remove('is-fired'), 360);
            try {
              await sendReaction(state.code, state.token, r.id);
              showToast(`已发射弹幕「${r.emoji} ${r.text}」到大屏！`, 'success', 1500);
            } catch (err) {
              const classified = classifyApiError(err);
              showToast(classified.message || '弹幕发送太快啦', 'default', 1600);
            }
          },
        },
      },
      el('span', { className: 'reaction-emoji', text: r.emoji }),
      el('span', { className: 'reaction-label', text: r.label })
    );
    grid.appendChild(btn);
  }
  bar.appendChild(grid);
  return bar;
}

function syncDrawControls(stats = null) {
  const drawing = state.draft.drawingDraft;
  const strokeCount = stats ? stats.strokeCount : (drawing?.strokes?.length || 0);
  const maxStrokes = stats ? stats.maxStrokes : 18;
  const hasContent = strokeCount > 0;

  if (state.refs.counter) {
    state.refs.counter.textContent = `${strokeCount} / ${maxStrokes} 笔`;
  }
  if (state.refs.dockStatus && state.refs.dockStatusMain) {
    if (state.submitError) {
      state.refs.dockStatus.classList.add('is-error');
      state.refs.dockStatusMain.textContent = state.submitError;
    } else {
      state.refs.dockStatus.classList.remove('is-error');
      state.refs.dockStatusMain.textContent = hasContent
        ? `已画 ${strokeCount} 笔，点击下方锁定提交`
        : '请至少画 1 笔（统一线条笔触，AI 也会用同款笔触）';
    }
  }
  if (state.refs.dockSubmitBtn) {
    state.refs.dockSubmitBtn.disabled = !hasContent || state.submitting;
    state.refs.dockSubmitBtn.textContent = state.submitting ? '正在锁定画作…' : '锁定画作';
  }
}

function renderWriteView(v) {
  const isDraw = v.rules?.format === 'draw';
  const missionCard = buildMissionCard(v);
  const arcadeCards = buildArcadeRuleCards(v, 'WRITE');

  const questionPanel = el(
    'section',
    { className: 'panel question-panel stage-enter' },
    el('p', { className: 'question-text', text: v.question || '' })
  );

  if (v.me?.submitted) {
    setDockMode('none');
    const lockedChildren = [
      el(
        'div',
        { className: 'locked-head' },
        createSvgIcon('lock'),
        el('span', { text: isDraw ? '画作已锁定' : '回答已锁定' })
      ),
    ];
    if (isDraw) {
      const previewCanvas = el('canvas', { className: 'sketch-preview-canvas' });
      lockedChildren.push(el('div', { className: 'sketch-preview-wrap' }, previewCanvas));
      state.sketchCleanups.push(renderDrawing(previewCanvas, v.me.drawing, { animate: false }));
    } else {
      lockedChildren.push(el('div', { className: 'locked-quote', text: v.me.text || '' }));
    }
    const lockedPanel = el(
      'section',
      { className: 'panel locked-card stage-enter' },
      ...lockedChildren
    );
    dom.stage.replaceChildren(...[missionCard, ...arcadeCards, questionPanel, lockedPanel].filter(Boolean));
    return;
  }

  if (isDraw) {
    const canvas = el('canvas', { className: 'sketch-pad-canvas' });
    const counter = el('span', { className: 'char-counter', text: '0 / 18 笔' });
    state.refs.counter = counter;

    const undoBtn = el('button', {
      className: 'btn btn-secondary btn-mini',
      type: 'button',
      text: '撤销一笔',
      on: { click: () => state.activeSketchPad?.undo() },
    });
    const clearBtn = el('button', {
      className: 'btn btn-secondary btn-mini',
      type: 'button',
      text: '清空重画',
      on: { click: () => state.activeSketchPad?.clear() },
    });

    const padPanel = el(
      'section',
      { className: 'panel sketch-panel' },
      el('div', { className: 'sketch-pad-wrap' }, canvas),
      el(
        'div',
        { className: 'sketch-toolbar' },
        el('div', { className: 'sketch-tools-left' }, undoBtn, clearBtn),
        counter
      )
    );

    setDockMode('normal');
    const statusMain = el('span', { className: 'dock-status-main' });
    const statusRow = el('div', { className: 'dock-status' }, statusMain);
    const submitBtn = el('button', {
      className: 'btn btn-primary',
      type: 'button',
      text: '锁定画作',
      on: {
        click: () => {
          const drawing = state.activeSketchPad?.getDrawing() || state.draft.drawingDraft;
          if (!drawing || !state.view) return;
          state.draft.drawingDraft = drawing;
          submitPlayerAction(
            {
              game: state.view.game,
              phase: 'WRITE',
              type: 'write',
              drawing,
            },
            { drawing }
          );
        },
      },
    });
    state.refs.dockStatus = statusRow;
    state.refs.dockStatusMain = statusMain;
    state.refs.dockSubmitBtn = submitBtn;
    dom.dockInner.replaceChildren(statusRow, submitBtn);
    dom.stage.replaceChildren(...[missionCard, questionPanel, padPanel].filter(Boolean));

    state.activeSketchPad = createSketchPad(canvas, {
      initialDrawing: state.draft.drawingDraft,
      onChange: (stats) => {
        state.draft.drawingDraft = stats.drawing;
        state.submitError = null;
        syncDrawControls(stats);
      },
    });
    return;
  }

  const placeholder = v.rules?.roleplayMask
    ? `以「${v.rules.roleplayMask.name}」的口吻回答…`
    : '写下你的回答…';

  const composer = buildComposerSection({
    mode: 'write',
    maxLen: MAX_WRITE_LEN,
    placeholder,
  });
  dom.stage.replaceChildren(...[missionCard, ...arcadeCards, questionPanel, composer].filter(Boolean));
}

function renderFollowView(v) {
  const isDraw = v.rules?.format === 'draw';
  const missionCard = buildMissionCard(v);
  const arcadeCards = buildArcadeRuleCards(v, 'FOLLOW');
  const round1Reply = formatCardReply(v.me?.text);

  let recallBody;
  if (isDraw) {
    const miniCanvas = el('canvas', { className: 'sketch-preview-canvas is-compact' });
    recallBody = el('div', { className: 'sketch-preview-wrap' }, miniCanvas);
    state.sketchCleanups.push(renderDrawing(miniCanvas, v.me?.drawing, { animate: false, emptyText: '（超时，未作画）' }));
  } else {
    recallBody = el('div', {
      className: `quote-recall-body ${round1Reply.isTimeout ? 'is-timeout' : ''}`,
      text: round1Reply.text,
    });
  }

  const contextPanel = el(
    'section',
    { className: 'panel recall-panel stage-enter' },
    el('p', { className: 'question-text-compact', text: v.question || '' }),
    el(
      'div',
      { className: 'quote-recall' },
      recallBody
    )
  );

  const followPanel = el(
    'section',
    { className: 'panel question-panel stage-enter' },
    el('p', { className: 'question-text', text: v.followUp || '' })
  );

  if (v.me?.submitted) {
    setDockMode('none');
    const lockedPanel = el(
      'section',
      { className: 'panel locked-card stage-enter' },
      el(
        'div',
        { className: 'locked-head' },
        createSvgIcon('lock'),
        el('span', { text: '追问已锁定' })
      ),
      el('div', { className: 'locked-quote', text: v.me.detail || '' })
    );
    dom.stage.replaceChildren(...[missionCard, ...arcadeCards, contextPanel, followPanel, lockedPanel, buildReactionBar(v)].filter(Boolean));
    return;
  }

  const composer = buildComposerSection({
    mode: 'follow',
    maxLen: MAX_FOLLOW_LEN,
    placeholder: v.rules?.roleplayMask
      ? `保持「${v.rules.roleplayMask.name}」口吻补充…`
      : '补充细节…',
  });
  dom.stage.replaceChildren(...[missionCard, ...arcadeCards, contextPanel, followPanel, composer].filter(Boolean));
}

/* -------------------------------------------------------------------------- */
/*  Phase 3: GUESS                                                            */
/* -------------------------------------------------------------------------- */

function buildConfessionCard({
  card,
  mySeat,
  interactive,
  selected,
  showDetail,
  isDraw = false,
  lockedBadgeText,
  onSelect,
}) {
  const isSelf = card.seat === mySeat;
  const textReply = formatCardReply(card.text);
  const detailReply = showDetail ? formatCardReply(card.detail) : null;

  const isButton = interactive;
  const tag = isButton ? 'button' : 'article';
  const classes = ['dossier-card'];
  if (isSelf) classes.push('is-self');
  if (selected) classes.push('is-selected');
  if (!interactive || isSelf) classes.push('is-readonly');

  const headLeft = el(
    'div',
    { className: 'dossier-head-left' },
    el('span', { className: 'seat-stamp', text: card.seat })
  );
  if (isSelf) {
    headLeft.appendChild(el('span', { className: 'pill pill-self', text: '我' }));
  }
  if (card.challengeBroken) {
    headLeft.appendChild(el('span', { className: 'pill pill-framed', text: '⚠️ 破戒' }));
  }
  if (lockedBadgeText) {
    headLeft.appendChild(el('span', { className: 'pill pill-select', text: lockedBadgeText }));
  }

  let headRight = null;
  if (isSelf) {
    headRight = el('span', { className: 'self-lock-note', text: '不可选' });
  } else if (interactive) {
    headRight = el(
      'span',
      { className: 'captcha-check', attrs: { 'aria-hidden': 'true' } },
      createSvgIcon('check')
    );
  }

  const children = [
    el('div', { className: 'dossier-head' }, headLeft, headRight),
  ];

  if (isDraw) {
    const sketchCanvas = el('canvas', { className: 'dossier-sketch-canvas' });
    children.push(el('div', { className: 'dossier-sketch-wrap' }, sketchCanvas));
    state.sketchCleanups.push(renderDrawing(sketchCanvas, card.drawing, { animate: false, emptyText: '（超时，未作画）' }));
  } else {
    children.push(
      el('p', {
        className: `dossier-text ${textReply.isTimeout ? 'is-timeout' : ''}`,
        text: textReply.text,
      })
    );
  }

  if (showDetail && detailReply) {
    children.push(
      el(
        'div',
        { className: 'dossier-detail-wrap' },
        el('span', { className: 'dossier-detail-tag', text: '追问补充' }),
        el('p', {
          className: `dossier-detail ${detailReply.isTimeout ? 'is-timeout' : ''}`,
          text: detailReply.text,
        })
      )
    );
  }

  const opts = {
    className: classes.join(' '),
    attrs: {
      'data-seat': card.seat,
    },
  };

  if (isButton) {
    opts.type = 'button';
    if (isSelf) {
      opts.disabled = true;
      opts.attrs['aria-disabled'] = 'true';
    } else {
      opts.attrs['aria-pressed'] = selected ? 'true' : 'false';
      opts.on = { click: () => onSelect(card.seat) };
    }
  }

  return el(tag, opts, ...children);
}

function syncGuessControls() {
  const v = state.view;
  if (!v || v.phase !== 'GUESS' || v.me?.submitted) return;
  const mySeat = v.me?.seat || null;
  const target = state.draft.guessTarget;
  const reason = state.draft.guessReason;

  for (const [seat, cardEl] of state.refs.cardMap.entries()) {
    const isSelected = seat === target;
    cardEl.classList.toggle('is-selected', isSelected);
    if (cardEl.tagName === 'BUTTON' && !cardEl.disabled) {
      cardEl.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
  }

  if (state.refs.reasonSection) {
    const showReasons = Boolean(target);
    state.refs.reasonSection.hidden = !showReasons;
    setDockMode(showReasons ? 'tall' : 'normal');
  }

  for (const [reasonId, btnEl] of state.refs.reasonBtnMap.entries()) {
    const active = reasonId === reason;
    btnEl.classList.toggle('is-active', active);
    btnEl.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  const isCouple = Boolean(v.rules?.isCouple);
  const valid = isValidGuessSelection(target, reason, mySeat);
  if (state.refs.dockStatus && state.refs.dockStatusMain) {
    if (state.submitError) {
      state.refs.dockStatus.classList.add('is-error');
      state.refs.dockStatusMain.textContent = state.submitError;
    } else {
      state.refs.dockStatus.classList.remove('is-error');
      if (!target) {
        state.refs.dockStatusMain.textContent = isCouple
          ? '👥 请先点选 1 张最像真同伴的口供卡'
          : '请先点选 1 张最可疑的口供卡';
      } else if (!reason) {
        state.refs.dockStatusMain.textContent = isCouple
          ? `已初认 ${target}，请选一个默契直觉理由`
          : `已选 ${target}，请再选择一个怀疑理由`;
      } else {
        const rLabel = getReasonLabel(reason, isCouple);
        state.refs.dockStatusMain.textContent = isCouple
          ? `已初认 ${target} 为真同伴 · 理由「${rLabel}」`
          : `已怀疑 ${target} · 理由「${rLabel}」`;
      }
    }
  }

  if (state.refs.dockSubmitBtn) {
    state.refs.dockSubmitBtn.disabled = !valid || state.submitting;
    state.refs.dockSubmitBtn.textContent = state.submitting
      ? '正在提交…'
      : (isCouple ? '提交初认' : '提交初猜');
  }
}

function renderGuessView(v) {
  const mySeat = v.me?.seat || null;
  const submitted = Boolean(v.me?.submitted);
  const isCouple = Boolean(v.rules?.isCouple);

  const headerPanel = el(
    'section',
    { className: 'panel question-panel stage-enter' },
    el('p', { className: 'question-text-compact', text: v.question || '' })
  );

  const isDraw = v.rules?.format === 'draw';
  const missionCard = buildMissionCard(v);
  const reactionBar = buildReactionBar(v);
  const nodes = [missionCard, headerPanel, reactionBar].filter(Boolean);

  if (submitted && v.me?.guess) {
    const rLabel = getReasonLabel(v.me.guess.reason, isCouple);
    nodes.push(
      el(
        'section',
        { className: 'panel locked-card stage-enter' },
        el(
          'div',
          { className: 'locked-head' },
          createSvgIcon('lock'),
          el('span', { text: `${isCouple ? '初认已锁定' : '初猜已锁定'}：${v.me.guess.target}（${rLabel}）` })
        )
      )
    );
  }

  const stack = el('section', { className: 'cards-stack' });
  const cards = Array.isArray(v.cards) ? v.cards : [];
  for (const card of cards) {
    const isGuessed = submitted && v.me?.guess?.target === card.seat;
    const isSelected = !submitted && state.draft.guessTarget === card.seat;
    const cardEl = buildConfessionCard({
      card,
      mySeat,
      interactive: !submitted,
      selected: isSelected || isGuessed,
      showDetail: false,
      isDraw,
      lockedBadgeText: isGuessed ? (isCouple ? '我初认了 TA' : '我初猜了 Ta') : null,
      onSelect: (seat) => {
        if (!canSelectSeat(seat, mySeat) || state.submitting) return;
        state.draft.guessTarget = state.draft.guessTarget === seat ? null : seat;
        state.submitError = null;
        syncGuessControls();
      },
    });
    state.refs.cardMap.set(card.seat, cardEl);
    stack.appendChild(cardEl);
  }
  nodes.push(stack);
  dom.stage.replaceChildren(...nodes);

  if (submitted) {
    setDockMode('none');
    return;
  }

  // Dock with reason chips (appear smoothly once a card is picked)
  const reasonList = getReasonsForMode(isCouple);
  const reasonGrid = el('div', { className: 'reason-grid' });
  for (const r of reasonList) {
    const btn = el('button', {
      className: 'reason-btn',
      type: 'button',
      text: r.label,
      attrs: { 'aria-pressed': 'false', title: r.hint },
      on: {
        click: () => {
          if (state.submitting) return;
          state.draft.guessReason = r.id;
          state.submitError = null;
          syncGuessControls();
        },
      },
    });
    state.refs.reasonBtnMap.set(r.id, btn);
    reasonGrid.appendChild(btn);
  }

  const reasonSection = el(
    'div',
    { className: 'reason-section', hidden: !state.draft.guessTarget },
    el('div', { className: 'reason-title', text: isCouple ? '必选：为什么直觉这就是 TA？' : '必选：为什么觉得 Ta 可疑？' }),
    reasonGrid
  );
  state.refs.reasonSection = reasonSection;

  const statusMain = el('span', { className: 'dock-status-main' });
  const statusRow = el('div', { className: 'dock-status' }, statusMain);
  const submitBtn = el('button', {
    className: 'btn btn-primary',
    type: 'button',
    text: '提交初猜',
    attrs: { 'data-action': 'submit-guess' },
    on: {
      click: () => {
        if (!state.view) return;
        const target = state.draft.guessTarget;
        const reason = state.draft.guessReason;
        if (!isValidGuessSelection(target, reason, state.view.me?.seat)) return;
        submitPlayerAction(
          {
            game: state.view.game,
            phase: 'GUESS',
            type: 'guess',
            target,
            reason,
          },
          { target, reason }
        );
      },
    },
  });

  state.refs.dockStatus = statusRow;
  state.refs.dockStatusMain = statusMain;
  state.refs.dockSubmitBtn = submitBtn;
  dom.dockInner.replaceChildren(reasonSection, statusRow, submitBtn);
  syncGuessControls();
}

/* -------------------------------------------------------------------------- */
/*  Phase 5: VOTE                                                             */
/* -------------------------------------------------------------------------- */

function syncVoteControls() {
  const v = state.view;
  if (!v || v.phase !== 'VOTE' || v.me?.submitted) return;
  const mySeat = v.me?.seat || null;
  const targets = state.draft.voteTargets;
  const rules = v.rules || { twist: false, minVote: 2, maxVote: 2, isCouple: false };
  const minVote = rules.minVote ?? 2;
  const maxVote = rules.maxVote ?? 2;
  const isTwist = Boolean(rules.twist);
  const isCouple = Boolean(rules.isCouple);

  for (const [seat, cardEl] of state.refs.cardMap.entries()) {
    const selected = targets.includes(seat);
    cardEl.classList.toggle('is-selected', selected);
    if (cardEl.tagName === 'BUTTON' && !cardEl.disabled) {
      cardEl.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
  }

  const valid = isValidVoteSelection(targets, mySeat, { minVote, maxVote });
  if (state.refs.dockStatus && state.refs.dockStatusMain) {
    if (state.submitError) {
      state.refs.dockStatus.hidden = false;
      state.refs.dockStatus.classList.add('is-error');
      state.refs.dockStatusMain.textContent = state.submitError;
    } else {
      state.refs.dockStatus.hidden = true;
      state.refs.dockStatus.classList.remove('is-error');
      state.refs.dockStatusMain.textContent = '';
    }
  }

  if (state.refs.dockSubmitBtn) {
    state.refs.dockSubmitBtn.disabled = !valid || state.submitting;
    state.refs.dockSubmitBtn.textContent = formatVoteButtonLabel(targets, state.submitting, {
      twist: isTwist,
      maxVote,
      isCouple,
    });
  }
}

function renderVoteView(v) {
  const mySeat = v.me?.seat || null;
  const submitted = Boolean(v.me?.submitted);
  const rules = v.rules || { format: 'text', twist: false, minVote: 2, maxVote: 2, isCouple: false };
  const isDraw = rules.format === 'draw';
  const isTwist = Boolean(rules.twist);
  const isCouple = Boolean(rules.isCouple);
  const minVote = rules.minVote ?? 2;
  const maxVote = rules.maxVote ?? 2;
  const missionCard = buildMissionCard(v);

  const headerPanel = el(
    'section',
    { className: 'panel dual-question stage-enter' },
    el(
      'div',
      { className: 'dual-q-row' },
      el('p', { className: 'question-text-compact', text: v.question || '' })
    ),
    el(
      'div',
      { className: 'dual-q-row is-follow-row' },
      el('p', { className: 'question-text-follow', text: v.followUp || '' })
    )
  );

  const reactionBar = buildReactionBar(v);
  const nodes = [missionCard, headerPanel, reactionBar].filter(Boolean);

  if (submitted && Array.isArray(v.me?.targets)) {
    const lockedLabel = isCouple
      ? `我认定 ${v.me.targets[0]} 号是真同伴`
      : (v.me.targets.length === 0 ? '0 名 AI（全员真人）' : v.me.targets.join('、'));
    nodes.push(
      el(
        'section',
        { className: 'panel locked-card stage-enter' },
        el(
          'div',
          { className: 'locked-head' },
          createSvgIcon('lock'),
          el('span', { text: `${isCouple ? '已锁定同伴' : '终票已锁定'}：${lockedLabel}` })
        )
      )
    );
  }

  const stack = el('section', { className: 'cards-stack' });
  const cards = Array.isArray(v.cards) ? v.cards : [];
  for (const card of cards) {
    const isVoted = submitted && Array.isArray(v.me?.targets) && v.me.targets.includes(card.seat);
    const isSelected = !submitted && state.draft.voteTargets.includes(card.seat);
    const cardEl = buildConfessionCard({
      card,
      mySeat,
      interactive: !submitted,
      selected: isSelected || isVoted,
      showDetail: true,
      isDraw,
      lockedBadgeText: isVoted ? '我投了 Ta' : null,
      onSelect: (seat) => {
        if (state.submitting) return;
        const result = toggleVoteTarget(state.draft.voteTargets, seat, mySeat, maxVote);
        if (result.status === 'max_reached') {
          showToast(`最多选择 ${maxVote} 人，请先取消 1 人再改选`, 'default', 2000);
          return;
        }
        if (result.status === 'self_blocked' || result.status === 'invalid') {
          return;
        }
        state.draft.voteTargets = result.targets;
        state.submitError = null;
        syncVoteControls();
      },
    });
    state.refs.cardMap.set(card.seat, cardEl);
    stack.appendChild(cardEl);
  }
  nodes.push(stack);
  dom.stage.replaceChildren(...nodes);

  if (submitted) {
    setDockMode('none');
    return;
  }

  setDockMode('normal');
  const statusMain = el('span', { className: 'dock-status-main' });
  const statusRow = el('div', { className: 'dock-status' }, statusMain);
  const submitBtn = el('button', {
    className: 'btn btn-primary',
    type: 'button',
    text: formatVoteButtonLabel(state.draft.voteTargets, false, { twist: isTwist, maxVote, isCouple }),
    attrs: { 'data-action': 'submit-vote' },
    on: {
      click: () => {
        if (!state.view) return;
        const targets = state.draft.voteTargets;
        if (!isValidVoteSelection(targets, state.view.me?.seat, { minVote, maxVote })) return;
        submitPlayerAction(
          {
            game: state.view.game,
            phase: 'VOTE',
            type: 'vote',
            targets: [...targets],
          },
          { targets: [...targets] }
        );
      },
    },
  });

  state.refs.dockStatus = statusRow;
  state.refs.dockStatusMain = statusMain;
  state.refs.dockSubmitBtn = submitBtn;
  dom.dockInner.replaceChildren(statusRow, submitBtn);
  syncVoteControls();
}

/* -------------------------------------------------------------------------- */
/*  Phase 6: REVEAL (Personal Recap + Team Overview + 6 Identity Cards)       */
/* -------------------------------------------------------------------------- */

function renderRevealSyncCurtain(v, revealStage) {
  setDockMode('none');
  const isCouple = Boolean(v.rules?.isCouple || v.result?.scoringMode === 'couple');
  const mySeat = v.me?.seat || '?';
  const myTargets = Array.isArray(v.me?.targets) ? v.me.targets : null;
  const lockedLabel = myTargets === null
    ? '本轮未提交终票'
    : myTargets.length === 0
      ? '0 名 AI（我认为全员真人）'
      : myTargets.map((s) => `${s} 号`).join('、');

  const isFlipping = revealStage === 2;
  const curtain = el(
    'section',
    {
      className: `panel reveal-sync-curtain ${isFlipping ? 'is-flipping' : 'is-locked'} stage-enter`,
      attrs: { 'data-reveal-stage': String(revealStage) },
    },
    el('h2', {
      className: 'reveal-sync-title',
      text: isFlipping ? '请看大屏 · 正在逐席翻牌' : '请看大屏 · 终票已锁定',
    }),
    el(
      'div',
      { className: 'reveal-sync-steps' },
      el('span', { className: `reveal-sync-pill ${revealStage === 1 ? 'is-active' : 'is-done'}`, text: '① 票数锁定' }),
      el('span', { className: `reveal-sync-pill ${revealStage === 2 ? 'is-active' : ''}`, text: '② 逐席翻牌' }),
      el('span', { className: 'reveal-sync-pill', text: '③ 个人战绩' })
    ),
    el(
      'div',
      { className: 'reveal-sync-ballot' },
      el('span', { className: 'pill pill-self', text: `代号 ${mySeat}` }),
      el('span', { className: 'reveal-sync-ballot-text', text: `${isCouple ? '已锁定' : '你的终票'}：${lockedLabel}` })
    )
  );

  const reactionBar = buildReactionBar(v);
  dom.stage.replaceChildren(...[curtain, reactionBar].filter(Boolean));
}

function renderRevealView(v) {
  setDockMode('none');
  const revealStage = Number(v.result?.revealStage ?? 3);
  if (revealStage < 3 || !Array.isArray(v.result?.seats)) {
    renderRevealSyncCurtain(v, Math.min(2, Math.max(1, revealStage)));
    return;
  }
  const model = buildRevealModel(v);
  if (!model) {
    renderFallbackPhaseView(v);
    return;
  }

  const isDraw = v.rules?.format === 'draw';
  const verdictHeroNode = model.verdictHero
    ? el(
        'section',
        { className: `panel reveal-verdict-hero is-${model.verdictHero.tone} stage-enter`, attrs: { 'data-reveal-stage': '3' } },
        el('div', { className: 'reveal-verdict-title', text: model.verdictHero.title }),
        el('p', { className: 'reveal-verdict-sub', text: model.verdictHero.sub }),
        el(
          'div',
          { className: 'reveal-ai-strip' },
          el('span', { className: 'reveal-ai-strip-label', text: model.botSeats.length > 0 ? 'AI 席位' : 'AI 数量' }),
          ...(model.botSeats.length > 0
            ? model.botSeats.map((s) => el('span', { className: 'reveal-ai-seat-chip', text: `${s} 号` }))
            : [el('span', { className: 'pill pill-human', text: '0 名 AI（全员真人）' })])
        )
      )
    : null;

  const twistBannerNode = model.twistBanner
    ? el(
        'section',
        { className: `panel twist-reveal-card is-${model.twistBanner.tone} stage-enter` },
        el('div', { className: 'twist-reveal-title', text: model.twistBanner.title }),
        el('p', { className: 'twist-reveal-desc', text: model.twistBanner.desc })
      )
    : null;

  const telepathyBannerNode = model.telepathyBanner
    ? el(
        'section',
        { className: `panel twist-reveal-card is-${model.telepathyBanner.tone} stage-enter` },
        el('div', { className: 'twist-reveal-title', text: model.telepathyBanner.title }),
        el('p', { className: 'twist-reveal-desc', text: model.telepathyBanner.desc })
      )
    : null;

  const sparkCardNode = model.sparkCard
    ? el(
        'section',
        { className: 'panel spark-mobile-card stage-enter' },
        el('div', { className: 'spark-mobile-text', text: model.sparkCard })
      )
    : null;

  const meInfo = model.me;
  const guessText = meInfo.hasGuess
    ? `${meInfo.guessTarget}（${meInfo.guessReasonLabel}）`
    : '未提交';

  const voteValNode = el('span', { className: 'journey-val' });
  if (meInfo.hasValidVote) {
    if (meInfo.voteDetails.length === 0) {
      voteValNode.appendChild(el('span', { className: 'pill pill-human', text: '0 名 AI（全员真人）' }));
    } else {
      for (const vd of meInfo.voteDetails) {
        voteValNode.appendChild(
          el('span', {
            className: `pill ${model.isCouple ? (vd.isHit ? 'pill-human' : 'pill-ai') : (vd.isHit ? 'pill-ai' : 'pill-human')}`,
            text: vd.chipText || `${vd.seat} · ${vd.isHit ? 'AI ✓' : '真人'}`,
          })
        );
      }
    }
  } else {
    voteValNode.appendChild(el('span', { text: '未投票' }));
  }

  const journeyBox = el(
    'div',
    { className: 'journey-box' },
    el(
      'div',
      { className: 'journey-row' },
      el('span', { className: 'journey-key', text: '你的初猜' }),
      el(
        'span',
        { className: 'journey-val' },
        el('span', { text: guessText }),
        meInfo.changedMindBadge
          ? el('span', {
              className: `pill ${meInfo.changedMind ? 'pill-select' : 'pill-muted'}`,
              text: meInfo.changedMindBadge,
            })
          : null
      )
    ),
    el(
      'div',
      { className: 'journey-row' },
      el('span', { className: 'journey-key', text: '你的终票' }),
      voteValNode
    )
  );

  const personalCard = el(
    'section',
    { className: 'panel personal-hero stage-enter' },
    el(
      'div',
      { className: 'personal-top' },
      el(
        'div',
        { className: 'personal-seat-block' },
        el('span', { className: 'personal-seat-badge', text: meInfo.seat }),
        el(
          'div',
          {},
          el('div', { className: 'personal-label', text: `你的代号 ${meInfo.seat}` }),
          el(
            'div',
            { className: 'personal-received' },
            meInfo.votesReceivedText,
            meInfo.myUndercoverResult
              ? el('span', {
                  className: 'pill pill-undercover',
                  text: meInfo.myUndercoverResult.success ? '🕵️ 卧底成功!' : '🕵️ 卧底未达标',
                })
              : meInfo.isFramed
                ? el('span', { className: 'pill pill-framed', text: '最冤真人' })
                : null
          )
        )
      ),
      el('span', {
        className: `score-pill is-${meInfo.hitTone}`,
        text: meInfo.scoreText,
      })
    ),
    journeyBox,
    meInfo.career && meInfo.career.games >= 1
      ? el(
          'div',
          { className: 'career-strip' },
          el('span', { className: 'career-label', text: `🏆 本房累计战绩（连战 ${meInfo.career.games} 局）` }),
          el(
            'div',
            { className: 'career-chips' },
            el('span', { className: 'pill pill-human', text: `累计命中 ${meInfo.career.totalHits}` }),
            el('span', { className: 'pill pill-select', text: `满分 ${meInfo.career.perfectGames} 局` }),
            meInfo.career.framedCount > 0
              ? el('span', { className: 'pill pill-framed', text: `背锅 ${meInfo.career.framedCount} 次` })
              : null
          )
        )
      : null
  );

  // 2. Team Overview Card
  const team = model.team;
  const teamCard = el(
    'section',
    { className: 'panel stage-enter' },
    el(
      'div',
      { className: 'stat-grid' },
      el(
        'div',
        { className: 'stat-tile' },
        el('span', { className: 'stat-tile-label', text: team.rateTitle || '队伍抓获率' }),
        el('span', {
          className: `stat-tile-val ${team.validVotes > 0 ? 'is-human' : ''}`,
          text: team.rateText,
        }),
        el('span', { className: 'stat-tile-sub', text: team.rateSub })
      ),
      el(
        'div',
        { className: 'stat-tile' },
        el('span', { className: 'stat-tile-label', text: '追问后改主意' }),
        el('span', { className: 'stat-tile-val', text: team.changedText }),
        el('span', { className: 'stat-tile-sub', text: team.changedSub })
      ),
      el(
        'div',
        { className: 'stat-tile' },
        el('span', { className: 'stat-tile-label', text: team.framedTitle || '最冤真人' }),
        el('span', {
          className: `stat-tile-val ${team.framedText !== '暂无' && team.framedText !== '无人被冤枉' ? 'is-framed' : ''}`,
          text: team.framedText,
        })
      ),
      el(
        'div',
        { className: 'stat-tile' },
        el('span', { className: 'stat-tile-label', text: team.hiddenHeading }),
        el('span', {
          className: `stat-tile-val ${team.allCaught ? 'is-human' : 'is-ai'}`,
          text: team.hiddenText,
        })
      )
    ),
    el(
      'div',
      { className: 'source-strip' },
      el('span', { text: '本局实际对手来源' }),
      el('span', { text: team.sourceLabel })
    )
  );

  // 3. 6 Identity Reveal Cards
  const seatSpan = model.cards.length > 0
    ? `A–${model.cards[model.cards.length - 1].seat}`
    : 'A–F';
  const cardsHeading = el(
    'h2',
    { className: 'section-heading' },
    el('span', { text: `${model.cards.length} 席身份揭晓（${seatSpan}）` }),
    el('span', { className: 'pill pill-muted', text: `第 ${v.game} 局` })
  );

  const cardsStack = el('section', { className: 'cards-stack' });
  model.cards.forEach((item, seatIdx) => {
    const isBot = item.role === 'bot';
    const cardClasses = ['dossier-card', 'is-readonly', 'reveal-flip-card', isBot ? 'is-role-bot' : 'is-role-human'];

    const headLeft = el(
      'div',
      { className: 'dossier-head-left' },
      el('span', { className: 'seat-stamp', text: item.seat }),
      el('span', {
        className: `pill ${isBot ? 'pill-ai' : 'pill-human'}`,
        text: isBot ? `🤖 ${item.roleLabel}` : `🧑 ${item.roleLabel}`,
      })
    );
    if (item.isMe) {
      headLeft.appendChild(el('span', { className: 'pill pill-self', text: '我' }));
    }
    if (typeof item.duelScore === 'number') {
      headLeft.appendChild(el('span', { className: 'pill pill-select', text: `⭐ ${item.duelScore} 分` }));
    }
    if (item.challengeBroken) {
      headLeft.appendChild(el('span', { className: 'pill pill-framed', text: '⚠️ 破戒' }));
    }
    if (item.votedByMe) {
      const voteHit = model.isCouple ? (!isBot && !item.isMe) : isBot;
      headLeft.appendChild(
        el('span', {
          className: `pill ${voteHit ? 'pill-human' : 'pill-framed'}`,
          text: model.isCouple
            ? (voteHit ? '✓ 锁中同伴' : '✕ 错认 AI')
            : (voteHit ? '✓ 我抓对了' : '✕ 误伤真人'),
        })
      );
    }

    const headRight = el('span', {
      className: 'reveal-votes-pill',
      text: `${item.votes} 票`,
    });

    const cardChildren = [
      el('div', { className: 'dossier-head' }, headLeft, headRight),
    ];

    if (item.badges.length > 0) {
      const badgeRow = el('div', { className: 'reveal-badges-row' });
      for (const b of item.badges) {
        const cls =
          b.type === 'undercover'
            ? 'pill-undercover'
            : b.type === 'framed'
              ? 'pill-framed'
              : b.type === 'caught'
                ? 'pill-human'
                : 'pill-ai';
        badgeRow.appendChild(el('span', { className: `pill ${cls}`, text: b.label }));
      }
      cardChildren.push(badgeRow);
    }

    if (isDraw) {
      const rCanvas = el('canvas', { className: 'dossier-sketch-canvas' });
      cardChildren.push(el('div', { className: 'dossier-sketch-wrap' }, rCanvas));
      state.sketchCleanups.push(renderDrawing(rCanvas, item.drawing, { animate: false, emptyText: '（超时，未作画）' }));
    } else {
      cardChildren.push(
        el('p', {
          className: `dossier-text ${item.textReply.isTimeout ? 'is-timeout' : ''}`,
          text: item.textReply.text,
        })
      );
    }
    cardChildren.push(
      el(
        'div',
        { className: 'dossier-detail-wrap' },
        el('span', { className: 'dossier-detail-tag', text: '追问补充' }),
        el('p', {
          className: `dossier-detail ${item.detailReply.isTimeout ? 'is-timeout' : ''}`,
          text: item.detailReply.text,
        })
      )
    );

    const reasonsRow = el('div', { className: 'reveal-reasons-row' });
    reasonsRow.appendChild(el('span', { text: '匿名初猜理由：' }));
    if (item.reasons.length > 0) {
      for (const r of item.reasons) {
        reasonsRow.appendChild(
          el('span', { className: 'reason-tag', text: `${r.label} ×${r.count}` })
        );
      }
    } else {
      reasonsRow.appendChild(el('span', { text: '无人初猜' }));
    }
    cardChildren.push(reasonsRow);

    const cardArticle = el(
      'article',
      { className: cardClasses.join(' '), attrs: { 'data-seat': item.seat, 'data-role': item.role } },
      ...cardChildren
    );
    cardArticle.style.setProperty('--seat-idx', String(seatIdx));
    cardsStack.appendChild(cardArticle);
  });

  // 4. Bottom Rematch Notice & Leave Option
  const rematchPanel = el(
    'section',
    { className: 'panel panel-accent-ai rematch-banner' },
    el('p', { className: 'rematch-text', text: model.rematchNotice })
  );

  if (!state.confirmingLeave) {
    rematchPanel.appendChild(
      el('button', {
        className: 'btn btn-secondary',
        type: 'button',
        text: '退出房间',
        on: {
          click: () => {
            state.confirmingLeave = true;
            renderCurrentScreen();
          },
        },
      })
    );
  } else {
    rematchPanel.appendChild(
      el(
        'div',
        { className: 'btn-inline-row' },
        el('button', {
          className: 'btn btn-secondary',
          type: 'button',
          text: '留在这里',
          on: {
            click: () => {
              state.confirmingLeave = false;
              renderCurrentScreen();
            },
          },
        }),
        el('button', {
          className: 'btn btn-danger-ghost',
          type: 'button',
          text: '确认退出',
          on: { click: handleLeaveRoom },
        })
      )
    );
  }

  let aiJudgeCard = null;
  if (model.aiCommentary) {
    const c = model.aiCommentary;
    const roastNodes = (Array.isArray(c.roasts) ? c.roasts : []).map((r) =>
      el(
        'div',
        { className: 'judge-mobile-roast' },
        el('span', { className: 'pill pill-ai', text: `${r.seat} 号${typeof r.score === 'number' ? ` · ${r.score}分` : ''}` }),
        el('span', { className: 'judge-mobile-roast-text', text: r.text })
      )
    );
    aiJudgeCard = el(
      'section',
      { className: 'panel ai-judge-mobile-card stage-enter' },
      el('div', { className: 'judge-mobile-headline', text: c.headline }),
      c.mvpSeat && c.mvpTitle
        ? el('div', { className: 'judge-mobile-mvp', text: `🏆 ${c.mvpSeat} 号「${c.mvpTitle}」：${c.mvpReason}` })
        : null,
      c.duoVerdict ? el('div', { className: 'judge-mobile-duo', text: `💬 ${c.duoVerdict}` }) : null,
      roastNodes.length > 0 ? el('div', { className: 'judge-mobile-list' }, ...roastNodes) : null
    );
  } else if (model.aiCommentaryPending) {
    aiJudgeCard = el(
      'section',
      { className: 'panel ai-judge-mobile-card stage-enter' },
      el('div', { className: 'eyebrow eyebrow-select', text: '📋 本局赛后复盘' }),
      el('p', { className: 'instruction-line', text: '正在整理本局复盘摘要…' })
    );
  }

  const reactionBar = buildReactionBar(v);
  dom.stage.replaceChildren(
    ...[
      verdictHeroNode,
      twistBannerNode,
      telepathyBannerNode,
      sparkCardNode,
      personalCard,
      aiJudgeCard,
      reactionBar,
      teamCard,
      cardsHeading,
      cardsStack,
      rematchPanel,
    ].filter(Boolean)
  );
}

function renderFallbackPhaseView(v) {
  setDockMode('none');
  dom.stage.replaceChildren(
    el(
      'section',
      { className: 'panel' },
      el('p', { className: 'instruction-line', text: `正在同步阶段：${v?.phase || '未知'}…` })
    )
  );
}

/* -------------------------------------------------------------------------- */
/*  Mobile Viewport / Visibility / Online Listeners & Bootstrap               */
/* -------------------------------------------------------------------------- */

function setupMobileViewportSync() {
  if (typeof window === 'undefined' || !window.visualViewport) return;
  const vv = window.visualViewport;
  const update = () => {
    const rawOffset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    // Clamp so keyboard offset lifts dock neatly without breaking layout.
    const clamped = rawOffset > 40 ? rawOffset : 0;
    document.documentElement.style.setProperty('--kb-offset', `${clamped}px`);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}

function setupResumeListeners() {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      triggerImmediatePoll();
    }
  });
  window.addEventListener('focus', () => {
    triggerImmediatePoll();
  });
  window.addEventListener('online', () => {
    triggerImmediatePoll();
  });
}

function bootstrap() {
  setupMobileViewportSync();
  setupResumeListeners();

  const plan = resolveStartupPlan({
    search: window.location.search,
    store,
  });

  if (plan.mode === 'restore' && plan.code && plan.token) {
    attemptRestoreSession(plan.code, plan.token);
    return;
  }

  const notice = plan.invalidQueryCode
    ? { tone: 'info', text: '链接中的房间码不是 6 位数字，请手动输入大屏房间码' }
    : null;

  enterEntryScreen({
    code: plan.code,
    notice,
    fromQuery: plan.fromQuery,
  });
}

bootstrap();
