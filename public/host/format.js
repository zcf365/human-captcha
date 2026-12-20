/**
 * Pure formatting and state helpers for Host Big Screen (/host) — v3 (Duo Mode + Live AI).
 */

export const PHASES = [
  { id: 'LOBBY', label: '等候' },
  { id: 'WRITE', label: '作答' },
  { id: 'GUESS', label: '初猜' },
  { id: 'FOLLOW', label: '追问' },
  { id: 'VOTE', label: '终票' },
  { id: 'REVEAL', label: '揭晓' },
];

export const REASON_LABELS = {
  neat: '太工整',
  fake: '像编的',
  joke: '太会接梗',
  gut: '纯直觉',
};

export const COUPLE_REASON_LABELS = {
  neat: '太像TA说话',
  fake: '细节太真实',
  joke: '只有熟人懂',
  gut: '纯默契直觉',
};

export const PHASE_DURATIONS_MS = {
  fast: { WRITE: 15_000, GUESS: 10_000, FOLLOW: 10_000, VOTE: 15_000 },
  stage: { WRITE: 20_000, GUESS: 15_000, FOLLOW: 15_000, VOTE: 20_000 },
  normal: { WRITE: 30_000, GUESS: 20_000, FOLLOW: 25_000, VOTE: 30_000 },
};

export const BOT_STYLE_LABELS = {
  standard: '写实拟人',
  clumsy: '故意笨拙',
  mixed: '混合人格',
};

export function formatRoomCode(code) {
  const s = String(code ?? '');
  return s.length === 6 ? `${s.slice(0, 3)} ${s.slice(3)}` : s;
}

export function formatModeOrSource(view) {
  const rules = view?.rules || {};
  const isDuo = Boolean(rules.isDuo || rules.isCouple);
  const extras = [];
  if (rules.isMimic) extras.push('👯 灵魂模仿秀');
  else if (rules.isDuel) extras.push('⚔️ 嘴强王者·AI裁判');
  else if (isDuo) extras.push('👥 双人寻真');
  if (rules.isRoleplay && rules.roleplayMask) extras.push(rules.roleplayMask.badge);
  else if (rules.isRoleplay) extras.push('🎭 角色扮演');
  if (rules.isTelepathy) extras.push('🧠 心灵感应');
  if (rules.challenge) extras.push(rules.challenge.short);
  if (rules.format === 'draw') extras.push('绘画局');
  if (rules.twist) extras.push('反转隐藏');
  else if (typeof rules.expectedBots === 'number') extras.push(`${rules.minPlayers}真+${rules.expectedBots}AI`);
  if (rules.botStyle === 'clumsy') extras.push('笨拙 AI');
  else if (rules.botStyle === 'mixed') extras.push('混合 AI');
  const uCnt = rules.undercoverCount ?? (rules.undercoverEnabled ? 1 : 0);
  if (uCnt > 0) extras.push(uCnt === 1 ? '含卧底' : `含 ${uCnt} 卧底`);
  if (rules.questionSource === 'ai') extras.push('✨AI出题');
  const suffix = extras.length > 0 ? ` · ${extras.join(' / ')}` : '';

  if (view.phase === 'REVEAL' && view.result && view.result.source) {
    if (view.result.scoringMode === 'couple') {
      const srcName = view.result.source === 'live' ? '实时 AI' : view.result.source === 'mixed' ? '实时+精选' : '精选题库';
      return { text: `👥 双人寻真揭晓 · ${srcName}`, tone: 'duo' };
    }
    if (view.result.twistType === 'all_human') {
      return { text: `真相：全员真人（${view.result.humanCount} 真 / 0 AI）`, tone: 'twist' };
    }
    if (view.result.twistType === 'solo_human') {
      return { text: `真相：1 名真人 + ${view.result.botCount} 名对手`, tone: 'twist' };
    }
    if (view.result.twistType === 'custom_twist') {
      return { text: `真相：${view.result.humanCount} 名真人 + ${view.result.botCount} 名对手`, tone: 'twist' };
    }
    if (view.result.source === 'live') {
      return { text: `本局对手：在线模型${suffix}`, tone: 'live' };
    }
    if (view.result.source === 'mixed') {
      return { text: `本局对手：在线模型 + 预设回答${suffix}`, tone: 'mixed' };
    }
    return { text: `本局对手：预设对手演示${suffix}`, tone: 'preset' };
  }
  if (isDuo) {
    return { text: `${view.mode === 'live' ? '在线模型' : '精选题库'}${suffix}`, tone: 'duo' };
  }
  if (view.mode === 'live') {
    return { text: `在线模型 · 超时会使用预设${suffix}`, tone: 'live' };
  }
  return { text: `预设对手演示${suffix}`, tone: 'preset' };
}

export function botRoleLabel(result) {
  if (result?.scoringMode === 'couple') {
    return result?.source === 'preset' ? 'AI 冒充者' : '实时 AI 冒充者';
  }
  return result?.source === 'preset' ? '预设对手' : 'AI 对手';
}

export function formatTwistHeadline(result) {
  if (!result) return null;

  if (result.scoringMode === 'couple' && result.couple) {
    const { outcome, pairs } = result.couple;
    if (outcome === 'mutual') {
      return {
        badge: '✨ 双向认出 · 100% 默契',
        text: `在 ${result.botCount} 名 AI 冒充者中一眼锁死彼此！灵魂防伪认证完美通关！`,
        tone: 'duo',
      };
    }
    if (outcome === 'one_sided') {
      const okP = pairs.find((p) => p.foundPartner);
      const fooledP = pairs.find((p) => !p.foundPartner);
      return {
        badge: '⚡ 单向认出 · 有人把 AI 当熟人了！',
        text: `${okP?.seat || '?'} 号一眼认出了真同伴，但 ${fooledP?.seat || '?'} 号居然把 AI 席位 ${fooledP?.picked || '?'} 认成了你！`,
        tone: 'duo-warn',
      };
    }
    if (outcome === 'both_fooled') {
      const pDesc = pairs.map((p) => `${p.seat}→${p.picked || '弃票'}(AI)`).join('，');
      return {
        badge: '🤖 AI 冒充大获全胜！',
        text: `两位人类双双认错、把 AI 当成彼此（${pDesc}）！赶紧复盘看看 AI 演得多像！`,
        tone: 'duo-warn',
      };
    }
    return {
      badge: '👥 双人寻真 · 本局揭晓',
      text: '有玩家未完成终票，快看看谁才是真正的同伴！',
      tone: 'duo',
    };
  }

  if (result.telepathy) {
    const { humanSyncPairs = [], humanBotClashes = [] } = result.telepathy;
    if (humanBotClashes.length > 0) {
      const c = humanBotClashes[0];
      const extraSync = humanSyncPairs.length > 0
        ? `（同时 ${humanSyncPairs.map((p) => p.seats.join(' & ')).join('、')} 人类同频！）`
        : '';
      return {
        badge: '😱 脑电波撞车 AI！',
        text: `${c.humanSeat} 号真人（“${c.humanText}”）居然和 AI 席位 ${c.botSeat}（“${c.botText}”）脑回路完全同步！${extraSync}`,
        tone: 'duo-warn',
      };
    }
    if (humanSyncPairs.length > 0) {
      const desc = humanSyncPairs.map((p) => `${p.seats.join(' & ')}（「${p.texts[0]}」）`).join('、');
      return {
        badge: '🧠 心灵感应同频成功！',
        text: `人类脑电波接通！${desc} 默契答出同款直觉，且完美避开 AI 撞词！`,
        tone: 'duo',
      };
    }
    return {
      badge: '🧠 心灵感应 · 脑洞大开',
      text: '本局无人撞词，每个人的第一直觉都独一无二！看看谁隐藏得最深！',
      tone: 'ai',
    };
  }

  if (result.aiCommentary && result.aiCommentary.scores && Object.keys(result.aiCommentary.scores).length > 0) {
    const c = result.aiCommentary;
    return {
      badge: `⚔️ ${c.mvpSeat} 号 · ${c.mvpTitle || '嘴强王者'}`,
      text: `${c.headline}（${c.mvpReason}）`,
      tone: 'duo',
    };
  }

  if (!result.twistType) return null;
  if (result.twistType === 'all_human') {
    const totalWrong = (result.seats || []).reduce((acc, s) => acc + (s.votes || 0), 0);
    const exactMatches = Number(result.exactMatches || 0);
    return {
      badge: '⚡ 反转真相 · 全员真人',
      text: totalWrong === 0 && exactMatches > 0
        ? `本局共有 0 名 AI（${result.humanCount} 位全是真人）！已有 ${exactMatches} 位玩家主动识破真相，0 票冤案！`
        : `本局共有 0 名 AI（${result.humanCount} 位全是真人）！共投出了 ${totalWrong} 票冤案！`,
      tone: 'human',
    };
  }
  if (result.twistType === 'solo_human') {
    const humanSeat = (result.seats || []).find((s) => s.role === 'human')?.seat || '?';
    return {
      badge: '⚡ 反转真相 · 只有你一个真人',
      text: `全场仅 ${humanSeat} 号是真人！其余 ${result.botCount} 席全部由服务器扮演！`,
      tone: 'ai',
    };
  }
  if (result.twistType === 'custom_twist') {
    return {
      badge: '⚡ 反转真相 · 隐藏配比揭晓',
      text: `本局真实阵容为 ${result.humanCount} 位真人 + ${result.botCount} 名服务器对手！`,
      tone: 'ai',
    };
  }
  return null;
}

export function formatRevealVerdictBanner(result) {
  if (!result) return null;
  const special = formatTwistHeadline(result);
  if (special) return special;

  const botSeats = Array.isArray(result.seats)
    ? result.seats.filter((s) => s.role === 'bot').map((s) => s.seat)
    : [];
  const validVotes = Number(result.validVotes || 0);
  const totalHumans = typeof result.humanCount === 'number'
    ? result.humanCount
    : Array.isArray(result.seats)
      ? result.seats.filter((s) => s.role === 'human').length
      : validVotes;
  const allHumansVoted = totalHumans > 0 && validVotes >= totalHumans;
  const framed = Array.isArray(result.framed) ? result.framed : [];
  const hidden = Array.isArray(result.hidden) ? result.hidden : [];

  if (result.allCaught && validVotes > 0 && botSeats.length > 0) {
    return {
      badge: allHumansVoted
        ? `🏆 人类完胜 · ${botSeats.join('、')} 号全被识破`
        : `🎯 精准识破 · ${botSeats.join('、')} 号全被锁定`,
      text: allHumansVoted
        ? `队伍抓获率 ${result.rate ?? 100}%！全部 ${botSeats.length} 名隐藏 AI 均已现形！`
        : `已投票玩家（${validVotes}/${totalHumans} 人）抓获率 ${result.rate ?? 100}%！全部 ${botSeats.length} 名隐藏 AI 均已现形！`,
      tone: 'human',
    };
  }

  if (botSeats.length > 0) {
    const parts = [validVotes > 0 ? `队伍抓获率 ${result.rate ?? 0}%` : '本轮无人提交终票'];
    if (framed.length > 0) parts.push(`最冤真人 ${framed.join('、')} 号`);
    if (hidden.length > 0) parts.push(`最会藏 ${hidden.join('、')} 号`);
    return {
      badge: `🎯 真相揭晓 · ${botSeats.join('、')} 号是 AI`,
      text: parts.join(' · '),
      tone: 'ai',
    };
  }

  return {
    badge: '✨ 真相揭晓',
    text: '全场席位身份已翻牌！',
    tone: 'human',
  };
}

export function formatRevealSummary(result) {
  if (!result) {
    return {
      rateTitle: '队伍抓获率',
      rateText: '--',
      rateSub: '',
      changedText: '暂无',
      changedSub: '',
      framedTitle: '最冤真人',
      framedText: '无',
      framedSub: '获终票最多的真人',
      hiddenTitle: '最会藏',
      hiddenText: '无',
      sourceText: '预设对手演示',
      sparkCard: '',
    };
  }

  const validVotes = result.validVotes ?? 0;
  const hits = result.hits ?? 0;
  const botCount = result.botCount ?? 2;
  const isDuo = result.scoringMode === 'couple';
  const isExactSet = result.scoringMode === 'exact_set';

  if (isDuo) {
    const c = result.couple || { outcome: 'incomplete', pairs: [], sparkCard: '' };
    const rateText = validVotes === 0 || result.rate === null ? '未投票' : `${result.rate}%`;
    const rateSub = c.outcome === 'mutual'
      ? '双方精准认出彼此 ✓'
      : c.outcome === 'one_sided'
        ? '1 人认出同伴，1 人被 AI 骗走'
        : c.outcome === 'both_fooled'
          ? '双双把 AI 认成了对方'
          : `${result.exactMatches ?? 0}/${validVotes} 人认出对方`;

    const paired = result.paired ?? 0;
    const changed = result.changed ?? 0;
    const changedText = paired === 0 ? '暂无' : `${changed}/${paired} 人`;
    const changedSub = paired === 0 ? '无双阶段对照票' : `追问后有 ${changed}/${paired} 人改选了目标席位`;

    const linkText = c.pairs.length > 0
      ? c.pairs.map((p) => `${p.seat}→${p.picked || '弃'}${p.foundPartner ? '✓' : '🤖'}`).join(' / ')
      : '无';

    const impostors = Array.isArray(result.hidden) ? result.hidden : [];
    const sourceText = result.source === 'live'
      ? '在线模型'
      : result.source === 'mixed'
        ? '在线模型 + 精选题库'
        : '精选题库';

    return {
      rateTitle: '双人默契度',
      rateText,
      rateSub,
      changedText,
      changedSub,
      framedTitle: '互认连线',
      framedText: linkText,
      framedSub: '双方最终锁定的席位',
      hiddenTitle: impostors.length > 0 ? '最像真人的 AI' : 'AI 冒充战果',
      hiddenText: impostors.length > 0 ? impostors.join('、') : '全部识破',
      sourceText,
      sparkCard: c.sparkCard || '',
    };
  }

  const rateTitle = isExactSet ? '集合全中率' : '队伍抓获率';
  const rateText = validVotes === 0 || result.rate === null ? '本轮无人投票' : `${result.rate}%`;
  const rateSub = validVotes === 0
    ? '零张有效终票'
    : isExactSet
      ? `${result.exactMatches ?? 0}/${validVotes} 人完全识破本局真实 AI 集合`
      : `总命中 ${hits}/${validVotes * Math.max(1, botCount)}（${validVotes} 人有效投票）`;

  const paired = result.paired ?? 0;
  const changed = result.changed ?? 0;
  const changedText = paired === 0 ? '暂无' : `${changed}/${paired} 人`;
  const changedSub = paired === 0 ? '无双阶段对照票' : `追问后有 ${changed}/${paired} 人放过了初嫌`;

  const framedArr = Array.isArray(result.framed) ? result.framed : [];
  let framedTitle = '最冤真人';
  let framedText = validVotes === 0
    ? '未发称号'
    : framedArr.length > 0
      ? framedArr.join('、')
      : '无人被冤枉';
  let framedSub = '获终票最多的真人';

  const undercovers = Array.isArray(result.undercovers) && result.undercovers.length > 0
    ? result.undercovers
    : (result.undercover ? [result.undercover] : []);

  if (undercovers.length === 1) {
    framedTitle = '秘密卧底';
    framedText = `${undercovers[0].seat} · ${undercovers[0].success ? '伪装成功!' : '未达标'}`;
    framedSub = `获 ${undercovers[0].votes}/${undercovers[0].targetVotes} 票（目标 ≥${undercovers[0].targetVotes} 票）`;
  } else if (undercovers.length > 1) {
    framedTitle = `秘密卧底 (${undercovers.length}人)`;
    framedText = undercovers.map((u) => `${u.seat}${u.success ? '✓' : '×'}`).join(' / ');
    const succCount = undercovers.filter((u) => u.success).length;
    framedSub = `${succCount}/${undercovers.length} 卧底达标（目标 ≥${undercovers[0].targetVotes} 票）`;
  }

  const hiddenArr = Array.isArray(result.hidden) ? result.hidden : [];
  const totalHumans = typeof result.humanCount === 'number'
    ? result.humanCount
    : Array.isArray(result.seats)
      ? result.seats.filter((s) => s.role === 'human').length
      : validVotes;
  const allHumansVoted = totalHumans > 0 && validVotes >= totalHumans;
  let hiddenTitle = result.allCaught ? '全场战果' : '最会藏';
  let hiddenText = validVotes === 0
    ? '未发称号'
    : result.allCaught
      ? (allHumansVoted ? '全员看穿' : '投票者全中')
      : hiddenArr.length > 0
        ? hiddenArr.join('、')
        : '无';

  if (result.twistType === 'all_human') {
    hiddenTitle = '反转结局';
    hiddenText = validVotes === 0
      ? '本轮无人投票'
      : result.exactMatches > 0
        ? '有人识破全真'
        : (allHumansVoted ? '全员互疑' : '投票者互疑');
  }

  const sourceText = result.twistType === 'all_human'
    ? '0 名 AI（全员真人）'
    : result.source === 'live'
      ? '在线模型'
      : result.source === 'mixed'
        ? '在线模型 + 预设回答'
        : '预设对手演示';

  return {
    rateTitle,
    rateText,
    rateSub,
    changedText,
    changedSub,
    framedTitle,
    framedText,
    framedSub,
    hiddenTitle,
    hiddenText,
    sourceText,
    sparkCard: '',
  };
}

export function formatReasonCounts(reasons, { isCouple = false } = {}) {
  if (!reasons) return [];
  const labelMap = isCouple ? COUPLE_REASON_LABELS : REASON_LABELS;
  const out = [];
  for (const key of ['neat', 'fake', 'joke', 'gut']) {
    const count = Number(reasons[key] || 0);
    if (count > 0) {
      out.push({ key, label: labelMap[key], count });
    }
  }
  return out;
}
