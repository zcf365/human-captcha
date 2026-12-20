import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MAX_BODY_BYTES = 4096; // 4 KiB default per 02-contract.md
const MAX_ACT_BODY_BYTES = 32768; // 32 KiB for vector drawing polyline strokes in /act

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function makeHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function createRateLimiter({ max = 40, windowMs = 10_000, now = () => Date.now() } = {}) {
  const buckets = new Map();

  return function check(key) {
    const t = now();
    let entries = buckets.get(key);
    if (!entries) {
      entries = [];
      buckets.set(key, entries);
    }
    const cutoff = t - windowMs;
    while (entries.length > 0 && entries[0] <= cutoff) {
      entries.shift();
    }
    if (entries.length >= max) {
      return false;
    }
    entries.push(t);

    // Opportunistic cleanup to keep memory bounded
    if (buckets.size > 500) {
      for (const [k, arr] of buckets.entries()) {
        if (arr.length === 0 || arr[arr.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }
    return true;
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, err) {
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
    ? err.status
    : 500;
  const code = typeof err?.code === 'string' && err.code.length > 0
    ? err.code
    : status === 500
      ? 'INTERNAL_ERROR'
      : 'INVALID';
  const message = status === 500
    ? '服务端发生内部错误'
    : (typeof err?.message === 'string' && err.message.length > 0 ? err.message : code);
  sendJson(res, status, { error: { code, message } });
}

function extractBearerToken(req) {
  // Prefer our custom header because the hosting reverse-proxy overwrites
  // `Authorization` with its own share-gate token. Fall back to Bearer for
  // direct / proxy-free deployments.
  const custom = req.headers['x-session-token'];
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader !== undefined) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > maxBytes) {
        req.resume();
        reject(makeHttpError(413, 'TOO_LARGE', `请求体超过 ${Math.round(maxBytes / 1024)} KiB 限制`));
        return;
      }
    }

    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(makeHttpError(413, 'TOO_LARGE', `请求体超过 ${Math.round(maxBytes / 1024)} KiB 限制`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('error', () => {
      fail(makeHttpError(400, 'INVALID', '读取请求失败'));
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(makeHttpError(400, 'INVALID', '请求体必须为 JSON 对象'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(makeHttpError(400, 'INVALID', '请求体不是合法 JSON'));
      }
    });
  });
}

function getClientIp(req) {
  return req.socket?.remoteAddress || 'unknown';
}

// The WorkBuddy hosting reverse-proxy rewrites Host to 127.0.0.1, so when running
// inside WorkBuddy Cloud without an explicit PUBLIC_PLAYER_URL, fall back to the
// deployed share entry URL (including public sharecode) so fresh-device QR scans
// never hit the platform's 403 share-gate. Local & custom deployments are untouched.
const DEPLOY_ORIGIN = 'https://human-captcha-cn.app.workbuddy.host';
const DEPLOY_HOST = 'human-captcha-cn.app.workbuddy.host';
const DEFAULT_WORKBUDDY_SHARECODE = '6NKQBP5C2X';
const LOOPBACK_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const SAFE_SHARE_PARAM_RE = /^[A-Za-z0-9_-]{1,128}$/;

function extractSafeShareParamsFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return {};
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return {};
    const out = {};
    const sc = parsed.searchParams.get('sharecode');
    const sid = parsed.searchParams.get('shareId');
    if (sc && SAFE_SHARE_PARAM_RE.test(sc)) out.sharecode = sc;
    if (sid && SAFE_SHARE_PARAM_RE.test(sid)) out.shareId = sid;
    return out;
  } catch {
    return {};
  }
}

function appendSafeParams(origin, params) {
  const url = new URL('/play', origin);
  for (const [k, v] of Object.entries(params || {})) {
    if (v && SAFE_SHARE_PARAM_RE.test(String(v))) {
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

function resolveJoinBaseFromRequest(req, {
  publicPlayerUrl = '',
  publicShareCode = '',
  publicShareId = '',
  isWorkbuddyCloud = false,
  explicitOrigin = '',
  originSource = '',
} = {}) {
  // 1. Explicit PUBLIC_PLAYER_URL always wins (already sanitized, preserves sharecode/shareId).
  if (publicPlayerUrl) {
    return publicPlayerUrl;
  }

  const headers = req.headers || {};
  const forwardedProto = headers['x-forwarded-proto'];
  const proto = (typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : '')
    || (req.socket?.encrypted ? 'https' : '')
    || 'http';
  const forwardedHost = headers['x-forwarded-host'];
  const rawHost = (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0].trim() : '')
    || (typeof headers.host === 'string' ? headers.host.trim() : '');

  const refererParams = extractSafeShareParamsFromUrl(headers.referer);
  const buildParamsForHost = (hostname) => {
    const params = {};
    const sharecode = publicShareCode
      || refererParams.sharecode
      || (hostname.toLowerCase() === DEPLOY_HOST ? DEFAULT_WORKBUDDY_SHARECODE : '');
    const shareId = publicShareId || refererParams.shareId || '';
    if (sharecode) params.sharecode = sharecode;
    if (shareId) params.shareId = shareId;
    return params;
  };

  // 2. Non-loopback host from reverse proxy or LAN request
  if (rawHost) {
    const candidateOrigin = `${proto}://${rawHost}`;
    if (!LOOPBACK_ORIGIN_RE.test(candidateOrigin)) {
      try {
        const u = new URL(candidateOrigin);
        return appendSafeParams(u.origin, buildParamsForHost(u.hostname));
      } catch {
        // Ignore malformed host header and continue fallback chain.
      }
    }
  }

  // 3. Loopback Host header: check Origin/Referer for non-loopback public proxy origin
  for (const hdr of [headers.origin, headers.referer]) {
    if (!hdr || typeof hdr !== 'string') continue;
    try {
      const u = new URL(hdr);
      if ((u.protocol === 'http:' || u.protocol === 'https:') && !LOOPBACK_ORIGIN_RE.test(u.origin)) {
        return appendSafeParams(u.origin, buildParamsForHost(u.hostname));
      }
    } catch {
      // Ignore malformed header.
    }
  }

  // 4. WorkBuddy cloud runtime fallback (when proxy rewrites Host to 127.0.0.1 and strips Origin/Referer).
  // Never let container-internal LAN IP (originSource === 'lan-auto') override DEPLOY_ORIGIN!
  if (isWorkbuddyCloud) {
    const targetOrigin = originSource === 'env' && explicitOrigin && !LOOPBACK_ORIGIN_RE.test(explicitOrigin)
      ? explicitOrigin
      : DEPLOY_ORIGIN;
    let hostName = DEPLOY_HOST;
    try {
      hostName = new URL(targetOrigin).hostname;
    } catch {
      hostName = DEPLOY_HOST;
    }
    return appendSafeParams(targetOrigin, buildParamsForHost(hostName));
  }

  // 5. Local dev / custom origin / unit tests: let game.view use its configured origin
  //    (plus optional PUBLIC_SHARE_CODE / PUBLIC_SHARE_ID if configured).
  if ((publicShareCode || publicShareId) && explicitOrigin) {
    try {
      const u = new URL(explicitOrigin);
      return appendSafeParams(u.origin, { sharecode: publicShareCode, shareId: publicShareId });
    } catch {
      // Ignore invalid origin.
    }
  }
  return '';
}

const JOIN_ID_RE = /^[a-f0-9-]{24,80}$/i;

function serveStaticFile(req, res, pathname, resolvedPublicDir) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  let relativePath;
  if (decoded === '/' || decoded === '') {
    relativePath = 'index.html';
  } else if (decoded === '/host' || decoded === '/host/') {
    relativePath = 'host/index.html';
  } else if (decoded === '/play' || decoded === '/play/') {
    relativePath = 'play/index.html';
  } else if (decoded === '/solo' || decoded === '/solo/') {
    relativePath = 'solo.html';
  } else if (decoded === '/duo' || decoded === '/duo/') {
    relativePath = 'duo/index.html';
  } else {
    relativePath = decoded.replace(/^\/+/, '');
  }

  // Block hidden dotfiles or directory traversal attempts
  const segments = relativePath.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.' || seg.startsWith('.'))) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const fullPath = path.resolve(resolvedPublicDir, relativePath);
  const publicPrefix = resolvedPublicDir.endsWith(path.sep) ? resolvedPublicDir : resolvedPublicDir + path.sep;
  if (!fullPath.startsWith(publicPrefix)) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  let stat;
  try {
    stat = fs.statSync(fullPath);
  } catch {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  if (!stat.isFile()) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': stat.size,
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(fullPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Cache-Control': 'no-store' });
    }
    res.end();
  });
  stream.pipe(res);
}

/**
 * Create the HTTP server wrapping the game engine, QR endpoint, and static public/ directory.
 * @param {{
 *   game: { create: Function, join: Function, view: Function, act: Function, tick: Function },
 *   qrGenerator: (text: string) => Promise<Buffer>,
 *   publicDir: string,
 *   rateLimit?: { max?: number, windowMs?: number },
 *   now?: () => number,
 * }} options
 */
export function createHttpServer({
  game,
  opponents = null,
  qrGenerator,
  publicDir,
  rateLimit = {},
  now = () => Date.now(),
  joinUrlConfig = {},
}) {
  const resolvedPublicDir = path.resolve(publicDir);
  const resolveJoinBase = (req) => resolveJoinBaseFromRequest(req, joinUrlConfig);
  const checkCreateLimit = createRateLimiter({ max: rateLimit.createMax ?? rateLimit.max ?? 30, windowMs: rateLimit.windowMs ?? 10_000, now });
  const checkJoinLimit = createRateLimiter({ max: rateLimit.joinMax ?? rateLimit.max ?? 40, windowMs: rateLimit.windowMs ?? 10_000, now });
  const checkAiLimit = createRateLimiter({ max: rateLimit.aiMax ?? 12, windowMs: rateLimit.aiWindowMs ?? 60_000, now });
  const checkDuoAiLimit = createRateLimiter({ max: rateLimit.duoAiMax ?? 24, windowMs: rateLimit.aiWindowMs ?? 60_000, now });
  const checkAutoAiStartLimit = createRateLimiter({ max: rateLimit.autoAiMax ?? 15, windowMs: rateLimit.aiWindowMs ?? 60_000, now });

  async function handler(req, res) {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = urlObj.pathname;

      // API Routes
      if (pathname.startsWith('/api/')) {
        // GET /api/ai/status — safe public check (never exposes apiKey)
        if (pathname === '/api/ai/status') {
          if (method !== 'GET') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          const status = typeof opponents?.getAiStatus === 'function'
            ? opponents.getAiStatus()
            : { configured: false, source: 'none', model: null, endpointHost: null, keyless: false };
          sendJson(res, 200, status);
          return;
        }

        // POST /api/ai/test — test host-configured or env AI endpoint
        if (pathname === '/api/ai/test') {
          if (method !== 'POST') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          if (!checkAiLimit(getClientIp(req))) {
            throw makeHttpError(429, 'RATE_LIMIT', 'AI 测试过于频繁，请稍后再试');
          }
          const body = await readJsonBody(req);
          if (typeof opponents?.testConnection !== 'function') {
            sendJson(res, 200, { ok: false, error: '当前服务端不支持在线测试' });
            return;
          }
          const resTest = await opponents.testConnection(body?.aiConfig || body);
          sendJson(res, 200, resTest);
          return;
        }

        // POST /api/ai/generate-question — live AI real-time prompt generation
        if (pathname === '/api/ai/generate-question') {
          if (method !== 'POST') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          if (!checkAiLimit(getClientIp(req))) {
            throw makeHttpError(429, 'RATE_LIMIT', 'AI 出题过于频繁，请稍后再试');
          }
          const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
          if (typeof opponents?.generateQuestion !== 'function') {
            sendJson(res, 200, { ok: false, source: 'preset', reason: '当前服务端不支持 AI 出题', question: null });
            return;
          }
          const gen = await opponents.generateQuestion({
            theme: typeof body?.theme === 'string' ? body.theme : 'party',
            format: body?.format === 'draw' ? 'draw' : 'text',
            recentQuestions: Array.isArray(body?.recentQuestions) ? body.recentQuestions.slice(-15) : [],
            aiConfig: body?.aiConfig || null,
          });
          sendJson(res, 200, gen);
          return;
        }

        // /api/duo/* — Instant 2-Player LLM Playground endpoints (rate-limited, smooth preset fallback)
        if (pathname.startsWith('/api/duo/')) {
          if (method !== 'POST') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          if (!checkDuoAiLimit(getClientIp(req))) {
            throw makeHttpError(429, 'RATE_LIMIT', '双人 AI 互动过于频繁，请稍候几秒再试');
          }
          const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
          const aiConfig = body?.aiConfig || null;

          if (pathname === '/api/duo/prompt') {
            const out = await opponents.runDuoPrompt({
              gameType: typeof body?.gameType === 'string' ? body.gameType : 'duel',
              recent: Array.isArray(body?.recent) ? body.recent.slice(-12) : [],
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/duel-judge') {
            if (!body?.p1Text || !body?.p2Text) {
              throw makeHttpError(400, 'INVALID', '两位玩家都需要填写回答才能开庭裁决');
            }
            const out = await opponents.runDuoDuelJudge({
              prompt: body.prompt,
              p1Name: body.p1Name,
              p1Text: body.p1Text,
              p2Name: body.p2Name,
              p2Text: body.p2Text,
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/mimic-generate') {
            if (!body?.realClue) {
              throw makeHttpError(400, 'INVALID', '请先写下一条真实线索');
            }
            const out = await opponents.runDuoMimicGenerate({
              prompt: body.prompt,
              p1Name: body.p1Name,
              p2Name: body.p2Name,
              realClue: body.realClue,
              fakeCount: body.fakeCount,
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/telepathy-judge') {
            if (!body?.p1Text || !body?.p2Text) {
              throw makeHttpError(400, 'INVALID', '两位玩家都需要写下第一反应词');
            }
            const out = await opponents.runDuoTelepathyJudge({
              prompt: body.prompt,
              p1Name: body.p1Name,
              p1Text: body.p1Text,
              p2Name: body.p2Name,
              p2Text: body.p2Text,
              round: body.round,
              prevPair: body.prevPair,
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/story-direct') {
            if (!body?.p1Action || !body?.p2Action) {
              throw makeHttpError(400, 'INVALID', '两位玩家都需要提交本章节行动');
            }
            const out = await opponents.runDuoStoryDirect({
              scene: body.scene,
              history: body.history,
              p1Name: body.p1Name,
              p1Action: body.p1Action,
              p2Name: body.p2Name,
              p2Action: body.p2Action,
              chapter: body.chapter,
              hp: body.hp,
              progress: body.progress,
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/bomb-start') {
            const out = await opponents.runDuoBombStart({
              recent: Array.isArray(body?.recent) ? body.recent.slice(-8) : [],
              aiConfig,
            });
            sendJson(res, 200, out);
            return;
          }

          if (pathname === '/api/duo/bomb-step') {
            if (!body?.secretToken || !body?.word) {
              throw makeHttpError(400, 'INVALID', '缺少雷区令牌或提交词');
            }
            const out = await opponents.runDuoBombStep({
              secretToken: body.secretToken,
              word: body.word,
              usedWords: Array.isArray(body.usedWords) ? body.usedWords.slice(-30) : [],
              round: body.round,
              aiConfig,
            });
            sendJson(res, out.ok ? 200 : 400, out);
            return;
          }

          throw makeHttpError(404, 'ROOM_NOT_FOUND', '未知的双人小游戏接口');
        }

        // POST /api/solo/interrogate — Live DeepSeek Human Verification Examiner
        if (pathname === '/api/solo/interrogate') {
          if (method !== 'POST') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          if (!checkDuoAiLimit(`${getClientIp(req)}:solo`)) {
            throw makeHttpError(429, 'RATE_LIMIT', '审讯官正在喝咖啡，请稍候几秒再试');
          }
          const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
          const action = body?.action === 'reply' ? 'reply' : 'start';
          if (action === 'reply' && !String(body?.userReply || '').trim()) {
            throw makeHttpError(400, 'INVALID', '请先写下你的回答再提交给审查官');
          }
          const out = await opponents.runSoloInterrogate({
            persona: typeof body?.persona === 'string' ? body.persona : 'roast',
            action,
            history: Array.isArray(body?.history) ? body.history.slice(-10) : [],
            userReply: body?.userReply || '',
            trustScore: body?.trustScore ?? 50,
            round: body?.round ?? 1,
            aiConfig: body?.aiConfig || null,
          });
          sendJson(res, 200, out);
          return;
        }

        // POST /api/rooms
        if (pathname === '/api/rooms') {
          if (method !== 'POST') {
            throw makeHttpError(400, 'INVALID', '不支持的请求方法');
          }
          if (!checkCreateLimit(getClientIp(req))) {
            throw makeHttpError(429, 'RATE_LIMIT', '创建房间过于频繁，请稍后再试');
          }
          const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
          const result = game.create(body);
          sendJson(res, 200, result);
          return;
        }

        // /api/rooms/:code/(join|view|act|react|ai-assist|qr)
        const match = pathname.match(/^\/api\/rooms\/([^/]+)\/(join|view|act|react|ai-assist|qr)$/);
        if (match) {
          let code;
          try {
            code = decodeURIComponent(match[1]);
          } catch {
            throw makeHttpError(400, 'INVALID', '无效的房间码');
          }
          const sub = match[2];

          if (sub === 'join') {
            if (method !== 'POST') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            if (!checkJoinLimit(`${getClientIp(req)}:${code}`)) {
              throw makeHttpError(429, 'RATE_LIMIT', '加入请求过于频繁，请稍后再试');
            }
            const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
            const joinId = body?.joinId;
            // Dedupe weak-network retries: the same joinId always maps back to
            // the same seat, so a lost receipt can never occupy two seats.
            if (typeof joinId === 'string' && JOIN_ID_RE.test(joinId)) {
              const room = typeof game.room === 'function' ? game.room(code) : null;
              if (room) {
                const previous = [...room.players.values()].find((p) => p.joinId === joinId);
                if (previous) {
                  sendJson(res, 200, { code: room.code, token: previous.token });
                  return;
                }
                const result = game.join(code);
                const fresh = room.players.get(result.token);
                if (fresh) fresh.joinId = joinId;
                sendJson(res, 200, result);
                return;
              }
            }
            const result = game.join(code);
            sendJson(res, 200, result);
            return;
          }

          if (sub === 'view') {
            if (method !== 'GET') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            const token = extractBearerToken(req);
            if (!token) {
              throw makeHttpError(401, 'UNAUTHORIZED', '缺少授权凭证');
            }
            const data = game.view(code, token, resolveJoinBase(req));
            sendJson(res, 200, data);
            return;
          }

          if (sub === 'act') {
            if (method !== 'POST') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            const token = extractBearerToken(req);
            if (!token) {
              throw makeHttpError(401, 'UNAUTHORIZED', '缺少授权凭证');
            }
            const body = await readJsonBody(req, MAX_ACT_BODY_BYTES);
            // Leave is a LOBBY-only seat release, handled here (outside the
            // engine's strict action envelope) just like the Worker build.
            if (body?.type === 'leave' && typeof game.room === 'function') {
              const room = game.room(code);
              const current = room ? game.view(code, token, resolveJoinBase(req)) : null;
              if (!room || current?.phase !== 'LOBBY' || current?.game !== body.game || !current?.me) {
                throw makeHttpError(409, 'STALE', '请刷新后重试');
              }
              room.players.delete(token);
              room.rev += 1;
              room.lastActiveMs = now();
              sendJson(res, 200, { ok: true, rev: room.rev });
              return;
            }
            let injectedQuestion = null;
            if (
              body?.type === 'start' &&
              typeof game.room === 'function' &&
              typeof opponents?.generateQuestion === 'function'
            ) {
              const room = game.room(code);
              if (
                room &&
                token === room.hostToken &&
                room.phase === 'LOBBY' &&
                room.game === body.game &&
                room.players.size >= room.minPlayers &&
                room.autoAiQuestion &&
                room.mode === 'live' &&
                !room.customPrompt &&
                !room.fixedDeckId &&
                checkAutoAiStartLimit(getClientIp(req))
              ) {
                try {
                  const gen = await opponents.generateQuestion({
                    theme: room.aiTheme || (room.variant === 'couple' ? 'couple' : 'party'),
                    format: room.format,
                    recentQuestions: room.recentQuestions,
                    aiConfig: room.aiConfig,
                  });
                  if (gen?.ok && gen.question) {
                    injectedQuestion = gen.question;
                  }
                } catch {
                  // Seamless fallback to local high-quality bank
                }
              }
            }
            const result = game.act(code, token, body, { injectedQuestion });
            sendJson(res, 200, result);
            return;
          }

          if (sub === 'react') {
            if (method !== 'POST') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            const token = extractBearerToken(req);
            if (!token) {
              throw makeHttpError(401, 'UNAUTHORIZED', '缺少授权凭证');
            }
            const body = await readJsonBody(req);
            if (typeof game.react !== 'function') {
              throw makeHttpError(400, 'INVALID', '当前房间不支持弹幕');
            }
            const resReact = game.react(code, token, body?.reactionId);
            sendJson(res, 200, resReact);
            return;
          }

          if (sub === 'ai-assist') {
            if (method !== 'POST') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            const token = extractBearerToken(req);
            if (!token) {
              throw makeHttpError(401, 'UNAUTHORIZED', '缺少授权凭证');
            }
            if (!checkDuoAiLimit(`${getClientIp(req)}:assist`)) {
              throw makeHttpError(429, 'RATE_LIMIT', 'AI 灵感请求过于频繁，请稍后再试');
            }
            await readJsonBody(req);
            if (typeof game.assistWrite !== 'function') {
              throw makeHttpError(503, 'UNAVAILABLE', '当前房间不支持灵感助手');
            }
            const resAssist = await game.assistWrite(code, token);
            sendJson(res, 200, resAssist);
            return;
          }

          if (sub === 'qr') {
            if (method !== 'GET') {
              throw makeHttpError(400, 'INVALID', '不支持的请求方法');
            }
            const token = extractBearerToken(req);
            if (!token) {
              throw makeHttpError(401, 'UNAUTHORIZED', '缺少主持人凭证');
            }
            // Contract 02: GET qr must call view first to confirm no `me` (host only), then read joinUrl.
            const viewData = game.view(code, token, resolveJoinBase(req));
            if ('me' in viewData) {
              throw makeHttpError(403, 'FORBIDDEN', '仅主持人可获取房间二维码');
            }
            const png = await qrGenerator(viewData.joinUrl);
            res.writeHead(200, {
              'Content-Type': 'image/png',
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
              'Content-Length': png.length,
            });
            res.end(png);
            return;
          }
        }

        throw makeHttpError(404, 'ROOM_NOT_FOUND', '未找到请求的接口');
      }

      // Static routes (GET / HEAD only)
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      serveStaticFile(req, res, pathname, resolvedPublicDir);
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, err);
      } else {
        res.end();
      }
    }
  }

  const server = http.createServer((req, res) => {
    handler(req, res);
  });

  return { server, handler };
}
