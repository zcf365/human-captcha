/**
 * v6 Interactive DeepSeek Game Engines:
 * 1. Solo Live Human Verification Examiner (`/api/solo/interrogate`):
 *    DeepSeek plays a paranoid, sarcastic Turing Examiner trying to catch whether YOU are a disguised bot!
 *    4 rounds of personalized follow-up traps, dynamic trust meter (0-100%), and a final Human Certificate!
 * 2. Duo Ticking-Bomb Word Minefield (`/api/duo/bomb-start`, `/api/duo/bomb-step`):
 *    Zero privacy-shield needed! Two friends take turns on one phone naming items under a 12s ticking fuse
 *    while DeepSeek secretly plants an HMAC-sealed semantic minefield rule!
 */
import crypto from 'node:crypto';
import { cleanShortText, extractJsonObject } from './duo-llm.mjs';

const BOMB_HMAC_SECRET = crypto.randomBytes(32);

function sealBombPayload(obj) {
  const data = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', BOMB_HMAC_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function openBombPayload(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', BOMB_HMAC_SECRET).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  1. Solo Live DeepSeek Human Verification Examiner                         */
/* -------------------------------------------------------------------------- */

export const EXAMINER_PERSONAS = Object.freeze({
  roast: {
    id: 'roast',
    name: '😈 毒舌人类安检官',
    style: '嘴毒心细、极其多疑，最讨厌套话和“首先/其次/说实话”，专门挑人类回答里的细节漏洞吐槽，但也极其欣赏真实接地气的社死或摆烂瞬间。',
    openers: [
      '站住！扫描到你疑似大型语言模型假冒人类！立刻用一句话告诉我：你上次在公共场合最社死的一秒干了啥？敢说套话直接拉黑！',
      '人类安检启动！请证明你真的活在地球：你手机备忘录或相册里最见不得人、但又懒得删的东西是什么？',
      '警告：检测到你打字节奏过于工整！快说一件你嘴上发誓“明天一定改”但坚持摆烂了三年的事！',
    ],
  },
  alien: {
    id: 'alien',
    name: '👽 银河系地球边检官',
    style: '一本正经的外星生物学家口吻，对人类离谱的生活习性充满好奇与怀疑，会把熬夜/奶茶/外卖当成奇异地球生态现象来盘问。',
    openers: [
      '地球碳基生物你好！本星际海关怀疑你是仿生人。请用大白话解释：为什么你们人类明知明天早起，凌晨两点还要盯着发光长方形砖块？',
      '星际验明正身！请立刻向本官描述一种「明明闻起来很怪、但你们地球人却吃得停不下来」的食物，以及你吃它时的真实表情！',
      '碳基身份核验！如果你今天突然不用上班也不必学习，你这具碳基肉体最想怎么度过这 12 小时？',
    ],
  },
  detective: {
    id: 'detective',
    name: '🕵️ 图灵密室审讯官',
    style: '像悬疑片里的硬核老侦探，喜欢顺着嫌疑人的上一句话死抠时间、地点、物品与微动作细节，一旦前后矛盾立刻扣分！',
    openers: [
      '坐下，别紧张。有人举报你是混进群里的 AI。我先问第一个问题：回忆你最近一次点外卖或外出吃饭，你当时最先动筷子夹了啥？为啥？',
      '图灵审讯开始。假设现在突然停电三分钟，你手边半径一米内能摸到的三样真实物品是什么？不准编造！',
      '看着我的眼睛。你上次跟朋友放鸽子、或者差点迟到时，你当时找的借口和实际在干的事分别是什么？',
    ],
  },
});

function buildSoloFallbackTurn({ persona, action, history, userReply, trustScore, round }) {
  const p = EXAMINER_PERSONAS[persona] || EXAMINER_PERSONAS.roast;
  if (action === 'start') {
    const q = p.openers[Math.floor(Math.random() * p.openers.length)];
    return {
      source: 'preset',
      persona: p.id,
      personaName: p.name,
      round: 1,
      maxRounds: 4,
      trustScore: 50,
      delta: 0,
      reason: '初始可信度 50% · 达到 80% 即可领取人类防伪证书！',
      examinerReply: q,
      quickHints: ['讲一个真实糗事', '加个具体物品/时间细节', '用微信大白话回怼它'],
      finished: false,
      verdict: null,
    };
  }

  const text = cleanShortText(userReply, 120);
  const len = [...text].length;
  const aiCliché = /(首先|其次|综上所述|作为一个|非常抱歉|一般来说|合理规划|总而言之)/.test(text);
  const vividHuman = /(哈哈|笑死|懒得|社死|外卖|手机|被窝|老板|室友|奶茶|泡面|闹钟|忘记|手滑|尴尬|摆烂|卧槽|离谱|睡着)/.test(text);

  let delta = 8;
  let reason = '回答还算像人，但我还得再试探一轮！';
  if (aiCliché) {
    delta = -16;
    reason = '警报！检测到浓烈 AI 书面套话腔，可信度暴跌！';
  } else if (len < 4) {
    delta = -10;
    reason = '惜字如金敷衍安检？疑似低算力应答脚本！';
  } else if (vividHuman && len >= 8) {
    delta = 18;
    reason = '细节够真实够接地气，AI 一般编不出这股人间烟火气！';
  } else if (len >= 10) {
    delta = 12;
    reason = '语气自然，初步带有碳基生物特征。';
  }

  const nextTrust = Math.max(0, Math.min(100, (Number(trustScore) || 50) + delta));
  const nextRound = (Number(round) || 1) + 1;
  const finished = nextRound > 4 || nextTrust >= 85 || nextTrust <= 15;

  if (finished) {
    const passed = nextTrust >= 70;
    return {
      source: 'preset',
      persona: p.id,
      personaName: p.name,
      round: Math.min(4, Number(round) || 1),
      maxRounds: 4,
      trustScore: nextTrust,
      delta,
      reason,
      examinerReply: passed
        ? `行吧行吧！听到你说「${text.slice(0, 14)}…」，本官彻底服了——这种又真实又嘴硬的劲儿，确实是纯正地球人类！`
        : `别装了！连续几轮下来你暴露得明明白白，请立刻回机房充会儿电再考！`,
      quickHints: [],
      finished: true,
      verdict: {
        passed,
        rankTitle: nextTrust >= 90 ? '👑 纯血野生人类 S+' : passed ? '✅ 认证碳基人类 A' : '🤖 高度疑似仿生人',
        stampComment: passed
          ? `经 ${p.name} 严苛审讯，确认该受试者人类纯度高达 ${nextTrust}%，准予放行！`
          : `最终可信度仅 ${nextTrust}%，建议多喝两杯冰美式找回人类灵魂再战！`,
      },
    };
  }

  const followUps = [
    `哦？你说「${text.slice(0, 14)}」？听着有点像背的！那追问一句：当时你旁边有没有人看到，你心里第一句吐槽是啥？`,
    `有意思……但如果我非说你是拿模板编的，你打算怎么反驳我，顺便再补一个只有当时才注意到的奇葩细节？`,
    `最后一轮压力测试！如果你现在必须给自己的「摸鱼或拖延」找一个最理直气壮的借口，你会怎么说？`,
  ];
  const reply = followUps[(nextRound - 2) % followUps.length];

  return {
    source: 'preset',
    persona: p.id,
    personaName: p.name,
    round: nextRound,
    maxRounds: 4,
    trustScore: nextTrust,
    delta,
    reason,
    examinerReply: reply,
    quickHints: ['直接吐槽反怼审讯官', '补一个离谱的小动作细节', '坦白一个真实懒人习惯'],
    finished: false,
    verdict: null,
  };
}

export async function soloInterrogateTurn({
  callLlm,
  config,
  persona = 'roast',
  action = 'start',
  history = [],
  userReply = '',
  trustScore = 50,
  round = 1,
}) {
  const p = EXAMINER_PERSONAS[persona] || EXAMINER_PERSONAS.roast;
  const fallback = buildSoloFallbackTurn({ persona: p.id, action, history, userReply, trustScore, round });
  if (!config || !callLlm) return fallback;

  if (action === 'start') {
    const res = await callLlm({
      config,
      bodyObj: {
        model: config.model,
        messages: [
          {
            role: 'system',
            content: [
              `你正在社交推理游戏《人类验证码》中扮演「${p.name}」。`,
              `人设风格：${p.style}`,
              '现在一名受试者坐到你面前，你怀疑 TA 是伪装成人类的 AI！请用极具戏剧张力和幽默感的一句话（35–75 字）向 TA 抛出第一道出其不意的人类自证考题（聚焦真实生活尴尬、奇怪习惯、具体物品或情绪细节，绝不枯燥！）。',
              '同时提供 3 个超短作答切入点提示（quickHints，每个 5–10 字）。',
              '严格只输出 JSON：{"examinerReply":"...","quickHints":["...","...","..."]}',
            ].join('\n'),
          },
          { role: 'user', content: '受试者已就座，开始第一轮图灵审讯！' },
        ],
        temperature: 1.0,
        max_tokens: 220,
      },
      timeoutMs: 8_000,
    });
    const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
    if (!parsed?.examinerReply) return fallback;
    const hints = Array.isArray(parsed.quickHints)
      ? parsed.quickHints.map((h) => cleanShortText(h, 14)).filter(Boolean).slice(0, 3)
      : fallback.quickHints;
    return {
      ...fallback,
      source: 'live',
      examinerReply: cleanShortText(parsed.examinerReply, 110) || fallback.examinerReply,
      quickHints: hints.length > 0 ? hints : fallback.quickHints,
    };
  }

  const safeReply = cleanShortText(userReply, 120);
  const curRound = Math.max(1, Math.min(4, Number(round) || 1));
  const curTrust = Math.max(0, Math.min(100, Number(trustScore) || 50));
  const safeHist = (Array.isArray(history) ? history : [])
    .slice(-8)
    .map((m) => `${m.role === 'ai' ? '审查官' : '受试者'}：${cleanShortText(m.text, 90)}`)
    .join('\n');

  const isFinalRound = curRound >= 4;
  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            `你是《人类验证码》中的「${p.name}」。人设：${p.style}`,
            `当前第 ${curRound}/4 轮审讯，受试者当前人类可信度：${curTrust}%（目标 ≥ 75% 放行通过，≤ 15% 立刻淘汰）。`,
            '请严格根据受试者刚才说的真实内容做出极其有梗、带具体针对性的回应！',
            '打分规则（delta 为 -22 到 +25 的整数）：',
            '- 真实接地气、有好笑生活细节/吐槽/嘴硬反怼：+12 到 +25 分',
            '- 普通敷衍、字数过少、回避问题：-5 到 +6 分',
            '- 像客服/AI套话/空洞官话/前后矛盾：-12 到 -22 分',
            isFinalRound
              ? '这是最后一轮（第 4 轮），必须在 examinerReply 给出最终宣判，并填好 verdict 对象！'
              : '如果加减分后可信度未达到 ≥85% 或 ≤15%，请在 examinerReply 里先犀利点评 TA 刚才的话，再顺着 TA 的回答挖坑抛出下一轮个性化追问（45–90字）！',
            '严格只输出 JSON：',
            '{"delta":15,"reason":"18字以内加减分理由","examinerReply":"对受试者的点评+追问(或终审宣判)","quickHints":["提示1","提示2"],"rankTitle":"8字以内称号(终局用)","stampComment":"28字以内证书评语(终局用)"}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `历史对话：\n${safeHist}\n受试者本轮最新回答：「${safeReply}」`,
        },
      ],
      temperature: 0.92,
      max_tokens: 340,
    },
    timeoutMs: 9_000,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  if (!parsed || !parsed.examinerReply) return fallback;

  const rawDelta = Number(parsed.delta);
  const delta = Number.isFinite(rawDelta) ? Math.max(-22, Math.min(25, Math.round(rawDelta))) : fallback.delta;
  const nextTrust = Math.max(0, Math.min(100, curTrust + delta));
  const finished = isFinalRound || nextTrust >= 85 || nextTrust <= 15;
  const passed = nextTrust >= 70;
  const hints = Array.isArray(parsed.quickHints)
    ? parsed.quickHints.map((h) => cleanShortText(h, 14)).filter(Boolean).slice(0, 3)
    : fallback.quickHints;

  return {
    source: 'live',
    persona: p.id,
    personaName: p.name,
    round: finished ? curRound : curRound + 1,
    maxRounds: 4,
    trustScore: nextTrust,
    delta,
    reason: cleanShortText(parsed.reason, 34) || fallback.reason,
    examinerReply: cleanShortText(parsed.examinerReply, 130) || fallback.examinerReply,
    quickHints: finished ? [] : (hints.length > 0 ? hints : fallback.quickHints),
    finished,
    verdict: finished
      ? {
          passed,
          rankTitle: cleanShortText(parsed.rankTitle, 14) || (passed ? '✅ 认证纯血人类' : '🤖 疑似高仿机器人'),
          stampComment: cleanShortText(parsed.stampComment, 48) || fallback.verdict?.stampComment || '',
        }
      : null,
  };
}

/* -------------------------------------------------------------------------- */
/*  2. Duo Ticking-Bomb Word Minefield (`/api/duo/bomb-start` & `bomb-step`)  */
/* -------------------------------------------------------------------------- */

const BOMB_PRESETS = Object.freeze([
  {
    theme: '火锅必点菜品',
    mineRule: '不能说任何「肉类/动物内脏」（如肥牛、毛肚、鸭肠、午餐肉、丸子）',
    mineHint: '⚠️ 暗雷线索：本局雷区跟「荤腥/动物身上来的」有关，素一点保平安！',
    mineKeywords: ['肉', '牛', '羊', '猪', '鸡', '鸭', '鹅', '毛肚', '黄喉', '脑花', '虾', '蟹', '鱼', '丸', '肠', '肚', '培根', '酥肉', '排骨', '腰片', '血旺'],
  },
  {
    theme: '大学生宿舍常见物品',
    mineRule: '不能说任何「需要插电或带电池的电器/数码产品」',
    mineHint: '⚠️ 暗雷线索：雷区自带高压电，但凡沾上「电」的玩意儿一碰就炸！',
    mineKeywords: ['电', '手机', '电脑', '吹风', '风扇', '插排', '插座', '耳机', '充电', '台灯', '锅', '壶', 'ipad', '平板', '空调', '音箱', '鼠标', '键盘', '手表', '剃须刀'],
  },
  {
    theme: '便利店/超市常见零食饮料',
    mineRule: '不能说任何「喝的液体饮料或水」',
    mineHint: '⚠️ 暗雷线索：这颗雷特别怕水，能直接咕咚咕咚灌进肚子的都危险！',
    mineKeywords: ['水', '茶', '可乐', '雪碧', '咖啡', '奶', '汁', '酒', '汽水', '苏打', '饮料', '拿铁', '美式', '酸奶', '优酸乳', '红牛', '脉动', '养乐多'],
  },
  {
    theme: '打工人/学生请假或摸鱼的借口',
    mineRule: '不能提到任何「身体生病、疼痛或去医院」相关借口',
    mineHint: '⚠️ 暗雷线索：本局不吃「装病卖惨」那一套，提生病/难受立刻引爆！',
    mineKeywords: ['病', '疼', '痛', '发烧', '感冒', '头晕', '医院', '拉肚子', '肚子', '牙', '吐', '晕', '发炎', '输液', '挂水', '不舒服', '受伤', '过敏'],
  },
  {
    theme: '夜市路边摊必吃小吃',
    mineRule: '不能说任何「用签子串起来烤或炸的串类食物」',
    mineHint: '⚠️ 暗雷线索：带尖尖竹签铁签的玩意儿最容易扎破引信，小心！',
    mineKeywords: ['串', '烧烤', '烤面筋', '烤肠', '淀粉肠', '烤冷面', '炸串', '关东煮', '钵钵鸡', '糖葫芦', '烤鱿鱼', '烤翅', '烤茄子', '铁板鱿鱼'],
  },
  {
    theme: '旅游行李箱里会带的东西',
    mineRule: '不能说任何「穿在身上的衣服、裤子、鞋袜或帽子」',
    mineHint: '⚠️ 暗雷线索：穿戴在人身上的布料和鞋袜全是伪装雷！',
    mineKeywords: ['衣', '裤', '裙', '鞋', '袜', '帽', '外套', '羽绒', '卫衣', 'T恤', '睡衣', '内裤', '拖鞋', '围巾', '手套'],
  },
]);

export async function duoBombStart({ callLlm, config, recent = [] }) {
  const recentSet = new Set((Array.isArray(recent) ? recent : []).map((s) => cleanShortText(s, 40)));
  const unused = BOMB_PRESETS.filter((p) => !recentSet.has(p.theme));
  const preset = (unused.length > 0 ? unused : BOMB_PRESETS)[Math.floor(Math.random() * (unused.length > 0 ? unused.length : BOMB_PRESETS.length))];

  let chosen = {
    theme: preset.theme,
    mineRule: preset.mineRule,
    mineHint: preset.mineHint,
    mineKeywords: preset.mineKeywords,
    source: 'preset',
  };

  if (config && callLlm) {
    const avoid = recent.slice(-6).map((x) => cleanShortText(x, 30)).filter(Boolean);
    const res = await callLlm({
      config,
      bodyObj: {
        model: config.model,
        messages: [
          {
            role: 'system',
            content: [
              '你是双人快节奏派对游戏「💣 词海拆弹 · AI 藏雷大师」的出题官。',
              '请设计一局极有意思的主题与隐形语义雷区：',
              '1. theme：一个大家随口能说出 15 个以上例子的中文生活主题（6-12字，如“火锅必点菜”“熬夜会干的事”“电影院常见东西”）。',
              '2. mineRule：在该主题下暗藏的一条清晰「语义禁区雷」（约占该主题 35% 词汇，如“不能说红色食物”“不能说需要用手拿的”）。',
              '3. mineHint：给玩家的一句隐晦但有趣的 18-32 字暗雷线索，不要直接把答案说死，保留推理乐趣！',
              '严格只输出 JSON：{"theme":"...","mineRule":"...","mineHint":"⚠️ 暗雷线索：..."}',
            ].join('\n'),
          },
          {
            role: 'user',
            content: avoid.length > 0 ? `请生成全新一局，避开主题：${avoid.join('、')}` : '请生成一局好玩好上手的词海拆弹！',
          },
        ],
        temperature: 1.0,
        max_tokens: 200,
      },
      timeoutMs: 7_500,
    });
    const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
    if (parsed?.theme && parsed?.mineRule && parsed?.mineHint) {
      chosen = {
        theme: cleanShortText(parsed.theme, 20),
        mineRule: cleanShortText(parsed.mineRule, 55),
        mineHint: cleanShortText(parsed.mineHint, 55),
        mineKeywords: [],
        source: 'live',
      };
    }
  }

  const secretToken = sealBombPayload({
    theme: chosen.theme,
    mineRule: chosen.mineRule,
    mineKeywords: chosen.mineKeywords,
  });

  return {
    ok: true,
    source: chosen.source,
    theme: chosen.theme,
    mineHint: chosen.mineHint,
    secretToken,
  };
}

export async function duoBombStep({ callLlm, config, secretToken, word, usedWords = [], round = 1 }) {
  const payload = openBombPayload(secretToken);
  if (!payload) {
    return { ok: false, error: '本局雷区令牌已失效，请重新开一局拆弹！' };
  }

  const cleaned = cleanShortText(word, 24);
  if (!cleaned) {
    return { ok: true, status: 'invalid', source: 'preset', comment: '空气可拆不了弹，快打一个真词！', mineRule: null };
  }

  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '');
  const normWord = norm(cleaned);
  const usedNorm = new Set((Array.isArray(usedWords) ? usedWords : []).map((w) => norm(cleanShortText(w, 24))));
  if (usedNorm.has(normWord)) {
    return { ok: true, status: 'invalid', source: 'preset', comment: `「${cleaned}」刚才已经说过了！想个新的！`, mineRule: null };
  }

  const localFallbackJudge = () => {
    const kws = Array.isArray(payload.mineKeywords) ? payload.mineKeywords : [];
    const hitMine = kws.some((k) => normWord.includes(norm(k)));
    if (hitMine) {
      return {
        ok: true,
        status: 'boom',
        source: 'preset',
        comment: `💥 轰隆！「${cleaned}」精准踩中了隐形语义雷！`,
        mineRule: payload.mineRule,
      };
    }
    const safeReplies = [
      `「${cleaned}」惊险擦过引信！安全通过，快交下一棒！`,
      `漂亮！「${cleaned}」稳稳拆弹，引信烧得更快了！`,
      `险过！「${cleaned}」没沾雷区，看下一位顶不顶得住！`,
    ];
    return {
      ok: true,
      status: 'safe',
      source: 'preset',
      comment: safeReplies[(Number(round) || 1) % safeReplies.length],
      mineRule: null,
    };
  };

  if (!config || !callLlm) {
    return localFallbackJudge();
  }

  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是「💣 词海拆弹」的铁面搞笑裁判。',
            `本局主题：「${payload.theme}」`,
            `暗藏语义雷区规则：「${payload.mineRule}」`,
            '请严格判定玩家刚提交的词：',
            '1. 如果完全不符合本局主题、胡言乱语或只是凑字数 -> status = "invalid"',
            '2. 如果符合主题，但【触犯/踩中】了暗藏语义雷区规则 -> status = "boom"',
            '3. 如果符合主题且成功避开了语义雷区 -> status = "safe"',
            '严格只输出 JSON：{"status":"safe|boom|invalid","comment":"24字以内带紧张感或爆笑感的即时解说（status为safe时绝对不能泄露雷区规则！）"}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `第 ${round} 棒玩家提交：「${cleaned}」`,
        },
      ],
      temperature: 0.35,
      max_tokens: 120,
    },
    timeoutMs: 6_500,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  if (!parsed || !['safe', 'boom', 'invalid'].includes(parsed.status)) {
    return localFallbackJudge();
  }

  return {
    ok: true,
    status: parsed.status,
    source: 'live',
    comment: cleanShortText(parsed.comment, 44) || localFallbackJudge().comment,
    mineRule: parsed.status === 'boom' ? payload.mineRule : null,
  };
}
