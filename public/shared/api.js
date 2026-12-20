/**
 * Human CAPTCHA · Shared HTTP API Client (Contract v1)
 * Exports: createRoom, joinRoom, view, act, qr, actionId, ApiError
 */

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {string} code
   * @param {number} status
   */
  constructor(message, code = 'UNKNOWN', status = 0) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code || 'UNKNOWN';
    this.status = status;
  }
}

/**
 * Generates a unique client action ID using crypto.getRandomValues
 * (works on non-HTTPS LAN origins where crypto.randomUUID may be unavailable).
 * @returns {string}
 */
export function actionId() {
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `act_${hex}`;
}

async function parseErrorResponse(res) {
  let code = `HTTP_${res.status}`;
  let message = `请求失败 (${res.status})`;
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (data && data.error) {
        if (typeof data.error.code === 'string') code = data.error.code;
        if (typeof data.error.message === 'string') message = data.error.message;
      }
    }
  } catch {
    // Ignore parse errors and keep default status error.
  }
  return new ApiError(message, code, res.status);
}

async function requestJson(url, options = {}) {
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 7500;
  const { timeoutMs: _ignore, ...fetchOptions } = options;
  let res;
  try {
    res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
      ...fetchOptions,
      headers: {
        Accept: 'application/json',
        ...(fetchOptions.headers || {}),
      },
    });
  } catch (err) {
    throw new ApiError('网络连接失败，请稍后重试', 'NETWORK_ERROR', 0);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  try {
    return await res.json();
  } catch {
    throw new ApiError('服务端返回了无效响应', 'INVALID_RESPONSE', res.status);
  }
}

function encodeRoomCode(code) {
  return encodeURIComponent(String(code ?? '').trim());
}

function authHeader(token) {
  // Use a custom header: the hosting reverse-proxy reserves/overwrites
  // `Authorization` for its own share gate, which would drop the game token.
  // Keep `Authorization` too for local / proxy-free deployments.
  const t = String(token ?? '');
  return { 'X-Session-Token': t, Authorization: `Bearer ${t}` };
}

/**
 * Create a new game room (Host).
 * @param {{ pace?: 'stage'|'normal', deck?: string }} [options]
 * @returns {Promise<{ code: string, token: string }>}
 */
export function createRoom(options = {}) {
  return requestJson('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {}),
  });
}

/**
 * Join an existing room in LOBBY (Player).
 * @param {string} code
 * @returns {Promise<{ code: string, token: string }>}
 */
function generateJoinId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function joinRoom(code) {
  const k = 'join:' + code;
  const ss = typeof globalThis.sessionStorage !== 'undefined'
    ? globalThis.sessionStorage
    : globalThis.window?.sessionStorage;
  let joinId = null;
  try {
    joinId = ss?.getItem(k) || null;
  } catch {
    joinId = null;
  }
  if (!joinId) {
    joinId = generateJoinId();
    try {
      ss?.setItem(k, joinId);
    } catch {
      // Ignore storage errors in private mode.
    }
  }
  return requestJson(`/api/rooms/${encodeRoomCode(code)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ joinId }),
  });
}

/**
 * Fetch the current whitelisted room view for host or player.
 * @param {string} code
 * @param {string} token
 * @returns {Promise<object>}
 */
export function view(code, token) {
  return requestJson(`/api/rooms/${encodeRoomCode(code)}/view`, {
    method: 'GET',
    headers: authHeader(token),
  });
}

/**
 * Submit a host or player action.
 * @param {string} code
 * @param {string} token
 * @param {object} action
 * @returns {Promise<{ ok: boolean, rev: number }>}
 */
export function act(code, token, action) {
  return requestJson(`/api/rooms/${encodeRoomCode(code)}/act`, {
    method: 'POST',
    timeoutMs: action?.type === 'start' ? 14_000 : 7500,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
    },
    body: JSON.stringify(action || {}),
  });
}

export function sendReaction(code, token, reactionId) {
  return requestJson(`/api/rooms/${encodeRoomCode(code)}/react`, {
    method: 'POST',
    timeoutMs: 4000,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
    },
    body: JSON.stringify({ reactionId }),
  });
}

export function requestWriteAssist(code, token, draft = '') {
  return requestJson(`/api/rooms/${encodeRoomCode(code)}/ai-assist`, {
    method: 'POST',
    timeoutMs: 9500,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(token),
    },
    body: JSON.stringify({ draft }),
  });
}

export function duoFetchPrompt(payload = {}) {
  return requestJson('/api/duo/prompt', {
    method: 'POST',
    timeoutMs: 9500,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoDuelJudgeApi(payload) {
  return requestJson('/api/duo/duel-judge', {
    method: 'POST',
    timeoutMs: 12_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoMimicGenerateApi(payload) {
  return requestJson('/api/duo/mimic-generate', {
    method: 'POST',
    timeoutMs: 12_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoTelepathyJudgeApi(payload) {
  return requestJson('/api/duo/telepathy-judge', {
    method: 'POST',
    timeoutMs: 11_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoStoryDirectApi(payload) {
  return requestJson('/api/duo/story-direct', {
    method: 'POST',
    timeoutMs: 13_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoBombStartApi(payload = {}) {
  return requestJson('/api/duo/bomb-start', {
    method: 'POST',
    timeoutMs: 10_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function duoBombStepApi(payload) {
  return requestJson('/api/duo/bomb-step', {
    method: 'POST',
    timeoutMs: 9_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function soloInterrogateApi(payload = {}) {
  return requestJson('/api/solo/interrogate', {
    method: 'POST',
    timeoutMs: 11_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getAiStatus() {
  return requestJson('/api/ai/status', { method: 'GET' });
}

export function testAiConfig(aiConfig) {
  return requestJson('/api/ai/test', {
    method: 'POST',
    timeoutMs: 10_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aiConfig }),
  });
}

export function generateAiQuestion({ theme = 'party', format = 'text', recentQuestions = [], aiConfig = null } = {}) {
  return requestJson('/api/ai/generate-question', {
    method: 'POST',
    timeoutMs: 10_000,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ theme, format, recentQuestions, aiConfig }),
  });
}

/**
 * Fetch the locally generated join QR PNG blob (Host only).
 * @param {string} code
 * @param {string} token
 * @returns {Promise<Blob>}
 */
export async function qr(code, token) {
  let res;
  try {
    res = await fetch(`/api/rooms/${encodeRoomCode(code)}/qr`, {
      method: 'GET',
      cache: 'no-store',
      headers: authHeader(token),
    });
  } catch {
    throw new ApiError('无法加载二维码', 'NETWORK_ERROR', 0);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return res.blob();
}

const SAFE_SHARE_PARAM_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Build an internal navigation URL while preserving public sharecode/shareId
 * query parameters (never forwards any session token).
 * @param {string} pathname
 * @param {string} [search]
 */
export function buildNavUrl(pathname = '/', search) {
  const rawSearch = typeof search === 'string'
    ? search
    : (globalThis.window?.location?.search || globalThis.location?.search || '');
  try {
    const src = new URLSearchParams(rawSearch);
    const out = new URLSearchParams();
    const sc = src.get('sharecode');
    const sid = src.get('shareId');
    if (sc && SAFE_SHARE_PARAM_RE.test(sc)) out.set('sharecode', sc);
    if (sid && SAFE_SHARE_PARAM_RE.test(sid)) out.set('shareId', sid);
    const qs = out.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  } catch {
    return pathname;
  }
}

export function buildHomeUrl(search) {
  return buildNavUrl('/', search);
}
