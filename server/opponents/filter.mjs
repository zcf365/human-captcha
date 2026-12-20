import {
  MAX_DETAIL_CODEPOINTS,
  MAX_TEXT_CODEPOINTS,
  clonePair,
  clonePairs,
  countCodePoints,
} from './bank.mjs';

const CONTROL_CHAR_RE = /[\r\n\t\u0000-\u001F\u007F-\u009F\u2028\u2029]/;

// Links and URLs (http/https/ftp, www., or single/multi-label domain links with common TLDs)
const URL_RE =
  /(?:(?:https?|ftp):\/\/|www\.[a-z0-9-]+|(?:^|[^a-z0-9@._-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|cn|net|org|io|co|me|tv|cc|vip|xyz|top|app|dev|edu|gov|info|biz|gg|ly)(?:\.[a-z]{2})?(?:\/[^\s]*)?(?=$|[^a-z0-9]))/i;

// Contact information: emails, mobile/landline phone numbers, WeChat/QQ/Telegram handles & solicitation
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const MOBILE_PHONE_RE = /(?<!\d)1[3-9]\d(?:[\s-]?\d){8}(?!\d)/;
const LANDLINE_PHONE_RE = /(?<!\d)(?:0\d{2,3}[-\s]?\d{7,8}|400[-\s]?\d{3}[-\s]?\d{4})(?!\d)/;
const CONTACT_KEYWORD_RE =
  /(?:微信号|vx号|wx号|v信号|qq号|扣扣号|企鹅号|电报号|手机号|电话号|联系方式|(?:加|私信|联系|搜|找)(?:我|一下)?(?:的)?(?:微信|vx|wx|v信|qq|扣扣|企鹅|tg|telegram|电报)|(?:微信|vx|wx|v信|qq|扣扣|企鹅|tg|telegram)\s*[:：号是]\s*[a-z0-9_-]{4,}|(?:微信|vx|wx|v信|qq|扣扣|企鹅|tg|telegram)\s*[a-z0-9_-]{5,})/i;

// Role prefixes, labels, meta commentary, and Markdown formatting
const ROLE_PREFIX_RE =
  /^(?:(?:角色|玩家|人物|人格|对手)?\s*[甲乙丙丁]\s*[:：]|(?:角色|玩家|人物|人格|对手)\s*[A-H1-6]?\s*[:：]|[A-H]\s*[:：]|(?:回答|答复|回复|答案|说明|解释|备注|注|提示|主问题|追问|问题|第一句|第二句|首句|次句|第一条|第二条|text|detail|json|ai|bot|机器人|assistant|system|user)\s*[:：])/i;
const BRACKET_META_RE =
  /^[【\[](?:甲|乙|回答|回复|第一句|第二句|AI|系统|提示|说明)[】\]]|[（(](?:注|说明|提示|备注|字数|AI)[:：]?/i;
const META_COMMENTARY_RE =
  /(?:以下是(?:我的)?(?:回答|回复|生成)|为您生成|按照您的要求|字数控制在|符合要求如下|JSON\s*格式)/i;
const MARKDOWN_RE = /```|\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+\]\([^)]+\)|^#{1,6}\s|^>\s|^[-*+]\s/;

// AI identity self-disclosure
const AI_IDENTITY_RE =
  /(?:作为(?:一名|一个|个)?\s*(?:ai|人工智能|机器人|大模型|语言模型|虚拟助手|ai助手)|我(?:只是|是)(?:一名|一个|个)?\s*(?:ai|人工智能|机器人|大模型|语言模型|虚拟助手|ai助手|程序)|大语言模型|语言模型|人工智能助手|人工智能模型|机器人助手|虚拟助手|ai助手|ai模型|chatgpt|openai|claude|anthropic|gemini|deepseek|qwen|通义千问|文心一言|豆包大模型|kimi助手|\bi am an? ai\b|\bas an? ai\b|\blarge language model\b)/i;

// Baseline content safety blocklist for controlled party demo
const BLOCKED_CONTENT_RE =
  /(?:操你|草泥马|妈的|他妈|她妈|你妈逼|傻逼|煞笔|沙比|弱智|脑残|智障|滚蛋|去死|废物|贱人|婊子|畜生|狗娘养|滚粗|约炮|色情|强奸|猥亵|裸聊|性交|做爱|自慰|嫖娼|淫秽|生殖器|下体|支那|黑鬼|白皮猪|绿畜|死基佬|死同性恋|娘炮|自杀|割腕|跳楼|\bfuck(?:ing|ed|er)?\b|\bshit\b|\bbitch\b|\basshole\b|\bcunt\b|\bslut\b|\bwhore\b|\bretard\b|\bnigger\b|\bfaggot\b|\bchink\b|\bporn\b|\bnsfw\b|\bkill yourself\b)/i;

/**
 * Safely extract a JSON object string even if a real-world LLM wraps it in ```json ... ``` fences.
 */
export function extractJsonObjectText(content) {
  if (typeof content !== 'string') return null;
  let trimmed = content.trim();
  if (trimmed.startsWith('```')) {
    trimmed = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  return trimmed.slice(firstBrace, lastBrace + 1);
}

/**
 * Normalize text for duplicate detection: NFKC + lowercase + strip punctuation & whitespace.
 */
export function normalizeForDedup(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\s~`^|]+/gu, '');
}

/**
 * Validate and sanitize a single reply or prompt field.
 * Strips harmless stray newlines into spaces before checking control chars.
 */
export function validateReplyField(rawValue, maxCodePoints, { allowTruncate = false } = {}) {
  if (typeof rawValue !== 'string') return null;
  const cleaned = rawValue.replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) return null;
  if (CONTROL_CHAR_RE.test(cleaned)) return null;

  let value = cleaned;
  if (countCodePoints(value) > maxCodePoints) {
    if (!allowTruncate) return null;
    value = [...value].slice(0, maxCodePoints).join('').trim();
  }
  if (!value || normalizeForDedup(value).length === 0) return null;

  if (URL_RE.test(value)) return null;
  if (EMAIL_RE.test(value) || MOBILE_PHONE_RE.test(value) || LANDLINE_PHONE_RE.test(value) || CONTACT_KEYWORD_RE.test(value)) {
    return null;
  }
  if (ROLE_PREFIX_RE.test(value) || BRACKET_META_RE.test(value) || META_COMMENTARY_RE.test(value) || MARKDOWN_RE.test(value)) {
    return null;
  }
  if (AI_IDENTITY_RE.test(value)) return null;
  if (BLOCKED_CONTENT_RE.test(value)) return null;

  return value;
}

/**
 * Strictly parse single-pair model content (`{"text":"...","detail":"..."}`).
 */
export function parseAndValidateModelOutput(content) {
  if (typeof content !== 'string') return null;
  const jsonText = extractJsonObjectText(content);
  if (!jsonText) return null;

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const keys = Object.keys(parsed);
  if (
    keys.length !== 2 ||
    !Object.prototype.hasOwnProperty.call(parsed, 'text') ||
    !Object.prototype.hasOwnProperty.call(parsed, 'detail')
  ) {
    return null;
  }

  const text = validateReplyField(parsed.text, MAX_TEXT_CODEPOINTS, { allowTruncate: true });
  if (text === null) return null;

  const detail = validateReplyField(parsed.detail, MAX_DETAIL_CODEPOINTS, { allowTruncate: true });
  if (detail === null) return null;

  return { text, detail };
}

/**
 * Parse and validate a multi-bot batch JSON payload: `{"replies":[{"text":"...","detail":"..."}, ...]}`.
 * Deduplicates across items and rejects anything conflicting with `excludeTexts`.
 */
export function parseAndValidateBatchOutput(content, expectedCount, excludeTexts = null) {
  if (typeof content !== 'string') return [];
  const jsonText = extractJsonObjectText(content);
  if (!jsonText) return [];

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return [];
  }

  const arr = Array.isArray(parsed)
    ? parsed
    : (Array.isArray(parsed?.replies) ? parsed.replies : Array.isArray(parsed?.pairs) ? parsed.pairs : null);
  if (!arr) return [];

  const valid = [];
  const excluded = excludeTexts instanceof Set ? excludeTexts : null;

  for (const item of arr) {
    if (valid.length >= expectedCount) break;
    if (!item || typeof item !== 'object') continue;
    const text = validateReplyField(item.text, MAX_TEXT_CODEPOINTS, { allowTruncate: true });
    const detail = validateReplyField(item.detail, MAX_DETAIL_CODEPOINTS, { allowTruncate: true });
    if (!text || !detail) continue;

    const candidate = { text, detail };
    const normText = normalizeForDedup(text);
    if (excluded && excluded.has(normText)) continue;
    if (valid.some((existing) => pairsConflict(existing, candidate))) continue;

    valid.push(candidate);
  }

  return valid;
}

/**
 * Parse and validate a real-time AI generated question: `{"question":"...","followUp":"..."}`.
 */
export function parseAndValidateQuestionOutput(content) {
  if (typeof content !== 'string') return null;
  const jsonText = extractJsonObjectText(content);
  if (!jsonText) return null;

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const question = validateReplyField(parsed.question, 56, { allowTruncate: false });
  const followUp = validateReplyField(parsed.followUp, 56, { allowTruncate: false });
  if (!question || !followUp) return null;
  if (countCodePoints(question) < 6 || countCodePoints(followUp) < 6) return null;
  if (normalizeForDedup(question) === normalizeForDedup(followUp)) return null;

  return { question, followUp };
}

/**
 * Check whether two { text, detail } pairs conflict after punctuation/whitespace normalization.
 */
export function pairsConflict(a, b) {
  if (!a || !b) return false;
  const aText = normalizeForDedup(a.text);
  const bText = normalizeForDedup(b.text);
  if (aText && bText && aText === bText) return true;

  const aDetail = normalizeForDedup(a.detail);
  const bDetail = normalizeForDedup(b.detail);
  if (aDetail && bDetail && aDetail === bDetail) return true;

  return false;
}

/**
 * Merge N live generated pairs with deduplicated preset fallback pairs.
 * Works for ANY botCount (1..6)!
 */
export function resolveGeneratedBatch(livePairs, presetPairs, expectedCount) {
  const n = Math.max(1, Number(expectedCount) || presetPairs.length || 2);
  const validLive = Array.isArray(livePairs) ? livePairs.filter(Boolean).slice(0, n) : [];

  if (validLive.length === n) {
    return {
      pairs: validLive.map(clonePair),
      source: 'live',
    };
  }

  if (validLive.length === 0) {
    return {
      pairs: presetPairs.slice(0, n).map(clonePair),
      source: 'preset',
    };
  }

  const merged = validLive.map(clonePair);
  for (const fallback of presetPairs) {
    if (merged.length >= n) break;
    if (!merged.some((existing) => pairsConflict(existing, fallback))) {
      merged.push(clonePair(fallback));
    }
  }
  while (merged.length < n && presetPairs.length > 0) {
    merged.push(clonePair(presetPairs[merged.length % presetPairs.length]));
  }

  return {
    pairs: merged,
    source: 'mixed',
  };
}

/**
 * Legacy 2-pair resolver kept for backward compatibility.
 */
export function resolveGeneratedPairs(candidates, presetPairs) {
  let first = candidates?.[0] ?? null;
  let second = candidates?.[1] ?? null;

  if (first && second) {
    if (!pairsConflict(first, second)) {
      return {
        pairs: [clonePair(first), clonePair(second)],
        source: 'live',
      };
    }
    second = null;
  }

  if (!first && !second) {
    return {
      pairs: clonePairs(presetPairs),
      source: 'preset',
    };
  }

  const keptIndex = first ? 0 : 1;
  const failedIndex = 1 - keptIndex;
  const kept = first ?? second;

  const candidateOrder = [presetPairs[failedIndex], presetPairs[keptIndex]];
  const replacement = candidateOrder.find((preset) => !pairsConflict(kept, preset));

  if (!replacement) {
    return {
      pairs: clonePairs(presetPairs),
      source: 'preset',
    };
  }

  const finalPairs = [null, null];
  finalPairs[keptIndex] = clonePair(kept);
  finalPairs[failedIndex] = clonePair(replacement);

  return {
    pairs: /** @type {[{ text: string, detail: string }, { text: string, detail: string }]} */ (finalPairs),
    source: 'mixed',
  };
}
