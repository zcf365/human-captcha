/**
 * Private fixture preview server (DEV ONLY — never mounted by production server/index.mjs).
 * Lets Subagent B (/play) and D (/host) preview all 6 game phases with example.json before full integration.
 *
 * Usage: node tests/fixtures/fixture-server.mjs [port]
 * Switch phase via query string or POST /__fixture/phase { phase: "LOBBY"|"WRITE"|"GUESS"|"FOLLOW"|"VOTE"|"REVEAL", seat?: "A" }
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createQrGenerator } from '../../server/qr.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const example = JSON.parse(fs.readFileSync(path.join(__dirname, 'example.json'), 'utf8'));
const generateQr = createQrGenerator();

const PORT = Number(process.argv[2] || process.env.FIXTURE_PORT || 3099);

let currentPhase = 'GUESS';
let currentSeat = 'A';
let joinedCount = 4;
let submitted = false;
let playerText = null;
let playerDetail = null;
let playerGuess = null;
let playerTargets = null;
let rev = 7;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function buildView(isPlayer) {
  const nowMs = Date.now();
  const base = {
    code: example.hostGuess.code,
    joinUrl: `http://127.0.0.1:${PORT}/play?code=${example.hostGuess.code}`,
    game: 1,
    rev,
    pace: 'stage',
    phase: currentPhase,
    nowMs,
    deadlineMs: currentPhase === 'LOBBY' || currentPhase === 'REVEAL' ? null : nowMs + 18_000,
    joined: joinedCount,
    mode: 'preset',
    question: currentPhase === 'LOBBY' ? null : example.hostVote.question,
    followUp: ['FOLLOW', 'VOTE', 'REVEAL'].includes(currentPhase) ? example.hostVote.followUp : null,
    cards:
      currentPhase === 'LOBBY' || currentPhase === 'WRITE'
        ? []
        : currentPhase === 'GUESS' || currentPhase === 'FOLLOW'
          ? example.hostGuess.cards
          : example.hostVote.cards,
    result: currentPhase === 'REVEAL' ? example.hostReveal.result : null,
  };

  if (isPlayer) {
    base.me = {
      seat: currentPhase === 'LOBBY' ? null : currentSeat,
      submitted: currentPhase === 'LOBBY' || currentPhase === 'REVEAL' ? false : submitted,
      text: playerText ?? (['GUESS', 'FOLLOW', 'VOTE', 'REVEAL'].includes(currentPhase) ? example.playerAVote.me.text : null),
      detail: playerDetail ?? (['VOTE', 'REVEAL'].includes(currentPhase) ? example.playerAVote.me.detail : null),
      guess: playerGuess ?? (['FOLLOW', 'VOTE', 'REVEAL'].includes(currentPhase) ? example.playerAVote.me.guess : null),
      targets: playerTargets ?? (currentPhase === 'REVEAL' ? example.playerAVote.me.targets : null),
      hits: currentPhase === 'REVEAL' ? 1 : null,
    };
  }
  return base;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (p === '/__fixture/phase' && req.method === 'POST') {
    const body = await readBody(req);
    if (body.phase) currentPhase = body.phase;
    if (body.seat) currentSeat = body.seat;
    if (typeof body.joined === 'number') joinedCount = body.joined;
    submitted = false;
    rev += 1;
    sendJson(res, 200, { ok: true, phase: currentPhase, rev });
    return;
  }

  if (p === '/api/rooms' && req.method === 'POST') {
    currentPhase = 'LOBBY';
    joinedCount = 4;
    rev += 1;
    sendJson(res, 200, { code: example.hostGuess.code, token: 'fixture_host_token' });
    return;
  }

  if (/^\/api\/rooms\/[^/]+\/join$/.test(p) && req.method === 'POST') {
    sendJson(res, 200, { code: example.hostGuess.code, token: 'fixture_player_token' });
    return;
  }

  if (/^\/api\/rooms\/[^/]+\/view$/.test(p) && req.method === 'GET') {
    const auth = req.headers.authorization || '';
    const isPlayer = auth.includes('fixture_player_token');
    sendJson(res, 200, buildView(isPlayer));
    return;
  }

  if (/^\/api\/rooms\/[^/]+\/act$/.test(p) && req.method === 'POST') {
    const body = await readBody(req);
    if (body.type === 'start') { currentPhase = 'WRITE'; submitted = false; rev += 1; }
    else if (body.type === 'rematch') { currentPhase = 'LOBBY'; submitted = false; rev += 1; }
    else if (body.type === 'reset') { currentPhase = 'LOBBY'; joinedCount = 0; rev += 1; }
    else if (body.type === 'write') { playerText = body.text; submitted = true; }
    else if (body.type === 'guess') { playerGuess = { target: body.target, reason: body.reason }; submitted = true; }
    else if (body.type === 'follow') { playerDetail = body.text; submitted = true; }
    else if (body.type === 'vote') { playerTargets = body.targets; submitted = true; }
    sendJson(res, 200, { ok: true, rev });
    return;
  }

  if (/^\/api\/rooms\/[^/]+\/qr$/.test(p) && req.method === 'GET') {
    const png = await generateQr(`http://127.0.0.1:${PORT}/play?code=${example.hostGuess.code}`);
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    res.end(png);
    return;
  }

  let rel = p === '/' ? 'index.html' : p === '/host' || p === '/host/' ? 'host/index.html' : p === '/play' || p === '/play/' ? 'play/index.html' : p.replace(/^\/+/, '');
  const full = path.resolve(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[fixture-server] Preview running at http://127.0.0.1:${PORT} (phase=${currentPhase})`);
});
