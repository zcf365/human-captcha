/**
 * Real 5-Browser-Context Live End-to-End Verification & Screenshot Capture
 * - Spawns a clean production `server/index.mjs` process (no mocks, no fixture server)
 * - Launches real Microsoft Edge (headless CDP) with 5 isolated BrowserContexts:
 *     1x Host Big Screen (1280x720)
 *     2x Mobile Players  (360x800)
 *     2x Mobile Players  (390x844)
 * - Plays a complete real-time 70-second stage game from LOBBY -> WRITE -> GUESS -> FOLLOW -> VOTE -> REVEAL -> REMATCH
 * - Verifies T01, T02, T03, T10 (reload mid-game), T12 (1280x720 layout, no overlap, reduced-motion), T13 (zero external network calls)
 * - Saves clean live-integration screenshots into docs/screens/
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const SCREENS_DIR = path.join(PROJECT_ROOT, 'docs', 'screens');
fs.mkdirSync(SCREENS_DIR, { recursive: true });

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

function findBrowserExe() {
  for (const p of EDGE_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Microsoft Edge or Google Chrome executable not found.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', (e) => reject(new Error(`CDP WS error: ${e.message || 'failed'}`)), { once: true });
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.id) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            if (msg.error) entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
            else entry.resolve(msg.result);
          }
        } else if (msg.method) {
          const key = `${msg.sessionId || ''}:${msg.method}`;
          const fns = this.listeners.get(key) || [];
          for (const fn of fns) fn(msg.params, msg.sessionId);
          const anyFns = this.listeners.get(`*:${msg.method}`) || [];
          for (const fn of anyFns) fn(msg.params, msg.sessionId);
        }
      });
    });
  }

  on(sessionId, method, fn) {
    const key = `${sessionId || ''}:${method}`;
    const arr = this.listeners.get(key) || [];
    arr.push(fn);
    this.listeners.set(key, arr);
  }

  send(method, params = {}, sessionId = undefined) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject, method });
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

class PageSession {
  constructor(cdp, name, { width, height, mobile = false }) {
    this.cdp = cdp;
    this.name = name;
    this.width = width;
    this.height = height;
    this.mobile = mobile;
    this.browserContextId = null;
    this.targetId = null;
    this.sessionId = null;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.externalUrls = [];
  }

  async init(allowedOrigin) {
    const { browserContextId } = await this.cdp.send('Target.createBrowserContext', { disposeOnDetach: true });
    this.browserContextId = browserContextId;
    const { targetId } = await this.cdp.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
      width: this.width,
      height: this.height,
    });
    this.targetId = targetId;
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    this.sessionId = sessionId;

    await this.cdp.send('Page.enable', {}, sessionId);
    await this.cdp.send('Runtime.enable', {}, sessionId);
    await this.cdp.send('Network.enable', {}, sessionId);
    await this.cdp.send('Emulation.setDeviceMetricsOverride', {
      width: this.width,
      height: this.height,
      deviceScaleFactor: this.mobile ? 2 : 1,
      mobile: this.mobile,
    }, sessionId);

    this.cdp.on(sessionId, 'Runtime.exceptionThrown', (p) => {
      this.pageErrors.push(p.exceptionDetails?.text || 'Uncaught exception');
    });
    this.cdp.on(sessionId, 'Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(text);
      }
    });
    this.cdp.on(sessionId, 'Network.requestWillBeSent', (p) => {
      const url = p.request?.url || '';
      if (
        url &&
        !url.startsWith(allowedOrigin) &&
        !url.startsWith('blob:') &&
        !url.startsWith('data:') &&
        !url.startsWith('about:')
      ) {
        this.externalUrls.push(url);
      }
    });
  }

  async goto(url) {
    const loaded = new Promise((resolve) => {
      const done = () => resolve();
      this.cdp.on(this.sessionId, 'Page.loadEventFired', done);
      setTimeout(done, 4000);
    });
    await this.cdp.send('Page.navigate', { url }, this.sessionId);
    await loaded;
    await sleep(350);
  }

  async reload() {
    const loaded = new Promise((resolve) => {
      const done = () => resolve();
      this.cdp.on(this.sessionId, 'Page.loadEventFired', done);
      setTimeout(done, 4000);
    });
    await this.cdp.send('Page.reload', {}, this.sessionId);
    await loaded;
    await sleep(450);
  }

  async eval(expression) {
    const res = await this.cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    }, this.sessionId);
    if (res.exceptionDetails) {
      throw new Error(`[${this.name}] eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async waitFor(jsPredicate, timeoutMs = 30_000, label = 'condition') {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await this.eval(`Boolean(${jsPredicate})`);
      if (val) return true;
      await sleep(200);
    }
    const debug = await this.eval(`document.body.innerText.slice(0, 300)`);
    throw new Error(`[${this.name}] Timeout waiting for ${label}. Page text: ${debug}`);
  }

  async screenshot(filename) {
    const { data } = await this.cdp.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    }, this.sessionId);
    const outPath = path.join(SCREENS_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    return outPath;
  }

  async setReducedMotion(enabled) {
    await this.cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: enabled ? 'reduce' : 'no-preference' }],
    }, this.sessionId);
  }
}

async function waitForHttpReady(url, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const port = 3417;
  const origin = `http://127.0.0.1:${port}`;
  const debugPort = 9337;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-edge-e2e-'));

  console.log(`[E2E] Starting clean server at ${origin}...`);
  const serverProc = spawn(process.execPath, [path.join(PROJECT_ROOT, 'server', 'index.mjs')], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      PUBLIC_ORIGIN: origin,
      AI_ENDPOINT: '',
      AI_MODEL: '',
      AI_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverLogs = '';
  serverProc.stdout.on('data', (d) => { serverLogs += d.toString(); });
  serverProc.stderr.on('data', (d) => { serverLogs += d.toString(); });

  const browserExe = findBrowserExe();
  console.log(`[E2E] Launching Edge headless (${browserExe})...`);
  const browserProc = spawn(browserExe, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let cdp = null;
  const report = {
    startedAt: new Date().toISOString(),
    origin,
    screenshots: [],
    checks: {},
  };

  try {
    await waitForHttpReady(`${origin}/host`);
    await waitForHttpReady(`http://127.0.0.1:${debugPort}/json/version`);
    const versionInfo = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();

    cdp = new CdpClient(versionInfo.webSocketDebuggerUrl);
    await cdp.connect();

    // Create 5 isolated contexts: 1 Host (1280x720) + 4 Mobile (2x 360x800, 2x 390x844)
    const host = new PageSession(cdp, 'host-1280x720', { width: 1280, height: 720, mobile: false });
    const players = [
      new PageSession(cdp, 'player1-360x800', { width: 360, height: 800, mobile: true }),
      new PageSession(cdp, 'player2-390x844', { width: 390, height: 844, mobile: true }),
      new PageSession(cdp, 'player3-360x800', { width: 360, height: 800, mobile: true }),
      new PageSession(cdp, 'player4-390x844', { width: 390, height: 844, mobile: true }),
    ];

    await host.init(origin);
    for (const p of players) await p.init(origin);

    // ── STEP 1: Host creates stage room (q01, 70s) ─────────────────────
    console.log('[E2E] Opening /host and creating stage q01 room...');
    await host.goto(`${origin}/host`);
    await host.waitFor(`document.querySelector('#createRoomBtn')`, 10_000, 'createRoomBtn');
    await host.eval(`document.querySelector('#createRoomBtn').click()`);
    await host.waitFor(`document.querySelector('[data-room-code]')`, 10_000, 'room code rendered');
    await host.waitFor(`document.querySelector('.qr-frame img')?.naturalWidth > 0`, 10_000, 'QR PNG loaded');

    const roomCode = await host.eval(`document.querySelector('[data-room-code]').dataset.roomCode`);
    const joinUrl = await host.eval(`document.querySelector('.join-url-pill').textContent.trim()`);
    assert.match(roomCode, /^\d{6}$/);
    assert.equal(joinUrl, `${origin}/play?code=${roomCode}`);
    report.checks.roomCode = roomCode;
    report.checks.qrLoaded = true;
    console.log(`[E2E] Room created: ${roomCode} (${joinUrl})`);

    // ── STEP 2: 4 mobile phones join (2 via QR URL, 2 via manual code) ─
    console.log('[E2E] Joining 4 isolated mobile contexts...');
    // Players 1 & 2 simulate scanning QR (?code=XXXXXX)
    for (let i = 0; i < 2; i += 1) {
      await players[i].goto(`${origin}/play?code=${roomCode}`);
      await players[i].waitFor(`document.querySelector('button[type="submit"], #joinBtn, .btn-primary')`, 10_000, 'join button');
      await players[i].eval(`
        (() => {
          const btn = document.querySelector('button[type="submit"]') || document.querySelector('.btn-primary');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已入座') || document.body.innerText.includes('等待')`, 10_000, 'lobby joined');
    }
    // Players 3 & 4 open /play and type room code manually
    for (let i = 2; i < 4; i += 1) {
      await players[i].goto(`${origin}/play`);
      await players[i].waitFor(`document.querySelector('input')`, 10_000, 'code input');
      await players[i].eval(`
        (() => {
          const inp = document.querySelector('input');
          inp.value = ${JSON.stringify(roomCode)};
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          const btn = document.querySelector('button[type="submit"]') || document.querySelector('.btn-primary');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已入座') || document.body.innerText.includes('等待')`, 10_000, 'manual lobby joined');
    }

    // Verify Host sees 4/4 and Start button enabled
    await host.waitFor(`!document.querySelector('#startGameBtn')?.disabled`, 10_000, '4/4 start ready');
    report.screenshots.push(await host.screenshot('01-host-lobby-live.png'));
    console.log('[E2E] Captured 01-host-lobby-live.png');

    // Verify 5th player rejection via HTTP
    const fifthRes = await fetch(`${origin}/api/rooms/${roomCode}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(fifthRes.status, 409);
    report.checks.fifthPlayerRejected = true;

    // ── STEP 3: Start game -> WRITE (20s) ──────────────────────────────
    console.log('[E2E] Starting game (WRITE 20s)...');
    await host.eval(`document.querySelector('#startGameBtn').click()`);
    await host.waitFor(`document.querySelector('.write-stage')`, 10_000, 'host WRITE');

    // Long / realistic / emoji / XSS-probe answers testing T03 & T12 max-length wrapping
    const writeAnswers = [
      '就怕班里突然没人翻书，连后排风扇停了一拍的声音都清清楚楚听见了😅', // 32 chars + emoji
      '我以为包装袋已经撕开了，结果撕出一声像拉炮一样脆的二次开口',
      '<script>alert(1)</script> 同桌突然问我分不分享', // XSS plain-text check
      '前排突然回头问谁在偷偷啃海苔，全班瞬间安静了整整三秒钟不敢动',
    ];

    for (let i = 0; i < 4; i += 1) {
      await players[i].waitFor(`document.querySelector('textarea')`, 10_000, `player ${i + 1} WRITE textarea`);
      // Type into player 1 before screenshot so we show live typing + counter!
      await players[i].eval(`
        (() => {
          const ta = document.querySelector('textarea');
          ta.value = ${JSON.stringify(writeAnswers[i])};
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        })()
      `);
      if (i === 0) {
        // Check zero horizontal overflow & hidden banners at 360x800
        const mobileCheck = await players[0].eval(`({
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          netVisible: document.querySelector('#networkBanner')?.offsetHeight > 0,
          urgentVisible: document.querySelector('#urgentBanner')?.offsetHeight > 0,
        })`);
        assert.equal(mobileCheck.overflow, false, 'Mobile 360px WRITE must not overflow horizontally');
        assert.equal(mobileCheck.netVisible, false, 'Healthy network banner must stay hidden');
        assert.equal(mobileCheck.urgentVisible, false, 'Urgent banner must stay hidden when >5s remain');
        report.screenshots.push(await players[0].screenshot('02-mobile-write-live.png'));
        console.log('[E2E] Captured 02-mobile-write-live.png');
      }
      await players[i].eval(`
        (() => {
          const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('锁定回答'));
          if (!btn || btn.disabled) throw new Error('锁定回答 button missing or disabled');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已锁定')`, 10_000, `player ${i + 1} write locked`);
    }

    // Verify XSS probe did NOT execute and shows literally
    const xssLiteral = await players[2].eval(`document.body.innerText.includes('<script>alert(1)</script>')`);
    assert.equal(xssLiteral, true, 'XSS string must render literally as plain text');
    report.checks.xssPlainTextSafe = true;

    // ── STEP 4: Wait for GUESS (15s) ───────────────────────────────────
    console.log('[E2E] Waiting for GUESS phase...');
    await host.waitFor(`document.querySelectorAll('.tcard').length === 6`, 25_000, 'host GUESS 6 cards');
    const reasonLabels = ['像编的', '太工整', '纯直觉', '太会接梗'];
    const playerFirstGuesses = [];

    for (let i = 0; i < 4; i += 1) {
      await players[i].waitFor(`document.body.innerText.includes('提交初猜')`, 10_000, `player ${i + 1} GUESS`);
      // Verify own card is disabled and pick another card + reason
      const pickInfo = await players[i].eval(`
        (() => {
          const cards = [...document.querySelectorAll('[data-seat]')];
          const selfCards = cards.filter(c => c.disabled || c.getAttribute('aria-disabled') === 'true');
          const others = cards.filter(c => !c.disabled && c.getAttribute('aria-disabled') !== 'true');
          if (selfCards.length !== 1 || others.length !== 5) throw new Error('Expected 1 disabled self card and 5 selectable cards, got self=' + selfCards.length + ' others=' + others.length);
          const selfCard = selfCards[0];
          const pick = others[${i} % others.length];
          pick.click();
          return { selfSeat: selfCard.dataset.seat, pickedSeat: pick.dataset.seat };
        })()
      `);
      await sleep(150);
      await players[i].eval(`
        (() => {
          const rBtn = [...document.querySelectorAll('.reason-btn')].find(b => b.textContent.includes(${JSON.stringify(reasonLabels[i])}));
          if (!rBtn) throw new Error('Reason button missing: ' + ${JSON.stringify(reasonLabels[i])});
          rBtn.click();
        })()
      `);
      await sleep(150);
      playerFirstGuesses.push(pickInfo);

      if (i === 0) {
        const overflow = await players[0].eval(`document.documentElement.scrollWidth > window.innerWidth`);
        assert.equal(overflow, false, 'Mobile 360px GUESS must not overflow horizontally');
        report.screenshots.push(await players[0].screenshot('03-mobile-guess-live.png'));
        console.log('[E2E] Captured 03-mobile-guess-live.png');
      }

      await players[i].eval(`
        (() => {
          const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('提交初猜'));
          if (!btn || btn.disabled) throw new Error('提交初猜 button missing or disabled');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已提交') || document.body.innerText.includes('已锁定')`, 10_000, `player ${i + 1} guess submitted`);
    }
    report.checks.distinctSeatsAssigned = new Set(playerFirstGuesses.map((x) => x.selfSeat)).size === 4;
    assert.equal(report.checks.distinctSeatsAssigned, true, 'All 4 players must have 4 distinct seats');

    // ── STEP 5: Wait for FOLLOW (15s) ──────────────────────────────────
    console.log('[E2E] Waiting for FOLLOW phase...');
    await host.waitFor(`document.querySelector('.prompt-bar.is-followup')`, 20_000, 'host FOLLOW');

    const followAnswers = [
      '半块全麦面包慌忙塞回卫衣袖子里，下课摸出来全压扁了',
      '攥在手心里一直上完这节高数，最后巧克力全化在指缝里',
      '偷偷分了半根火腿肠给同桌当封口费，他差点当场笑出声',
      '夹进线代课本里压平了，晚上打开发现油渍透了整整三页',
    ];

    for (let i = 0; i < 4; i += 1) {
      await players[i].waitFor(`document.querySelector('textarea')`, 10_000, `player ${i + 1} FOLLOW textarea`);
      await players[i].eval(`
        (() => {
          const ta = document.querySelector('textarea');
          ta.value = ${JSON.stringify(followAnswers[i])};
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        })()
      `);
      if (i === 1) {
        const overflow = await players[1].eval(`document.documentElement.scrollWidth > window.innerWidth`);
        assert.equal(overflow, false, 'Mobile 390px FOLLOW must not overflow horizontally');
        report.screenshots.push(await players[1].screenshot('04-mobile-follow-live.png'));
        console.log('[E2E] Captured 04-mobile-follow-live.png');
      }
      await players[i].eval(`
        (() => {
          const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('锁定追问'));
          if (!btn || btn.disabled) throw new Error('锁定追问 button missing or disabled');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已锁定')`, 10_000, `player ${i + 1} follow locked`);
    }

    // ── STEP 6: Wait for VOTE (20s) + T10 Reload Recovery ──────────────
    console.log('[E2E] Waiting for VOTE phase...');
    await host.waitFor(`document.querySelectorAll('.tcard-detail').length === 6`, 20_000, 'host VOTE 6 details');

    // Check Host 1280x720 zero-overlap layout in VOTE (longest 2-line cards!)
    const voteLayout = await host.eval(`
      (() => {
        const rects = [...document.querySelectorAll('.tcard')].map(el => {
          const r = el.getBoundingClientRect();
          return { seat: el.dataset.seat, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        return {
          overlaps,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          scrollHeight: document.documentElement.scrollHeight,
          innerHeight: window.innerHeight,
        };
      })()
    `);
    assert.equal(voteLayout.overlaps, false, 'Host 1280x720 VOTE cards must not overlap');
    assert.equal(voteLayout.scrollWidth <= voteLayout.innerWidth, true, 'Host 1280x720 must not overflow horizontally');
    report.checks.hostVoteLayout = voteLayout;
    report.screenshots.push(await host.screenshot('06-host-vote-live.png'));
    console.log('[E2E] Captured 06-host-vote-live.png', voteLayout);

    for (let i = 0; i < 4; i += 1) {
      await players[i].waitFor(`document.body.innerText.includes('提交终票')`, 10_000, `player ${i + 1} VOTE`);
      await players[i].eval(`
        (() => {
          const cards = [...document.querySelectorAll('[data-seat]')];
          const others = cards.filter(c => !c.disabled && c.getAttribute('aria-disabled') !== 'true');
          // Deliberately pick two cards (offset so some players change mind from first guess!)
          const a = others[(${i} + 1) % others.length];
          const b = others[(${i} + 2) % others.length];
          a.click();
          b.click();
        })()
      `);
      await sleep(150);
      if (i === 0) {
        const overflow = await players[0].eval(`document.documentElement.scrollWidth > window.innerWidth`);
        assert.equal(overflow, false, 'Mobile 360px VOTE must not overflow horizontally');
        report.screenshots.push(await players[0].screenshot('05-mobile-vote-live.png'));
        console.log('[E2E] Captured 05-mobile-vote-live.png');
      }
      await players[i].eval(`
        (() => {
          const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('提交终票 2/2'));
          if (!btn || btn.disabled) throw new Error('提交终票 2/2 button missing or disabled');
          btn.click();
        })()
      `);
      await players[i].waitFor(`document.body.innerText.includes('已提交') || document.body.innerText.includes('已锁定')`, 10_000, `player ${i + 1} vote submitted`);
    }

    // T10: Reload player 1 mid-VOTE and confirm exact seat + submitted status restored without joining a new seat!
    console.log('[E2E] Testing T10: Reloading player 1 mid-VOTE...');
    const seatBeforeReload = playerFirstGuesses[0].selfSeat;
    await players[0].reload();
    await players[0].waitFor(`document.body.innerText.includes(${JSON.stringify('你是 ' + seatBeforeReload)})`, 10_000, 'player 1 seat restored after reload');
    const submittedRestored = await players[0].eval(`document.body.innerText.includes('已提交') || document.body.innerText.includes('已锁定') || document.body.innerText.includes('揭晓')`);
    assert.equal(submittedRestored, true, 'Reloaded player must preserve submitted state');
    report.checks.reloadSessionRestored = true;

    // ── STEP 7: Wait for REVEAL + 3-second Choreography ────────────────
    console.log('[E2E] Waiting for REVEAL phase & 3-second reveal choreography...');
    await host.waitFor(`document.querySelector('.cards-stage.reveal-step-1, .cards-stage.reveal-step-2, .cards-stage.reveal-step-3')`, 25_000, 'host REVEAL started');
    // Wait for step 3 completion (after 2.25s choreography)
    await host.waitFor(`document.querySelector('.cards-stage.reveal-step-3') && document.querySelector('#rematchBtn')`, 8_000, 'host REVEAL step 3');
    await sleep(450);

    const revealLayout = await host.eval(`
      (() => {
        const rects = [...document.querySelectorAll('.tcard')].map(el => {
          const r = el.getBoundingClientRect();
          return { seat: el.dataset.seat, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        });
        let overlaps = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
              overlaps = true;
            }
          }
        }
        const summaryRect = document.querySelector('.reveal-summary')?.getBoundingClientRect();
        return {
          overlaps,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          scrollHeight: document.documentElement.scrollHeight,
          innerHeight: window.innerHeight,
          summaryBottom: summaryRect ? Math.round(summaryRect.bottom) : null,
          summaryVisibleAboveFold: Boolean(summaryRect && summaryRect.bottom <= window.innerHeight + 1),
          summaryText: document.querySelector('.reveal-summary')?.innerText || '',
        };
      })()
    `);
    assert.equal(revealLayout.overlaps, false, 'Host 1280x720 REVEAL cards must not overlap');
    assert.equal(revealLayout.scrollWidth <= revealLayout.innerWidth, true);
    assert.equal(revealLayout.summaryVisibleAboveFold, true, `Host REVEAL summary must fit above 720px fold (bottom=${revealLayout.summaryBottom})`);
    report.checks.hostRevealLayout = revealLayout;
    report.screenshots.push(await host.screenshot('07-host-reveal-live.png'));
    console.log('[E2E] Captured 07-host-reveal-live.png', {
      overlaps: revealLayout.overlaps,
      size: `${revealLayout.scrollWidth}x${revealLayout.scrollHeight}`,
    });

    // Capture mobile reveal screenshot on Player 2 (390x844)
    await players[1].waitFor(`document.body.innerText.includes('再来一局')`, 10_000, 'mobile REVEAL');
    const mobileRevealOverflow = await players[1].eval(`document.documentElement.scrollWidth > window.innerWidth`);
    assert.equal(mobileRevealOverflow, false, 'Mobile 390px REVEAL must not overflow horizontally');
    report.screenshots.push(await players[1].screenshot('08-mobile-reveal-live.png'));
    console.log('[E2E] Captured 08-mobile-reveal-live.png');

    // T12 Reduced-motion check: enable prefers-reduced-motion, reload host in REVEAL -> immediately hits step 3!
    await host.setReducedMotion(true);
    await host.reload();
    await host.waitFor(`document.querySelector('.cards-stage.reveal-step-3')`, 4_000, 'reduced motion instant step 3');
    report.checks.reducedMotionInstantReveal = true;
    await host.setReducedMotion(false);

    // ── STEP 8: Host clicks Rematch -> Game 2 LOBBY preserves all 4 players ──
    console.log('[E2E] Clicking Rematch for Game 2...');
    await host.eval(`document.querySelector('#rematchBtn').click()`);
    await host.waitFor(`document.querySelector('#roomMetaBadge')?.textContent.includes('第 2 局')`, 10_000, 'host Game 2 LOBBY');
    await host.waitFor(`!document.querySelector('#startGameBtn')?.disabled`, 10_000, '4/4 preserved after rematch');
    await players[0].waitFor(`document.body.innerText.includes('等待') || document.body.innerText.includes('4 / 4') || document.body.innerText.includes('4/4')`, 10_000, 'player 1 returned to LOBBY');
    report.checks.rematchPreservedAllPlayers = true;

    // ── FINAL AUDIT: Zero JS errors & Zero external requests across all 5 browsers ──
    const allPages = [host, ...players];
    for (const p of allPages) {
      assert.deepEqual(p.pageErrors, [], `[${p.name}] uncaught page errors: ${p.pageErrors.join('; ')}`);
      assert.deepEqual(p.consoleErrors, [], `[${p.name}] console errors: ${p.consoleErrors.join('; ')}`);
      assert.deepEqual(p.externalUrls, [], `[${p.name}] unexpected external URLs: ${p.externalUrls.join(', ')}`);
    }
    report.checks.zeroConsoleErrors = true;
    report.checks.zeroExternalRequests = true;
    report.passed = true;

    console.log('\n=== LIVE 5-BROWSER E2E VERIFICATION PASSED ===');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp?.close();
    try { browserProc.kill(); } catch { /* ignore */ }
    try { serverProc.kill(); } catch { /* ignore */ }
    await sleep(300);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main().catch((err) => {
  console.error('\n[E2E FAILED]', err);
  process.exit(1);
});
