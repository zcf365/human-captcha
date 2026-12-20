import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URL = pathToFileURL(
  path.resolve(__dirname, '..', '..', 'public', 'play', 'app.js')
).href;
const EXAMPLE_PATH = path.resolve(__dirname, '..', 'fixtures', 'example.json');
const example = JSON.parse(fs.readFileSync(EXAMPLE_PATH, 'utf8'));

/**
 * Minimal realistic DOM + Window sandbox to run the actual public/play/app.js + public/shared/api.js.
 */
function createDomHarness({ url = 'http://127.0.0.1:3000/play', initialStorage = {}, fetchHandler }) {
  class FakeClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    _syncFromString(str) {
      this._set = new Set(String(str || '').split(/\s+/).filter(Boolean));
    }
    add(...cls) {
      for (const c of cls) if (c) this._set.add(c);
    }
    remove(...cls) {
      for (const c of cls) this._set.delete(c);
    }
    toggle(c, force) {
      if (force === undefined) {
        if (this._set.has(c)) {
          this._set.delete(c);
          return false;
        }
        this._set.add(c);
        return true;
      }
      if (force) this._set.add(c);
      else this._set.delete(c);
      return Boolean(force);
    }
    contains(c) {
      return this._set.has(c);
    }
    toString() {
      return [...this._set].join(' ');
    }
  }

  class FakeNode {
    constructor(tagName) {
      this.tagName = tagName ? tagName.toUpperCase() : '#TEXT';
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.listeners = new Map();
      this.style = {
        _props: new Map(),
        setProperty(k, v) {
          this._props.set(k, v);
        },
      };
      this.classList = new FakeClassList(this);
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.type = '';
      this.rows = 0;
      this.placeholder = '';
      this.id = '';
      this._text = '';
    }
    get className() {
      return this.classList.toString();
    }
    set className(val) {
      this.classList._syncFromString(val);
    }
    get textContent() {
      if (this.tagName === '#TEXT') return this._text;
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join('');
    }
    set textContent(val) {
      this.children = [];
      this._text = String(val ?? '');
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      for (const n of nodes) {
        if (n) this.appendChild(n);
      }
    }
    setAttribute(k, v) {
      const val = String(v);
      this.attributes.set(k, val);
      if (k === 'id') this.id = val;
      if (k === 'class') this.className = val;
    }
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    dispatch(ev, extra = {}) {
      if (this.disabled && ev === 'click') return;
      const list = this.listeners.get(ev) || [];
      const eventObj = {
        type: ev,
        target: this,
        preventDefault() {},
        ...extra,
      };
      for (const fn of list) fn(eventObj);
    }
    scrollIntoView() {}
  }

  const ids = [
    'app',
    'hud',
    'hud-headline',
    'hud-code',
    'hud-phase',
    'hud-mode',
    'hud-progress-track',
    'hud-progress-bar',
    'net-banner',
    'net-banner-text',
    'urgent-banner',
    'urgent-banner-text',
    'toast',
    'toast-text',
    'stage',
    'action-dock',
    'action-dock-inner',
  ];
  const byId = new Map();
  for (const id of ids) {
    const node = new FakeNode('div');
    node.id = id;
    byId.set(id, node);
  }

  const storageMap = new Map(Object.entries(initialStorage));
  const sessionStorage = {
    getItem(k) {
      return storageMap.has(k) ? storageMap.get(k) : null;
    },
    setItem(k, v) {
      storageMap.set(k, String(v));
    },
    removeItem(k) {
      storageMap.delete(k);
    },
    _map: storageMap,
  };

  let timerSeq = 1;
  const scheduledTimeouts = new Map();
  const scheduledIntervals = new Map();

  const locUrl = new URL(url);
  const location = {
    get href() {
      return locUrl.href;
    },
    get pathname() {
      return locUrl.pathname;
    },
    get search() {
      return locUrl.search;
    },
  };

  const docListeners = new Map();
  const fakeDoc = {
    visibilityState: 'visible',
    documentElement: new FakeNode('html'),
    getElementById(id) {
      return byId.get(id) || null;
    },
    createElement(tag) {
      return new FakeNode(tag);
    },
    createElementNS(_ns, tag) {
      return new FakeNode(tag);
    },
    createTextNode(text) {
      const n = new FakeNode('#TEXT');
      n._text = String(text ?? '');
      return n;
    },
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
  };

  const winListeners = new Map();
  const fakeWin = {
    sessionStorage,
    location,
    history: {
      replaceState(_s, _t, nextPath) {
        const u = new URL(nextPath, 'http://127.0.0.1:3000');
        locUrl.pathname = u.pathname;
        locUrl.search = u.search;
      },
    },
    setTimeout(fn, ms) {
      const id = timerSeq++;
      scheduledTimeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      scheduledTimeouts.delete(id);
    },
    setInterval(fn, ms) {
      const id = timerSeq++;
      scheduledIntervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      scheduledIntervals.delete(id);
    },
    addEventListener(ev, fn) {
      if (!winListeners.has(ev)) winListeners.set(ev, []);
      winListeners.get(ev).push(fn);
    },
    scrollTo() {},
  };

  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    fetch: globalThis.fetch,
  };

  globalThis.window = fakeWin;
  globalThis.document = fakeDoc;
  globalThis.fetch = async (reqUrl, opts = {}) => {
    const result = await fetchHandler(reqUrl, opts);
    if (result instanceof Error) throw result;
    const status = result.status ?? 200;
    const body = result.body ?? {};
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get(h) {
          return h.toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null;
        },
      },
      async json() {
        return body;
      },
    };
  };

  function findAll(root, predicate, acc = []) {
    if (predicate(root)) acc.push(root);
    for (const c of root.children) findAll(c, predicate, acc);
    return acc;
  }

  return {
    byId,
    sessionStorage,
    location,
    scheduledTimeouts,
    findAll,
    async flush(ticks = 6) {
      for (let i = 0; i < ticks; i += 1) {
        await new Promise((r) => setImmediate(r));
      }
    },
    async triggerNextPoll() {
      const entries = [...scheduledTimeouts.entries()];
      for (const [id, item] of entries) {
        if (item.ms >= 1000) {
          scheduledTimeouts.delete(id);
          item.fn();
          break;
        }
      }
      await this.flush();
    },
    cleanup() {
      scheduledTimeouts.clear();
      scheduledIntervals.clear();
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      globalThis.fetch = prev.fetch;
    },
  };
}

let importCounter = 0;
async function bootApp() {
  importCounter += 1;
  await import(`${APP_URL}?testRun=${importCounter}`);
}

test('App runtime (T01): QR scan with existing token restores via GET /view and never calls POST /join; 401 clears token', async () => {
  const calls = [];
  const harness = createDomHarness({
    url: 'http://127.0.0.1:3000/play?code=042517',
    initialStorage: {
      hc_player_token_042517: 'expired_tok_123',
      hc_player_active_code: '042517',
    },
    fetchHandler(reqUrl, opts) {
      calls.push({ url: reqUrl, method: opts.method || 'GET', auth: opts.headers?.Authorization });
      if (reqUrl === '/api/rooms/042517/view') {
        return {
          status: 401,
          body: { error: { code: 'UNAUTHORIZED', message: 'token expired' } },
        };
      }
      return { status: 500, body: { error: { code: 'UNEXPECTED', message: 'unexpected' } } };
    },
  });

  try {
    await bootApp();
    await harness.flush();

    // Must have attempted GET /view ONLY, zero POST /join calls!
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/rooms/042517/view');
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].auth, 'Bearer expired_tok_123');

    // Stale token cleared from sessionStorage
    assert.equal(harness.sessionStorage.getItem('hc_player_token_042517'), null);
    assert.equal(harness.sessionStorage.getItem('hc_player_active_code'), null);

    // Entry screen rendered with leading-zero code prefilled and exact expiry alert
    const stageText = harness.byId.get('stage').textContent;
    assert.ok(stageText.includes('原会话已失效，请重新入座'));
    const input = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'INPUT')[0];
    assert.equal(input.value, '042517');
  } finally {
    harness.cleanup();
  }
});

test('App runtime (T03 & T10): WRITE network drop retains draft and reuses exact actionId on retry, rendering <script> safely', async () => {
  const actPayloads = [];
  let actAttempts = 0;
  let submitted = false;
  let savedText = null;
  const xssText = '<script>alert(1)</script>😂';

  const harness = createDomHarness({
    url: 'http://127.0.0.1:3000/play?code=042517',
    initialStorage: {
      hc_player_token_042517: 'tok_write_test',
      hc_player_active_code: '042517',
    },
    fetchHandler(reqUrl, opts) {
      if (reqUrl === '/api/rooms/042517/view') {
        return {
          status: 200,
          body: {
            code: '042517',
            joinUrl: 'http://127.0.0.1:3000/play?code=042517',
            game: 1,
            rev: 3,
            pace: 'stage',
            phase: 'WRITE',
            nowMs: 1_000_000,
            deadlineMs: 1_018_000,
            joined: 4,
            mode: 'preset',
            question: '测试问题 <script>bad()</script>',
            followUp: null,
            cards: [],
            result: null,
            me: {
              seat: 'C',
              submitted,
              text: savedText,
              detail: null,
              guess: null,
              targets: null,
              hits: null,
            },
          },
        };
      }
      if (reqUrl === '/api/rooms/042517/act') {
        actAttempts += 1;
        const body = JSON.parse(opts.body);
        actPayloads.push(body);
        if (actAttempts === 1) {
          return new TypeError('Failed to fetch');
        }
        submitted = true;
        savedText = body.text;
        return { status: 200, body: { ok: true, rev: 3 } };
      }
      return { status: 404, body: { error: { code: 'ROOM_NOT_FOUND', message: '404' } } };
    },
  });

  try {
    await bootApp();
    await harness.flush();

    // HUD shows seat & countdown, zero script elements created in DOM
    assert.ok(harness.byId.get('hud-headline').textContent.includes('你是 C'));
    const scriptNodes = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'SCRIPT');
    assert.equal(scriptNodes.length, 0);

    // Type XSS + emoji text in textarea
    const textarea = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'TEXTAREA')[0];
    assert.ok(textarea);
    textarea.value = xssText;
    textarea.dispatch('input');

    // Background poll arrives while typing — MUST NOT overwrite textarea draft!
    await harness.triggerNextPoll();
    assert.equal(textarea.value, xssText);

    // First click -> simulated network failure
    const submitBtn = harness.findAll(
      harness.byId.get('action-dock-inner'),
      (n) => n.tagName === 'BUTTON'
    )[0];
    assert.equal(submitBtn.disabled, false);
    assert.equal(submitBtn.textContent, '锁定回答');
    submitBtn.dispatch('click');
    await harness.flush();

    assert.equal(actAttempts, 1);
    // Draft still intact, retry message shown
    assert.equal(textarea.value, xssText);
    assert.ok(harness.byId.get('action-dock-inner').textContent.includes('网络异常'));

    // Second click -> succeeds and MUST reuse EXACT same action.id!
    submitBtn.dispatch('click');
    await harness.flush();

    assert.equal(actAttempts, 2);
    assert.equal(actPayloads[0].id, actPayloads[1].id);
    assert.equal(actPayloads[1].text, xssText);

    // Locked view shows plain-text XSS safely without creating any <script> tag
    assert.ok(harness.byId.get('stage').textContent.includes('回答已锁定'));
    assert.ok(harness.byId.get('stage').textContent.includes(xssText));
    assert.equal(
      harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'SCRIPT').length,
      0
    );
  } finally {
    harness.cleanup();
  }
});

test('App runtime: VOTE enforces self-disabled card, 0/2 -> 1/2 -> 2/2, then transitions cleanly to REVEAL', async () => {
  let currentPhase = 'VOTE';
  let voteSubmitted = false;
  let votedTargets = null;

  const harness = createDomHarness({
    url: 'http://127.0.0.1:3000/play?code=042517',
    initialStorage: {
      hc_player_token_042517: 'tok_vote_test',
      hc_player_active_code: '042517',
    },
    fetchHandler(reqUrl, opts) {
      if (reqUrl === '/api/rooms/042517/view') {
        if (currentPhase === 'VOTE') {
          return {
            status: 200,
            body: {
              ...example.playerAVote,
              me: {
                ...example.playerAVote.me,
                submitted: voteSubmitted,
                targets: votedTargets,
              },
            },
          };
        }
        return {
          status: 200,
          body: {
            ...example.hostReveal,
            me: {
              ...example.playerAVote.me,
              submitted: false,
              targets: votedTargets,
              hits: 1,
            },
          },
        };
      }
      if (reqUrl === '/api/rooms/042517/act') {
        const body = JSON.parse(opts.body);
        voteSubmitted = true;
        votedTargets = body.targets;
        return { status: 200, body: { ok: true, rev: 9 } };
      }
      return { status: 404, body: { error: { code: 'ROOM_NOT_FOUND', message: '404' } } };
    },
  });

  try {
    await bootApp();
    await harness.flush();

    const cards = harness.findAll(harness.byId.get('stage'), (n) => n.getAttribute('data-seat'));
    assert.equal(cards.length, 6);

    // Self card (A) must be disabled + aria-disabled="true" + tagged "我"
    const cardA = cards.find((c) => c.getAttribute('data-seat') === 'A');
    assert.equal(cardA.disabled, true);
    assert.equal(cardA.getAttribute('aria-disabled'), 'true');
    assert.ok(cardA.textContent.includes('我'));

    const submitBtn = harness.findAll(
      harness.byId.get('action-dock-inner'),
      (n) => n.tagName === 'BUTTON'
    )[0];
    assert.equal(submitBtn.textContent, '提交终票 0/2');
    assert.equal(submitBtn.disabled, true);

    // Select E -> 1/2 (still disabled)
    cards.find((c) => c.getAttribute('data-seat') === 'E').dispatch('click');
    assert.equal(submitBtn.textContent, '提交终票 1/2');
    assert.equal(submitBtn.disabled, true);

    // Select F -> 2/2 (enabled!)
    cards.find((c) => c.getAttribute('data-seat') === 'F').dispatch('click');
    assert.equal(submitBtn.textContent, '提交终票 2/2');
    assert.equal(submitBtn.disabled, false);

    // Submit vote
    submitBtn.dispatch('click');
    await harness.flush();
    assert.deepEqual(votedTargets, ['E', 'F']);
    assert.ok(harness.byId.get('stage').textContent.includes('终票已锁定'));

    // Server advances to REVEAL -> next poll renders full personal & team reveal
    currentPhase = 'REVEAL';
    await harness.triggerNextPoll();

    const revealText = harness.byId.get('stage').textContent;
    assert.ok(revealText.includes('命中 1/2'));
    assert.ok(revealText.includes('被 0 人投为 AI'));
    assert.ok(revealText.includes('追问后改主意'));
    assert.ok(revealText.includes('75%'));
    assert.ok(revealText.includes('预设对手演示'));
    assert.ok(revealText.includes('主持人点击「再来一局」后将自动保留你的座位并重新洗牌'));
    assert.equal(harness.byId.get('hud-headline').textContent, '你是 A · 本局揭晓');
  } finally {
    harness.cleanup();
  }
});

test('App runtime: Manual join -> LOBBY -> GUESS -> FOLLOW (with round-1 timeout) -> STALE recovery -> Rematch', async () => {
  let game = 1;
  let phase = 'LOBBY';
  let joinedCount = 3;
  let submitted = false;
  let myGuess = null;
  let myDetail = null;
  let joinCalls = 0;
  let failNextActWithStale = false;

  const harness = createDomHarness({
    url: 'http://127.0.0.1:3000/play',
    initialStorage: {},
    fetchHandler(reqUrl, opts) {
      if (reqUrl === '/api/rooms/042517/join') {
        joinCalls += 1;
        return { status: 200, body: { code: '042517', token: 'tok_joined_042517' } };
      }
      if (reqUrl === '/api/rooms/042517/view') {
        if (phase === 'LOBBY') {
          return {
            status: 200,
            body: {
              code: '042517',
              joinUrl: 'http://127.0.0.1:3000/play?code=042517',
              game,
              rev: game === 1 ? 1 : 20,
              pace: 'stage',
              phase: 'LOBBY',
              nowMs: 1_000_000,
              deadlineMs: null,
              joined: joinedCount,
              mode: 'live',
              question: null,
              followUp: null,
              cards: [],
              result: null,
              me: { seat: null, submitted: false, text: null, detail: null, guess: null, targets: null, hits: null },
            },
          };
        }
        if (phase === 'GUESS') {
          return {
            status: 200,
            body: {
              ...example.hostGuess,
              game,
              mode: 'live',
              me: { seat: 'A', submitted, text: null, detail: null, guess: myGuess, targets: null, hits: null },
            },
          };
        }
        if (phase === 'FOLLOW') {
          return {
            status: 200,
            body: {
              ...example.hostGuess,
              game,
              rev: 8,
              phase: 'FOLLOW',
              mode: 'live',
              followUp: example.hostVote.followUp,
              me: { seat: 'A', submitted, text: null, detail: myDetail, guess: myGuess, targets: null, hits: null },
            },
          };
        }
      }
      if (reqUrl === '/api/rooms/042517/act') {
        if (failNextActWithStale) {
          failNextActWithStale = false;
          game = 2;
          phase = 'LOBBY';
          submitted = false;
          return { status: 409, body: { error: { code: 'STALE', message: 'phase changed' } } };
        }
        const body = JSON.parse(opts.body);
        if (body.type === 'guess') {
          myGuess = { target: body.target, reason: body.reason };
          submitted = true;
          return { status: 200, body: { ok: true, rev: 7 } };
        }
        if (body.type === 'follow') {
          myDetail = body.text;
          submitted = true;
          return { status: 200, body: { ok: true, rev: 8 } };
        }
      }
      return { status: 404, body: { error: { code: 'ROOM_NOT_FOUND', message: '404' } } };
    },
  });

  try {
    await bootApp();
    await harness.flush();

    // Enter leading-zero room code 042517 and submit form
    const input = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'INPUT')[0];
    const form = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'FORM')[0];
    input.value = '042517';
    input.dispatch('input');
    form.dispatch('submit');
    await harness.flush();

    assert.equal(joinCalls, 1);
    assert.equal(harness.sessionStorage.getItem('hc_player_token_042517'), 'tok_joined_042517');
    assert.equal(harness.location.search, '?code=042517');
    assert.equal(harness.byId.get('hud-headline').textContent, '等待开局 · 3/4 已入座');
    assert.equal(harness.byId.get('hud-mode').textContent, '在线模型 · 超时会使用预设');
    assert.ok(harness.byId.get('stage').textContent.includes('请勿报出你的字母'));

    // Advance to GUESS
    phase = 'GUESS';
    submitted = false;
    await harness.triggerNextPoll();

    const guessCards = harness.findAll(harness.byId.get('stage'), (n) => n.getAttribute('data-seat'));
    const cardA = guessCards.find((c) => c.getAttribute('data-seat') === 'A');
    const cardB = guessCards.find((c) => c.getAttribute('data-seat') === 'B');
    assert.equal(cardA.disabled, true);
    assert.equal(cardA.getAttribute('aria-disabled'), 'true');

    const dockBtns = harness.findAll(harness.byId.get('action-dock-inner'), (n) => n.tagName === 'BUTTON');
    const submitGuessBtn = dockBtns.find((b) => b.textContent === '提交初猜');
    const reasonFakeBtn = dockBtns.find((b) => b.textContent === '像编的');
    assert.equal(submitGuessBtn.disabled, true);

    // Pick card B -> still disabled until reason selected
    cardB.dispatch('click');
    assert.equal(submitGuessBtn.disabled, true);

    // Pick reason "像编的" -> now enabled!
    reasonFakeBtn.dispatch('click');
    assert.equal(submitGuessBtn.disabled, false);

    // Submit guess -> locked!
    submitGuessBtn.dispatch('click');
    await harness.flush();
    assert.deepEqual(myGuess, { target: 'B', reason: 'fake' });
    assert.ok(harness.byId.get('stage').textContent.includes('初猜已锁定：B（像编的）'));

    // Advance to FOLLOW (with round 1 timed out: me.text === null)
    phase = 'FOLLOW';
    submitted = false;
    await harness.triggerNextPoll();
    assert.ok(harness.byId.get('stage').textContent.includes('（超时，没写完）'));

    const followTextarea = harness.findAll(harness.byId.get('stage'), (n) => n.tagName === 'TEXTAREA')[0];
    followTextarea.value = '塞回桌洞里了';
    followTextarea.dispatch('input');

    // Simulate 409 STALE during follow submit -> auto-syncs to rematch game 2 LOBBY, preserving token!
    failNextActWithStale = true;
    const submitFollowBtn = harness.findAll(
      harness.byId.get('action-dock-inner'),
      (n) => n.tagName === 'BUTTON'
    )[0];
    assert.equal(submitFollowBtn.textContent, '锁定追问');
    submitFollowBtn.dispatch('click');
    await harness.flush(12);

    assert.equal(harness.sessionStorage.getItem('hc_player_token_042517'), 'tok_joined_042517');
    assert.ok(harness.byId.get('stage').textContent.includes('第 2 局'));
    assert.equal(harness.byId.get('hud-headline').textContent, '等待开局 · 3/4 已入座');
  } finally {
    harness.cleanup();
  }
});
