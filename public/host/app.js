import {
  createRoom,
  view,
  act,
  qr,
  actionId,
  getAiStatus,
  testAiConfig,
  generateAiQuestion,
  buildHomeUrl,
  buildNavUrl,
} from '/shared/api.js';
import { renderDrawing } from '/shared/sketch.js';
import {
  isMuted,
  toggleMute,
  playJoin,
  playStart,
  playTick,
  playPhaseFlip,
  playRevealStep,
} from '/shared/sfx.js';
import {
  PHASES,
  PHASE_DURATIONS_MS,
  BOT_STYLE_LABELS,
  formatRoomCode,
  formatModeOrSource,
  botRoleLabel,
  formatTwistHeadline,
  formatRevealVerdictBanner,
  formatRevealSummary,
  formatReasonCounts,
} from '/host/format.js';

const STORAGE_KEY = 'hc:host:session';
const AI_STORAGE_KEY = 'hc:host:ai_config';
const ALL_SEAT_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const AI_PROVIDER_PRESETS = [
  { id: 'deepseek', label: 'DeepSeek (推荐)', endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', allowNoKey: false },
  { id: 'workbuddy', label: 'WorkBuddy 本地免密网关', endpoint: 'http://127.0.0.1:3456/v1', model: 'deepseek-v4.1-flash', allowNoKey: true },
  { id: 'zhipu', label: '智谱 GLM-4-Flash (免费)', endpoint: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', allowNoKey: false },
  { id: 'silicon', label: '硅基流动 Qwen', endpoint: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct', allowNoKey: false },
  { id: 'kimi', label: 'Kimi Moonshot', endpoint: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', allowNoKey: false },
  { id: 'qwen', label: '阿里通义千问', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-turbo', allowNoKey: false },
];

const CHALLENGE_OPTIONS = [
  { value: 'none', label: '常规作答（无特殊规则约束）' },
  { value: 'random', label: '🎲 每局随机抽一条规则禁令' },
  { value: 'ban_char', label: '🚫 禁字令：禁用「我 / 的 / 了」' },
  { value: 'exact_6', label: '🔢 六字真言：第一轮必须刚好 6 字' },
  { value: 'sarcasm', label: '🙃 阴阳反话：必须正话反说回答' },
  { value: 'question_only', label: '❓ 只能反问：必须以问号「？」结尾' },
];

const PARTY_WHEEL_ITEMS = [
  '🎤 用「AI 客服」的礼貌机械语气，向全场人真诚道歉 10 秒钟！',
  '📻 用「新闻联播播音腔」把你刚才第一轮写的回答深情朗读一遍！',
  '🎭 现场模仿刚才骗过你的那张 AI 口供，加上动作演一遍！',
  '🗣️ 真心话时间：选在场任意一个人，由 TA 问你一个必须说实话的问题！',
  '🚫 下一局特权：你可以为全场指定下一局开启「禁字令」或「刚好 6 字」！',
  '👏 彩虹屁挑战：用 15 秒不带重复地夸一夸刚才最冤枉的那位真人玩家！',
  '🤖 图灵自证：3 秒内说出 3 样你现在口袋/桌上的真实物品证明你是人类！',
  '🐱 角色附体：下一轮聊天前 1 分钟，说话结尾必须带一个「喵」或「收到，人类」！',
  '🥤 现场福利：本局猜错最多的人负责给赢家倒杯水或递个零食！',
  '📱 表情包对决：向大家展示你微信最近用过的第一个表情包并解释语境！',
  '⚡ 极速二选一：以后只能保留「空调」和「Wi-Fi」二选一，3 秒作答并辩护！',
  '🏆 反转豁免：恭喜抽到安全签！指定任意另一位玩家代替你再转一次！',
];

// Curated titles only (zero answers / zero followUp leaked on client!)
const TEXT_DECK_GROUPS = [
  {
    label: '✨ 智能出题 / 自由随机',
    options: [
      { value: 'ai_auto', label: '✨ AI 实时出题（每局现编，绝不重样）' },
      { value: 'party_shuffle', label: '🔥 全新爆款/职场/脑洞 12 题随机' },
      { value: 'duo_shuffle', label: '👥 双人默契/暗号 12 题随机' },
      { value: 'mimic_shuffle', label: '👯 灵魂模仿秀（假装对方）8 题随机' },
      { value: 'duel_shuffle', label: '⚔️ 嘴强王者 PK（AI 裁判）8 题随机' },
      { value: 'telepathy_shuffle', label: '🧠 心灵感应同频词 8 题随机' },
      { value: 'shuffle', label: '🎲 全部 44 道聚会/双人文字题随机' },
      { value: 'custom', label: '✏️ 主持人自定义出题 / AI 现出一题…' },
    ],
  },
  {
    label: '👥 双人默契 / 熟人暗号（12 题）',
    options: [
      { value: 'c01', label: 'c01 · 用专属暗号让对面在 AI 里认出你' },
      { value: 'c02', label: 'c02 · 立刻放假 48 小时拉对面去干嘛' },
      { value: 'c03', label: 'c03 · 没怎么提过却记了很久的小瞬间' },
      { value: 'c04', label: 'c04 · 流落荒岛第一天最可能因啥吵架' },
      { value: 'c05', label: 'c05 · 只在熟人面前藏不住的小怪癖' },
      { value: 'c06', label: 'c06 · 对面得意或无语最藏不住的小动作' },
      { value: 'c07', label: 'c07 · 如果对面变成一只小动物最像啥' },
      { value: 'c08', label: 'c08 · 深夜两点拉对面干件幼稚的事' },
      { value: 'c09', label: 'c09 · 给你们俩写一条防伪使用说明' },
      { value: 'c10', label: 'c10 · 笑到飙泪或超松弛的一次画面' },
      { value: 'c11', label: 'c11 · 给对面颁一个专属搞笑奖项' },
      { value: 'c12', label: 'c12 · 哪件小事觉得有个懂自己的人真好' },
    ],
  },
  {
    label: '🔥 全新爆款 / 职场 / 脑洞（12 题）',
    options: [
      { value: 'q21', label: 'q21 · 摸鱼被抓切屏最手忙脚乱的一次' },
      { value: 'q22', label: 'q22 · 哪件小事突然觉得自己真长大了' },
      { value: 'q23', label: 'q23 · 发完五分钟就想仅自己可见的动态' },
      { value: 'q24', label: 'q24 · 网购过最离谱的吃灰玩意儿' },
      { value: 'q25', label: 'q25 · 电梯或拼车冷场最尬的破冰话' },
      { value: 'q26', label: 'q26 · 凌晨两点突然冒出的离谱计划' },
      { value: 'q27', label: 'q27 · 出门旅游踩雷想当场回家的一秒' },
      { value: 'q28', label: 'q28 · 心里超尴尬却嘴硬装无所谓' },
      { value: 'q17', label: 'q17 · 只有中国学生才懂的尴尬' },
      { value: 'q18', label: 'q18 · 一句话证明坐过早八公交车' },
      { value: 'q19', label: 'q19 · 开黑最让人瞬间破防的一句话' },
      { value: 'q20', label: 'q20 · 点过最离谱的外卖备注' },
    ],
  },
  {
    label: '📚 精修经典日常（16 题）',
    options: [
      { value: 'q01', label: 'q01 · 上课/开会偷吃最怕什么声音' },
      { value: 'q02', label: 'q02 · 食堂/小馆点餐老板听错了' },
      { value: 'q03', label: 'q03 · 电梯认错人怎么当场圆回来' },
      { value: 'q05', label: 'q05 · 消息发错群心跳停拍一秒' },
      { value: 'q07', label: 'q07 · 最社死的一次砍价经历' },
      { value: 'q10', label: 'q10 · 没听清硬装听懂怎么露馅' },
      { value: 'q12', label: 'q12 · 理发店说只修一点点之后' },
      { value: 'q15', label: 'q15 · 第一次下厨哪步怀疑人生' },
    ],
  },
];

const DRAW_DECK_GROUPS = [
  {
    label: '✨ 智能 / 随机画题',
    options: [
      { value: 'd01', label: 'd01 · 画一只你印象中的蚊子（爆款）' },
      { value: 'cd01', label: 'cd01 · 👥 画一个只有熟人秒懂的专属暗号' },
      { value: 'cd02', label: 'cd02 · 👥 画对面开心或无语的经典表情' },
      { value: 'shuffle', label: '🎲 全部聚会绘画题随机抽题' },
      { value: 'duo_shuffle', label: '👥 双人暗号绘画题随机抽题' },
      { value: 'ai_auto', label: '✨ AI 实时现出画题' },
      { value: 'custom', label: '✏️ 主持人自定义画题 / AI 现出一题…' },
    ],
  },
  {
    label: '🎨 聚会灵魂手绘（6 题）',
    options: [
      { value: 'd02', label: 'd02 · 响了五次还没关的早八闹钟' },
      { value: 'd03', label: 'd03 · 刚踩过你键盘的猫' },
      { value: 'd04', label: 'd04 · 半夜两点破戒的泡面' },
      { value: 'd05', label: 'd05 · 手机只剩 1% 电量时的表情' },
      { value: 'd06', label: 'd06 · 打包行李每次忘带的东西' },
    ],
  },
];

const el = {
  appShell: document.getElementById('app'),
  backHome: document.getElementById('hostBackHome'),
  heroTitle: document.getElementById('heroTitle'),
  heroSub: document.getElementById('heroSub'),
  roomMetaBadge: document.getElementById('roomMetaBadge'),
  phaseTrack: document.getElementById('phaseTrack'),
  modeBadge: document.getElementById('modeBadge'),
  timerBox: document.getElementById('timerBox'),
  timerLabel: document.getElementById('timerLabel'),
  timerText: document.getElementById('timerText'),
  timerFill: document.getElementById('timerFill'),
  topActions: document.getElementById('topActions'),
  statusBanner: document.getElementById('statusBanner'),
  stage: document.getElementById('stage'),
};

function loadSavedAiConfig() {
  try {
    const raw = sessionStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return { enabled: false, endpoint: '', model: '', apiKey: '', allowNoKey: false };
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      endpoint: String(parsed.endpoint || ''),
      model: String(parsed.model || ''),
      apiKey: String(parsed.apiKey || ''),
      allowNoKey: Boolean(parsed.allowNoKey),
    };
  } catch {
    return { enabled: false, endpoint: '', model: '', apiKey: '', allowNoKey: false };
  }
}

function saveAiConfig(cfg) {
  try {
    sessionStorage.setItem(AI_STORAGE_KEY, JSON.stringify(cfg));
  } catch { /* ignore */ }
}

const state = {
  code: null,
  token: null,
  // v4 Rich Arcade Customization State
  presetMode: 'classic', // 'classic' | 'duo' | 'roleplay' | 'telepathy' | 'draw' | 'all_human' | 'solo_human' | 'custom'
  variantChoice: 'classic', // 'classic' | 'duo' | 'roleplay' | 'telepathy' | 'all_human' | 'solo_human' | 'custom'
  isCoupleMode: false,
  humanCount: 4, // 1..6 (fixed 2 in duo mode)
  botCount: 2, // 0..6 (1..6 in duo mode)
  formatChoice: 'text', // 'text' | 'draw'
  twistChoice: false,
  botStyleChoice: 'standard', // 'standard' | 'clumsy' | 'mixed'
  undercoverCount: 0, // 0..2
  challengeChoice: 'none', // 'none' | 'random' | 'ban_char' | 'exact_6' | 'sarcasm' | 'question_only'
  paceChoice: 'stage', // 'fast' | 'stage' | 'normal'
  customTimersEnabled: false,
  timers: { writeSec: 20, guessSec: 15, followSec: 15, voteSec: 20 },
  deckChoice: 'party_shuffle',
  aiThemeChoice: 'party', // 'party' | 'duo' | 'telepathy' | 'roleplay' | 'work' | 'weird' | 'random'
  customQuestion: '',
  customFollowUp: '',

  // Live Danmaku, Party Wheel & AI Judge Modal state
  lastReactionSeq: 0,
  wheelModalOpen: false,
  wheelSpinning: false,
  wheelText: '',
  aiJudgeModalOpen: false,
  showTwistCount: false,
  studioExpanded: false,
  copiedJoinUrl: false,

  // Live AI Engine state
  serverAiStatus: { configured: false, source: 'none', model: null, endpointHost: null, keyless: false },
  roomAi: loadSavedAiConfig(),
  aiModalOpen: false,
  aiTestStatus: null, // { ok, msg }
  aiBusy: false,
  recentPreviewQuestions: [],

  view: null,
  anchorPerfMs: 0,
  anchorRemainingMs: 0,
  lastTickSec: null,
  pollTimer: null,
  backoffMs: 1000,
  busyAction: false,
  confirmReset: false,
  qrCodeLoaded: null,
  qrObjectUrl: null,
  qrError: null,
  revealKey: null,
  revealStep: 0,
  revealTimers: [],
  animatedDrawKey: null,
  sketchCleanups: [],
};

function getEffectiveAiConfigPayload() {
  if (state.roomAi.enabled && state.roomAi.endpoint.trim()) {
    return {
      endpoint: state.roomAi.endpoint.trim(),
      model: state.roomAi.model.trim(),
      apiKey: state.roomAi.apiKey.trim(),
      allowNoKey: Boolean(state.roomAi.allowNoKey),
    };
  }
  return null;
}

function isLiveAiReady() {
  if (state.roomAi.enabled && state.roomAi.endpoint.trim()) {
    const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(state.roomAi.endpoint.trim());
    if (state.roomAi.apiKey.trim() || state.roomAi.allowNoKey || isLocal) return true;
  }
  return Boolean(state.serverAiStatus?.configured);
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function saveSession(code, token) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ code, token }));
  } catch { /* ignore */ }
}

function loadSession() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.code === 'string' && typeof parsed.token === 'string') return parsed;
  } catch { /* ignore */ }
  return null;
}

function clearSession() {
  try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}

function revokeQrUrl() {
  if (state.qrObjectUrl) {
    URL.revokeObjectURL(state.qrObjectUrl);
    state.qrObjectUrl = null;
  }
  state.qrCodeLoaded = null;
  state.qrError = null;
}

function clearRevealTimers() {
  for (const t of state.revealTimers) clearTimeout(t);
  state.revealTimers = [];
}

function clearSketchCleanups() {
  for (const fn of state.sketchCleanups) {
    try { fn(); } catch { /* ignore */ }
  }
  state.sketchCleanups = [];
}

function setBanner(message, isError = false) {
  if (!message) {
    el.statusBanner.textContent = '';
    el.statusBanner.classList.add('hidden');
    el.statusBanner.classList.remove('is-error');
    return;
  }
  el.statusBanner.textContent = message;
  el.statusBanner.classList.remove('hidden');
  el.statusBanner.classList.toggle('is-error', isError);
}

function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function syncPresetTimersFromPace() {
  const map = PHASE_DURATIONS_MS[state.paceChoice] || PHASE_DURATIONS_MS.stage;
  const drawWrite = state.paceChoice === 'fast' ? 25 : state.paceChoice === 'normal' ? 45 : 35;
  state.timers = {
    writeSec: state.formatChoice === 'draw' ? drawWrite : Math.round(map.WRITE / 1000),
    guessSec: Math.round(map.GUESS / 1000),
    followSec: Math.round(map.FOLLOW / 1000),
    voteSec: Math.round(map.VOTE / 1000),
  };
}

function clampCounts(nextHumans, nextBots, changedField) {
  if (state.isCoupleMode) {
    state.humanCount = 2;
    state.botCount = Math.max(1, Math.min(6, nextBots));
    state.twistChoice = false;
    state.undercoverCount = 0;
    return;
  }
  let h = Math.max(1, Math.min(6, nextHumans));
  let b = Math.max(0, Math.min(6, nextBots));
  if (h + b < 3) {
    if (changedField === 'human') b = Math.min(6, 3 - h);
    else h = Math.min(6, 3 - b);
  }
  if (h + b > 8) {
    if (changedField === 'human') b = Math.max(0, 8 - h);
    else h = Math.max(1, 8 - b);
  }
  state.humanCount = h;
  state.botCount = b;
  if (b === 0) state.twistChoice = true;
  const maxU = Math.min(2, Math.max(0, h - 1));
  if (state.undercoverCount > maxU) state.undercoverCount = maxU;
  state.presetMode = 'custom';
}

function selectPresetMode(modeId) {
  const normalized = modeId === 'couple' ? 'duo' : modeId;
  state.presetMode = normalized;
  state.isCoupleMode = normalized === 'duo' || normalized === 'mimic';
  if (normalized === 'duo') {
    state.variantChoice = 'duo';
    state.humanCount = 2;
    state.botCount = 4;
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.botStyleChoice = 'standard';
    state.undercoverCount = 0;
    state.aiThemeChoice = 'duo';
    state.deckChoice = isLiveAiReady() ? 'ai_auto' : 'duo_shuffle';
  } else if (normalized === 'mimic') {
    state.variantChoice = 'mimic';
    state.humanCount = 2;
    state.botCount = 3;
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.botStyleChoice = 'standard';
    state.undercoverCount = 0;
    state.aiThemeChoice = 'mimic';
    state.deckChoice = isLiveAiReady() ? 'ai_auto' : 'mimic_shuffle';
  } else if (normalized === 'duel') {
    state.variantChoice = 'duel';
    state.humanCount = 2;
    state.botCount = 1;
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.botStyleChoice = 'standard';
    state.undercoverCount = 0;
    state.aiThemeChoice = 'duel';
    state.deckChoice = isLiveAiReady() ? 'ai_auto' : 'duel_shuffle';
  } else if (normalized === 'roleplay') {
    state.variantChoice = 'roleplay';
    state.humanCount = Math.min(6, Math.max(2, state.humanCount === 1 ? 4 : state.humanCount));
    state.botCount = Math.min(8 - state.humanCount, Math.max(2, state.botCount || 2));
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.aiThemeChoice = 'roleplay';
    state.deckChoice = isLiveAiReady() ? 'ai_auto' : 'party_shuffle';
  } else if (normalized === 'telepathy') {
    state.variantChoice = 'telepathy';
    state.humanCount = Math.min(6, Math.max(2, state.humanCount === 1 ? 4 : state.humanCount));
    state.botCount = Math.min(8 - state.humanCount, Math.max(2, state.botCount || 2));
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.aiThemeChoice = 'telepathy';
    state.deckChoice = 'telepathy_shuffle';
  } else if (normalized === 'classic') {
    state.variantChoice = 'classic';
    state.humanCount = 4;
    state.botCount = 2;
    state.formatChoice = 'text';
    state.twistChoice = false;
    state.botStyleChoice = 'standard';
    state.undercoverCount = 0;
    state.aiThemeChoice = 'party';
    state.deckChoice = isLiveAiReady() ? 'ai_auto' : 'party_shuffle';
  } else if (normalized === 'draw') {
    state.variantChoice = 'classic';
    state.humanCount = 4;
    state.botCount = 2;
    state.formatChoice = 'draw';
    state.twistChoice = false;
    state.botStyleChoice = 'standard';
    state.undercoverCount = 0;
    state.challengeChoice = 'none';
    state.deckChoice = 'd01';
  } else if (normalized === 'all_human') {
    state.variantChoice = 'all_human';
    state.humanCount = 4;
    state.botCount = 0;
    state.formatChoice = 'text';
    state.twistChoice = true;
    state.undercoverCount = 0;
    state.aiThemeChoice = 'party';
    if (state.deckChoice.startsWith('d') || state.deckChoice.startsWith('cd')) state.deckChoice = 'party_shuffle';
  } else if (normalized === 'solo_human') {
    state.variantChoice = 'solo_human';
    state.humanCount = 1;
    state.botCount = 5;
    state.twistChoice = true;
    state.undercoverCount = 0;
    state.aiThemeChoice = 'party';
    if (state.formatChoice === 'draw') state.deckChoice = 'd01';
    else if (state.deckChoice.startsWith('d') || state.deckChoice.startsWith('cd')) state.deckChoice = 'party_shuffle';
  }
  syncPresetTimersFromPace();
  renderStage();
}

function randomizeArcadeSetup() {
  const modes = ['classic', 'duo', 'mimic', 'duel', 'roleplay', 'telepathy', 'draw', 'all_human'];
  const picked = modes[Math.floor(Math.random() * modes.length)];
  selectPresetMode(picked);
  if (picked !== 'draw') {
    const challenges = ['none', 'ban_char', 'exact_6', 'sarcasm', 'question_only', 'random'];
    state.challengeChoice = challenges[Math.floor(Math.random() * challenges.length)];
  }
  if (picked === 'classic' || picked === 'roleplay') {
    const styles = ['standard', 'clumsy', 'mixed'];
    state.botStyleChoice = styles[Math.floor(Math.random() * styles.length)];
  }
  setBanner('🎲 已为你随机混搭一局盲盒配置，不满意可再点一次或手动微调！');
  renderStage();
}

async function ensureQrLoaded(code, token) {
  if (state.qrCodeLoaded === code && (state.qrObjectUrl || state.qrError)) return;
  revokeQrUrl();
  state.qrCodeLoaded = code;
  try {
    const blob = await qr(code, token);
    if (state.code !== code) return;
    state.qrObjectUrl = URL.createObjectURL(blob);
    state.qrError = null;
  } catch (err) {
    if (state.code !== code) return;
    state.qrError = err?.message || '二维码暂不可用，请用下方网址与房间码加入';
  }
  if (state.view && state.view.phase === 'LOBBY') {
    renderStage();
  }
}

function advanceRevealStep() {
  if (state.view?.phase !== 'REVEAL' || state.busyAction) return;
  handleHostAction('reveal_next');
}

function skipRevealAnimation() {
  if (state.view?.phase !== 'REVEAL' || state.busyAction) return;
  handleHostAction('reveal_skip');
}

function replayRevealSequence() {
  if (state.view?.phase !== 'REVEAL' || state.busyAction) return;
  handleHostAction('reveal_replay');
}

function updateClockAnchor(v) {
  if (v && typeof v.deadlineMs === 'number' && typeof v.nowMs === 'number') {
    state.anchorRemainingMs = Math.max(0, v.deadlineMs - v.nowMs);
    state.anchorPerfMs = performance.now();
  } else {
    state.anchorRemainingMs = 0;
    state.anchorPerfMs = performance.now();
  }
}

function renderTimer() {
  const v = state.view;
  if (!v || v.deadlineMs === null || typeof v.deadlineMs !== 'number') {
    el.timerBox.classList.add('hidden');
    state.lastTickSec = null;
    return;
  }
  el.timerBox.classList.remove('hidden');
  const elapsed = performance.now() - state.anchorPerfMs;
  const remainingMs = Math.max(0, state.anchorRemainingMs - elapsed);
  const secs = Math.ceil(remainingMs / 1000);
  const urgent = secs <= 5;
  el.timerBox.classList.toggle('is-urgent', urgent);
  el.timerLabel.textContent = urgent ? '最后 5 秒！' : '本阶段剩余';
  el.timerText.textContent = `${secs}s`;

  if (urgent && secs > 0 && state.lastTickSec !== secs) {
    state.lastTickSec = secs;
    playTick(true);
  } else if (!urgent) {
    state.lastTickSec = null;
  }

  const totalMs = v.rules?.durationsMs?.[v.phase]
    || (v.phase === 'WRITE' && v.rules?.writeDurationMs)
    || PHASE_DURATIONS_MS[v.pace]?.[v.phase]
    || 20_000;
  const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
  el.timerFill.style.width = `${pct.toFixed(1)}%`;
}

function buildSfxButton() {
  const sfxBtn = createEl('button', 'btn btn-ghost btn-sm', isMuted() ? '音效：关' : '音效：开');
  sfxBtn.id = 'sfxToggleBtn';
  sfxBtn.type = 'button';
  sfxBtn.title = '切换现场合成音效';
  sfxBtn.addEventListener('click', () => {
    toggleMute();
    renderTopbar();
  });
  return sfxBtn;
}

function renderTopbar() {
  const v = state.view;
  el.topActions.replaceChildren();
  if (el.backHome) {
    el.backHome.href = buildHomeUrl();
  }
  const isCouple = Boolean(v?.rules?.isCouple);
  el.appShell.classList.toggle('is-couple-mode', isCouple);

  if (!v) {
    el.heroTitle.textContent = '人类验证码';
    el.heroSub.textContent = '';
    el.heroSub.classList.add('hidden');
    el.roomMetaBadge.classList.add('hidden');
    el.phaseTrack.classList.add('hidden');
    el.modeBadge.classList.add('hidden');
    el.timerBox.classList.add('hidden');
    el.topActions.appendChild(buildSfxButton());
    return;
  }

  const rules = v.rules || {};
  el.heroSub.textContent = '';
  el.heroSub.classList.add('hidden');
  if (rules.isMimic) {
    el.heroTitle.textContent = '灵魂模仿秀';
  } else if (rules.isDuel) {
    el.heroTitle.textContent = '嘴强王者';
  } else if (isCouple) {
    el.heroTitle.textContent = '双人寻真';
  } else if (rules.isRoleplay) {
    el.heroTitle.textContent = rules.roleplayMask ? `扮演「${rules.roleplayMask.name}」` : '角色面具';
  } else if (rules.isTelepathy) {
    el.heroTitle.textContent = '心灵感应';
  } else {
    el.heroTitle.textContent = rules.format === 'draw' ? '找出 AI 画作' : '找出所有 AI';
  }

  el.roomMetaBadge.textContent = `房间 ${v.code} · 第 ${v.game} 局`;
  el.roomMetaBadge.classList.remove('hidden');

  el.phaseTrack.replaceChildren();
  const activeIdx = PHASES.findIndex((p) => p.id === v.phase);
  PHASES.forEach((p, idx) => {
    let label = p.label;
    if (p.id === 'WRITE' && rules.format === 'draw') label = '作画';
    else if (isCouple && p.id === 'GUESS') label = '初认';
    else if (isCouple && p.id === 'VOTE') label = '锁TA';
    const chip = createEl('span', 'phase-chip', label);
    if (idx === activeIdx) chip.classList.add('is-active');
    else if (idx < activeIdx) chip.classList.add('is-done');
    el.phaseTrack.appendChild(chip);
  });
  el.phaseTrack.classList.remove('hidden');

  const badgeInfo = formatModeOrSource(v);
  el.modeBadge.textContent = badgeInfo.text;
  el.modeBadge.className = `mode-badge is-${badgeInfo.tone}`;
  el.modeBadge.classList.remove('hidden');

  el.topActions.appendChild(buildSfxButton());

  const leaveBtn = createEl('button', 'btn btn-ghost btn-sm', '新建房间');
  leaveBtn.type = 'button';
  leaveBtn.addEventListener('click', () => {
    stopPolling();
    clearRevealTimers();
    clearSketchCleanups();
    revokeQrUrl();
    clearSession();
    state.code = null;
    state.token = null;
    state.view = null;
    state.confirmReset = false;
    setBanner('');
    renderAll();
  });
  el.topActions.appendChild(leaveBtn);

  renderTimer();
}

function buildStepper({ label, value, min, max, testId, onChange, hint, disabled = false }) {
  const row = createEl('div', 'stepper-row');
  const left = createEl('div', 'stepper-label-wrap');
  left.appendChild(createEl('span', 'stepper-label', label));
  if (hint) left.appendChild(createEl('span', 'stepper-hint', hint));

  const ctrl = createEl('div', 'stepper-ctrl');
  const minus = createEl('button', 'stepper-btn', '−');
  minus.type = 'button';
  minus.dataset.stepper = `${testId}-minus`;
  minus.disabled = disabled || value <= min;
  minus.addEventListener('click', () => onChange(value - 1));

  const num = createEl('span', 'stepper-val', String(value));
  num.dataset.stepperVal = testId;

  const plus = createEl('button', 'stepper-btn', '+');
  plus.type = 'button';
  plus.dataset.stepper = `${testId}-plus`;
  plus.disabled = disabled || value >= max;
  plus.addEventListener('click', () => onChange(value + 1));

  ctrl.append(minus, num, plus);
  row.append(left, ctrl);
  return row;
}

function buildAiModal() {
  const backdrop = createEl('div', 'ai-modal-backdrop');
  backdrop.id = 'aiConfigModal';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      state.aiModalOpen = false;
      renderStage();
    }
  });

  const modal = createEl('div', 'ai-modal');
  const mHead = createEl('div', 'ai-modal-head');
  mHead.appendChild(createEl('h3', '', '⚡ 实时 AI 引擎设置（实时出题 + 实时 N 席作答）'));
  const closeBtn = createEl('button', 'btn btn-ghost btn-sm', '关闭');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => {
    state.aiModalOpen = false;
    renderStage();
  });
  mHead.appendChild(closeBtn);
  modal.appendChild(mHead);

  // Server env / WorkBuddy auto-detect banner
  const envBox = createEl('div', `ai-env-box ${state.serverAiStatus?.configured ? 'is-ready' : ''}`);
  if (state.serverAiStatus?.configured) {
    const isWb = state.serverAiStatus.source === 'workbuddy_cloud' || state.serverAiStatus.source === 'workbuddy_env';
    const srcTag = isWb
      ? 'WorkBuddy 云端免密钥网关'
      : '服务端环境变量';
    envBox.appendChild(createEl('strong', '', `✅ 已自动接管实时 AI · ${srcTag}`));
    envBox.appendChild(
      createEl(
        'span',
        '',
        `当前默认模型：${state.serverAiStatus.model}（${state.serverAiStatus.endpointHost}${state.serverAiStatus.keyless ? ' · 免 Key 网关' : ''}）。直接开房即启用 AI 实时出题与作答！`,
      ),
    );
  } else {
    envBox.appendChild(createEl('strong', '', '💡 WorkBuddy 免密钥接入说明 & 网页直连'));
    envBox.appendChild(
      createEl(
        'span',
        '',
        '当前云端容器未注入 AI 环境变量，默认运行 72 题零重复精选题库（零外网依赖）。你可让 WorkBuddy 发布时注入 WORKBUDDY_AI_ENDPOINT / WORKBUDDY_AI_MODEL=deepseek-v4.1-flash 实现免填直连，或在下方填入任意 OpenAI 兼容接口（如 DeepSeek / 免费智谱 GLM-4-Flash / WorkBuddy 本地免密网关），密钥仅保存在你的当前会话，绝不泄露给玩家！',
      ),
    );
  }
  modal.appendChild(envBox);

  // Quick provider chips
  const presetRow = createEl('div', 'provider-chips');
  for (const p of AI_PROVIDER_PRESETS) {
    const chip = createEl('button', 'provider-chip', p.label);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      state.roomAi.enabled = true;
      state.roomAi.endpoint = p.endpoint;
      state.roomAi.model = p.model;
      state.roomAi.allowNoKey = p.allowNoKey;
      state.aiTestStatus = null;
      saveAiConfig(state.roomAi);
      renderStage();
    });
    presetRow.appendChild(chip);
  }
  modal.appendChild(presetRow);

  // Form fields
  const form = createEl('div', 'ai-form');

  const enableRow = createEl('label', 'ai-check-row');
  const enableChk = document.createElement('input');
  enableChk.type = 'checkbox';
  enableChk.checked = state.roomAi.enabled;
  enableChk.addEventListener('change', () => {
    state.roomAi.enabled = enableChk.checked;
    saveAiConfig(state.roomAi);
    renderStage();
  });
  enableRow.append(enableChk, createEl('span', '', '使用下方自定义实时 AI 接口覆盖服务端默认配置'));
  form.appendChild(enableRow);

  const epInput = document.createElement('input');
  epInput.type = 'url';
  epInput.id = 'aiEndpointInput';
  epInput.className = 'studio-input';
  epInput.placeholder = '接口地址（填基地址自动补全 /chat/completions，如 https://api.deepseek.com/v1）';
  epInput.value = state.roomAi.endpoint;
  epInput.addEventListener('input', () => {
    state.roomAi.endpoint = epInput.value;
    state.roomAi.enabled = Boolean(epInput.value.trim());
    saveAiConfig(state.roomAi);
  });

  const modelInput = document.createElement('input');
  modelInput.type = 'text';
  modelInput.id = 'aiModelInput';
  modelInput.className = 'studio-input';
  modelInput.placeholder = '模型名称（如 deepseek-chat / glm-4-flash，留空自动推断）';
  modelInput.value = state.roomAi.model;
  modelInput.addEventListener('input', () => {
    state.roomAi.model = modelInput.value;
    saveAiConfig(state.roomAi);
  });

  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.id = 'aiKeyInput';
  keyInput.className = 'studio-input';
  keyInput.placeholder = 'API Key（本地/内网免密网关可留空）';
  keyInput.value = state.roomAi.apiKey;
  keyInput.addEventListener('input', () => {
    state.roomAi.apiKey = keyInput.value;
    saveAiConfig(state.roomAi);
  });

  const keylessRow = createEl('label', 'ai-check-row');
  const keylessChk = document.createElement('input');
  keylessChk.type = 'checkbox';
  keylessChk.checked = state.roomAi.allowNoKey;
  keylessChk.addEventListener('change', () => {
    state.roomAi.allowNoKey = keylessChk.checked;
    saveAiConfig(state.roomAi);
  });
  keylessRow.append(keylessChk, createEl('span', '', '免密钥网关模式（允许不带 Authorization 头直接调用）'));

  form.append(
    createEl('span', 'sub-label', 'API Endpoint（兼容 OpenAI Chat Completions）'),
    epInput,
    createEl('span', 'sub-label', '模型名称（Model）'),
    modelInput,
    createEl('span', 'sub-label', 'API Key（仅存当前浏览器会话，绝不下发给玩家）'),
    keyInput,
    keylessRow,
  );
  modal.appendChild(form);

  if (state.aiTestStatus) {
    modal.appendChild(
      createEl(
        'div',
        `ai-test-result ${state.aiTestStatus.ok ? 'is-ok' : 'is-fail'}`,
        state.aiTestStatus.msg,
      ),
    );
  }

  const mFoot = createEl('div', 'ai-modal-foot');
  const clearBtn = createEl('button', 'btn btn-ghost btn-sm', '清空配置');
  clearBtn.type = 'button';
  clearBtn.addEventListener('click', () => {
    state.roomAi = { enabled: false, endpoint: '', model: '', apiKey: '', allowNoKey: false };
    state.aiTestStatus = null;
    saveAiConfig(state.roomAi);
    renderStage();
  });

  const testBtn = createEl('button', 'btn btn-ghost btn-sm', state.aiBusy ? '正在测试连通…' : '测试连通');
  testBtn.id = 'testAiBtn';
  testBtn.type = 'button';
  testBtn.disabled = state.aiBusy;
  testBtn.addEventListener('click', async () => {
    state.aiBusy = true;
    state.aiTestStatus = null;
    renderStage();
    try {
      const cfg = getEffectiveAiConfigPayload();
      const res = await testAiConfig(cfg);
      if (res.ok) {
        state.aiTestStatus = {
          ok: true,
          msg: `✅ 连通成功！模型 ${res.model} · 延迟 ${res.latencyMs}ms${res.keyless ? '（免密钥模式）' : ''}`,
        };
      } else {
        state.aiTestStatus = { ok: false, msg: `❌ ${res.error || '连通失败'}` };
      }
    } catch (err) {
      state.aiTestStatus = { ok: false, msg: `❌ ${err?.message || '测试请求失败'}` };
    } finally {
      state.aiBusy = false;
      renderStage();
    }
  });

  const doneBtn = createEl('button', 'btn btn-primary btn-sm', '保存并返回');
  doneBtn.type = 'button';
  doneBtn.addEventListener('click', () => {
    saveAiConfig(state.roomAi);
    state.aiModalOpen = false;
    renderStage();
  });

  mFoot.append(clearBtn, testBtn, doneBtn);
  modal.appendChild(mFoot);
  backdrop.appendChild(modal);
  return backdrop;
}

async function handleGeneratePreviewQuestion() {
  if (state.aiBusy) return;
  if (!isLiveAiReady()) {
    state.aiModalOpen = true;
    renderStage();
    return;
  }
  state.aiBusy = true;
  setBanner('');
  renderStage();
  try {
    const theme = state.isCoupleMode ? 'couple' : state.aiThemeChoice;
    const res = await generateAiQuestion({
      theme,
      format: state.formatChoice,
      recentQuestions: state.recentPreviewQuestions,
      aiConfig: getEffectiveAiConfigPayload(),
    });
    if (res?.ok && res.question) {
      state.deckChoice = 'custom';
      state.customQuestion = res.question.question;
      state.customFollowUp = res.question.followUp;
      state.recentPreviewQuestions.push(res.question.question);
      if (state.recentPreviewQuestions.length > 12) state.recentPreviewQuestions.shift();
      setBanner('✨ AI 已实时生成一组全新题目与追问，不满意可再点一次换题！');
    } else {
      setBanner(res?.reason || 'AI 出题暂时不可用，请检查实时 AI 设置或使用精选题库', true);
    }
  } catch (err) {
    setBanner(err?.message || 'AI 出题请求失败', true);
  } finally {
    state.aiBusy = false;
    renderStage();
  }
}

function formatHostAiPillLabel() {
  if (state.roomAi.enabled && state.roomAi.endpoint.trim()) {
    return `⚡ 自定义在线模型 · ${state.roomAi.model.trim() || '已配置'}`;
  }
  if (state.serverAiStatus?.configured) {
    const m = state.serverAiStatus.model || '在线模型';
    return /deepseek/i.test(m) ? '⚡ DeepSeek 在线就绪 · 设置' : `⚡ 在线模型就绪 · ${m}`;
  }
  return '📚 预设题库 · 本地演示（配置模型）';
}

async function handleQuickRoadshowLaunch(kind = 'classic') {
  if (state.busyAction) return;
  if (kind === 'draw') {
    selectPresetMode('draw');
    state.paceChoice = 'stage';
    state.customTimersEnabled = false;
    syncPresetTimersFromPace();
  } else if (kind === 'twist') {
    selectPresetMode('all_human');
    state.paceChoice = 'stage';
    state.customTimersEnabled = false;
    syncPresetTimersFromPace();
  } else {
    selectPresetMode('classic');
    state.paceChoice = 'stage';
    state.customTimersEnabled = false;
    state.challengeChoice = 'none';
    syncPresetTimersFromPace();
  }
  await handleCreateRoom();
}

const HOST_APP_VERSION = 'V6.2.1';

function renderRoadshowLaunchpad() {
  const aiReady = isLiveAiReady();
  const wrap = createEl('section', 'launchpad roadshow-launchpad is-minimal');
  wrap.dataset.version = HOST_APP_VERSION;

  const topRow = createEl('div', 'launchpad-head-row is-minimal');
  const aiBtn = createEl(
    'button',
    `ai-status-pill ${aiReady ? 'is-live' : 'is-offline'}`,
    aiReady ? '● 在线模型' : '○ 本地题库',
  );
  aiBtn.id = 'openAiModalBtn';
  aiBtn.type = 'button';
  aiBtn.dataset.action = 'open-ai-settings';
  aiBtn.addEventListener('click', () => {
    state.aiModalOpen = true;
    renderStage();
  });
  topRow.append(aiBtn);
  wrap.appendChild(topRow);

  const hero = createEl('div', 'roadshow-hero is-minimal');
  hero.appendChild(createEl('h2', 'roadshow-title', '人类验证码'));

  const primaryActions = createEl('div', 'roadshow-primary-actions');
  const launchBtn = createEl(
    'button',
    'btn btn-primary btn-xl roadshow-main-cta',
    state.busyAction ? '正在开启…' : '开始 70 秒经典局',
  );
  launchBtn.id = 'roadshowLaunchBtn';
  launchBtn.type = 'button';
  launchBtn.dataset.action = 'launch-classic';
  launchBtn.disabled = state.busyAction;
  launchBtn.addEventListener('click', () => handleQuickRoadshowLaunch('classic'));

  const secondaryRow = createEl('div', 'roadshow-quick-row');
  const drawQuickBtn = createEl('button', 'btn btn-ghost roadshow-quick-btn', '绘画局');
  drawQuickBtn.id = 'roadshowDrawBtn';
  drawQuickBtn.type = 'button';
  drawQuickBtn.dataset.action = 'launch-draw';
  drawQuickBtn.disabled = state.busyAction;
  drawQuickBtn.addEventListener('click', () => handleQuickRoadshowLaunch('draw'));

  const twistQuickBtn = createEl('button', 'btn btn-ghost roadshow-quick-btn', '反转局');
  twistQuickBtn.id = 'roadshowTwistBtn';
  twistQuickBtn.type = 'button';
  twistQuickBtn.dataset.action = 'launch-twist';
  twistQuickBtn.disabled = state.busyAction;
  twistQuickBtn.addEventListener('click', () => handleQuickRoadshowLaunch('twist'));

  const expandBtn = createEl('button', 'btn btn-ghost roadshow-quick-btn is-studio-toggle', '自定义');
  expandBtn.id = 'toggleStudioBtn';
  expandBtn.type = 'button';
  expandBtn.dataset.action = 'open-studio';
  expandBtn.addEventListener('click', () => {
    state.studioExpanded = true;
    renderStage();
  });

  secondaryRow.append(drawQuickBtn, twistQuickBtn, expandBtn);
  primaryActions.append(launchBtn, secondaryRow);
  hero.appendChild(primaryActions);
  wrap.appendChild(hero);

  const foot = createEl('div', 'roadshow-foot is-minimal');
  const soloLink = createEl('a', 'roadshow-foot-link', '单人自证');
  soloLink.href = buildNavUrl('/solo');
  const duoLink = createEl('a', 'roadshow-foot-link', '双人同屏');
  duoLink.href = buildNavUrl('/duo');
  foot.append(soloLink, duoLink);
  wrap.appendChild(foot);

  const nodes = [wrap];
  if (state.aiModalOpen) nodes.push(buildAiModal());
  el.stage.replaceChildren(...nodes);
}

function renderLaunchpad() {
  clearSketchCleanups();
  if (!state.studioExpanded) {
    renderRoadshowLaunchpad();
    return;
  }
  const wrap = createEl('section', 'launchpad launchpad-v25');

  const headRow = createEl('div', 'launchpad-head-row');
  const headLeft = createEl('div', 'launchpad-head-left');
  headLeft.appendChild(createEl('div', 'launchpad-tag', 'HOST STUDIO V6.2.1 · 高级自定义控制台（双人 / 模仿秀 / 戏精面具 / 心灵感应 / 手绘 / 反转）'));
  headLeft.appendChild(createEl('h2', '', '自定义人数、玩法、题库与节奏'));
  headRow.appendChild(headLeft);

  const headRight = createEl('div', 'launchpad-head-right');
  const backRoadshowBtn = createEl('button', 'btn btn-ghost btn-sm', '← 一键路演模式');
  backRoadshowBtn.id = 'collapseStudioBtn';
  backRoadshowBtn.type = 'button';
  backRoadshowBtn.addEventListener('click', () => {
    state.studioExpanded = false;
    renderStage();
  });

  const duoHallLink = createEl('a', 'btn btn-ghost btn-sm', '👥 双人直玩厅');
  duoHallLink.href = '/duo';
  duoHallLink.style.textDecoration = 'none';

  const diceBtn = createEl('button', 'btn btn-ghost btn-sm', '🎲 随机混搭');
  diceBtn.id = 'randomMixBtn';
  diceBtn.type = 'button';
  diceBtn.addEventListener('click', randomizeArcadeSetup);

  const aiReady = isLiveAiReady();
  const aiBtn = createEl(
    'button',
    `ai-status-pill ${aiReady ? 'is-live' : 'is-offline'}`,
    formatHostAiPillLabel(),
  );
  aiBtn.id = 'openAiModalBtn';
  aiBtn.type = 'button';
  aiBtn.addEventListener('click', () => {
    state.aiModalOpen = true;
    renderStage();
  });
  headRight.append(backRoadshowBtn, duoHallLink, diceBtn, aiBtn);
  headRow.appendChild(headRight);
  wrap.appendChild(headRow);

  // 1. Quick Preset Bar (6 Party Arcade Modes!)
  const modeGrid = createEl('div', 'mode-cards is-six');
  const twistPresetId = state.presetMode === 'solo_human' ? 'solo_human' : 'all_human';
  const isAnyDuoPreset = state.presetMode === 'duo' || state.presetMode === 'mimic' || state.presetMode === 'duel';
  [
    { id: 'classic', badge: '4 真 + 2 AI', title: '经典推理', desc: '聚会标准局，72 题不重样' },
    {
      id: 'duo',
      badge: state.presetMode === 'mimic' ? '👯 灵魂模仿' : state.presetMode === 'duel' ? '⚔️ AI 裁判' : '👥 2 人专场',
      title: state.presetMode === 'mimic' ? '👯 灵魂模仿秀' : state.presetMode === 'duel' ? '⚔️ 嘴强 PK 赛' : '👥 双人小游戏',
      desc: '寻真 / 模仿秀 / 嘴强 PK 切换',
      cls: 'is-duo-card',
      forceSelected: isAnyDuoPreset,
    },
    { id: 'roleplay', badge: '🎭 戏精对决', title: '角色面具局', desc: '全员演猫/书生/霸总', cls: 'is-rp-card' },
    { id: 'telepathy', badge: '🧠 默契脑波', title: '心灵感应局', desc: '同频词防撞 AI 脑回路', cls: 'is-tele-card' },
    { id: 'draw', badge: '🎨 灵魂手绘', title: '绘画验证码', desc: '手绘蚊子/暗号大屏重绘' },
    {
      id: twistPresetId,
      badge: state.presetMode === 'solo_human' ? '1 真 + 5 AI' : '4 真 + 0 AI',
      title: state.presetMode === 'solo_human' ? '⚡ 只有你一人' : '⚡ 反转盲盒',
      desc: state.presetMode === 'solo_human' ? '再点切回全员真人' : '全员真人/点此切 1v5',
      isTwistToggle: true,
    },
  ].forEach((m) => {
    const classes = ['mode-card'];
    if (state.presetMode === m.id || m.forceSelected) classes.push('is-selected');
    if (m.cls) classes.push(m.cls);
    const card = createEl('button', classes.join(' '));
    card.type = 'button';
    card.dataset.modePreset = m.id;
    card.appendChild(createEl('span', 'mode-card-badge', m.badge));
    card.appendChild(createEl('strong', 'mode-card-title', m.title));
    card.appendChild(createEl('span', 'mode-card-desc', m.desc));
    card.addEventListener('click', () => {
      if (m.isTwistToggle && state.presetMode === 'all_human') {
        selectPresetMode('solo_human');
      } else if (m.isTwistToggle && state.presetMode === 'solo_human') {
        selectPresetMode('all_human');
      } else {
        selectPresetMode(m.id);
      }
    });
    modeGrid.appendChild(card);
  });
  wrap.appendChild(modeGrid);

  // 2. Full Customizer Studio Grid (3 balanced columns)
  const studio = createEl('div', 'studio-grid');

  // Column 1: Roster Composition
  const colRoster = createEl('div', 'config-group');
  const totalSeats = state.humanCount + state.botCount;
  const seatRange = `A–${ALL_SEAT_LETTERS[totalSeats - 1]}`;
  const rosterTitleRow = createEl('div', 'config-label-row');
  rosterTitleRow.appendChild(createEl('span', 'config-label', '人数与阵容配比'));
  rosterTitleRow.appendChild(createEl('span', 'seat-sum-pill', `共 ${totalSeats} 席 (${seatRange})`));
  colRoster.appendChild(rosterTitleRow);

  colRoster.appendChild(
    buildStepper({
      label: '真人玩家数',
      hint: state.isCoupleMode ? '双人寻真模式固定为 2 人' : '需扫码入座人数 (1–6)',
      value: state.humanCount,
      min: 1,
      max: 6,
      testId: 'humans',
      disabled: state.isCoupleMode,
      onChange: (v) => {
        clampCounts(v, state.botCount, 'human');
        renderStage();
      },
    }),
  );
  colRoster.appendChild(
    buildStepper({
      label: state.isCoupleMode ? 'AI 冒充者数' : 'AI 对手数',
      hint: state.isCoupleMode ? '混在两人中间假装熟人 (1–6)' : '0 即全员真人局 (0–6)',
      value: state.botCount,
      min: state.isCoupleMode ? 1 : 0,
      max: 6,
      testId: 'bots',
      onChange: (v) => {
        clampCounts(state.humanCount, v, 'bot');
        renderStage();
      },
    }),
  );

  // Format switch (Text vs Draw — works with Duo mode too!)
  const fmtRow = createEl('div', 'inline-pills-row');
  [
    { id: 'text', label: '文字作答' },
    { id: 'draw', label: '🎨 灵魂绘画' },
  ].forEach((f) => {
    const b = createEl('button', `mini-seg-btn ${state.formatChoice === f.id ? 'is-selected' : ''}`, f.label);
    b.type = 'button';
    b.dataset.format = f.id;
    b.addEventListener('click', () => {
      state.formatChoice = f.id;
      if (f.id === 'draw') {
        state.deckChoice = state.isCoupleMode ? 'cd01' : 'd01';
      } else {
        state.deckChoice = state.isCoupleMode ? 'duo_shuffle' : 'party_shuffle';
      }
      syncPresetTimersFromPace();
      renderStage();
    });
    fmtRow.appendChild(b);
  });
  colRoster.appendChild(fmtRow);

  // Column 2: Mechanics
  const colMech = createEl('div', 'config-group');
  colMech.appendChild(createEl('div', 'config-label', '核心玩法 · AI 性格 · 卧底数'));

  if (state.humanCount === 2 && state.botCount >= 1 && state.variantChoice !== 'roleplay' && state.variantChoice !== 'telepathy') {
    const duoSwitchBox = createEl('div', 'duo-submode-box');
    duoSwitchBox.appendChild(
      createEl(
        'div',
        'duo-submode-head',
        state.variantChoice === 'mimic'
          ? '👯 灵魂模仿秀（互相演对方，终票锁 1 席认出谁在演你）'
          : state.variantChoice === 'duel'
            ? '⚔️ 嘴强王者 PK（2人+AI踢馆，DeepSeek 现场打分颁 MVP）'
            : state.isCoupleMode
              ? '👥 双人寻真小游戏（在 AI 冒充者里锁 1 席认出彼此）'
              : '🤝 2 人联手捉 AI（可开卧底/反转，点击可切双人专场）',
      ),
    );
    const subRow = createEl('div', 'inline-pills-row is-four-pills');
    [
      { id: 'duo', label: '👥 寻真' },
      { id: 'mimic', label: '👯 模仿秀' },
      { id: 'duel', label: '⚔️ 嘴强PK' },
      { id: 'classic_2p', label: '🤝 捉AI' },
    ].forEach((sub) => {
      const active = (sub.id === 'classic_2p' && !state.isCoupleMode && state.variantChoice !== 'duel')
        || (sub.id === 'duo' && state.variantChoice === 'duo')
        || (sub.id === 'mimic' && state.variantChoice === 'mimic')
        || (sub.id === 'duel' && state.variantChoice === 'duel');
      const b = createEl('button', `mini-seg-btn ${active ? 'is-selected' : ''}`, sub.label);
      b.type = 'button';
      b.dataset.duoSubmode = sub.id;
      b.addEventListener('click', () => {
        if (sub.id === 'classic_2p') {
          state.isCoupleMode = false;
          state.variantChoice = 'classic';
          state.presetMode = 'custom';
          state.deckChoice = 'party_shuffle';
          renderStage();
        } else {
          selectPresetMode(sub.id);
        }
      });
      subRow.appendChild(b);
    });
    duoSwitchBox.appendChild(subRow);
    colMech.appendChild(duoSwitchBox);
  } else {
    const twistBtn = createEl('button', `toggle-strip ${state.twistChoice ? 'is-selected' : ''}`);
    twistBtn.type = 'button';
    twistBtn.dataset.toggle = 'twist';
    twistBtn.disabled = state.botCount === 0;
    twistBtn.appendChild(
      createEl(
        'strong',
        '',
        state.twistChoice ? '⚡ 隐藏 AI 数量（反转自由票 0–N）' : `公开 AI 数量（终票必选 ${state.botCount} 席）`,
      ),
    );
    twistBtn.appendChild(
      createEl(
        'span',
        '',
        state.botCount === 0
          ? '0 AI 局自动启用反转自由票（集合完全命中计分）'
          : (state.twistChoice ? '玩家不知真实 AI 数，终票可自由选 0–N 人' : '点击可切换为隐藏 AI 数量心理反转局'),
      ),
    );
    twistBtn.addEventListener('click', () => {
      if (state.botCount === 0) return;
      state.twistChoice = !state.twistChoice;
      state.presetMode = 'custom';
      renderStage();
    });
    colMech.appendChild(twistBtn);
  }

  // AI Persona Style
  const styleLabel = createEl('div', 'sub-label', state.isCoupleMode ? 'AI 冒充者演法' : 'AI 拟人风格');
  const styleRow = createEl('div', 'inline-pills-row is-three');
  [
    { id: 'standard', label: state.isCoupleMode ? '走心伪装' : '写实拟人' },
    { id: 'clumsy', label: '故意笨拙' },
    { id: 'mixed', label: '混合人格' },
  ].forEach((st) => {
    const b = createEl('button', `mini-seg-btn ${state.botStyleChoice === st.id ? 'is-selected' : ''}`, st.label);
    b.type = 'button';
    b.dataset.botStyle = st.id;
    b.disabled = state.botCount === 0 || state.formatChoice === 'draw';
    b.addEventListener('click', () => {
      state.botStyleChoice = st.id;
      if (!state.isCoupleMode) state.presetMode = 'custom';
      renderStage();
    });
    styleRow.appendChild(b);
  });
  colMech.append(styleLabel, styleRow);

  // Undercover count (disabled in couple mode)
  const maxUnder = state.isCoupleMode ? 0 : Math.min(2, Math.max(0, state.humanCount - 1));
  const underLabel = createEl('div', 'sub-label', state.isCoupleMode ? '秘密卧底（寻 TA 模式自动关闭）' : '秘密卧底（真人伪装 AI）');
  const underRow = createEl('div', 'inline-pills-row is-three');
  [0, 1, 2].forEach((cnt) => {
    const b = createEl(
      'button',
      `mini-seg-btn ${state.undercoverCount === cnt ? 'is-selected' : ''}`,
      cnt === 0 ? '关闭' : `${cnt} 位卧底`,
    );
    b.type = 'button';
    b.dataset.undercoverCount = String(cnt);
    b.disabled = cnt > maxUnder;
    b.addEventListener('click', () => {
      state.undercoverCount = cnt;
      state.presetMode = 'custom';
      renderStage();
    });
    underRow.appendChild(b);
  });
  colMech.append(underLabel, underRow);

  // Rule Challenge Overlay selector (works with any text game!)
  const chSelect = document.createElement('select');
  chSelect.className = 'studio-select';
  chSelect.id = 'challengeSelect';
  chSelect.disabled = state.formatChoice === 'draw';
  for (const co of CHALLENGE_OPTIONS) {
    const opt = document.createElement('option');
    opt.value = co.value;
    opt.textContent = co.label;
    if (co.value === state.challengeChoice) opt.selected = true;
    chSelect.appendChild(opt);
  }
  chSelect.addEventListener('change', () => {
    state.challengeChoice = chSelect.value;
    renderStage();
  });
  colMech.appendChild(chSelect);

  // Column 3: Topic / Live AI Question + Pace / Custom Timers
  const colTopic = createEl('div', 'config-group');
  const topicHead = createEl('div', 'config-label-row');
  topicHead.appendChild(createEl('span', 'config-label', '题库 / AI 实时出题与计时'));
  const aiGenQuickBtn = createEl('button', 'mini-ai-gen-btn', state.aiBusy ? '出题中…' : '✨ AI 现出一题');
  aiGenQuickBtn.id = 'aiGenQuestionBtn';
  aiGenQuickBtn.type = 'button';
  aiGenQuickBtn.disabled = state.aiBusy;
  aiGenQuickBtn.addEventListener('click', handleGeneratePreviewQuestion);
  topicHead.appendChild(aiGenQuickBtn);
  colTopic.appendChild(topicHead);

  const deckSelect = document.createElement('select');
  deckSelect.className = 'studio-select';
  deckSelect.id = 'deckSelect';
  const deckGroups = state.formatChoice === 'draw' ? DRAW_DECK_GROUPS : TEXT_DECK_GROUPS;
  for (const grp of deckGroups) {
    const og = document.createElement('optgroup');
    og.label = grp.label;
    for (const o of grp.options) {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      if (o.value === state.deckChoice) opt.selected = true;
      og.appendChild(opt);
    }
    deckSelect.appendChild(og);
  }
  deckSelect.addEventListener('change', () => {
    state.deckChoice = deckSelect.value;
    renderStage();
  });
  colTopic.appendChild(deckSelect);

  if (state.deckChoice === 'ai_auto') {
    const themeRow = createEl('div', 'inline-pills-row is-five-pills');
    [
      { id: 'party', label: '🔥聚会' },
      { id: 'duo', label: '👥双人' },
      { id: 'roleplay', label: '🎭戏精' },
      { id: 'telepathy', label: '🧠同频' },
      { id: 'weird', label: '🌀脑洞' },
    ].forEach((th) => {
      const b = createEl('button', `mini-seg-btn ${state.aiThemeChoice === th.id ? 'is-selected' : ''}`, th.label);
      b.type = 'button';
      b.dataset.aiTheme = th.id;
      b.addEventListener('click', () => {
        state.aiThemeChoice = th.id;
        renderStage();
      });
      themeRow.appendChild(b);
    });
    colTopic.appendChild(themeRow);
    if (!aiReady) {
      const tip = createEl('div', 'ai-inline-tip', '提示：未配置在线模型时将自动从 72 题零重复预设题库抽题；点击右上角可配置在线模型');
      colTopic.appendChild(tip);
    }
  } else if (state.deckChoice === 'custom') {
    const qInput = document.createElement('input');
    qInput.type = 'text';
    qInput.className = 'studio-input';
    qInput.id = 'customQuestionInput';
    qInput.maxLength = 60;
    qInput.placeholder = state.formatChoice === 'draw' ? '自定义画题（如：请画一个刚发现忘带钥匙的表情）' : '自定义主问题（2–60 字，或点右上角 AI 现出）';
    qInput.value = state.customQuestion;
    qInput.addEventListener('input', () => { state.customQuestion = qInput.value; });

    const fInput = document.createElement('input');
    fInput.type = 'text';
    fInput.className = 'studio-input';
    fInput.id = 'customFollowUpInput';
    fInput.maxLength = 60;
    fInput.placeholder = '自定义追问（2–60 字，紧扣主问题补细节）';
    fInput.value = state.customFollowUp;
    fInput.addEventListener('input', () => { state.customFollowUp = fInput.value; });

    colTopic.append(qInput, fInput);
  }

  // Pace buttons + custom timer toggle
  const paceRow = createEl('div', 'inline-pills-row is-four');
  [
    { id: 'fast', label: '极速' },
    { id: 'stage', label: '路演' },
    { id: 'normal', label: '标准' },
  ].forEach((p) => {
    const b = createEl(
      'button',
      `mini-seg-btn ${!state.customTimersEnabled && state.paceChoice === p.id ? 'is-selected' : ''}`,
      p.label,
    );
    b.type = 'button';
    b.dataset.pace = p.id;
    b.addEventListener('click', () => {
      state.paceChoice = p.id;
      state.customTimersEnabled = false;
      syncPresetTimersFromPace();
      renderStage();
    });
    paceRow.appendChild(b);
  });
  const timerToggle = createEl(
    'button',
    `mini-seg-btn ${state.customTimersEnabled ? 'is-selected' : ''}`,
    '自定秒',
  );
  timerToggle.type = 'button';
  timerToggle.dataset.toggle = 'customTimers';
  timerToggle.addEventListener('click', () => {
    state.customTimersEnabled = !state.customTimersEnabled;
    renderStage();
  });
  paceRow.appendChild(timerToggle);
  colTopic.appendChild(paceRow);

  if (state.customTimersEnabled) {
    const tGrid = createEl('div', 'timer-inputs-grid');
    [
      { key: 'writeSec', label: state.formatChoice === 'draw' ? '作画' : '回答' },
      { key: 'guessSec', label: state.isCoupleMode ? '初认' : '初猜' },
      { key: 'followSec', label: '追问' },
      { key: 'voteSec', label: state.isCoupleMode ? '锁TA' : '终票' },
    ].forEach(({ key, label }) => {
      const box = createEl('label', 'timer-field');
      box.appendChild(createEl('span', '', `${label}(s)`));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '10';
      inp.max = '90';
      inp.value = String(state.timers[key]);
      inp.dataset.timerKey = key;
      inp.addEventListener('change', () => {
        const n = Math.max(10, Math.min(90, Math.round(Number(inp.value) || 15)));
        state.timers[key] = n;
        inp.value = String(n);
      });
      box.appendChild(inp);
      tGrid.appendChild(box);
    });
    colTopic.appendChild(tGrid);
  } else {
    const totalSec = state.timers.writeSec + state.timers.guessSec + state.timers.followSec + state.timers.voteSec;
    colTopic.appendChild(
      createEl(
        'div',
        'timer-summary-line',
        `计时：${state.timers.writeSec}s / ${state.timers.guessSec}s / ${state.timers.followSec}s / ${state.timers.voteSec}s（共 ${totalSec} 秒）`,
      ),
    );
  }

  studio.append(colRoster, colMech, colTopic);
  wrap.appendChild(studio);

  // 3. Footer Summary & Launch CTA
  const footer = createEl('div', 'launchpad-footer');
  const summaryParts = [
    `${state.humanCount} 真人 + ${state.botCount} AI（${totalSeats} 席）`,
    state.isCoupleMode
      ? '👥 双人寻真'
      : state.variantChoice === 'roleplay'
        ? '🎭 角色面具局'
        : state.variantChoice === 'telepathy'
          ? '🧠 心灵感应局'
          : (state.formatChoice === 'draw' ? '🎨 绘画验证码' : '文字推理'),
    state.isCoupleMode
      ? '每人锁 1 席认出彼此'
      : (state.twistChoice ? '⚡隐藏 AI 数反转' : `精准找 ${state.botCount} 名 AI`),
  ];
  if (state.challengeChoice !== 'none' && state.formatChoice !== 'draw') {
    const cMeta = CHALLENGE_OPTIONS.find((c) => c.value === state.challengeChoice);
    summaryParts.push(cMeta ? cMeta.label.split('：')[0] : state.challengeChoice);
  }
  if (state.undercoverCount > 0 && !state.isCoupleMode) summaryParts.push(`${state.undercoverCount} 位卧底`);
  if (aiReady) summaryParts.push('⚡实时 AI 生效');
  footer.appendChild(createEl('div', 'launchpad-hint', `当前配置：${summaryParts.join(' · ')}`));

  const createBtn = createEl(
    'button',
    `btn ${state.isCoupleMode ? 'btn-duo' : 'btn-primary'} btn-lg`,
    state.busyAction ? '正在创建房间...' : (state.isCoupleMode ? '👥 开启双人寻真局' : '创建验证房间'),
  );
  createBtn.id = 'createRoomBtn';
  createBtn.type = 'button';
  createBtn.disabled = state.busyAction;
  createBtn.addEventListener('click', handleCreateRoom);
  footer.appendChild(createBtn);

  wrap.appendChild(footer);

  const nodes = [wrap];
  if (state.aiModalOpen) nodes.push(buildAiModal());
  el.stage.replaceChildren(...nodes);
}

function renderLobby(v) {
  clearSketchCleanups();
  const rules = v.rules || { minPlayers: 4, maxPlayers: 4, twist: false, format: 'text', seatCount: 6, isCouple: false };
  const seatCount = rules.seatCount || 6;
  const grid = createEl('section', 'lobby-grid');

  // Left: QR + 6-digit code
  const qrPanel = createEl('div', 'qr-panel');
  const qrFrame = createEl('div', 'qr-frame');
  if (state.qrObjectUrl) {
    const img = document.createElement('img');
    img.src = state.qrObjectUrl;
    img.alt = `加入房间 ${v.code} 的二维码`;
    qrFrame.appendChild(img);
  } else if (state.qrError) {
    qrFrame.appendChild(createEl('div', 'qr-fallback', state.qrError));
  } else {
    qrFrame.appendChild(createEl('div', 'qr-fallback', '正在本地生成二维码...'));
  }
  qrPanel.appendChild(qrFrame);
  const codeEl = createEl('div', 'room-code-digits', formatRoomCode(v.code));
  codeEl.dataset.roomCode = v.code;
  qrPanel.appendChild(codeEl);
  const copyBtn = createEl(
    'button',
    'btn btn-ghost btn-sm copy-join-btn',
    state.copiedJoinUrl ? '已复制链接' : '复制加入链接',
  );
  copyBtn.id = 'copyJoinUrlBtn';
  copyBtn.type = 'button';
  copyBtn.dataset.action = 'copy-join-url';
  copyBtn.addEventListener('click', async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(v.joinUrl);
      }
      state.copiedJoinUrl = true;
      renderStage();
      setTimeout(() => {
        state.copiedJoinUrl = false;
        if (state.view?.phase === 'LOBBY') renderStage();
      }, 2200);
    } catch {
      setBanner('请直接让玩家扫描上方二维码或输入 6 位房间码');
    }
  });
  qrPanel.appendChild(copyBtn);

  // Right: Roster & Start controls
  const roster = createEl('div', 'roster-panel');

  const slotsSec = createEl('div', 'slots-section');
  const slotsHead = createEl('div', 'slots-header');
  const ready = typeof v.lobbyReady === 'boolean' ? v.lobbyReady : v.joined >= rules.minPlayers;
  const needMore = Math.max(0, (rules.minPlayers || 0) - (v.joined || 0));

  if (rules.twist) {
    const countEl = createEl('div', 'slots-count');
    countEl.append(createEl('strong', '', ready ? '已就绪' : '等候扫码'));
    slotsHead.appendChild(countEl);

    const peekBtn = createEl(
      'button',
      'btn btn-ghost btn-sm',
      state.showTwistCount ? '隐藏人数' : '私看人数',
    );
    peekBtn.id = 'toggleTwistPeekBtn';
    peekBtn.type = 'button';
    peekBtn.addEventListener('click', () => {
      state.showTwistCount = !state.showTwistCount;
      renderStage();
    });
    slotsHead.appendChild(peekBtn);
    slotsSec.appendChild(slotsHead);

    if (state.showTwistCount) {
      const privStrip = createEl(
        'div',
        'twist-private-peek',
        `已入座 ${v.joined} / ${rules.minPlayers} 真人 · 总席位 ${seatCount}`,
      );
      slotsSec.appendChild(privStrip);
    }

    const mysteryBox = createEl('div', `twist-public-stage ${ready ? 'is-ready' : ''}`);
    const mCopy = createEl('div', 'twist-public-copy');
    mCopy.appendChild(
      createEl(
        'strong',
        '',
        ready ? '达到开局条件' : '反转局 · 隐藏人数与配比',
      ),
    );
    mysteryBox.appendChild(mCopy);
    slotsSec.appendChild(mysteryBox);
  } else {
    const countEl = createEl('div', 'slots-count');
    countEl.append(createEl('strong', '', `${v.joined} / ${rules.maxPlayers}`));
    slotsHead.appendChild(countEl);

    if (!ready) {
      slotsHead.appendChild(createEl('span', 'launchpad-hint', `还差 ${needMore} 人`));
    }
    slotsSec.appendChild(slotsHead);

    const slotsGrid = createEl('div', `slots-grid ${seatCount > 6 ? 'is-eight-pods' : ''}`);
    for (let i = 1; i <= rules.maxPlayers; i += 1) {
      const filled = i <= v.joined;
      const pad = createEl('div', `seat-pad ${filled ? 'is-filled' : ''}`);
      pad.appendChild(createEl('span', 'pad-dot'));
      const info = createEl('div', 'pad-info');
      info.appendChild(createEl('span', 'pad-title', `真人 0${i}`));
      info.appendChild(createEl('span', 'pad-sub', filled ? '已入座' : '空位'));
      pad.appendChild(info);
      slotsGrid.appendChild(pad);
    }
    const botTotal = rules.expectedBots ?? 0;
    for (let i = 1; i <= botTotal; i += 1) {
      const pad = createEl('div', 'seat-pad is-server');
      pad.appendChild(createEl('span', 'pad-dot'));
      const info = createEl('div', 'pad-info');
      info.appendChild(createEl('span', 'pad-title', `AI 0${i}`));
      info.appendChild(createEl('span', 'pad-sub', v.mode === 'live' ? '在线' : '预设'));
      pad.appendChild(info);
      slotsGrid.appendChild(pad);
    }
    slotsSec.appendChild(slotsGrid);
  }
  roster.appendChild(slotsSec);

  const controls = createEl('div', 'lobby-controls');
  const resetBox = createEl('div', 'reset-box');
  if (state.confirmReset) {
    const confirmBtn = createEl('button', 'btn btn-danger', '确认清空席位并重来');
    confirmBtn.id = 'confirmResetBtn';
    confirmBtn.type = 'button';
    confirmBtn.disabled = state.busyAction;
    confirmBtn.addEventListener('click', () => handleHostAction('reset'));

    const cancelBtn = createEl('button', 'btn btn-ghost', '取消');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      state.confirmReset = false;
      renderStage();
    });
    resetBox.append(confirmBtn, cancelBtn);
  } else {
    const resetBtn = createEl('button', 'btn btn-ghost', '重置入场席位');
    resetBtn.id = 'resetRoomBtn';
    resetBtn.type = 'button';
    resetBtn.disabled = state.busyAction || v.joined === 0;
    resetBtn.addEventListener('click', () => {
      state.confirmReset = true;
      renderStage();
    });
    resetBox.appendChild(resetBtn);
  }

  const startLabel = state.busyAction
    ? (rules.autoAiQuestion && v.mode === 'live' ? '✨ 在线模型现出新题…' : '正在开局…')
    : ready
      ? (rules.isCouple ? '👥 双方就绪 · 立即开局' : '全员就绪 · 立即开局')
      : (rules.twist ? '等待玩家扫码入座…' : `等待入座 (${v.joined}/${rules.minPlayers})`);
  const startBtn = createEl('button', `btn ${rules.isCouple ? 'btn-duo' : 'btn-primary'} btn-lg`, startLabel);
  startBtn.id = 'startGameBtn';
  startBtn.type = 'button';
  startBtn.disabled = state.busyAction || !ready;
  startBtn.addEventListener('click', () => handleHostAction('start'));

  controls.append(resetBox, startBtn);
  roster.appendChild(controls);

  grid.append(qrPanel, roster);
  el.stage.replaceChildren(grid);
}

function renderWrite(v) {
  clearSketchCleanups();
  const isDraw = v.rules?.format === 'draw';
  const isCouple = Boolean(v.rules?.isCouple);
  const seatCount = v.rules?.seatCount || 6;
  const sec = createEl('section', 'write-stage');
  sec.appendChild(
    createEl(
      'div',
      'stage-eyebrow',
      isCouple
        ? (isDraw ? '👥 DUO DRAW · 画出专属暗号让对面一眼认出' : '👥 ROUND 1 · 留下只有熟人秒懂的回答（1–40 字）')
        : (isDraw ? 'ROUND 1 · 灵魂作画验证码（手机触控手绘）' : 'ROUND 1 · 第一轮作答（1–40 字）'),
    ),
  );
  sec.appendChild(createEl('h2', 'big-question', v.question || ''));
  if (v.rules?.roleplayMask || v.rules?.challenge) {
    const badgesBar = createEl('div', 'write-arcade-pills');
    if (v.rules?.roleplayMask) {
      badgesBar.appendChild(
        createEl(
          'div',
          'arcade-rule-pill is-mask',
          `🎭 本局全员面具：${v.rules.roleplayMask.badge} — ${v.rules.roleplayMask.rule}`,
        ),
      );
    }
    if (v.rules?.challenge) {
      badgesBar.appendChild(
        createEl(
          'div',
          'arcade-rule-pill is-challenge',
          `⚡ 规则约束：${v.rules.challenge.label} — ${v.rules.challenge.desc}`,
        ),
      );
    }
    sec.appendChild(badgesBar);
  }
  sec.appendChild(
    createEl(
      'p',
      'write-hint',
      isCouple
        ? '别偷看对方手机！倒计时结束后将与 AI 冒充者一起随机混排亮出'
        : (isDraw
            ? '请用手机手指直接作画（所有席位统一笔触与画布）· 倒计时结束后全部画作同步重绘亮牌'
            : '请用手机写下一句话回答 · 倒计时结束前保密，到点后全部匿名口供同步翻开'),
    ),
  );

  const sealed = createEl('div', `sealed-row ${seatCount > 6 ? 'is-eight-sealed' : ''}`);
  for (const seat of ALL_SEAT_LETTERS.slice(0, seatCount)) {
    const tile = createEl('div', 'sealed-card');
    tile.appendChild(createEl('span', 'sealed-seat', seat));
    tile.appendChild(createEl('span', 'sealed-label', isDraw ? '画板加密中' : '作答加密中'));
    sealed.appendChild(tile);
  }
  sec.appendChild(sealed);
  el.stage.replaceChildren(sec);
}

function buildTestimonyCard(card, v, seatResult, animateSketch, { seatIdx = 0, topVotes = 0 } = {}) {
  const isReveal = v.phase === 'REVEAL' && Boolean(seatResult);
  const isDraw = v.rules?.format === 'draw';
  const isCouple = Boolean(v.rules?.isCouple || v.result?.scoringMode === 'couple');
  const article = createEl('article', `tcard ${isDraw ? 'is-draw-card' : ''}`);
  article.dataset.seat = card.seat;
  article.style.setProperty('--seat-idx', String(seatIdx));

  const undercovers = Array.isArray(v.result?.undercovers)
    ? v.result.undercovers
    : (v.result?.undercover ? [v.result.undercover] : []);
  const myUndercover = undercovers.find((u) => u.seat === card.seat) || null;

  if (isReveal) {
    article.classList.add(seatResult.role === 'bot' ? 'is-role-bot' : 'is-role-human');
    if (topVotes > 0 && Number(seatResult.votes || 0) === topVotes) {
      article.classList.add('is-top-suspect');
    }
    if (Array.isArray(v.result?.framed) && v.result.framed.includes(card.seat)) {
      article.classList.add('is-award-framed');
    }
    if (myUndercover) {
      article.classList.add('is-award-undercover');
    }
  }

  const head = createEl('div', 'tcard-head');
  const headLeft = createEl('div', 'tcard-head-left');
  headLeft.appendChild(createEl('span', 'seat-badge', card.seat));

  if (isReveal && state.revealStep >= 2) {
    article.dataset.role = seatResult.role;
    const roleTag = createEl(
      'span',
      `role-badge ${seatResult.role === 'bot' ? 'is-bot' : 'is-human'}`,
      seatResult.role === 'bot' ? botRoleLabel(v.result) : '真人',
    );
    headLeft.appendChild(roleTag);
    const duelScore = v.result?.aiCommentary?.scores?.[card.seat];
    if (typeof duelScore === 'number') {
      headLeft.appendChild(createEl('span', 'duel-score-pill', `${duelScore} 分`));
    }
  }

  const headRight = createEl('div', 'tcard-head-right');
  if (card.challengeBroken) {
    headRight.appendChild(createEl('span', 'broken-rule-badge', '⚠️ 破戒'));
  }
  if (isReveal && state.revealStep >= 3) {
    const isFramed = Array.isArray(v.result?.framed) && v.result.framed.includes(card.seat);
    const isHidden = Array.isArray(v.result?.hidden) && v.result.hidden.includes(card.seat);

    if (isCouple) {
      const couplePick = v.result?.couple?.pairs?.find((p) => p.seat === card.seat);
      if (couplePick && couplePick.picked) {
        headRight.appendChild(
          createEl(
            'span',
            `award-stamp ${couplePick.foundPartner ? 'is-caught' : 'is-framed'}`,
            couplePick.foundPartner ? `锁中 ${couplePick.picked} ✓` : `错认 ${couplePick.picked} 🤖`,
          ),
        );
      } else if (seatResult.role === 'bot' && isHidden) {
        headRight.appendChild(createEl('span', 'award-stamp is-hidden', '最像真人的 AI'));
      }
    } else {
      if (myUndercover) {
        headRight.appendChild(
          createEl(
            'span',
            'award-stamp is-undercover',
            myUndercover.success ? '🕵️ 卧底成功!' : '🕵️ 秘密卧底',
          ),
        );
      } else if (isFramed) {
        headRight.appendChild(createEl('span', 'award-stamp is-framed', '最冤真人'));
      }

      if (v.result?.allCaught && seatResult.role === 'bot') {
        const totalHumans = typeof v.result.humanCount === 'number'
          ? v.result.humanCount
          : (v.result.seats || []).filter((s) => s.role === 'human').length;
        const allHumansVoted = totalHumans > 0 && Number(v.result.validVotes || 0) >= totalHumans;
        headRight.appendChild(createEl('span', 'award-stamp is-caught', allHumansVoted ? '全员看穿' : '投票者全中'));
      } else if (isHidden) {
        headRight.appendChild(createEl('span', 'award-stamp is-hidden', '最会藏'));
      }
    }
  } else if (!isReveal) {
    headRight.appendChild(createEl('span', 'captcha-check-box'));
  }

  head.append(headLeft, headRight);
  article.appendChild(head);

  const body = createEl('div', 'tcard-body');
  if (isDraw) {
    const sketchWrap = createEl('div', 'tcard-sketch-wrap');
    const canvas = document.createElement('canvas');
    canvas.className = 'tcard-sketch';
    sketchWrap.appendChild(canvas);
    body.appendChild(sketchWrap);

    const stopFn = renderDrawing(canvas, card.drawing, {
      animate: animateSketch,
      durationMs: 1200,
      emptyText: '（超时，未作画）',
    });
    state.sketchCleanups.push(stopFn);
  } else {
    body.appendChild(createEl('p', 'tcard-text', card.text));
  }

  if (typeof card.detail === 'string') {
    const detailWrap = createEl('div', 'tcard-detail-wrap');
    detailWrap.appendChild(createEl('span', 'tcard-detail-label', '追问补充'));
    detailWrap.appendChild(createEl('p', 'tcard-detail', card.detail));
    body.appendChild(detailWrap);
  }
  article.appendChild(body);

  if (isReveal) {
    const footer = createEl('div', 'tcard-reveal-footer');
    const votes = Number(seatResult.votes || 0);
    const voteLabel = isCouple ? (votes > 0 ? `被锁定 ×${votes}` : '无人锁定') : `终票 ${votes} 票`;
    const votePill = createEl('span', `vote-pill ${votes > 0 ? 'has-votes' : ''}`, voteLabel);
    footer.appendChild(votePill);

    const reasons = formatReasonCounts(seatResult.reasons, { isCouple });
    const reasonList = createEl('div', 'reason-list');
    if (reasons.length > 0) {
      for (const r of reasons) {
        reasonList.appendChild(createEl('span', 'reason-chip', `${r.label} ×${r.count}`));
      }
    } else {
      reasonList.appendChild(createEl('span', 'reason-chip', isCouple ? '初认 0 票' : '初猜 0 票'));
    }
    footer.appendChild(reasonList);
    article.appendChild(footer);
  }

  return article;
}

function renderCardsPhase(v) {
  clearSketchCleanups();
  const isDraw = v.rules?.format === 'draw';
  const isCouple = Boolean(v.rules?.isCouple || v.result?.scoringMode === 'couple');
  const wrap = createEl('section', `cards-stage ${isDraw ? 'is-draw-stage' : ''}`);
  if (v.phase === 'REVEAL') {
    wrap.classList.add(`reveal-step-${state.revealStep}`);
    wrap.dataset.revealStage = String(state.revealStep);
  }

  const verdictBanner = v.phase === 'REVEAL' && state.revealStep >= 2
    ? formatRevealVerdictBanner(v.result)
    : null;
  if (v.phase === 'REVEAL' && state.revealStep === 1) {
    const suspense = createEl('div', 'twist-shock-banner is-suspense');
    suspense.appendChild(createEl('span', 'twist-shock-badge', '🔍 第一幕 · 票数锁定'));
    suspense.appendChild(
      createEl(
        'span',
        'twist-shock-text',
        isCouple
          ? '双方的锁定目标与初认理由已亮出！即将揭晓真假同伴…'
          : '全场终票与匿名怀疑理由已亮出！最高票嫌疑人已被标黄，准备翻牌…',
      ),
    );
    wrap.appendChild(suspense);
  } else if (verdictBanner) {
    const shock = createEl('div', `twist-shock-banner is-${verdictBanner.tone}`);
    shock.appendChild(createEl('span', 'twist-shock-badge', verdictBanner.badge));
    shock.appendChild(createEl('span', 'twist-shock-text', verdictBanner.text));
    wrap.appendChild(shock);
  } else {
    const promptBar = createEl('div', `prompt-bar ${v.phase === 'FOLLOW' ? 'is-followup' : ''}`);
    const promptTexts = createEl('div', 'prompt-texts');

    const line1 = createEl('div', 'prompt-line');
    line1.appendChild(createEl('span', 'prompt-tag', isDraw ? '画题' : (v.rules?.questionSource === 'ai' ? '✨ AI 现出' : '主问题')));
    line1.appendChild(
      createEl('span', `prompt-q ${v.phase === 'FOLLOW' ? 'is-secondary' : ''}`, v.question || ''),
    );
    promptTexts.appendChild(line1);

    if (v.followUp) {
      const line2 = createEl('div', 'prompt-line');
      line2.appendChild(createEl('span', 'prompt-tag is-follow', '追问'));
      line2.appendChild(
        createEl('span', `prompt-q ${v.phase === 'FOLLOW' ? 'is-highlight' : ''}`, v.followUp),
      );
      promptTexts.appendChild(line2);
    }

    promptBar.append(promptTexts);
    wrap.appendChild(promptBar);
  }

  const cards = Array.isArray(v.cards) ? v.cards : [];
  const gridClass = cards.length <= 4 ? 'is-four-cards' : cards.length > 6 ? 'is-eight-cards' : '';
  const grid = createEl('div', `cards-grid ${gridClass}`);
  const seatMap = new Map();
  let topVotes = 0;
  if (v.phase === 'REVEAL' && Array.isArray(v.result?.seats)) {
    for (const s of v.result.seats) {
      seatMap.set(s.seat, s);
      if (Number(s.votes || 0) > topVotes) topVotes = Number(s.votes || 0);
    }
  }

  const drawKey = `${v.code}:${v.game}:${v.phase}`;
  const animateSketch = isDraw && v.phase === 'GUESS' && state.animatedDrawKey !== drawKey;
  if (animateSketch) state.animatedDrawKey = drawKey;

  cards.forEach((card, seatIdx) => {
    grid.appendChild(buildTestimonyCard(card, v, seatMap.get(card.seat), animateSketch, { seatIdx, topVotes }));
  });
  wrap.appendChild(grid);

  if (v.phase === 'REVEAL' && v.result) {
    if (state.revealStep < 3) {
      const strip = createEl('div', 'reveal-summary is-pending');
      const actWrap = createEl('div', 'reveal-act-wrap');
      const actsTrack = createEl('div', 'reveal-act-pills');
      [
        { n: 1, label: '① 票数锁定' },
        { n: 2, label: '② 逐席翻牌' },
        { n: 3, label: '③ 战果颁奖' },
      ].forEach((act) => {
        const cls = state.revealStep === act.n ? 'is-active' : (state.revealStep > act.n ? 'is-done' : '');
        actsTrack.appendChild(createEl('span', `reveal-act-pill ${cls}`, act.label));
      });
      const stepMsg = state.revealStep === 1
        ? (isCouple ? '正在公布双方的心动锁定与初认理由...' : '正在亮出终票计数与匿名初猜理由...')
        : (isCouple ? '真假同伴依次翻牌！看看谁被 AI 冒充者截胡！' : 'A→F 逐席翻牌！AI 身份正在现形...');
      actWrap.append(actsTrack, createEl('div', 'reveal-cue-line', stepMsg));
      strip.appendChild(actWrap);

      const ctaGroup = createEl('div', 'reveal-cta-group');
      const nextStepBtn = createEl(
        'button',
        'btn btn-ghost btn-sm',
        state.revealStep === 1 ? '立刻翻牌 →' : '查看战果 →',
      );
      nextStepBtn.id = 'nextRevealStepBtn';
      nextStepBtn.type = 'button';
      nextStepBtn.addEventListener('click', advanceRevealStep);

      const skipBtn = createEl('button', 'btn btn-primary btn-sm', '跳过动画');
      skipBtn.id = 'skipRevealBtn';
      skipBtn.type = 'button';
      skipBtn.addEventListener('click', skipRevealAnimation);
      ctaGroup.append(nextStepBtn, skipBtn);
      strip.appendChild(ctaGroup);
      wrap.appendChild(strip);
    } else {
      const summary = formatRevealSummary(v.result);
      if (summary.sparkCard) {
        wrap.appendChild(createEl('div', 'spark-card-bar', summary.sparkCard));
      }

      const strip = createEl('div', 'reveal-summary');

      const kpiRate = createEl('div', 'kpi');
      kpiRate.appendChild(createEl('span', 'kpi-label', summary.rateTitle));
      kpiRate.appendChild(createEl('span', `kpi-value ${isCouple ? 'is-couple-val' : 'is-yellow'}`, summary.rateText));
      kpiRate.appendChild(createEl('span', 'kpi-sub', summary.rateSub));

      const kpiChanged = createEl('div', 'kpi');
      kpiChanged.appendChild(createEl('span', 'kpi-label', isCouple ? '追问后改选' : '追问后改主意'));
      kpiChanged.appendChild(createEl('span', 'kpi-value is-blue', summary.changedText));
      kpiChanged.appendChild(createEl('span', 'kpi-sub', summary.changedSub));

      const hasUndercover = (v.result.undercovers?.length || 0) > 0 || Boolean(v.result.undercover);
      const kpiFramed = createEl('div', 'kpi');
      kpiFramed.appendChild(createEl('span', 'kpi-label', summary.framedTitle));
      kpiFramed.appendChild(
        createEl('span', `kpi-value ${isCouple ? 'is-couple-val' : hasUndercover ? 'is-undercover' : 'is-framed'}`, summary.framedText),
      );
      kpiFramed.appendChild(createEl('span', 'kpi-sub', summary.framedSub));

      const kpiHidden = createEl('div', 'kpi');
      kpiHidden.appendChild(createEl('span', 'kpi-label', summary.hiddenTitle));
      kpiHidden.appendChild(
        createEl('span', `kpi-value ${v.result.allCaught ? 'is-human' : 'is-blue'}`, summary.hiddenText),
      );
      kpiHidden.appendChild(createEl('span', 'kpi-sub', `实际来源：${summary.sourceText}`));

      const ctaGroup = createEl('div', 'reveal-cta-group');
      const commentary = v.result.aiCommentary;
      if (commentary || v.result.aiCommentaryPending) {
        const judgeBtn = createEl(
          'button',
          'btn btn-ghost btn-sm',
          commentary ? '📋 赛后复盘' : '📋 复盘生成中…',
        );
        judgeBtn.id = 'aiJudgeBtn';
        judgeBtn.type = 'button';
        judgeBtn.disabled = !commentary;
        judgeBtn.addEventListener('click', () => {
          state.aiJudgeModalOpen = true;
          renderStage();
        });
        ctaGroup.appendChild(judgeBtn);
      }

      const wheelBtn = createEl('button', 'btn btn-ghost btn-sm', '🎡 互动转盘');
      wheelBtn.id = 'partyWheelBtn';
      wheelBtn.type = 'button';
      wheelBtn.addEventListener('click', () => {
        state.wheelModalOpen = true;
        spinPartyWheel();
      });

      const replayBtn = createEl('button', 'btn btn-ghost btn-sm', '重播揭晓');
      replayBtn.id = 'replayRevealBtn';
      replayBtn.type = 'button';
      replayBtn.disabled = state.busyAction;
      replayBtn.addEventListener('click', replayRevealSequence);

      const rematchBtn = createEl(
        'button',
        `btn ${isCouple ? 'btn-duo' : 'btn-primary'}`,
        state.busyAction ? '准备新局...' : '再来一局',
      );
      rematchBtn.id = 'rematchBtn';
      rematchBtn.type = 'button';
      rematchBtn.disabled = state.busyAction;
      rematchBtn.addEventListener('click', () => handleHostAction('rematch'));

      ctaGroup.append(wheelBtn, replayBtn, rematchBtn);
      strip.append(kpiRate, kpiChanged, kpiFramed, kpiHidden, ctaGroup);
      wrap.appendChild(strip);
    }
  }

  const outNodes = [wrap];
  if (state.wheelModalOpen) outNodes.push(buildPartyWheelModal());
  if (state.aiJudgeModalOpen && v.result?.aiCommentary) outNodes.push(buildAiJudgeModal(v.result.aiCommentary));
  el.stage.replaceChildren(...outNodes);
}

function buildAiJudgeModal(commentary) {
  const backdrop = createEl('div', 'ai-modal-backdrop');
  backdrop.id = 'aiJudgeModal';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      state.aiJudgeModalOpen = false;
      renderStage();
    }
  });
  const modal = createEl('div', 'ai-modal judge-modal');
  const head = createEl('div', 'ai-modal-head');
  head.appendChild(
    createEl(
      'h3',
      '',
      '📋 本局赛后复盘（本地模板生成 · 不上传真人作答）',
    ),
  );
  const closeBtn = createEl('button', 'btn btn-ghost btn-sm', '关闭');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => {
    state.aiJudgeModalOpen = false;
    renderStage();
  });
  head.appendChild(closeBtn);
  modal.appendChild(head);

  const hero = createEl('div', 'judge-hero-box');
  hero.appendChild(createEl('div', 'judge-headline', commentary.headline));
  if (commentary.mvpSeat && commentary.mvpTitle) {
    hero.appendChild(createEl('div', 'judge-mvp-line', `🏆 ${commentary.mvpSeat} 号「${commentary.mvpTitle}」：${commentary.mvpReason}`));
  }
  if (commentary.duoVerdict) {
    hero.appendChild(createEl('div', 'judge-duo-line', `💬 ${commentary.duoVerdict}`));
  }
  modal.appendChild(hero);

  if (Array.isArray(commentary.roasts) && commentary.roasts.length > 0) {
    const rList = createEl('div', 'judge-roast-list');
    for (const r of commentary.roasts) {
      const item = createEl('div', 'judge-roast-item');
      const left = createEl('span', 'judge-roast-seat', `${r.seat} 号${typeof r.score === 'number' ? ` · ${r.score}分` : ''}`);
      const txt = createEl('span', 'judge-roast-text', r.text);
      item.append(left, txt);
      rList.appendChild(item);
    }
    modal.appendChild(rList);
  }

  backdrop.appendChild(modal);
  return backdrop;
}

function spinPartyWheel() {
  state.wheelSpinning = true;
  renderStage();
  let ticks = 0;
  const iv = setInterval(() => {
    ticks += 1;
    state.wheelText = PARTY_WHEEL_ITEMS[Math.floor(Math.random() * PARTY_WHEEL_ITEMS.length)];
    const elTxt = document.getElementById('wheelOutcomeText');
    if (elTxt) elTxt.textContent = state.wheelText;
    playTick(false);
    if (ticks >= 12) {
      clearInterval(iv);
      state.wheelSpinning = false;
      playRevealStep(3, { isTwist: false });
      renderStage();
    }
  }, 110);
}

function buildPartyWheelModal() {
  const backdrop = createEl('div', 'ai-modal-backdrop');
  backdrop.id = 'partyWheelModal';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && !state.wheelSpinning) {
      state.wheelModalOpen = false;
      renderStage();
    }
  });
  const modal = createEl('div', 'ai-modal wheel-modal');
  const head = createEl('div', 'ai-modal-head');
  head.appendChild(createEl('h3', '', '🎡 现场互动 / 小惩罚转盘'));
  const closeBtn = createEl('button', 'btn btn-ghost btn-sm', '关闭');
  closeBtn.type = 'button';
  closeBtn.disabled = state.wheelSpinning;
  closeBtn.addEventListener('click', () => {
    state.wheelModalOpen = false;
    renderStage();
  });
  head.appendChild(closeBtn);
  modal.appendChild(head);

  const box = createEl('div', `wheel-display ${state.wheelSpinning ? 'is-spinning' : ''}`);
  const txt = createEl('p', 'wheel-outcome-text', state.wheelText || '点击下方按钮抽取本局现场互动！');
  txt.id = 'wheelOutcomeText';
  box.appendChild(txt);
  modal.appendChild(box);

  const foot = createEl('div', 'ai-modal-foot');
  const againBtn = createEl('button', 'btn btn-primary btn-sm', state.wheelSpinning ? '正在飞速转动…' : '🎲 再抽一条互动');
  againBtn.type = 'button';
  againBtn.disabled = state.wheelSpinning;
  againBtn.addEventListener('click', spinPartyWheel);
  foot.appendChild(againBtn);
  modal.appendChild(foot);
  backdrop.appendChild(modal);
  return backdrop;
}

function spawnDanmakuBubbles(reactions) {
  if (!Array.isArray(reactions) || reactions.length === 0) return;
  let layer = document.getElementById('danmakuLayer');
  if (!layer) {
    layer = createEl('div', 'danmaku-layer');
    layer.id = 'danmakuLayer';
    document.body.appendChild(layer);
  }
  for (const r of reactions) {
    if (typeof r.seq !== 'number' || r.seq <= state.lastReactionSeq) continue;
    state.lastReactionSeq = r.seq;
    const bubble = createEl('div', 'danmaku-bubble', `${r.emoji} ${r.text}`);
    const lanePct = 14 + ((r.seq * 17) % 52);
    bubble.style.top = `${lanePct}%`;
    layer.appendChild(bubble);
    playJoin();
    setTimeout(() => bubble.remove(), 4600);
  }
}

function renderStage() {
  const v = state.view;
  el.stage.dataset.phase = v ? v.phase : 'LAUNCHPAD';
  el.stage.dataset.revealStage = v?.phase === 'REVEAL' ? String(state.revealStep || 3) : '';
  if (!v) {
    renderLaunchpad();
    return;
  }
  if (v.phase === 'LOBBY') {
    renderLobby(v);
  } else if (v.phase === 'WRITE') {
    renderWrite(v);
  } else {
    renderCardsPhase(v);
  }
}

function renderAll() {
  renderTopbar();
  renderStage();
}

function applyView(nextView) {
  const prev = state.view;
  const phaseChanged = !prev || prev.phase !== nextView.phase || prev.game !== nextView.game;
  const revChanged = !prev || prev.rev !== nextView.rev || prev.game !== nextView.game;
  const prevRevealStage = prev?.phase === 'REVEAL' ? (prev.result?.revealStage ?? 3) : null;
  const nextRevealStage = nextView.phase === 'REVEAL' ? (nextView.result?.revealStage ?? 3) : null;
  const revealStageChanged = prevRevealStage !== nextRevealStage;

  if (prev && prev.code === nextView.code) {
    if (nextView.phase === 'LOBBY' && prev.phase === 'LOBBY' && nextView.joined > prev.joined) {
      playJoin();
    } else if (prev.phase === 'LOBBY' && nextView.phase === 'WRITE') {
      playStart();
    } else if (phaseChanged && nextView.phase !== 'REVEAL' && nextView.phase !== 'LOBBY') {
      playPhaseFlip();
    }
  }

  state.view = nextView;
  updateClockAnchor(nextView);

  if (Array.isArray(nextView.reactions) && nextView.reactions.length > 0) {
    spawnDanmakuBubbles(nextView.reactions);
  }
  if (phaseChanged) {
    state.confirmReset = false;
    state.wheelModalOpen = false;
    state.showTwistCount = false;
  }

  if (nextView.phase === 'LOBBY') {
    clearRevealTimers();
    state.revealKey = null;
    state.revealStep = 0;
    ensureQrLoaded(state.code, state.token);
  } else if (nextView.phase === 'REVEAL') {
    clearRevealTimers();
    state.revealKey = `${nextView.code}:${nextView.game}`;
    state.revealStep = nextRevealStage ?? 3;
    if (revealStageChanged && nextRevealStage) {
      const isTwist = Boolean(nextView.result?.twistType) || nextView.result?.scoringMode === 'couple';
      playRevealStep(nextRevealStage, { isTwist });
    }
  } else {
    clearRevealTimers();
    state.revealKey = null;
    state.revealStep = 0;
  }

  if (revChanged || phaseChanged || revealStageChanged) {
    renderAll();
  } else {
    renderTimer();
  }
}

function stopPolling() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
}

function scheduleNextPoll(delayMs) {
  stopPolling();
  if (!state.code || !state.token) return;
  state.pollTimer = setTimeout(pollOnce, delayMs);
}

let pollGeneration = 0;
let hostRetry = null;

async function pollOnce() {
  const gen = ++pollGeneration;
  const roomCode = state.code;
  if (!state.code || !state.token) return;
  try {
    const data = await view(state.code, state.token);
    if (gen !== pollGeneration || roomCode !== state.code || data.rev < (state.view?.rev || 0)) return;
    state.backoffMs = 1000;
    setBanner('');
    applyView(data);
    const inPendingReveal = data.phase === 'REVEAL' && Number(data.result?.revealStage ?? 3) < 3;
    scheduleNextPoll(inPendingReveal ? 400 : 1000);
  } catch (err) {
    if (gen !== pollGeneration || roomCode !== state.code) return;
    if (err?.code === 'UNAUTHORIZED' || err?.code === 'ROOM_NOT_FOUND') {
      stopPolling();
      clearRevealTimers();
      clearSketchCleanups();
      revokeQrUrl();
      clearSession();
      state.code = null;
      state.token = null;
      state.view = null;
      setBanner('房间会话已失效或超时关闭，请重新创建房间。', true);
      renderAll();
      return;
    }
    setBanner(`网络连接异常，将在 ${Math.round(state.backoffMs / 1000)} 秒后自动重试...`, true);
    const delay = state.backoffMs;
    state.backoffMs = Math.min(4000, state.backoffMs * 2);
    scheduleNextPoll(delay);
  }
}

async function handleCreateRoom() {
  if (state.busyAction) return;

  if (state.deckChoice === 'custom') {
    if (state.customQuestion.trim().length < 2 || state.customFollowUp.trim().length < 2) {
      setBanner('请先填写自定义主问题与自定义追问（各至少 2 个字），或点「✨ AI 现出一题」', true);
      return;
    }
  }

  state.busyAction = true;
  setBanner('');
  renderStage();
  try {
    const payload = {
      pace: state.paceChoice,
      deck: state.deckChoice,
      format: state.formatChoice,
      variant: state.variantChoice,
      humanCount: state.humanCount,
      botCount: state.botCount,
      twist: state.isCoupleMode ? false : state.twistChoice,
      botStyle: state.botStyleChoice,
      undercoverCount: state.isCoupleMode ? 0 : state.undercoverCount,
      challenge: state.formatChoice === 'draw' ? 'none' : state.challengeChoice,
      autoAiQuestion: state.deckChoice === 'ai_auto',
      aiTheme: state.aiThemeChoice,
    };
    if (state.customTimersEnabled) {
      payload.timers = { ...state.timers };
    }
    if (state.deckChoice === 'custom') {
      payload.customPrompt = {
        question: state.customQuestion.trim(),
        followUp: state.customFollowUp.trim(),
      };
    }
    const aiCfg = getEffectiveAiConfigPayload();
    if (aiCfg) {
      payload.aiConfig = aiCfg;
    }

    const res = await createRoom(payload);
    state.code = res.code;
    state.token = res.token;
    state.view = null;
    state.backoffMs = 1000;
    saveSession(res.code, res.token);
    await pollOnce();
  } catch (err) {
    setBanner(err?.message || '创建房间失败，请重试', true);
  } finally {
    state.busyAction = false;
    if (!state.view) renderStage();
  }
}

async function handleHostAction(type) {
  if (state.busyAction || !state.view || !state.code || !state.token) return;
  state.busyAction = true;
  setBanner('');
  renderStage();

  const revealKeyPart = type === 'reveal_replay'
    ? `r${state.view.rev}`
    : (type === 'reveal_next' || type === 'reveal_skip')
      ? `s${state.view.result?.revealStage ?? 0}`
      : '';
  const actionKey = [state.code, state.view.game, state.view.phase, type, revealKeyPart].join('-');
  if (hostRetry?.key !== actionKey) hostRetry = { key: actionKey, id: actionId() };
  const payload = {
    id: hostRetry.id,
    game: state.view.game,
    phase: state.view.phase,
    type,
  };

  try {
    await act(state.code, state.token, payload);
    hostRetry = null;
    state.confirmReset = false;
    await pollOnce();
  } catch (err) {
    if (err?.code === 'STALE') {
      setBanner('阶段状态已更新，正在刷新画面...');
      await pollOnce();
    } else if (err?.code === 'UNAUTHORIZED' || err?.code === 'ROOM_NOT_FOUND') {
      clearSession();
      state.code = null;
      state.token = null;
      state.view = null;
      setBanner('主持会话已失效，请重新开房。', true);
      renderAll();
    } else {
      setBanner(err?.message || '操作失败，请重试', true);
    }
  } finally {
    state.busyAction = false;
    if (state.view) renderStage();
  }
}

setInterval(() => {
  if (state.view && state.view.deadlineMs !== null) {
    renderTimer();
  }
}, 200);

(async function init() {
  // Fetch safe server AI status (detects WorkBuddy / env live AI automatically)
  try {
    state.serverAiStatus = await getAiStatus();
  } catch {
    // Ignore offline status probe errors
  }

  // Honor ?preset=couple shortcut from homepage!
  const params = new URLSearchParams(window.location.search);
  const presetParam = params.get('preset');

  const saved = loadSession();
  if (saved && !presetParam) {
    state.code = saved.code;
    state.token = saved.token;
    await pollOnce();
  } else {
    if (presetParam && ['duo', 'couple', 'mimic', 'duel', 'roleplay', 'telepathy', 'classic', 'draw', 'all_human', 'solo_human'].includes(presetParam)) {
      state.studioExpanded = true;
      selectPresetMode(presetParam);
      renderTopbar();
    } else {
      renderAll();
    }
  }
})();
