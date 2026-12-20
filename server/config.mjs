import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');

/**
 * Minimal zero-dependency .env parser. Does not overwrite existing env vars.
 * @param {string} envPath
 * @param {Record<string, string | undefined>} targetEnv
 */
export function loadDotEnv(envPath = path.join(PROJECT_ROOT, '.env'), targetEnv = process.env) {
  if (!fs.existsSync(envPath)) return;
  let content = '';
  try {
    content = fs.readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
}

/**
 * Best-effort detection of a non-loopback IPv4 LAN address for mobile QR hints.
 * @returns {string | null}
 */
export function detectLanIpv4() {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      if (!addr || addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;
      const lower = name.toLowerCase();
      // Prefer Wi-Fi / Ethernet over virtual / proxy adapters.
      const isVirtual = /vethernet|vmware|virtualbox|wsl|docker|mihomo|clash|tun|tap|loopback/i.test(lower)
        || addr.address.startsWith('198.18.');
      const isPrivate =
        addr.address.startsWith('192.168.') ||
        addr.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(addr.address);
      const score = (isVirtual ? 0 : 10) + (isPrivate ? 5 : 1);
      candidates.push({ address: addr.address, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.length > 0 ? candidates[0].address : null;
}

const SAFE_SHARE_VALUE_RE = /^[A-Za-z0-9_-]{1,128}$/;
const FORBIDDEN_JOIN_QUERY_KEYS = new Set([
  'code',
  'token',
  'hosttoken',
  'playertoken',
  'session',
  'sessiontoken',
  'auth',
  'authorization',
  'apikey',
  'key',
  'secret',
  'password',
  'bearer',
]);

/**
 * Sanitize a configured public player entry URL (e.g. PUBLIC_PLAYER_URL).
 * Keeps origin, path (defaulting `/` to `/play`), and safe public share params,
 * while strictly stripping room codes and any token/secret query parameters.
 * @param {string} rawUrl
 * @returns {string}
 */
export function sanitizePublicPlayerBaseUrl(rawUrl) {
  const input = String(rawUrl ?? '').trim();
  if (!input) return '';
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  parsed.username = '';
  parsed.password = '';
  parsed.hash = '';
  if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/play';
  }
  const cleanParams = new URLSearchParams();
  for (const [k, v] of parsed.searchParams.entries()) {
    if (FORBIDDEN_JOIN_QUERY_KEYS.has(k.toLowerCase())) continue;
    cleanParams.append(k, v);
  }
  parsed.search = cleanParams.toString();
  return parsed.toString();
}

/**
 * Build a safe player join URL for both `/view` (`joinUrl`) and `/qr` PNG encoding.
 * Preserves public platform share parameters (such as `sharecode` / `shareId`),
 * sets the 6-digit room `code`, and guarantees no host/player tokens are ever included.
 * @param {string} baseOrOrigin
 * @param {string} code
 * @param {{ shareParams?: Record<string, string | null | undefined> }} [options]
 * @returns {string}
 */
export function buildPlayerJoinUrl(baseOrOrigin, code, { shareParams } = {}) {
  const safeCode = String(code ?? '').trim();
  const rawBase = String(baseOrOrigin ?? '').trim();
  if (!rawBase) {
    const params = new URLSearchParams();
    params.set('code', safeCode);
    if (shareParams && typeof shareParams === 'object') {
      for (const [k, v] of Object.entries(shareParams)) {
        if (!v || FORBIDDEN_JOIN_QUERY_KEYS.has(k.toLowerCase())) continue;
        params.set(k, String(v));
      }
    }
    return `/play?${params.toString()}`;
  }

  let parsed;
  try {
    parsed = new URL(rawBase);
  } catch {
    return `${rawBase.replace(/\/+$/, '')}/play?code=${encodeURIComponent(safeCode)}`;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `/play?code=${encodeURIComponent(safeCode)}`;
  }

  parsed.username = '';
  parsed.password = '';
  parsed.hash = '';
  if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/play';
  }

  const ordered = new URLSearchParams();
  ordered.set('code', safeCode);

  for (const [k, v] of parsed.searchParams.entries()) {
    if (FORBIDDEN_JOIN_QUERY_KEYS.has(k.toLowerCase())) continue;
    ordered.append(k, v);
  }

  if (shareParams && typeof shareParams === 'object') {
    for (const [k, v] of Object.entries(shareParams)) {
      if (!v || FORBIDDEN_JOIN_QUERY_KEYS.has(k.toLowerCase())) continue;
      if (!ordered.has(k)) {
        ordered.set(k, String(v));
      }
    }
  }

  parsed.search = ordered.toString();
  return parsed.toString();
}

function sanitizeShareParamValue(val) {
  const trimmed = String(val ?? '').trim();
  return SAFE_SHARE_VALUE_RE.test(trimmed) ? trimmed : '';
}

/**
 * Load runtime configuration from environment (+ optional .env file).
 * @param {Record<string, string | undefined>} [env]
 * @param {{ loadFile?: boolean }} [options]
 */
export function loadConfig(env = process.env, { loadFile = true } = {}) {
  const merged = { ...env };
  if (loadFile) {
    loadDotEnv(path.join(PROJECT_ROOT, '.env'), merged);
  }

  const parsedPort = Number.parseInt(merged.PORT || '3000', 10);
  const port = Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535 ? parsedPort : 3000;
  const host = (merged.HOST || '0.0.0.0').trim() || '0.0.0.0';

  const rawOrigin = (merged.PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
  const publicPlayerUrl = sanitizePublicPlayerBaseUrl(merged.PUBLIC_PLAYER_URL || '');
  const publicShareCode = sanitizeShareParamValue(merged.PUBLIC_SHARE_CODE || merged.WORKBUDDY_SHARE_CODE || '');
  const publicShareId = sanitizeShareParamValue(merged.PUBLIC_SHARE_ID || merged.WORKBUDDY_SHARE_ID || '');
  const isWorkbuddyCloud = Boolean(
    (merged.WORKBUDDY_AI_ENDPOINT || '').trim()
    || (merged.WORKBUDDY_AI_PUBLISHABLE_KEY || '').trim()
    || (merged.WORKBUDDY_SHARE_CODE || '').trim(),
  );

  const detectedIp = detectLanIpv4();
  const effectivePort = port === 0 ? 3000 : port;
  const publicOrigin = rawOrigin || (detectedIp ? `http://${detectedIp}:${effectivePort}` : `http://127.0.0.1:${effectivePort}`);
  const originSource = publicPlayerUrl
    ? 'player-url-env'
    : rawOrigin
      ? 'env'
      : detectedIp
        ? 'lan-auto'
        : 'loopback-fallback';

  return {
    port,
    host,
    publicOrigin,
    publicPlayerUrl,
    publicShareCode,
    publicShareId,
    isWorkbuddyCloud,
    originSource,
    env: merged,
    publicDir: path.join(PROJECT_ROOT, 'public'),
  };
}
