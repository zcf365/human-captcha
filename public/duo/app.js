/**
 * Human CAPTCHA · /duo v6 High-Playability 2-Player AI Arcade
 * 5 genuine interactive party games powered live by DeepSeek:
 * 1. bomb: 💣 词海拆弹 · AI 藏雷大师 (real-time 12s fuse + HMAC hidden semantic minefield!)
 * 2. duel: ⚔️ 嘴强法庭 · 盲猜AI踢馆 (P1 vs P2 vs hidden AI + blind AI-spotter bonus + DeepSeek verdict!)
 * 3. telepathy: 🧠 默契迫近 · 3步合体 (Mind Meld 3-step semantic convergence to ≥85%!)
 * 4. mimic: 👯 灵魂模仿秀 · 真假搭子 (Classic 3-pick or Hell Mode 4-pick with 3 DeepSeek impostors!)
 * 5. story: 📖 生存剧场 · AI 跑团 GM (HP ❤️❤️❤️ + Escape 0→100% + 1-tap quick choices + 3-chapter ending!)
 */
import {
  getAiStatus,
  duoFetchPrompt,
  duoDuelJudgeApi,
  duoMimicGenerateApi,
  duoTelepathyJudgeApi,
  duoStoryDirectApi,
  duoBombStartApi,
  duoBombStepApi,
  buildHomeUrl,
} from '../shared/api.js';
import { playJoin, playPhaseFlip, playRevealStep, playStart, playTick } from '../shared/sfx.js';

const stage = document.getElementById('duoStage');
const navBackBtn = document.getElementById('duoNavBackBtn');
const topTitle = document.getElementById('duoTopTitle');
const aiBadge = document.getElementById('duoAiBadge');

const GAMES = [
  {
    id: 'bomb',
    emoji: '',
    tag: '12 秒限时',
    title: '词海拆弹',
    desc: '轮流接词，避开隐形语义雷区',
    cls: 'is-featured',
  },
  {
    id: 'duel',
    emoji: '',
    tag: '盲猜 + 评判',
    title: '嘴强法庭',
    desc: '先盲猜 AI 踢馆者，再看得分裁决',
    cls: 'is-amber',
  },
  {
    id: 'telepathy',
    emoji: '',
    tag: '3 步合体',
    title: '默契迫近',
    desc: '3 步内从两词逼近同一概念',
    cls: 'is-blue',
  },
  {
    id: 'mimic',
    emoji: '',
    tag: '真假搭子',
    title: '灵魂模仿秀',
    desc: '假装对方写线索，从冒充者中认出彼此',
    cls: 'is-emerald',
  },
  {
    id: 'story',
    emoji: '',
    tag: '3 血跑团',
    title: '生存剧场',
    desc: '轮流做选择，协作逃生或翻车',
    cls: 'is-purple',
  },
];

const state = {
  aiStatus: null,
  p1Name: '玩家 1',
  p2Name: '玩家 2',
  editingNames: false,
  scores: { p1: 0, p2: 0, ai: 0 },

  activeGame: null,
  step: 'hub', // 'hub'|'loading'|'bomb_play'|'bomb_over'|'p1'|'handoff'|'p2'|'duel_guess'|'guess'|'result'
  loadingMsg: '',
  error: '',
  recentPrompts: [],

  prompt: '',
  promptSource: 'preset',
  p1Input: '',
  p2Input: '',

  // Bomb state
  bomb: {
    theme: '',
    mineHint: '',
    secretToken: '',
    turn: 0, // 0 -> P1, 1 -> P2
    usedWords: [],
    lastLog: '',
    boomWord: '',
    boomLoser: '',
    mineRule: '',
    secLeft: 12,
    maxSec: 12,
    timerId: null,
    checking: false,
    source: 'preset',
  },

  // Duel blind AI-spotter state
  duelCards: [],
  duelGuessId: null,

  // Telepathy 3-step convergence state
  teleRound: 1,
  teleHistory: [],

  // Mimic state
  mimicTurn: 0,
  mimicFakeCount: 2,
  mimicData: null,
  mimicPickedId: null,

  // Result generic
  resultData: null,

  // Story Survival RPG state
  storyHp: 3,
  storyProgress: 0,
  storyQuickChoices: [],
  storyChapters: [],
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'className') node.className = String(v);
    else if (k === 'text') node.textContent = String(v);
    else if (k === 'on' && typeof v === 'object') {
      for (const [ev, fn] of Object.entries(v)) {
        if (typeof fn === 'function') node.addEventListener(ev, fn);
      }
    } else if (k === 'attrs' && typeof v === 'object') {
      for (const [ak, av] of Object.entries(v)) {
        if (av !== undefined && av !== null && av !== false) node.setAttribute(ak, String(av));
      }
    } else if (k in node) {
      node[k] = v;
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const c of children) {
    if (c === undefined || c === null || c === false) continue;
    if (typeof c === 'string' || typeof c === 'number') node.appendChild(document.createTextNode(String(c)));
    else if (Array.isArray(c)) c.forEach((n) => n && node.appendChild(n));
    else node.appendChild(c);
  }
  return node;
}

function stopBombTimer() {
  if (state.bomb.timerId) {
    clearInterval(state.bomb.timerId);
    state.bomb.timerId = null;
  }
}

function startBombTimer() {
  stopBombTimer();
  const base = Math.max(7, 12 - Math.floor(state.bomb.usedWords.length / 2));
  state.bomb.maxSec = base;
  state.bomb.secLeft = base;
  state.bomb.timerId = setInterval(() => {
    if (state.step !== 'bomb_play' || state.bomb.checking) return;
    state.bomb.secLeft = Math.max(0, state.bomb.secLeft - 1);
    const secEl = document.getElementById('bombSecNum');
    const fillEl = document.getElementById('bombFuseFill');
    if (secEl) {
      secEl.textContent = `${state.bomb.secLeft}s`;
      secEl.classList.toggle('is-urgent', state.bomb.secLeft <= 4);
    }
    if (fillEl) {
      fillEl.style.width = `${Math.round((state.bomb.secLeft / state.bomb.maxSec) * 100)}%`;
    }
    if (state.bomb.secLeft > 0 && state.bomb.secLeft <= 3) playTick(true);
    if (state.bomb.secLeft === 0) {
      stopBombTimer();
      const loserIsP1 = state.bomb.turn % 2 === 0;
      state.bomb.boomLoser = loserIsP1 ? state.p1Name : state.p2Name;
      state.bomb.boomWord = '（超时未出词）';
      state.bomb.lastLog = `⏰ 引信燃尽！${state.bomb.boomLoser} 思考太久，炸弹在手里直接炸了！`;
      state.bomb.mineRule = '本轮因倒计时归零引爆！快再开一局看看谁反应更快！';
      if (loserIsP1) state.scores.p2 += 1;
      else state.scores.p1 += 1;
      state.step = 'bomb_over';
      playRevealStep(3, { isTwist: true });
      render();
    }
  }, 1000);
}

function getWriterName() {
  if (state.activeGame === 'mimic') return state.mimicTurn % 2 === 0 ? state.p1Name : state.p2Name;
  return state.p1Name;
}
function getOtherName() {
  if (state.activeGame === 'mimic') return state.mimicTurn % 2 === 0 ? state.p2Name : state.p1Name;
  return state.p2Name;
}

function isDuoLive() {
  return Boolean(state.aiStatus?.configured);
}

function getGameDesc(g) {
  return g.desc || '';
}

function refreshHeader() {
  if (aiBadge) {
    if (state.aiStatus?.configured) {
      aiBadge.textContent = /deepseek/i.test(String(state.aiStatus?.model || '')) ? 'DeepSeek' : '在线模型';
      aiBadge.classList.add('is-live');
    } else {
      aiBadge.textContent = '本地题库';
      aiBadge.classList.remove('is-live');
    }
  }
  const g = GAMES.find((x) => x.id === state.activeGame);
  if (topTitle) topTitle.textContent = g ? g.title : '双人同屏';
  if (navBackBtn) navBackBtn.textContent = g ? '← 返回' : '← 首页';
}

navBackBtn?.addEventListener('click', () => {
  if (state.activeGame) {
    stopBombTimer();
    state.activeGame = null;
    state.step = 'hub';
    state.error = '';
    render();
  } else {
    window.location.href = buildHomeUrl();
  }
});

async function startBombGame() {
  stopBombTimer();
  state.activeGame = 'bomb';
  state.error = '';
  state.step = 'loading';
  state.loadingMsg = isDuoLive()
    ? '💣 在线模型正在挑选主题并悄悄埋下隐形语义地雷…'
    : '💣 正在从预设题库挑选主题并布设隐形词海雷区…';
  render();
  try {
    const res = await duoBombStartApi({ recent: state.recentPrompts });
    state.bomb = {
      theme: res.theme,
      mineHint: res.mineHint,
      secretToken: res.secretToken,
      turn: Math.floor(Math.random() * 2),
      usedWords: [],
      lastLog: '引信已点燃！轮流输入符合主题的词，千万别踩中暗雷！',
      boomWord: '',
      boomLoser: '',
      mineRule: '',
      secLeft: 12,
      maxSec: 12,
      timerId: null,
      checking: false,
      source: res.source || 'preset',
    };
    state.recentPrompts.push(res.theme);
    state.step = 'bomb_play';
    playStart();
    render();
    startBombTimer();
  } catch (err) {
    state.error = err?.message || '开局失败，请重试';
    state.activeGame = null;
    state.step = 'hub';
    render();
  }
}

async function submitBombWord(rawWord) {
  const word = String(rawWord || '').trim();
  if (!word || state.bomb.checking) return;
  state.bomb.checking = true;
  state.error = '';
  render();
  try {
    const res = await duoBombStepApi({
      secretToken: state.bomb.secretToken,
      word,
      usedWords: state.bomb.usedWords,
      round: state.bomb.usedWords.length + 1,
    });
    state.bomb.checking = false;
    if (!res.ok) {
      state.error = res.error || '判定失败';
      render();
      return;
    }
    if (res.status === 'invalid') {
      state.bomb.lastLog = `⚠️ ${res.comment}`;
      playTick(true);
      render();
      return;
    }
    if (res.status === 'boom') {
      stopBombTimer();
      const loserIsP1 = state.bomb.turn % 2 === 0;
      state.bomb.boomWord = word;
      state.bomb.boomLoser = loserIsP1 ? state.p1Name : state.p2Name;
      state.bomb.lastLog = res.comment;
      state.bomb.mineRule = res.mineRule || '踩中了隐形语义雷区！';
      if (loserIsP1) state.scores.p2 += 1;
      else state.scores.p1 += 1;
      state.step = 'bomb_over';
      playRevealStep(3, { isTwist: true });
      render();
      return;
    }
    // Safe!
    state.bomb.usedWords.push(word);
    state.bomb.lastLog = `✅ ${res.comment}`;
    state.bomb.turn += 1;
    playPhaseFlip();
    render();
    startBombTimer();
  } catch (err) {
    state.bomb.checking = false;
    state.error = err?.message || '网络波动，请重新输入！';
    render();
  }
}

async function fetchNewPrompt(gameId) {
  stopBombTimer();
  if (gameId === 'bomb') {
    await startBombGame();
    return;
  }
  state.activeGame = gameId;
  state.error = '';
  state.step = 'loading';
  state.loadingMsg = gameId === 'story'
    ? (isDuoLive() ? '🎬 在线跑团 GM 正在生成爆笑险境…' : '🎬 正在从预设题库载入生存险境…')
    : (isDuoLive() ? '✨ 在线模型正在为你现出一道新题…' : '✨ 正在从预设题库抽取一道新题…');
  render();
  try {
    const res = await duoFetchPrompt({ gameType: gameId, recent: state.recentPrompts });
    state.prompt = res.prompt || '请自由发挥一个离谱脑洞！';
    state.promptSource = res.source || 'preset';
    state.recentPrompts.push(state.prompt);
    if (state.recentPrompts.length > 16) state.recentPrompts.shift();
    state.p1Input = '';
    state.p2Input = '';
    state.resultData = null;
    state.duelCards = [];
    state.duelGuessId = null;
    state.teleRound = 1;
    state.teleHistory = [];
    state.mimicData = null;
    state.mimicPickedId = null;
    state.storyHp = 3;
    state.storyProgress = 0;
    state.storyQuickChoices = [];
    state.storyChapters = [];
    state.step = 'p1';
    playStart();
  } catch (err) {
    state.error = err?.message || '出题失败，请重试';
    state.step = 'hub';
    state.activeGame = null;
  }
  render();
}

function buildVsBar() {
  const bar = el('section', { className: 'vs-bar' });
  const row = el(
    'div',
    { className: 'vs-row' },
    el(
      'div',
      { className: 'vs-scores' },
      el('span', { className: 'vs-chip' }, el('span', { text: state.p1Name }), el('strong', { text: String(state.scores.p1) })),
      el('span', { className: 'vs-chip' }, el('span', { text: state.p2Name }), el('strong', { text: String(state.scores.p2) })),
      el('span', { className: 'vs-chip is-ai' }, el('span', { text: '🤖AI' }), el('strong', { text: String(state.scores.ai) }))
    ),
    el('button', {
      className: 'vs-edit-btn',
      type: 'button',
      text: state.editingNames ? '完成' : '✏️ 改名',
      on: {
        click: () => {
          state.editingNames = !state.editingNames;
          render();
        },
      },
    })
  );
  bar.appendChild(row);

  if (state.editingNames) {
    bar.appendChild(
      el(
        'div',
        { className: 'names-edit-grid' },
        el('input', {
          className: 'duo-input',
          value: state.p1Name,
          attrs: { maxlength: '10', placeholder: '玩家 1 昵称' },
          on: { input: (e) => { state.p1Name = e.target.value.trim() || '玩家 1'; } },
        }),
        el('input', {
          className: 'duo-input',
          value: state.p2Name,
          attrs: { maxlength: '10', placeholder: '玩家 2 昵称' },
          on: { input: (e) => { state.p2Name = e.target.value.trim() || '玩家 2'; } },
        })
      )
    );
  }
  return bar;
}

function renderHub() {
  const grid = el('section', { className: 'arcade-grid' });
  for (const g of GAMES) {
    grid.appendChild(
      el(
        'button',
        {
          className: `arcade-tile ${g.cls}`,
          type: 'button',
          attrs: { 'data-duo-game': g.id },
          on: { click: () => fetchNewPrompt(g.id) },
        },
        el('div', { className: 'tile-top' }, el('span', { className: 'tile-emoji', text: g.emoji }), el('span', { className: 'tile-tag', text: g.tag })),
        el('div', { className: 'tile-title', text: g.title }),
        el('div', { className: 'tile-desc', text: getGameDesc(g) })
      )
    );
  }

  const onlineBox = el(
    'section',
    { className: 'duo-panel' },
    el('div', { className: 'duo-eyebrow', text: '想用两部手机各自扫码联机？' }),
    el(
      'div',
      { className: 'room-shortcuts' },
      el('a', { className: 'room-chip-link', href: '/host?preset=duo', text: '👥 双人寻真房 →' }),
      el('a', { className: 'room-chip-link', href: '/host?preset=mimic', text: '👯 模仿秀房 →' }),
      el('a', { className: 'room-chip-link', href: '/host?preset=duel', text: '⚔️ 嘴强PK房 →' })
    )
  );

  const nodes = [];
  if (state.error) nodes.push(el('div', { className: 'duo-error', text: state.error }));
  nodes.push(buildVsBar(), grid, onlineBox);
  stage.replaceChildren(...nodes);
}

function renderLoading() {
  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel loading-card' },
      el('div', { className: 'duo-spinner' }),
      el('h2', { className: 'handoff-title', text: state.loadingMsg || 'DeepSeek 思考中…' }),
      el('p', { className: 'hint-line', text: '实时大模型正在生成专属互动内容…' })
    )
  );
}

function renderBombPlay() {
  const b = state.bomb;
  const actor = b.turn % 2 === 0 ? state.p1Name : state.p2Name;
  const pct = Math.round((b.secLeft / b.maxSec) * 100);

  const input = el('input', {
    id: 'bombWordInput',
    className: 'duo-input',
    attrs: { maxlength: '20', placeholder: `轮到 ${actor}：快打一个符合主题的词…`, autocomplete: 'off' },
    on: {
      keydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitBombWord(input.value);
        }
      },
    },
  });

  const submitBtn = el('button', {
    id: 'bombSubmitBtn',
    className: 'duo-btn duo-btn-danger',
    type: 'button',
    disabled: b.checking,
    text: b.checking ? '拆弹中…' : '提交拆弹!',
    on: { click: () => submitBombWord(input.value) },
  });

  const chips = el('div', { className: 'word-chain' });
  if (b.usedWords.length === 0) {
    chips.appendChild(el('span', { className: 'hint-line', text: '已安全拆弹 0 棒 · 越往后引信越短！' }));
  } else {
    for (const w of b.usedWords) {
      chips.appendChild(el('span', { className: 'word-chip', text: `${w} ✓` }));
    }
  }

  const panel = el(
    'section',
    { className: 'duo-panel is-bomb' },
    el(
      'div',
      { className: 'sub-bar' },
      el('span', { className: 'duo-eyebrow is-danger', text: `💣 第 ${b.usedWords.length + 1} 棒 · ${b.source === 'live' ? 'DeepSeek 藏雷' : '精选雷区'}` }),
      el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '🔄 换主题', on: { click: startBombGame } })
    ),
    el('p', { className: 'prompt-big', text: `主题：${b.theme}` }),
    el('div', { className: 'mine-hint-box', text: b.mineHint }),
    el(
      'div',
      { className: 'bomb-meter' },
      el(
        'div',
        { className: 'bomb-meter-top' },
        el('span', { text: `🔥 当前拆弹手：${actor}` }),
        el('span', { id: 'bombSecNum', className: `bomb-sec ${b.secLeft <= 4 ? 'is-urgent' : ''}`, text: `${b.secLeft}s` })
      ),
      el('div', { className: 'fuse-track' }, el('div', { id: 'bombFuseFill', className: 'fuse-fill', style: `width:${pct}%` }))
    ),
    el('div', { className: 'bomb-log-toast', text: b.lastLog }),
    el('div', { className: 'bomb-input-row' }, input, submitBtn),
    chips
  );

  const nodes = [];
  if (state.error) nodes.push(el('div', { className: 'duo-error', text: state.error }));
  nodes.push(panel);
  stage.replaceChildren(...nodes);
  if (!b.checking) {
    try { input.focus(); } catch { /* ignore */ }
  }
}

function renderBombOver() {
  const b = state.bomb;
  const winner = b.boomLoser === state.p1Name ? state.p2Name : state.p1Name;
  const chips = el('div', { className: 'word-chain' });
  for (const w of b.usedWords) chips.appendChild(el('span', { className: 'word-chip', text: `${w} ✓` }));
  chips.appendChild(el('span', { className: 'word-chip is-boom', text: `${b.boomWord} 💥` }));

  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel is-bomb' },
      el(
        'div',
        { className: 'verdict-banner is-ai-win' },
        el('div', { className: 'verdict-title', text: `💥 BOOM！${b.boomLoser} 踩雷出局，${winner} 获胜！` }),
        el('p', { className: 'verdict-sub', text: b.lastLog })
      ),
      el('div', { className: 'mine-hint-box', text: `🔓 本局隐形语义雷真相：${b.mineRule}` }),
      chips,
      buildVsBar(),
      el(
        'div',
        { className: 'duo-btn-row' },
        el('button', { id: 'duoNextRoundBtn', className: 'duo-btn duo-btn-danger', type: 'button', text: '💣 再来一局词海拆弹', on: { click: startBombGame } }),
        el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '换其他游戏', on: { click: () => { state.activeGame = null; state.step = 'hub'; render(); } } })
      )
    )
  );
}

function renderInputStep(isSecond) {
  const currentActor = isSecond ? getOtherName() : getWriterName();
  const nextActor = isSecond ? getWriterName() : getOtherName();

  const headerBar = el(
    'div',
    { className: 'sub-bar' },
    el('span', { className: 'duo-eyebrow is-yellow', text: state.promptSource === 'live' ? '⚡ DEEPSEEK 实时出题' : '📚 精选派对题' }),
    el('button', { id: 'duoNewPromptBtn', className: 'duo-btn duo-btn-ghost', type: 'button', text: '✨ 换道新题', on: { click: () => fetchNewPrompt(state.activeGame) } })
  );

  const promptChildren = [headerBar, el('p', { className: 'prompt-big', text: state.prompt })];

  // Telepathy 3-step convergence badge & previous words!
  if (state.activeGame === 'telepathy') {
    const prev = state.teleHistory[state.teleHistory.length - 1];
    promptChildren.push(
      el(
        'div',
        { className: 'mine-hint-box', text: prev
          ? `🧠 第 ${state.teleRound}/3 步脑电波校准：请根据上轮两词「${prev.p1}」+「${prev.p2}」，写出能把它们连起来的共同词！`
          : '🧠 第 1/3 步：写下脑海第一反应词！达到 85% 语义同频即合体成功！' }
      )
    );
  }

  // Story Survival RPG HUD
  if (state.activeGame === 'story') {
    const hearts = '❤️'.repeat(state.storyHp) + '🖤'.repeat(Math.max(0, 3 - state.storyHp));
    promptChildren.push(
      el(
        'div',
        { className: 'rpg-hud' },
        el('span', { text: `HP ${hearts}` }),
        el(
          'div',
          { className: 'rpg-prog-wrap' },
          el('span', { text: `逃生 ${state.storyProgress}%` }),
          el('div', { className: 'rpg-prog-track' }, el('div', { className: 'rpg-prog-fill', style: `width:${state.storyProgress}%` }))
        )
      )
    );
    const lastChap = state.storyChapters[state.storyChapters.length - 1];
    if (lastChap) {
      promptChildren.push(el('p', { className: 'story-cliffhanger', text: `第 ${lastChap.chapter} 章悬念：${lastChap.cliffhanger}` }));
    }
  }

  // Mimic difficulty toggle (3-pick vs 4-pick Hell Mode)
  if (state.activeGame === 'mimic' && !isSecond) {
    promptChildren.push(
      el(
        'div',
        { className: 'seg-pair' },
        el('button', {
          className: `seg-btn ${state.mimicFakeCount === 2 ? 'is-active' : ''}`,
          type: 'button',
          text: '经典 3 选 1（2 AI）',
          on: { click: () => { state.mimicFakeCount = 2; render(); } },
        }),
        el('button', {
          className: `seg-btn ${state.mimicFakeCount === 3 ? 'is-active' : ''}`,
          type: 'button',
          text: '🔥 地狱 4 选 1（3 AI）',
          on: { click: () => { state.mimicFakeCount = 3; render(); } },
        })
      )
    );
  }

  const promptPanel = el('section', { className: 'duo-panel is-yellow' }, ...promptChildren);

  let roleTip = `轮到【${currentActor}】秘密输入（别让 ${nextActor} 偷看！）`;
  let placeholder = '写下你的回答…';
  let maxLen = 50;
  if (state.activeGame === 'duel') {
    roleTip = `轮到【${currentActor}】甩出最嘴硬神回复！随后还要先盲猜 AI 再开庭打分！`;
    placeholder = '60 字以内，越嘴硬越离谱越容易拿高分…';
    maxLen = 60;
  } else if (state.activeGame === 'mimic') {
    roleTip = `轮到【${currentActor}】假装自己是【${nextActor}】写线索，DeepSeek 会伪造 ${state.mimicFakeCount} 个高仿冒充者！`;
    placeholder = `模仿 ${nextActor} 的口癖和习惯写一句（50 字以内）…`;
  } else if (state.activeGame === 'telepathy') {
    roleTip = `第 ${state.teleRound}/3 步 · 【${currentActor}】秘密输入 1 个直觉词`;
    placeholder = '如：冰美式 / 暑假 / 烤冷面（24 字以内）…';
    maxLen = 24;
  } else if (state.activeGame === 'story') {
    roleTip = `第 ${state.storyChapters.length + 1}/3 章 · 【${currentActor}】直接点快捷选项，或自创离谱操作！`;
    placeholder = '输入你的秘密破局行动（50 字以内）…';
  }

  const curVal = isSecond ? state.p2Input : state.p1Input;
  const textarea = el('textarea', {
    id: 'duoActionInput',
    className: 'duo-textarea',
    value: curVal,
    attrs: { maxlength: String(maxLen), placeholder },
    on: {
      input: (e) => {
        if (isSecond) state.p2Input = e.target.value;
        else state.p1Input = e.target.value;
        submitBtn.disabled = !e.target.value.trim();
      },
    },
  });

  const submitLabel = state.activeGame === 'mimic'
    ? `🤖 锁定 · 生成 ${state.mimicFakeCount} 个 AI 冒充者`
    : !isSecond
      ? `🔒 秘密锁定 · 交棒给 ${nextActor}`
      : state.activeGame === 'duel'
        ? '⚖️ 锁定 · 进入盲猜 AI & 开庭裁决！'
        : state.activeGame === 'telepathy'
          ? '🧠 锁定 · 启动 DeepSeek 脑电波合体！'
          : '🎬 锁定 · 请 DeepSeek GM 结算本回合！';

  const submitBtn = el('button', {
    id: 'duoSubmitStepBtn',
    className: 'duo-btn duo-btn-primary',
    type: 'button',
    disabled: !curVal.trim(),
    text: submitLabel,
    on: {
      click: async () => {
        const val = textarea.value.trim();
        if (!val) return;
        if (isSecond) state.p2Input = val;
        else state.p1Input = val;
        state.error = '';

        if (state.activeGame === 'mimic') { await handleMimicGenerate(); return; }
        if (!isSecond) { playPhaseFlip(); state.step = 'handoff'; render(); return; }
        if (state.activeGame === 'duel') await handleDuelJudge();
        else if (state.activeGame === 'telepathy') await handleTelepathyJudge();
        else if (state.activeGame === 'story') await handleStoryDirect();
      },
    },
  });

  // 1-tap quick choices for Story mode!
  let quickBox = null;
  if (state.activeGame === 'story') {
    const opts = state.storyQuickChoices.length > 0
      ? state.storyQuickChoices
      : ['假装自己是现场负责人一本正经瞎指挥', '顺手抄起身边的奇葩道具直接硬刚'];
    quickBox = el(
      'div',
      { className: 'quick-choices' },
      ...opts.map((opt) =>
        el('button', {
          className: 'quick-choice-btn',
          type: 'button',
          text: `⚡ 一键选用：${opt}`,
          on: {
            click: () => {
              textarea.value = opt;
              if (isSecond) state.p2Input = opt;
              else state.p1Input = opt;
              submitBtn.disabled = false;
            },
          },
        })
      )
    );
  }

  const inputPanel = el(
    'section',
    { className: 'duo-panel' },
    el('div', { className: 'duo-eyebrow is-emerald', text: `CURRENT TURN · ${currentActor}` }),
    el('p', { className: 'hint-line', text: roleTip }),
    quickBox,
    textarea,
    submitBtn
  );

  const nodes = [];
  if (state.error) nodes.push(el('div', { className: 'duo-error', text: state.error }));
  nodes.push(promptPanel, inputPanel);
  stage.replaceChildren(...nodes);
}

function renderHandoff() {
  const nextActor = getOtherName();
  const prevActor = getWriterName();
  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel is-emerald handoff-box' },
      el('div', { className: 'handoff-icon', text: '🙈' }),
      el('h2', { className: 'handoff-title', text: `请把手机交给【${nextActor}】` }),
      el('p', { className: 'hint-line', text: `${prevActor} 的内容已加密藏好！确认 ${prevActor} 移开视线后点下方继续。` }),
      el('button', {
        id: 'duoHandoffContinueBtn',
        className: 'duo-btn duo-btn-emerald',
        type: 'button',
        text: state.activeGame === 'mimic' ? `我是 ${nextActor}，开始辨认真假搭子！` : `我是 ${nextActor}，轮到我出招！`,
        on: {
          click: () => {
            playJoin();
            state.step = state.activeGame === 'mimic' ? 'guess' : 'p2';
            render();
          },
        },
      })
    )
  );
}

async function handleDuelJudge() {
  state.step = 'loading';
  state.loadingMsg = '⚖️ DeepSeek 裁判正在派 AI 踢馆选手混入并匿名打分…';
  render();
  try {
    const res = await duoDuelJudgeApi({
      prompt: state.prompt,
      p1Name: state.p1Name,
      p1Text: state.p1Input,
      p2Name: state.p2Name,
      p2Text: state.p2Input,
    });
    state.resultData = res;
    // Shuffle 3 anonymous cards for Blind AI-Spotter bonus!
    const raw = [
      { owner: 'p1', text: state.p1Input },
      { owner: 'p2', text: state.p2Input },
      { owner: 'ai', text: res.aiReply },
    ];
    for (let i = raw.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [raw[i], raw[j]] = [raw[j], raw[i]];
    }
    state.duelCards = raw.map((c, idx) => ({ id: ['A', 'B', 'C'][idx], ...c }));
    state.duelGuessId = null;
    state.step = 'duel_guess';
    playPhaseFlip();
  } catch (err) {
    state.error = err?.message || '裁决失败，请重试';
    state.step = 'p2';
  }
  render();
}

function renderDuelGuess() {
  const list = el('div', { className: 'duel-list' });
  for (const c of state.duelCards) {
    list.appendChild(
      el(
        'button',
        {
          className: 'pick-card-btn',
          type: 'button',
          attrs: { 'data-duel-pick': c.id },
          on: {
            click: () => {
              state.duelGuessId = c.id;
              const r = state.resultData;
              if (r.winner === 'p1') state.scores.p1 += 1;
              else if (r.winner === 'p2') state.scores.p2 += 1;
              else state.scores.ai += 1;
              if (c.owner === 'ai') {
                state.scores.p1 += 1;
                state.scores.p2 += 1;
              }
              state.step = 'result';
              playRevealStep(3, { isTwist: r.winner === 'ai' });
              render();
            },
          },
        },
        el('span', { className: 'pick-letter', text: c.id }),
        el('div', { className: 'pick-body' }, el('span', { className: 'pick-text', text: c.text }))
      )
    );
  }

  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel is-yellow' },
      el('div', { className: 'duo-eyebrow is-yellow', text: 'BLIND AI-SPOTTER · 开庭前先盲猜谁是 AI！' }),
      el('p', { className: 'prompt-big', text: '下面 3 句里混进了 1 条 DeepSeek 隐藏踢馆选手，共同点出哪张是 AI（猜中每人 +1 慧眼分！）' }),
      list
    )
  );
}

async function handleMimicGenerate() {
  state.step = 'loading';
  state.loadingMsg = `🤖 DeepSeek 正在按你的语气伪造 ${state.mimicFakeCount} 个 AI 冒充者…`;
  render();
  try {
    const res = await duoMimicGenerateApi({
      prompt: state.prompt,
      p1Name: getWriterName(),
      p2Name: getOtherName(),
      realClue: state.p1Input,
      fakeCount: state.mimicFakeCount,
    });
    state.mimicData = res;
    state.mimicPickedId = null;
    state.step = 'handoff';
    playPhaseFlip();
  } catch (err) {
    state.error = err?.message || '生成冒充者失败，请重试';
    state.step = 'p1';
  }
  render();
}

async function handleTelepathyJudge() {
  state.step = 'loading';
  state.loadingMsg = `🧠 DeepSeek 正在扫描第 ${state.teleRound}/3 步语义脑电波…`;
  render();
  try {
    const prev = state.teleHistory[state.teleHistory.length - 1];
    const res = await duoTelepathyJudgeApi({
      prompt: state.prompt,
      p1Name: state.p1Name,
      p1Text: state.p1Input,
      p2Name: state.p2Name,
      p2Text: state.p2Input,
      round: state.teleRound,
      prevPair: prev ? [prev.p1, prev.p2] : null,
    });
    state.resultData = res;
    state.teleHistory.push({ round: state.teleRound, p1: state.p1Input, p2: state.p2Input, score: res.syncScore });
    if (res.converged) {
      const bonus = state.teleRound === 1 ? 3 : state.teleRound === 2 ? 2 : 1;
      state.scores.p1 += bonus;
      state.scores.p2 += bonus;
    }
    state.step = 'result';
    playRevealStep(3, { isTwist: !res.converged && state.teleRound >= 3 });
  } catch (err) {
    state.error = err?.message || '脑电波测评失败，请重试';
    state.step = 'p2';
  }
  render();
}

async function handleStoryDirect() {
  state.step = 'loading';
  state.loadingMsg = '🎬 DeepSeek 跑团 GM 正在结算生存判定与爆笑剧情…';
  render();
  try {
    const history = state.storyChapters.map((c) => c.story).join(' ');
    const res = await duoStoryDirectApi({
      scene: state.prompt,
      history,
      p1Name: state.p1Name,
      p1Action: state.p1Input,
      p2Name: state.p2Name,
      p2Action: state.p2Input,
      chapter: state.storyChapters.length + 1,
      hp: state.storyHp,
      progress: state.storyProgress,
    });
    state.storyHp = typeof res.hp === 'number' ? res.hp : state.storyHp;
    state.storyProgress = typeof res.progress === 'number' ? res.progress : state.storyProgress;
    state.storyQuickChoices = Array.isArray(res.quickChoices) ? res.quickChoices : [];
    state.storyChapters.push({ ...res, p1Action: state.p1Input, p2Action: state.p2Input });
    if (res.ending === 'victory') { state.scores.p1 += 2; state.scores.p2 += 2; }
    else if (res.ending === 'defeat') { state.scores.ai += 2; }
    state.step = 'result';
    playRevealStep(3, { isTwist: res.ending === 'defeat' });
  } catch (err) {
    state.error = err?.message || 'GM 结算失败，请重试';
    state.step = 'p2';
  }
  render();
}

function renderMimicGuess() {
  const writer = getWriterName();
  const guesser = getOtherName();
  const cards = state.mimicData?.cards || [];
  const list = el('div', { className: 'duel-list' });
  for (const c of cards) {
    list.appendChild(
      el(
        'button',
        {
          className: 'pick-card-btn',
          type: 'button',
          attrs: { 'data-mimic-card': c.id },
          on: {
            click: () => {
              state.mimicPickedId = c.id;
              if (c.isReal) { state.scores.p1 += 1; state.scores.p2 += 1; }
              else { state.scores.ai += 1; }
              state.step = 'result';
              playRevealStep(3, { isTwist: !c.isReal });
              render();
            },
          },
        },
        el('span', { className: 'pick-letter', text: c.id }),
        el('div', { className: 'pick-body' }, el('span', { className: 'pick-text', text: c.text }))
      )
    );
  }

  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel is-emerald' },
      el('div', { className: 'duo-eyebrow is-emerald', text: `轮到 ${guesser} · ${cards.length} 选 1 认出真搭子` }),
      el('p', { className: 'prompt-big', text: state.prompt }),
      el('p', { className: 'hint-line', text: `只有 1 张是【${writer}】模仿你写的，其余 ${cards.length - 1} 张全是 DeepSeek 高仿冒充者！` }),
      list
    )
  );
}

function renderResult() {
  if (state.activeGame === 'duel') {
    const r = state.resultData;
    const pickedCard = state.duelCards.find((c) => c.id === state.duelGuessId);
    const guessedAiRight = pickedCard?.owner === 'ai';
    const entries = [
      { id: 'p1', who: `🧑 ${state.p1Name}`, text: state.p1Input, score: r.scores.p1, roast: r.roasts.p1, isAi: false },
      { id: 'p2', who: `🧑 ${state.p2Name}`, text: state.p2Input, score: r.scores.p2, roast: r.roasts.p2, isAi: false },
      { id: 'ai', who: '🤖 DeepSeek 踢馆选手', text: r.aiReply, score: r.scores.ai, roast: r.roasts.ai, isAi: true },
    ].sort((a, b) => b.score - a.score);

    const list = el('div', { className: 'duel-list' });
    for (const item of entries) {
      const isWin = item.id === r.winner;
      list.appendChild(
        el(
          'div',
          { className: `duel-item ${isWin ? 'is-winner' : ''} ${item.isAi ? 'is-ai' : ''}` },
          el('div', { className: 'duel-item-head' }, el('span', { className: 'duel-who', text: `${isWin ? '👑 ' : ''}${item.who}` }), el('span', { className: 'duel-score', text: `${item.score} 分` })),
          el('p', { className: 'duel-quote', text: `「${item.text}」` }),
          el('p', { className: 'duel-roast', text: `💬 ${item.roast}` })
        )
      );
    }

    stage.replaceChildren(
      el(
        'section',
        { className: 'duo-panel' },
        el('div', { className: `verdict-banner ${r.winner === 'ai' ? 'is-ai-win' : ''}` }, el('div', { className: 'verdict-title', text: r.winnerLabel }), el('p', { className: 'verdict-sub', text: r.verdict })),
        el('div', { className: 'mine-hint-box', text: guessedAiRight ? '🎯 盲猜 AI 成功！你们一眼揪出 DeepSeek，双方各 +1 慧眼分！' : '🙈 盲猜 AI 翻车！你们把真人的嘴硬当成了机器！' }),
        list,
        buildVsBar(),
        el(
          'div',
          { className: 'duo-btn-row' },
          el('button', { id: 'duoNextRoundBtn', className: 'duo-btn duo-btn-primary', type: 'button', text: '⚔️ 下一轮嘴强法庭', on: { click: () => fetchNewPrompt('duel') } }),
          el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '换其他游戏', on: { click: () => { state.activeGame = null; state.step = 'hub'; render(); } } })
        )
      )
    );
    return;
  }

  if (state.activeGame === 'mimic') {
    const writer = getWriterName();
    const guesser = getOtherName();
    const cards = state.mimicData?.cards || [];
    const picked = cards.find((c) => c.id === state.mimicPickedId);
    const won = Boolean(picked?.isReal);
    const list = el('div', { className: 'duel-list' });
    for (const c of cards) {
      const isPicked = c.id === state.mimicPickedId;
      list.appendChild(
        el(
          'div',
          { className: `pick-card-btn ${c.isReal ? 'is-real' : isPicked ? 'is-wrong' : ''}` },
          el('span', { className: 'pick-letter', text: c.id }),
          el(
            'div',
            { className: 'pick-body' },
            el('span', { className: 'pick-text', text: c.text }),
            el('span', { className: 'pick-tag', text: `${c.isReal ? `✅ 真搭子 ${writer} 写的` : '🤖 DeepSeek 冒充者'}${isPicked ? ' · （你选了这张）' : ''}` })
          )
        )
      );
    }

    stage.replaceChildren(
      el(
        'section',
        { className: 'duo-panel' },
        el('div', { className: `verdict-banner ${won ? '' : 'is-ai-win'}` }, el('div', { className: 'verdict-title', text: won ? `🎯 ${guesser} 一眼认出真搭子！` : `😱 DeepSeek 冒充者骗走了 ${guesser}！` }), el('p', { className: 'verdict-sub', text: state.mimicData?.roast || '' })),
        list,
        buildVsBar(),
        el(
          'div',
          { className: 'duo-btn-row' },
          el('button', { id: 'duoNextRoundBtn', className: 'duo-btn duo-btn-emerald', type: 'button', text: '🔄 攻守互换 · 下一回合', on: { click: () => { state.mimicTurn += 1; fetchNewPrompt('mimic'); } } }),
          el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '换其他游戏', on: { click: () => { state.activeGame = null; state.step = 'hub'; render(); } } })
        )
      )
    );
    return;
  }

  if (state.activeGame === 'telepathy') {
    const r = state.resultData;
    const canConvergeMore = !r.converged && state.teleRound < 3;
    const histChips = el('div', { className: 'word-chain' });
    for (const h of state.teleHistory) {
      histChips.appendChild(el('span', { className: 'word-chip', text: `第${h.round}步: ${h.p1} × ${h.p2} (${h.score}%)` }));
    }

    stage.replaceChildren(
      el(
        'section',
        { className: 'duo-panel is-emerald' },
        el(
          'div',
          { className: 'sync-meter-wrap' },
          el('div', { className: 'duo-eyebrow is-emerald', text: `第 ${state.teleRound}/3 步 · ${r.source === 'live' ? 'DeepSeek 语义测评' : '语义测评'}` }),
          el('div', { className: 'sync-big-num', text: `${r.syncScore}%` }),
          el('div', { className: 'duo-pill is-yellow', text: r.title }),
          el('div', { className: 'fuse-track' }, el('div', { className: 'fuse-fill', style: `width:${Math.max(5, r.syncScore)}%` }))
        ),
        el(
          'div',
          { className: 'sync-pair-grid' },
          el('div', { className: 'sync-answer-card' }, el('span', { text: state.p1Name }), el('strong', { text: `「${state.p1Input}」` })),
          el('div', { className: 'sync-answer-card' }, el('span', { text: state.p2Name }), el('strong', { text: `「${state.p2Input}」` }))
        ),
        el('div', { className: `verdict-banner ${r.converged ? '' : 'is-ai-win'}` }, el('p', { className: 'verdict-sub', text: r.analysis }), el('p', { className: 'duel-roast', text: `💬 ${r.funComment}` })),
        histChips,
        buildVsBar(),
        el(
          'div',
          { className: 'duo-btn-row' },
          canConvergeMore
            ? el('button', {
                id: 'duoConvergeNextBtn',
                className: 'duo-btn duo-btn-primary',
                type: 'button',
                text: `🧠 进入第 ${state.teleRound + 1}/3 步校准迫近！`,
                on: {
                  click: () => {
                    state.teleRound += 1;
                    state.p1Input = '';
                    state.p2Input = '';
                    state.step = 'p1';
                    playPhaseFlip();
                    render();
                  },
                },
              })
            : el('button', { id: 'duoNextRoundBtn', className: 'duo-btn duo-btn-primary', type: 'button', text: '🧠 开一道新默契题', on: { click: () => fetchNewPrompt('telepathy') } }),
          el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '换其他游戏', on: { click: () => { state.activeGame = null; state.step = 'hub'; render(); } } })
        )
      )
    );
    return;
  }

  // Story Survival RPG result
  const latest = state.storyChapters[state.storyChapters.length - 1];
  const hearts = '❤️'.repeat(state.storyHp) + '🖤'.repeat(Math.max(0, 3 - state.storyHp));
  const endingBanner = latest?.ending === 'victory'
    ? el('div', { className: 'verdict-banner' }, el('div', { className: 'verdict-title', text: '🎉 奇迹逃生通关！（双方各 +2 分）' }), el('p', { className: 'verdict-sub', text: latest.cliffhanger }))
    : latest?.ending === 'defeat'
      ? el('div', { className: 'verdict-banner is-ai-win' }, el('div', { className: 'verdict-title', text: '💀 全员互坑团灭！（AI GM 获胜 +2 分）' }), el('p', { className: 'verdict-sub', text: latest.cliffhanger }))
      : null;

  const chapNodes = state.storyChapters.map((c) =>
    el(
      'div',
      { className: 'story-chapter' },
      el(
        'div',
        { className: 'duel-item-head' },
        el('span', { className: 'duo-eyebrow is-purple', text: `第 ${c.chapter}/3 章 · 离谱 ${c.chaosScore}${c.hpDelta < 0 ? ' · 💔 HP -1' : ' · 进度 +' + (c.progressDelta || 35) + '%'}` }),
        el('span', { className: 'duo-pill is-yellow', text: c.source === 'live' ? '⚡ DeepSeek GM' : '📖 GM 结算' })
      ),
      el(
        'div',
        { className: 'sync-pair-grid' },
        el('div', { className: 'sync-answer-card' }, el('span', { text: `${state.p1Name}` }), el('strong', { text: c.p1Action })),
        el('div', { className: 'sync-answer-card' }, el('span', { text: `${state.p2Name}` }), el('strong', { text: c.p2Action }))
      ),
      el('p', { className: 'story-prose', text: c.story }),
      el('div', { className: 'badge-pair' }, el('span', { className: 'duo-pill', text: `${state.p1Name}：${c.p1Badge}` }), el('span', { className: 'duo-pill is-emerald', text: `${state.p2Name}：${c.p2Badge}` }))
    )
  );

  stage.replaceChildren(
    el(
      'section',
      { className: 'duo-panel is-purple' },
      el(
        'div',
        { className: 'rpg-hud' },
        el('span', { text: `HP ${hearts}` }),
        el('div', { className: 'rpg-prog-wrap' }, el('span', { text: `逃生 ${state.storyProgress}%` }), el('div', { className: 'rpg-prog-track' }, el('div', { className: 'rpg-prog-fill', style: `width:${state.storyProgress}%` })))
      ),
      endingBanner,
      ...chapNodes,
      !latest?.ending && latest?.cliffhanger ? el('p', { className: 'story-cliffhanger', text: `⚡ 下章危机：${latest.cliffhanger}` }) : null,
      el(
        'div',
        { className: 'duo-btn-row' },
        !latest?.ending && state.storyChapters.length < 3
          ? el('button', {
              id: 'duoContinueStoryBtn',
              className: 'duo-btn duo-btn-primary',
              type: 'button',
              text: `➡️ 进入第 ${state.storyChapters.length + 1}/3 章`,
              on: {
                click: () => {
                  state.p1Input = '';
                  state.p2Input = '';
                  state.step = 'p1';
                  playPhaseFlip();
                  render();
                },
              },
            })
          : null,
        el('button', { id: 'duoNewStoryBtn', className: 'duo-btn duo-btn-emerald', type: 'button', text: '🔄 开启全新剧本', on: { click: () => fetchNewPrompt('story') } }),
        el('button', { className: 'duo-btn duo-btn-ghost', type: 'button', text: '换其他游戏', on: { click: () => { state.activeGame = null; state.step = 'hub'; render(); } } })
      )
    )
  );
}

function render() {
  refreshHeader();
  if (!state.activeGame || state.step === 'hub') renderHub();
  else if (state.step === 'loading') renderLoading();
  else if (state.step === 'bomb_play') renderBombPlay();
  else if (state.step === 'bomb_over') renderBombOver();
  else if (state.step === 'p1') renderInputStep(false);
  else if (state.step === 'handoff') renderHandoff();
  else if (state.step === 'p2') renderInputStep(true);
  else if (state.step === 'duel_guess') renderDuelGuess();
  else if (state.step === 'guess') renderMimicGuess();
  else if (state.step === 'result') renderResult();
}

async function init() {
  render();
  try { state.aiStatus = await getAiStatus(); }
  catch { state.aiStatus = { configured: false }; }
  if (state.step === 'hub') render();
  else refreshHeader();
}

init();
