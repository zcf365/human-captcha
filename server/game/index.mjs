import crypto from 'node:crypto';
import {
  ALL_SEATS,
  CUSTOM_PROMPT_MAX_CODEPOINTS,
  DRAW_SUBMITTED_PLACEHOLDER,
  DRAW_WRITE_DURATIONS_MS,
  FOLLOW_MAX_CODEPOINTS,
  HOST_ACTIONS,
  IDLE_TIMEOUT_MS,
  MAX_BOTS,
  MAX_HUMANS,
  MAX_STAGE_SEC,
  MAX_TOTAL_SEATS,
  MIN_BOTS,
  MIN_HUMANS,
  MIN_STAGE_SEC,
  MIN_TOTAL_SEATS,
  NEXT_PHASE,
  PHASE_ALLOWED_ACTIONS,
  PHASE_DURATIONS_MS,
  PLAYER_ACTIONS,
  REVEAL_STAGE_DURATIONS_MS,
  VALID_AI_THEMES,
  VALID_BOT_STYLES,
  VALID_FORMATS,
  VALID_PACES,
  VALID_SOURCES,
  VALID_VARIANTS,
  WRITE_MAX_CODEPOINTS,
  createGameError,
} from './constants.mjs';
import {
  buildActionFingerprint,
  codePointLength,
  sanitizeText,
  validateActionEnvelope,
  validateDrawing,
  validateFollowText,
  validateGuess,
  validateVote,
  validateWriteText,
} from './sanitize.mjs';
import { computeResult } from './scoring.mjs';
import { buildView } from './view.mjs';
import {
  CHALLENGE_MODES,
  REACTION_MAP,
  ROLEPLAY_MASKS,
  VALID_CHALLENGES,
} from '../opponents/arcade.mjs';

function generateSecureToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function clampUnitRandom(value) {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0) return 0;
  if (value >= 1) return 1 - Number.EPSILON;
  return value;
}

function randomIntFromUnit(randomFn, maxExclusive) {
  const unit = clampUnitRandom(randomFn());
  return Math.min(maxExclusive - 1, Math.max(0, Math.floor(unit * maxExclusive)));
}

function fisherYatesShuffle(items, randomFn) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomIntFromUnit(randomFn, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function cloneQuestion(q) {
  return {
    id: q.id,
    format: q.format === 'draw' ? 'draw' : 'text',
    category: q.category || 'classic',
    question: q.question,
    followUp: q.followUp,
    aiGenerated: Boolean(q.aiGenerated),
    pairs: Array.isArray(q.pairs)
      ? q.pairs.map((p) => ({
          text: p.text,
          detail: p.detail,
          ...(p.drawing ? { drawing: structuredClone(p.drawing) } : {}),
        }))
      : [],
    ...(Array.isArray(q.clumsyPairs) ? { clumsyPairs: structuredClone(q.clumsyPairs) } : {}),
    ...(Array.isArray(q.extraBots) ? { extraBots: structuredClone(q.extraBots) } : {}),
  };
}

function normalizeReplyKey(str) {
  return String(str || '').normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '');
}

function parseAiConfig(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw createGameError(400, 'INVALID', 'aiConfig 必须为对象');
  }
  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const allowNoKey = Boolean(raw.allowNoKey);
  if (!endpoint) return null;
  return { endpoint, model, apiKey, allowNoKey };
}

function validateGeneratedPayload(generated, expectedCount = 2) {
  if (!generated || typeof generated !== 'object') return null;
  if (!VALID_SOURCES.has(generated.source)) return null;
  if (!Array.isArray(generated.pairs) || generated.pairs.length !== expectedCount) return null;

  const cleanedPairs = [];
  for (const item of generated.pairs) {
    if (!item || typeof item !== 'object') return null;
    const text = sanitizeText(item.text);
    const detail = sanitizeText(item.detail);
    if (text === null || detail === null) return null;
    const textLen = codePointLength(text);
    const detailLen = codePointLength(detail);
    if (textLen < 1 || textLen > WRITE_MAX_CODEPOINTS) return null;
    if (detailLen < 1 || detailLen > FOLLOW_MAX_CODEPOINTS) return null;
    cleanedPairs.push({ text, detail });
  }

  return {
    pairs: cleanedPairs,
    source: generated.source,
  };
}

function resolveDurations(pace, format, customTimers) {
  const base = {
    WRITE: format === 'draw' ? DRAW_WRITE_DURATIONS_MS[pace] : PHASE_DURATIONS_MS[pace].WRITE,
    GUESS: PHASE_DURATIONS_MS[pace].GUESS,
    FOLLOW: PHASE_DURATIONS_MS[pace].FOLLOW,
    VOTE: PHASE_DURATIONS_MS[pace].VOTE,
  };
  if (customTimers === undefined || customTimers === null) {
    return base;
  }
  if (typeof customTimers !== 'object' || Array.isArray(customTimers)) {
    throw createGameError(400, 'INVALID', 'timers 必须为对象');
  }
  const map = [
    ['writeSec', 'WRITE'],
    ['guessSec', 'GUESS'],
    ['followSec', 'FOLLOW'],
    ['voteSec', 'VOTE'],
  ];
  for (const [key, phaseKey] of map) {
    if (customTimers[key] !== undefined) {
      const sec = Number(customTimers[key]);
      if (!Number.isInteger(sec) || sec < MIN_STAGE_SEC || sec > MAX_STAGE_SEC) {
        throw createGameError(400, 'INVALID', `${key} 必须为 ${MIN_STAGE_SEC}–${MAX_STAGE_SEC} 的整数秒`);
      }
      base[phaseKey] = sec * 1000;
    }
  }
  return base;
}

function parseCustomPrompt(raw, format) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw createGameError(400, 'INVALID', 'customPrompt 必须为对象');
  }
  const q = sanitizeText(raw.question);
  const f = sanitizeText(raw.followUp);
  if (!q || codePointLength(q) < 2 || codePointLength(q) > CUSTOM_PROMPT_MAX_CODEPOINTS) {
    throw createGameError(400, 'INVALID', `自定义主问题需为 2–${CUSTOM_PROMPT_MAX_CODEPOINTS} 个字符`);
  }
  if (!f || codePointLength(f) < 2 || codePointLength(f) > CUSTOM_PROMPT_MAX_CODEPOINTS) {
    throw createGameError(400, 'INVALID', `自定义追问需为 2–${CUSTOM_PROMPT_MAX_CODEPOINTS} 个字符`);
  }
  return {
    id: 'custom',
    format,
    question: q,
    followUp: f,
    pairs: [],
  };
}

/**
 * Create the Human CAPTCHA game engine instance (v2.5 full custom counts, timers, prompts, drawing, undercover, twist).
 */
export function createGame({
  now = () => Date.now(),
  random = () => Math.random(),
  opponents,
  origin = '',
} = {}) {
  if (typeof now !== 'function') {
    throw new TypeError('now must be a function');
  }
  if (typeof random !== 'function') {
    throw new TypeError('random must be a function');
  }
  if (
    !opponents ||
    typeof opponents !== 'object' ||
    !Array.isArray(opponents.bank) ||
    opponents.bank.length === 0 ||
    typeof opponents.generate !== 'function'
  ) {
    throw new TypeError('opponents must provide non-empty bank and generate()');
  }

  const normalizedOrigin = String(origin ?? '').replace(/\/+$/, '');
  const roomMode = opponents.mode === 'live' ? 'live' : 'preset';
  const bank = opponents.bank.map(cloneQuestion);
  const bankById = new Map(bank.map((q) => [q.id, q]));

  /** @type {Map<string, object>} */
  const rooms = new Map();

  function abortPendingBots(room) {
    if (room.botAbortController) {
      try {
        room.botAbortController.abort();
      } catch {
        // Ignore abort listener errors.
      }
      room.botAbortController = null;
    }
  }

  function advanceRevealStages(room, currentNow) {
    while (room.phase === 'REVEAL' && room.revealDeadlineMs !== null && currentNow >= room.revealDeadlineMs) {
      const prevRevealDeadline = room.revealDeadlineMs;
      if (room.revealStage === 1) {
        room.revealStage = 2;
        room.revealDeadlineMs = prevRevealDeadline + REVEAL_STAGE_DURATIONS_MS[2];
      } else if (room.revealStage === 2) {
        room.revealStage = 3;
        room.revealDeadlineMs = null;
        break;
      } else {
        room.revealStage = 3;
        room.revealDeadlineMs = null;
        break;
      }
    }
  }

  function advanceRoom(room, currentNow) {
    while (room.deadlineMs !== null && currentNow >= room.deadlineMs) {
      const prevDeadline = room.deadlineMs;
      const nextPhase = NEXT_PHASE[room.phase];
      if (!nextPhase) {
        room.deadlineMs = null;
        break;
      }

      if (room.phase === 'WRITE') {
        abortPendingBots(room);
      }

      room.phase = nextPhase;
      room.rev += 1;

      if (nextPhase === 'REVEAL') {
        room.deadlineMs = null;
        room.revealStage = 1;
        room.revealDeadlineMs = prevDeadline + REVEAL_STAGE_DURATIONS_MS[1];
        room.result = computeResult(room);
        triggerRevealCommentary(room);
        break;
      }

      const nextDuration = room.durationsMs[nextPhase];
      room.deadlineMs = prevDeadline + nextDuration;
    }

    if (room.phase === 'REVEAL') {
      advanceRevealStages(room, currentNow);
    }
  }

  function triggerRevealCommentary(room) {
    if (!room.result || typeof opponents.generateCommentary !== 'function') return;
    // Privacy boundary: room REVEAL commentary runs strictly locally without calling external LLMs.
    try {
      const out = opponents.generateCommentary(room, room.result);
      if (out && typeof out.then === 'function') {
        const expectedGame = room.game;
        room.result.aiCommentaryPending = true;
        out
          .then((commentary) => {
            if (room.phase !== 'REVEAL' || room.game !== expectedGame || !room.result) return;
            room.result.aiCommentary = commentary || null;
            room.result.aiCommentaryPending = false;
            room.rev += 1;
          })
          .catch(() => {
            if (room.phase === 'REVEAL' && room.game === expectedGame && room.result) {
              room.result.aiCommentaryPending = false;
            }
          });
      } else {
        room.result.aiCommentary = out || null;
        room.result.aiCommentaryPending = false;
      }
    } catch {
      room.result.aiCommentaryPending = false;
    }
  }

  function sweepAndAdvance(currentNow) {
    for (const [code, room] of rooms.entries()) {
      if (currentNow - room.lastActiveMs >= IDLE_TIMEOUT_MS) {
        abortPendingBots(room);
        rooms.delete(code);
        continue;
      }
      advanceRoom(room, currentNow);
    }
  }

  function generateUniqueRoomCode() {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const candidate = String(randomIntFromUnit(random, 1_000_000)).padStart(6, '0');
      if (!rooms.has(candidate)) {
        return candidate;
      }
    }
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      const candidate = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      if (!rooms.has(candidate)) {
        return candidate;
      }
    }
    throw createGameError(500, 'INTERNAL_ERROR', '无法分配唯一房间码');
  }

  function pickQuestion(room, injectedQuestion = null) {
    if (injectedQuestion && typeof injectedQuestion.question === 'string' && typeof injectedQuestion.followUp === 'string') {
      const aiQ = cloneQuestion({
        ...injectedQuestion,
        format: room.format,
        aiGenerated: true,
      });
      room.hasStartedOnce = true;
      room.lastQuestionId = aiQ.id;
      return aiQ;
    }

    if (!room.hasStartedOnce && room.customPrompt !== null) {
      const custom = cloneQuestion(room.customPrompt);
      room.hasStartedOnce = true;
      room.customPrompt = null;
      return custom;
    }

    if (!room.hasStartedOnce && room.fixedDeckId !== null) {
      const fixed = bankById.get(room.fixedDeckId);
      if (fixed && fixed.format === room.format) {
        room.hasStartedOnce = true;
        room.fixedDeckId = null;
        room.usedQuestionIds.add(fixed.id);
        room.lastQuestionId = fixed.id;
        return cloneQuestion(fixed);
      }
    }

    room.hasStartedOnce = true;

    const formatBank = bank.filter((q) => q.format === room.format);
    let pool;
    const isDuoRoom = room.variant === 'duo' || room.variant === 'couple';
    const isMimicRoom = room.variant === 'mimic';
    const isDuelRoom = room.variant === 'duel';
    const isTelepathyRoom = room.variant === 'telepathy';
    if (isMimicRoom || room.deckPreference === 'mimic_shuffle') {
      const mimicOnly = formatBank.filter((q) => q.category === 'mimic');
      pool = mimicOnly.length > 0 ? mimicOnly : formatBank;
    } else if (isDuelRoom || room.deckPreference === 'duel_shuffle') {
      const duelOnly = formatBank.filter((q) => q.category === 'duel');
      pool = duelOnly.length > 0 ? duelOnly : formatBank;
    } else if (isTelepathyRoom || room.deckPreference === 'telepathy_shuffle') {
      const teleOnly = formatBank.filter((q) => q.category === 'telepathy');
      pool = teleOnly.length > 0 ? teleOnly : formatBank;
    } else if (isDuoRoom || room.deckPreference === 'couple_shuffle' || room.deckPreference === 'duo_shuffle') {
      const duoOnly = formatBank.filter((q) => q.category === 'couple' || q.category === 'duo');
      pool = duoOnly.length > 0 ? duoOnly : formatBank;
    } else if (room.deckPreference === 'party_shuffle') {
      const partyOnly = formatBank.filter((q) => q.category === 'party');
      const unusedParty = partyOnly.filter((q) => !room.usedQuestionIds.has(q.id));
      pool = unusedParty.length > 0 ? partyOnly : formatBank.filter((q) => q.category !== 'couple' && q.category !== 'duo' && q.category !== 'telepathy' && q.category !== 'mimic' && q.category !== 'duel');
    } else {
      const nonSpecial = formatBank.filter((q) => q.category !== 'couple' && q.category !== 'duo' && q.category !== 'telepathy' && q.category !== 'mimic' && q.category !== 'duel');
      pool = nonSpecial.length > 0 ? nonSpecial : formatBank;
    }
    if (pool.length === 0) pool = bank;

    let candidates = pool.filter((q) => !room.usedQuestionIds.has(q.id));
    if (candidates.length === 0) {
      room.usedQuestionIds.clear();
      candidates = pool.filter((q) => pool.length <= 1 || q.id !== room.lastQuestionId);
    }

    const chosen = candidates[randomIntFromUnit(random, candidates.length)];
    room.usedQuestionIds.add(chosen.id);
    room.lastQuestionId = chosen.id;
    return cloneQuestion(chosen);
  }

  function rememberBotReplies(room, replies) {
    if (!Array.isArray(replies)) return;
    for (const r of replies) {
      if (r?.text && room.format === 'text') {
        const norm = normalizeReplyKey(r.text);
        if (norm) room.usedReplyKeys.add(norm);
        room.recentReplies.push(r.text);
        if (room.recentReplies.length > 36) room.recentReplies.shift();
      }
    }
    if (room.usedReplyKeys.size > 120) {
      const keep = [...room.usedReplyKeys].slice(-80);
      room.usedReplyKeys = new Set(keep);
    }
  }

  function resolveRoundMaskAndChallenge(room) {
    // Roleplay Mask (for variant === 'roleplay')
    if (room.variant === 'roleplay') {
      if (!room.hasStartedOnce && room.fixedMaskId) {
        const hit = ROLEPLAY_MASKS.find((m) => m.id === room.fixedMaskId);
        if (hit) {
          room.activeMask = hit;
          room.lastMaskId = hit.id;
        }
      }
      if (!room.activeMask || room.hasStartedOnce) {
        const pool = ROLEPLAY_MASKS.filter((m) => m.id !== room.lastMaskId);
        const picked = pool[randomIntFromUnit(random, pool.length)] || ROLEPLAY_MASKS[0];
        room.activeMask = picked;
        room.lastMaskId = picked.id;
      }
    } else {
      room.activeMask = null;
    }

    // Rule Challenge Overlay (works on text rounds!)
    if (room.format === 'draw' || !room.challengePref || room.challengePref === 'none') {
      room.activeChallenge = null;
    } else if (room.challengePref === 'random') {
      const keys = ['ban_char', 'exact_6', 'sarcasm', 'question_only'].filter((k) => k !== room.lastChallengeId);
      const pickedKey = keys[randomIntFromUnit(random, keys.length)] || 'ban_char';
      room.activeChallenge = CHALLENGE_MODES[pickedKey];
      room.lastChallengeId = pickedKey;
    } else {
      room.activeChallenge = CHALLENGE_MODES[room.challengePref] || null;
      room.lastChallengeId = room.activeChallenge?.id || null;
    }
  }

  function startRound(room, currentNow, injectedQuestion = null) {
    resolveRoundMaskAndChallenge(room);
    const question = pickQuestion(room, injectedQuestion);
    if (question?.question) {
      room.recentQuestions.push(question.question);
      if (room.recentQuestions.length > 24) room.recentQuestions.shift();
    }

    const playerSessions = [...room.players.values()];
    const humanCount = playerSessions.length;
    const botCount = room.botCount;
    const totalSeats = humanCount + botCount;
    const activeSeats = ALL_SEATS.slice(0, totalSeats);

    const shuffledSeats = fisherYatesShuffle(activeSeats, random);
    const seats = Object.create(null);
    const humanSeats = [];

    for (let i = 0; i < humanCount; i += 1) {
      const seat = shuffledSeats[i];
      const player = playerSessions[i];
      player.seat = seat;
      player.text = null;
      player.drawing = null;
      player.detail = null;
      player.guess = null;
      player.targets = null;
      player.hits = null;
      player.exactMatch = null;
      player.usedAssist = false;
      player.preRevealCareer = null;
      humanSeats.push(seat);

      seats[seat] = {
        role: 'human',
        text: null,
        drawing: null,
        detail: null,
      };
    }

    const botSeats = shuffledSeats.slice(humanCount, humanCount + botCount);
    const presetBotReplies = botCount > 0
      ? (typeof opponents.getPresetReplies === 'function'
          ? opponents.getPresetReplies(question, botCount, room.botStyle, {
              random,
              excludeTexts: room.usedReplyKeys,
            })
          : question.pairs.slice(0, botCount))
      : [];

    for (let i = 0; i < botCount; i += 1) {
      const bSeat = botSeats[i];
      const reply = presetBotReplies[i] || question.pairs[i % Math.max(1, question.pairs.length)] || {
        text: '这题我一时真卡壳了',
        detail: '最后随便应付过去了',
      };
      seats[bSeat] = {
        role: 'bot',
        text: reply.text,
        drawing: reply.drawing ? structuredClone(reply.drawing) : null,
        detail: reply.detail,
      };
    }

    // Assign 0..2 random undercover human seats (disabled in duo partner-finding mode)
    const isDuo = room.variant === 'duo' || room.variant === 'couple';
    const desiredUndercover = isDuo
      ? 0
      : Math.min(room.undercoverCount, Math.max(0, humanSeats.length - 1));
    const undercoverSeats = desiredUndercover > 0
      ? fisherYatesShuffle(humanSeats, random).slice(0, desiredUndercover).sort()
      : [];
    const undercoverTargetVotes = Math.min(2, Math.max(1, humanSeats.length - 1));

    room.currentQuestion = question;
    room.activeSeats = activeSeats;
    room.seats = seats;
    room.botSeats = botSeats;
    room.undercoverSeats = undercoverSeats;
    room.undercoverTargetVotes = undercoverTargetVotes;
    room.botSource = 'preset';
    room.revealStage = null;
    room.revealDeadlineMs = null;
    room.result = null;
    room.phase = 'WRITE';
    room.deadlineMs = currentNow + room.durationsMs.WRITE;
    room.rev += 1;

    // Track preset texts immediately if offline so next round won't repeat them
    if (room.mode !== 'live' && presetBotReplies.length > 0) {
      rememberBotReplies(room, presetBotReplies);
    }

    // Launch non-blocking async opponent generation for ANY botCount (1..6) in text rounds!
    abortPendingBots(room);
    if (botCount >= 1 && room.format === 'text') {
      const controller = new AbortController();
      room.botAbortController = controller;

      const capturedCode = room.code;
      const capturedGame = room.game;
      const capturedBotSeats = [...botSeats];
      const questionForGenerator = cloneQuestion(question);

      try {
        const maybePromise = opponents.generate(questionForGenerator, controller.signal, {
          botCount,
          botStyle: room.botStyle,
          variant: room.variant,
          roleplayMask: room.activeMask,
          challenge: room.activeChallenge,
          recentReplies: [...room.recentReplies],
          aiConfig: room.aiConfig,
          random,
        });
        Promise.resolve(maybePromise)
          .then((generated) => {
            if (rooms.get(capturedCode) !== room) return;
            if (room.game !== capturedGame) return;
            if (room.botAbortController !== controller || controller.signal.aborted) return;

            const checkNow = now();
            if (room.phase !== 'WRITE' || room.deadlineMs === null || checkNow >= room.deadlineMs) {
              return;
            }

            const validated = validateGeneratedPayload(generated, capturedBotSeats.length);
            if (!validated) return;

            for (let i = 0; i < capturedBotSeats.length; i += 1) {
              const s = capturedBotSeats[i];
              room.seats[s].text = validated.pairs[i].text;
              room.seats[s].detail = validated.pairs[i].detail;
            }
            room.botSource = validated.source;
            rememberBotReplies(room, validated.pairs);
          })
          .catch(() => {
            // Errors keep preset fallback intact without blocking gameplay.
          });
      } catch {
        // Synchronous throw keeps preset fallback intact.
      }
    }
  }

  function create(options = {}) {
    const currentNow = now();
    sweepAndAdvance(currentNow);

    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw createGameError(400, 'INVALID', '创建房间参数必须为对象');
    }

    const pace = options.pace === undefined ? 'stage' : options.pace;
    const format = options.format === undefined ? 'text' : options.format;
    const variant = options.variant === undefined ? 'classic' : options.variant;
    const botStyle = options.botStyle === undefined ? 'standard' : options.botStyle;

    if (typeof pace !== 'string' || !VALID_PACES.has(pace)) {
      throw createGameError(400, 'INVALID', 'pace 必须为 fast、stage 或 normal');
    }
    if (typeof format !== 'string' || !VALID_FORMATS.has(format)) {
      throw createGameError(400, 'INVALID', 'format 必须为 text 或 draw');
    }
    if (typeof variant !== 'string' || !VALID_VARIANTS.has(variant)) {
      throw createGameError(400, 'INVALID', 'variant 不合法');
    }
    if (typeof botStyle !== 'string' || !VALID_BOT_STYLES.has(botStyle)) {
      throw createGameError(400, 'INVALID', 'botStyle 必须为 standard、clumsy 或 mixed');
    }

    // Resolve humanCount, botCount, minPlayers, maxPlayers, twist cleanly
    const hasExplicitCounts = options.humanCount !== undefined || options.botCount !== undefined;
    let minPlayers;
    let maxPlayers;
    let botCount;
    let twist;

    if (variant === 'duo' || variant === 'couple' || variant === 'mimic') {
      const hCount = options.humanCount === undefined ? 2 : Number(options.humanCount);
      const defaultBots = variant === 'mimic' ? 3 : 4;
      const bCount = options.botCount === undefined ? defaultBots : Number(options.botCount);
      if (hCount !== 2) {
        throw createGameError(400, 'INVALID', variant === 'mimic' ? '灵魂模仿秀固定为 2 位真人' : '双人寻真模式固定为 2 位真人');
      }
      if (!Number.isInteger(bCount) || bCount < 1 || bCount > MAX_BOTS) {
        throw createGameError(400, 'INVALID', `双人模式 AI 冒充者数量需为 1–${MAX_BOTS}`);
      }
      minPlayers = 2;
      maxPlayers = 2;
      botCount = bCount;
      twist = false;
    } else if (variant === 'duel') {
      const hCount = options.humanCount === undefined ? 2 : Number(options.humanCount);
      const bCount = options.botCount === undefined ? 1 : Number(options.botCount);
      if (!Number.isInteger(hCount) || hCount < 2 || hCount > MAX_HUMANS) {
        throw createGameError(400, 'INVALID', `嘴强王者模式真人数需为 2–${MAX_HUMANS}`);
      }
      if (!Number.isInteger(bCount) || bCount < 1 || bCount > MAX_BOTS || hCount + bCount > MAX_TOTAL_SEATS) {
        throw createGameError(400, 'INVALID', '嘴强王者模式需至少 1 名隐藏 AI 踢馆选手且总席位 ≤ 8');
      }
      minPlayers = hCount;
      maxPlayers = hCount;
      botCount = bCount;
      twist = Boolean(options.twist);
    } else if (hasExplicitCounts) {
      const hCount = options.humanCount === undefined ? 4 : Number(options.humanCount);
      const bCount = options.botCount === undefined ? 2 : Number(options.botCount);
      if (!Number.isInteger(hCount) || hCount < MIN_HUMANS || hCount > MAX_HUMANS) {
        throw createGameError(400, 'INVALID', `真人数 humanCount 必须为 ${MIN_HUMANS}–${MAX_HUMANS} 的整数`);
      }
      if (!Number.isInteger(bCount) || bCount < MIN_BOTS || bCount > MAX_BOTS) {
        throw createGameError(400, 'INVALID', `AI 数 botCount 必须为 ${MIN_BOTS}–${MAX_BOTS} 的整数`);
      }
      const total = hCount + bCount;
      if (total < MIN_TOTAL_SEATS || total > MAX_TOTAL_SEATS) {
        throw createGameError(400, 'INVALID', `总席位数（真人+AI）需在 ${MIN_TOTAL_SEATS}–${MAX_TOTAL_SEATS} 之间`);
      }
      minPlayers = hCount;
      maxPlayers = hCount;
      botCount = bCount;
      twist = options.twist !== undefined ? Boolean(options.twist) : (bCount === 0 || hCount === 1);
      if (bCount === 0) twist = true; // 0-AI room always uses flexible 0..N exact-set voting
    } else if (variant === 'all_human') {
      minPlayers = 4;
      maxPlayers = 6;
      botCount = 0;
      twist = true;
    } else if (variant === 'solo_human') {
      minPlayers = 1;
      maxPlayers = 1;
      botCount = 5;
      twist = options.twist !== undefined ? Boolean(options.twist) : true;
    } else {
      minPlayers = 4;
      maxPlayers = 4;
      botCount = 2;
      twist = Boolean(options.twist);
    }

    // Undercover count: supports explicit `undercoverCount` (0..2) or boolean `undercover`
    const isDuoMode = variant === 'duo' || variant === 'couple' || variant === 'mimic';
    let undercoverCount = 0;
    if (!isDuoMode) {
      if (options.undercoverCount !== undefined) {
        const u = Number(options.undercoverCount);
        if (!Number.isInteger(u) || u < 0 || u > 2) {
          throw createGameError(400, 'INVALID', '卧底人数 undercoverCount 必须为 0、1 或 2');
        }
        undercoverCount = Math.min(u, Math.max(0, minPlayers - 1));
      } else if (options.undercover) {
        undercoverCount = minPlayers >= 2 ? 1 : 0;
      }
    }

    const durationsMs = resolveDurations(pace, format, options.timers);
    const customPrompt = parseCustomPrompt(options.customPrompt, format);
    if (customPrompt && isDuoMode) {
      customPrompt.category = 'couple';
    }
    const aiConfig = parseAiConfig(options.aiConfig);
    const effectiveRoomMode = typeof opponents.getAiStatus === 'function'
      ? (opponents.getAiStatus(aiConfig).configured ? 'live' : roomMode)
      : roomMode;

    const defaultDeck = variant === 'mimic'
      ? 'mimic_shuffle'
      : variant === 'duel'
        ? 'duel_shuffle'
        : isDuoMode
          ? (format === 'draw' ? 'cd01' : 'duo_shuffle')
          : variant === 'telepathy'
            ? 'telepathy_shuffle'
            : (format === 'draw' ? 'd01' : 'shuffle');
    const deck = options.deck === undefined ? defaultDeck : options.deck;

    if (typeof deck !== 'string') {
      throw createGameError(400, 'INVALID', 'deck 必须为 shuffle 或有效题库编号');
    }
    const SPECIAL_DECKS = new Set(['shuffle', 'duo_shuffle', 'couple_shuffle', 'mimic_shuffle', 'duel_shuffle', 'telepathy_shuffle', 'party_shuffle', 'ai_auto', 'custom']);
    let fixedDeckId = null;
    if (!SPECIAL_DECKS.has(deck)) {
      const matched = bankById.get(deck);
      if (!matched) {
        throw createGameError(400, 'INVALID', 'deck 必须为 shuffle 或有效题库编号');
      }
      fixedDeckId = matched.format === format ? deck : (format === 'draw' ? 'd01' : null);
    }

    const challengePref = options.challenge === undefined ? 'none' : String(options.challenge);
    if (!VALID_CHALLENGES.has(challengePref)) {
      throw createGameError(400, 'INVALID', 'challenge 参数不合法');
    }
    const fixedMaskId = typeof options.maskId === 'string' && ROLEPLAY_MASKS.some((m) => m.id === options.maskId)
      ? options.maskId
      : null;

    const autoAiQuestion = Boolean(options.autoAiQuestion || deck === 'ai_auto');
    const defaultTheme = variant === 'mimic'
      ? 'mimic'
      : variant === 'duel'
        ? 'duel'
        : isDuoMode
          ? 'duo'
          : variant === 'telepathy'
            ? 'telepathy'
            : variant === 'roleplay'
              ? 'roleplay'
              : 'party';
    const rawTheme = options.aiTheme === undefined ? defaultTheme : options.aiTheme;
    const aiTheme = typeof rawTheme === 'string' && VALID_AI_THEMES.has(rawTheme)
      ? rawTheme
      : defaultTheme;

    const code = generateUniqueRoomCode();
    const hostToken = generateSecureToken();

    const room = {
      code,
      hostToken,
      pace,
      format,
      variant,
      minPlayers,
      maxPlayers,
      botCount,
      twist,
      botStyle,
      undercoverCount,
      durationsMs,
      customPrompt,
      aiConfig,
      autoAiQuestion,
      aiTheme,
      challengePref,
      activeChallenge: null,
      lastChallengeId: null,
      fixedMaskId,
      activeMask: null,
      lastMaskId: null,
      reactions: [],
      reactionSeq: 0,
      lastReactByActor: new Map(),
      deckPreference: SPECIAL_DECKS.has(deck) ? deck : defaultDeck,
      mode: effectiveRoomMode,
      fixedDeckId,
      hasStartedOnce: false,
      usedQuestionIds: new Set(),
      usedReplyKeys: new Set(),
      recentQuestions: [],
      recentReplies: [],
      lastQuestionId: null,
      game: 1,
      rev: 1,
      phase: 'LOBBY',
      deadlineMs: null,
      lastActiveMs: currentNow,
      players: new Map(),
      currentQuestion: null,
      activeSeats: null,
      seats: null,
      botSeats: null,
      undercoverSeats: [],
      undercoverTargetVotes: 2,
      botSource: null,
      botAbortController: null,
      revealStage: null,
      revealDeadlineMs: null,
      result: null,
      receipts: new Map(),
    };

    rooms.set(code, room);
    return { code, token: hostToken };
  }

  function join(code) {
    const currentNow = now();
    sweepAndAdvance(currentNow);

    if (typeof code !== 'string') {
      throw createGameError(404, 'ROOM_NOT_FOUND', '房间不存在');
    }
    const room = rooms.get(code);
    if (!room) {
      throw createGameError(404, 'ROOM_NOT_FOUND', '房间不存在');
    }
    if (room.phase !== 'LOBBY') {
      throw createGameError(409, 'STALE', '房间已开局，当前不可加入');
    }
    if (room.players.size >= room.maxPlayers) {
      throw createGameError(409, 'FULL', `房间人数已满（${room.maxPlayers}/${room.maxPlayers}）`);
    }

    let playerToken = generateSecureToken();
    while (playerToken === room.hostToken || room.players.has(playerToken)) {
      playerToken = generateSecureToken();
    }
    room.players.set(playerToken, {
      token: playerToken,
      seat: null,
      text: null,
      drawing: null,
      detail: null,
      guess: null,
      targets: null,
      hits: null,
      exactMatch: null,
      usedAssist: false,
      career: { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 },
      preRevealCareer: null,
    });

    room.lastActiveMs = currentNow;
    room.rev += 1;

    return { code: room.code, token: playerToken };
  }

  function resolveRoomAndActor(code, token) {
    if (typeof code !== 'string') {
      throw createGameError(404, 'ROOM_NOT_FOUND', '房间不存在');
    }
    const room = rooms.get(code);
    if (!room) {
      throw createGameError(404, 'ROOM_NOT_FOUND', '房间不存在');
    }
    if (typeof token !== 'string' || token.length === 0) {
      throw createGameError(401, 'UNAUTHORIZED', '凭证无效');
    }

    if (token === room.hostToken) {
      return { room, isHost: true, actorKey: 'host', player: null };
    }
    const player = room.players.get(token);
    if (player) {
      return { room, isHost: false, actorKey: `p:${token}`, player };
    }

    throw createGameError(401, 'UNAUTHORIZED', '凭证无效或已过期');
  }

  function view(code, token, originOverride) {
    const currentNow = now();
    sweepAndAdvance(currentNow);

    const { room, isHost, player } = resolveRoomAndActor(code, token);
    room.lastActiveMs = currentNow;

    return buildView(room, isHost ? null : player, currentNow, originOverride || normalizedOrigin);
  }

  function act(code, token, action, extraOptions = {}) {
    const currentNow = now();
    sweepAndAdvance(currentNow);

    const { room, isHost, actorKey, player } = resolveRoomAndActor(code, token);

    validateActionEnvelope(action);

    const fingerprint = buildActionFingerprint(action);
    const receiptKey = `${actorKey}:${action.game}:${action.id}`;

    if (action.game !== room.game) {
      const cached = room.receipts.get(receiptKey);
      if (isHost && cached && cached.isCrossGameTransition) {
        if (cached.fingerprint === fingerprint) {
          room.lastActiveMs = currentNow;
          return { ok: true, rev: cached.rev };
        }
        throw createGameError(409, 'ID_REUSED', '操作 id 已被其他载荷占用');
      }
      throw createGameError(409, 'STALE', '操作已过期，请刷新局面');
    }

    const sameGameCached = room.receipts.get(receiptKey);
    if (sameGameCached) {
      if (sameGameCached.fingerprint === fingerprint) {
        room.lastActiveMs = currentNow;
        return { ok: true, rev: sameGameCached.rev };
      }
      throw createGameError(409, 'ID_REUSED', '操作 id 已被其他载荷占用');
    }

    if (isHost) {
      if (!HOST_ACTIONS.has(action.type)) {
        throw createGameError(403, 'FORBIDDEN', '主持人不能执行玩家操作');
      }
    } else if (!PLAYER_ACTIONS.has(action.type)) {
      throw createGameError(403, 'FORBIDDEN', '仅主持人可执行该操作');
    }

    const allowedInPhase = PHASE_ALLOWED_ACTIONS[room.phase];
    if (action.phase !== room.phase || !allowedInPhase || !allowedInPhase.has(action.type)) {
      throw createGameError(409, 'STALE', '当前阶段不允许此操作');
    }

    if (!isHost) {
      const writeSubmitted = room.format === 'draw' ? player.drawing !== null : player.text !== null;
      if (
        (action.type === 'write' && writeSubmitted) ||
        (action.type === 'guess' && player.guess !== null) ||
        (action.type === 'follow' && player.detail !== null) ||
        (action.type === 'vote' && player.targets !== null)
      ) {
        throw createGameError(409, 'ALREADY_SUBMITTED', '本阶段已提交，不可重复提交');
      }
    }

    const activeSeatSet = new Set(room.activeSeats || ALL_SEATS.slice(0, 6));

    if (action.type === 'start') {
      if (room.players.size < room.minPlayers || room.players.size > room.maxPlayers) {
        throw createGameError(
          409,
          'NOT_READY',
          room.minPlayers === room.maxPlayers
            ? `需满 ${room.minPlayers} 位真人入座后才能开局`
            : `需至少 ${room.minPlayers} 位真人入座后才能开局`,
        );
      }
      startRound(room, currentNow, extraOptions?.injectedQuestion || null);
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'reset') {
      abortPendingBots(room);
      room.players.clear();
      room.currentQuestion = null;
      room.activeSeats = null;
      room.seats = null;
      room.botSeats = null;
      room.undercoverSeats = [];
      room.botSource = null;
      room.result = null;
      room.revealStage = null;
      room.revealDeadlineMs = null;
      room.deadlineMs = null;
      room.game += 1;
      room.rev += 1;
      room.lastActiveMs = currentNow;

      room.receipts.clear();
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: true,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'rematch') {
      abortPendingBots(room);
      for (const p of room.players.values()) {
        p.seat = null;
        p.text = null;
        p.drawing = null;
        p.detail = null;
        p.guess = null;
        p.targets = null;
        p.hits = null;
        p.exactMatch = null;
      }
      room.phase = 'LOBBY';
      room.deadlineMs = null;
      room.currentQuestion = null;
      room.activeSeats = null;
      room.seats = null;
      room.botSeats = null;
      room.undercoverSeats = [];
      room.botSource = null;
      room.result = null;
      room.revealStage = null;
      room.revealDeadlineMs = null;
      room.game += 1;
      room.rev += 1;
      room.lastActiveMs = currentNow;

      room.receipts.clear();
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: true,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'reveal_next') {
      const curStage = room.revealStage ?? 3;
      if (curStage < 3) {
        const nextStage = curStage + 1;
        room.revealStage = nextStage;
        room.revealDeadlineMs = nextStage === 2 ? currentNow + REVEAL_STAGE_DURATIONS_MS[2] : null;
        room.rev += 1;
      }
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev, revealStage: room.revealStage };
    }

    if (action.type === 'reveal_skip') {
      if (room.revealStage !== 3) {
        room.revealStage = 3;
        room.revealDeadlineMs = null;
        room.rev += 1;
      }
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev, revealStage: room.revealStage };
    }

    if (action.type === 'reveal_replay') {
      room.revealStage = 1;
      room.revealDeadlineMs = currentNow + REVEAL_STAGE_DURATIONS_MS[1];
      room.rev += 1;
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev, revealStage: room.revealStage };
    }

    if (action.type === 'write') {
      if (room.format === 'draw') {
        const cleanDrawing = validateDrawing(action.drawing);
        player.drawing = cleanDrawing;
        player.text = DRAW_SUBMITTED_PLACEHOLDER;
        room.seats[player.seat].drawing = cleanDrawing;
        room.seats[player.seat].text = DRAW_SUBMITTED_PLACEHOLDER;
      } else {
        const cleaned = validateWriteText(action.text);
        player.text = cleaned;
        room.seats[player.seat].text = cleaned;
      }
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'guess') {
      const guess = validateGuess(action, player.seat, activeSeatSet);
      player.guess = guess;
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'follow') {
      const cleaned = validateFollowText(action.text);
      player.detail = cleaned;
      room.seats[player.seat].detail = cleaned;
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev };
    }

    if (action.type === 'vote') {
      const isDuo = room.variant === 'duo' || room.variant === 'couple' || room.variant === 'mimic';
      const isTwist = !isDuo && (Boolean(room.twist) || room.botCount === 0);
      const minVote = isDuo ? 1 : (isTwist ? 0 : room.botCount);
      const maxVote = isDuo ? 1 : (isTwist ? Math.max(0, activeSeatSet.size - 1) : room.botCount);
      const sortedTargets = validateVote(action, player.seat, { minVote, maxVote, activeSeatSet });
      player.targets = sortedTargets;
      room.lastActiveMs = currentNow;
      room.receipts.set(receiptKey, {
        rev: room.rev,
        fingerprint,
        isCrossGameTransition: false,
      });
      return { ok: true, rev: room.rev };
    }

    throw createGameError(400, 'INVALID', '不支持的操作类型');
  }

  function react(code, token, reactionId) {
    const currentNow = now();
    sweepAndAdvance(currentNow);
    const { room, actorKey } = resolveRoomAndActor(code, token);
    if (room.phase === 'LOBBY' || room.phase === 'WRITE') {
      throw createGameError(409, 'STALE', '当前阶段暂不可发送弹幕');
    }
    const preset = REACTION_MAP[String(reactionId || '')];
    if (!preset) {
      throw createGameError(400, 'INVALID', '不支持的弹幕表情类型');
    }
    const lastAt = room.lastReactByActor.get(actorKey) || 0;
    if (currentNow - lastAt < 1000) {
      return { ok: true, throttled: true };
    }
    room.lastReactByActor.set(actorKey, currentNow);
    room.reactionSeq += 1;
    room.reactions.push({
      seq: room.reactionSeq,
      id: preset.id,
      emoji: preset.emoji,
      text: preset.text,
      atMs: currentNow,
    });
    // Prune reactions older than 7s and cap length at 16
    room.reactions = room.reactions.filter((r) => currentNow - r.atMs <= 7000).slice(-16);
    room.lastActiveMs = currentNow;
    return { ok: true, seq: room.reactionSeq };
  }

  async function assistWrite(code, token) {
    const currentNow = now();
    sweepAndAdvance(currentNow);
    const { room, player } = resolveRoomAndActor(code, token);
    if (!player) {
      throw createGameError(403, 'FORBIDDEN', '仅房间内真人玩家可使用灵感助手');
    }
    if (room.phase !== 'WRITE' || room.format !== 'text') {
      throw createGameError(409, 'STALE', '仅文字作答阶段可使用 AI 灵感助手');
    }
    if (player.text !== null) {
      throw createGameError(409, 'ALREADY_SUBMITTED', '你已锁定回答，无需再获取灵感');
    }
    if (player.usedAssist) {
      throw createGameError(429, 'RATE_LIMIT', '每局仅可使用 1 次 AI 灵感助手');
    }
    if (typeof opponents.assistWrite !== 'function') {
      throw createGameError(503, 'UNAVAILABLE', '灵感助手暂不可用');
    }
    const isUndercover = Array.isArray(room.undercoverSeats) && room.undercoverSeats.includes(player.seat);
    const mode = isUndercover ? 'undercover' : 'human';
    player.usedAssist = true;
    room.lastActiveMs = currentNow;
    // Privacy boundary: prompt-only inspiration — never send player draft text to external LLM.
    const res = await opponents.assistWrite({
      question: room.currentQuestion?.question || '',
      mode,
      roleplayMask: room.activeMask,
      challenge: room.activeChallenge,
      aiConfig: room.aiConfig,
    });
    return {
      ok: true,
      mode,
      source: res.source,
      suggestions: res.suggestions,
    };
  }

  function tick() {
    const currentNow = now();
    sweepAndAdvance(currentNow);
  }

  return {
    create,
    join,
    view,
    act,
    react,
    assistWrite,
    tick,
    room: (code) => rooms.get(code),
  };
}
