import {
  ALL_ACTIONS,
  DRAW_LIMITS,
  FOLLOW_MAX_CODEPOINTS,
  PHASE_SET,
  REASON_SET,
  SEAT_SET,
  WRITE_MAX_CODEPOINTS,
  createGameError,
} from './constants.mjs';

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/g;

/**
 * Sanitize user text according to 02-contract.md:
 * replace CR/LF/TAB with space, strip C0/C1 control chars, trim ends.
 */
export function sanitizeText(raw) {
  if (typeof raw !== 'string') return null;
  return raw
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
    .replace(/\t+/g, ' ')
    .replace(CONTROL_CHARS_RE, '')
    .trim();
}

export function codePointLength(str) {
  return [...str].length;
}

export function validateText(raw, maxCodePoints, fieldLabel) {
  const cleaned = sanitizeText(raw);
  if (cleaned === null) {
    throw createGameError(400, 'INVALID', `${fieldLabel}必须为字符串`);
  }
  const len = codePointLength(cleaned);
  if (len < 1 || len > maxCodePoints) {
    throw createGameError(400, 'INVALID', `${fieldLabel}需为 1–${maxCodePoints} 个字符`);
  }
  return cleaned;
}

export function validateWriteText(raw) {
  return validateText(raw, WRITE_MAX_CODEPOINTS, '回答内容');
}

export function validateFollowText(raw) {
  return validateText(raw, FOLLOW_MAX_CODEPOINTS, '追问回答');
}

function roundCoord(val) {
  return Math.round(val * 1000) / 1000;
}

/**
 * Strictly validate normalized polyline strokes for Drawing CAPTCHA rounds.
 * Zero SVG strings or arbitrary attributes allowed — pure [x, y] numeric pairs in [0, 1].
 */
export function validateDrawing(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw createGameError(400, 'INVALID', '画作数据格式不合法');
  }
  const { strokes } = raw;
  if (!Array.isArray(strokes) || strokes.length < 1 || strokes.length > DRAW_LIMITS.maxStrokes) {
    throw createGameError(400, 'INVALID', `请先画至少 1 笔（最多 ${DRAW_LIMITS.maxStrokes} 笔）`);
  }

  const normalizedStrokes = [];
  let totalPoints = 0;

  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || stroke.length < 2 || stroke.length > DRAW_LIMITS.maxPointsPerStroke) {
      throw createGameError(400, 'INVALID', '单笔路径点数不合法');
    }
    const cleanStroke = [];
    for (const pt of stroke) {
      if (!Array.isArray(pt) || pt.length !== 2) {
        throw createGameError(400, 'INVALID', '坐标点必须为 [x, y]');
      }
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
        throw createGameError(400, 'INVALID', '坐标超出画布范围 [0, 1]');
      }
      cleanStroke.push([roundCoord(x), roundCoord(y)]);
      totalPoints += 1;
      if (totalPoints > DRAW_LIMITS.maxTotalPoints) {
        throw createGameError(400, 'INVALID', '画作总点数超出限制，请精简笔画');
      }
    }
    normalizedStrokes.push(cleanStroke);
  }

  return { strokes: normalizedStrokes };
}

export function validateGuess(action, playerSeat, activeSeatSet = SEAT_SET) {
  const { target, reason } = action;
  if (typeof target !== 'string' || !activeSeatSet.has(target)) {
    throw createGameError(400, 'INVALID', '初猜目标必须是有效席位');
  }
  if (target === playerSeat) {
    throw createGameError(400, 'INVALID', '不能在初猜中选择自己');
  }
  if (typeof reason !== 'string' || !REASON_SET.has(reason)) {
    throw createGameError(400, 'INVALID', '初猜理由不合法');
  }
  return { target, reason };
}

export function validateVote(action, playerSeat, { minVote = 2, maxVote = 2, activeSeatSet = SEAT_SET } = {}) {
  const { targets } = action;
  if (!Array.isArray(targets)) {
    throw createGameError(400, 'INVALID', '终票目标必须为数组');
  }
  if (targets.length < minVote || targets.length > maxVote) {
    if (minVote === maxVote) {
      throw createGameError(400, 'INVALID', `终票必须恰好选择 ${minVote} 名席位`);
    }
    throw createGameError(400, 'INVALID', `终票需选择 ${minVote}–${maxVote} 名席位`);
  }

  const seen = new Set();
  for (const seat of targets) {
    if (typeof seat !== 'string' || !activeSeatSet.has(seat)) {
      throw createGameError(400, 'INVALID', '终票目标必须是有效席位');
    }
    if (seat === playerSeat) {
      throw createGameError(400, 'INVALID', '终票不能选择自己');
    }
    if (seen.has(seat)) {
      throw createGameError(400, 'INVALID', '终票不能重复选择同一席位');
    }
    seen.add(seat);
  }
  return [...seen].sort();
}

/**
 * Validate the common envelope of an action before idempotency checks.
 */
export function validateActionEnvelope(action) {
  if (action === null || typeof action !== 'object' || Array.isArray(action)) {
    throw createGameError(400, 'INVALID', '操作载荷必须为对象');
  }
  if (typeof action.id !== 'string' || action.id.trim().length === 0 || action.id.length > 128) {
    throw createGameError(400, 'INVALID', '缺少合法的操作 id');
  }
  if (!Number.isInteger(action.game) || action.game < 1) {
    throw createGameError(400, 'INVALID', '缺少合法的局号 game');
  }
  if (typeof action.phase !== 'string' || !PHASE_SET.has(action.phase)) {
    throw createGameError(400, 'INVALID', '缺少合法的阶段 phase');
  }
  if (typeof action.type !== 'string' || !ALL_ACTIONS.has(action.type)) {
    throw createGameError(400, 'INVALID', '缺少合法的操作类型 type');
  }
}

/**
 * Build a deterministic canonical fingerprint for idempotency / ID_REUSED detection.
 */
export function buildActionFingerprint(action) {
  const base = {
    phase: action.phase,
    type: action.type,
  };

  if (action.type === 'write' && action.drawing !== undefined) {
    try {
      const cleanDraw = validateDrawing(action.drawing);
      return JSON.stringify({ ...base, drawing: cleanDraw });
    } catch {
      return JSON.stringify({ ...base, drawing: '__invalid_drawing__' });
    }
  }

  if (action.type === 'write' || action.type === 'follow') {
    const cleaned = sanitizeText(action.text);
    return JSON.stringify({
      ...base,
      text: cleaned !== null ? cleaned : { __invalidType: typeof action.text, value: String(action.text) },
    });
  }

  if (action.type === 'guess') {
    return JSON.stringify({
      ...base,
      target: typeof action.target === 'string' ? action.target : `${typeof action.target}:${String(action.target)}`,
      reason: typeof action.reason === 'string' ? action.reason : `${typeof action.reason}:${String(action.reason)}`,
    });
  }

  if (action.type === 'vote') {
    if (Array.isArray(action.targets) && action.targets.every((x) => typeof x === 'string')) {
      return JSON.stringify({
        ...base,
        targets: [...action.targets].sort(),
      });
    }
    return JSON.stringify({
      ...base,
      targets: {
        __invalidTargets: Array.isArray(action.targets)
          ? action.targets.map((x) => `${typeof x}:${String(x)}`)
          : `${typeof action.targets}:${String(action.targets)}`,
      },
    });
  }

  return JSON.stringify(base);
}
