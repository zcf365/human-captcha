import {
  DRAW_TIMEOUT_PLACEHOLDER,
  SEATS,
  TIMEOUT_PLACEHOLDER,
} from './constants.mjs';
import { checkChallengeCompliance } from '../opponents/arcade.mjs';
import { buildPlayerJoinUrl } from '../config.mjs';

function cloneDrawing(drawing) {
  if (!drawing || !Array.isArray(drawing.strokes)) return null;
  return {
    strokes: drawing.strokes.map((st) => st.map(([x, y]) => [x, y])),
  };
}

function buildCards(room) {
  const { phase, seats, format } = room;
  if (phase === 'LOBBY' || phase === 'WRITE' || !seats) {
    return [];
  }

  const activeSeats = Array.isArray(room.activeSeats) && room.activeSeats.length > 0
    ? room.activeSeats
    : SEATS;

  const activeChallengeId = room.activeChallenge?.id || 'none';
  const checkBroken = (rawText) => {
    if (format === 'draw' || activeChallengeId === 'none' || !rawText) return false;
    return !checkChallengeCompliance(activeChallengeId, rawText).ok;
  };

  if (phase === 'GUESS' || phase === 'FOLLOW') {
    return activeSeats.map((seat) => {
      const card = {
        seat,
        text: seats[seat].text ?? (format === 'draw' ? DRAW_TIMEOUT_PLACEHOLDER : TIMEOUT_PLACEHOLDER),
      };
      if (format === 'draw') {
        card.drawing = cloneDrawing(seats[seat].drawing);
      } else if (checkBroken(seats[seat].text)) {
        card.challengeBroken = true;
      }
      return card;
    });
  }

  // VOTE or REVEAL
  return activeSeats.map((seat) => {
    const card = {
      seat,
      text: seats[seat].text ?? (format === 'draw' ? DRAW_TIMEOUT_PLACEHOLDER : TIMEOUT_PLACEHOLDER),
      detail: seats[seat].detail ?? TIMEOUT_PLACEHOLDER,
    };
    if (format === 'draw') {
      card.drawing = cloneDrawing(seats[seat].drawing);
    } else if (checkBroken(seats[seat].text)) {
      card.challengeBroken = true;
    }
    return card;
  });
}

function isPlayerRevealUnlocked(room, isHost) {
  if (isHost) return true;
  return room.phase === 'REVEAL' && (room.revealStage ?? 3) >= 3;
}

function clonePlayerPendingResult(result, room = null) {
  if (!result) return null;
  const revealStage = room?.revealStage ?? 1;
  return {
    revealStage,
    revealNextAtMs: room?.revealDeadlineMs ?? null,
    locked: true,
    stageStatus: revealStage === 1 ? 'votes_locked' : 'flipping_cards',
    scoringMode: result.scoringMode ?? 'classic',
  };
}

function cloneResult(result, room = null) {
  if (!result) return null;
  const undercovers = Array.isArray(result.undercovers)
    ? result.undercovers.map((u) => ({
        seat: u.seat,
        votes: u.votes,
        targetVotes: u.targetVotes,
        success: u.success,
      }))
    : [];
  const couple = result.couple
    ? {
        outcome: result.couple.outcome,
        mutualMatch: Boolean(result.couple.mutualMatch),
        pairs: Array.isArray(result.couple.pairs)
          ? result.couple.pairs.map((p) => ({
              seat: p.seat,
              picked: p.picked,
              pickedRole: p.pickedRole,
              foundPartner: Boolean(p.foundPartner),
            }))
          : [],
        sparkCard: result.couple.sparkCard || '',
      }
    : null;

  return {
    seats: result.seats.map((s) => ({
      seat: s.seat,
      role: s.role,
      votes: s.votes,
      reasons: {
        neat: s.reasons.neat,
        fake: s.reasons.fake,
        joke: s.reasons.joke,
        gut: s.reasons.gut,
      },
    })),
    validVotes: result.validVotes,
    hits: result.hits,
    rate: result.rate,
    paired: result.paired,
    changed: result.changed,
    framed: [...result.framed],
    hidden: [...result.hidden],
    allCaught: result.allCaught,
    source: result.source,
    scoringMode: result.scoringMode ?? 'classic',
    twistType: result.twistType ?? null,
    humanCount: result.humanCount ?? 4,
    botCount: result.botCount ?? 2,
    exactMatches: result.exactMatches ?? 0,
    undercover: undercovers[0] || null,
    undercovers,
    couple,
    telepathy: result.telepathy ? structuredClone(result.telepathy) : null,
    roleplayMask: result.roleplayMask ? { ...result.roleplayMask } : null,
    aiCommentary: result.aiCommentary ? structuredClone(result.aiCommentary) : null,
    aiCommentaryPending: Boolean(result.aiCommentaryPending),
    revealStage: room?.revealStage ?? 3,
    revealNextAtMs: room?.revealDeadlineMs ?? null,
  };
}

function buildRules(room, { isHost = true } = {}) {
  const isDuo = room.variant === 'duo' || room.variant === 'couple' || room.variant === 'mimic';
  const isMimic = room.variant === 'mimic';
  const isDuel = room.variant === 'duel';
  const isRoleplay = room.variant === 'roleplay';
  const isTelepathy = room.variant === 'telepathy';
  const isTwist = !isDuo && (Boolean(room.twist) || room.botCount === 0);
  const fullSeatCount = Array.isArray(room.activeSeats) && room.activeSeats.length > 0
    ? room.activeSeats.length
    : (room.minPlayers + room.botCount);
  const revealUnlocked = isPlayerRevealUnlocked(room, isHost);
  const hidePlayerRosterCounts = isTwist && !revealUnlocked;
  const hideLobbySeatTotal = hidePlayerRosterCounts && room.phase === 'LOBBY';
  const seatCount = hideLobbySeatTotal ? null : fullSeatCount;
  const maxVote = isDuo
    ? 1
    : isTwist
      ? (hideLobbySeatTotal ? null : Math.max(0, fullSeatCount - 1))
      : room.botCount;
  const minVote = isDuo ? 1 : (isTwist ? 0 : room.botCount);

  // NEVER expose actual botCount/twistType/variant in twist mode before REVEAL,
  // NEVER expose human/seat ratio to players in twist mode before REVEAL,
  // and NEVER expose aiConfig/apiKey!
  return {
    format: room.format,
    isDuo,
    isCouple: isDuo,
    isMimic,
    isDuel,
    isRoleplay,
    isTelepathy,
    roleplayMask: room.activeMask
      ? { id: room.activeMask.id, name: room.activeMask.name, badge: room.activeMask.badge, rule: room.activeMask.rule }
      : null,
    challenge: room.activeChallenge && room.activeChallenge.id !== 'none'
      ? { id: room.activeChallenge.id, label: room.activeChallenge.label, short: room.activeChallenge.short, desc: room.activeChallenge.desc }
      : null,
    voteTarget: isDuo ? 'partner' : 'ai',
    twist: isTwist,
    expectedBots: isTwist ? null : room.botCount,
    minVote,
    maxVote,
    botStyle: room.botStyle,
    undercoverCount: isDuo ? 0 : room.undercoverCount,
    undercoverEnabled: !isDuo && room.undercoverCount > 0,
    minPlayers: hidePlayerRosterCounts ? null : room.minPlayers,
    maxPlayers: hidePlayerRosterCounts ? null : room.maxPlayers,
    seatCount,
    autoAiQuestion: Boolean(room.autoAiQuestion),
    aiTheme: room.aiTheme || (isMimic ? 'mimic' : isDuel ? 'duel' : isDuo ? 'duo' : isTelepathy ? 'telepathy' : isRoleplay ? 'roleplay' : 'party'),
    questionSource: room.currentQuestion?.aiGenerated ? 'ai' : 'bank',
    durationsMs: { ...room.durationsMs },
    writeDurationMs: room.durationsMs.WRITE,
  };
}

function buildMe(room, player) {
  const inPendingReveal = room.phase === 'REVEAL' && (room.revealStage ?? 3) < 3;
  const revealUnlocked = room.phase === 'REVEAL' && !inPendingReveal;
  const sourceCareer = inPendingReveal && player.preRevealCareer
    ? player.preRevealCareer
    : player.career;
  const career = sourceCareer
    ? {
        games: sourceCareer.games,
        totalHits: sourceCareer.totalHits,
        perfectGames: sourceCareer.perfectGames,
        framedCount: sourceCareer.framedCount,
      }
    : { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 };

  if (room.phase === 'LOBBY') {
    return {
      seat: null,
      submitted: false,
      text: null,
      drawing: null,
      detail: null,
      guess: null,
      targets: null,
      hits: null,
      exactMatch: null,
      mission: null,
      usedAssist: false,
      career,
    };
  }

  let submitted = false;
  if (room.phase === 'WRITE') submitted = room.format === 'draw' ? player.drawing !== null : player.text !== null;
  else if (room.phase === 'GUESS') submitted = player.guess !== null;
  else if (room.phase === 'FOLLOW') submitted = player.detail !== null;
  else if (room.phase === 'VOTE') submitted = player.targets !== null;

  const isUndercover = Array.isArray(room.undercoverSeats) && room.undercoverSeats.includes(player.seat);
  const targetVotes = room.undercoverTargetVotes ?? 2;

  return {
    seat: player.seat,
    submitted,
    text: player.text,
    drawing: room.format === 'draw' ? cloneDrawing(player.drawing) : null,
    detail: player.detail,
    guess: player.guess ? { target: player.guess.target, reason: player.guess.reason } : null,
    targets: player.targets ? [...player.targets] : null,
    hits: revealUnlocked ? player.hits : null,
    exactMatch: revealUnlocked ? player.exactMatch : null,
    usedAssist: Boolean(player.usedAssist),
    career,
    mission: isUndercover
      ? {
          type: 'act_like_ai',
          title: '机密卧底任务：伪装成 AI',
          desc: `让至少 ${targetVotes} 位其他真人把终票投给你，即算卧底成功！切勿向任何人暴露此任务。`,
          targetVotes,
        }
      : null,
  };
}

/**
 * Strictly construct a whitelisted view object from scratch.
 * Never spreads internal room or player structures.
 */
export function buildView(room, playerOrNull, nowMs, origin) {
  const { phase, currentQuestion } = room;
  const question = phase === 'LOBBY' || !currentQuestion ? null : currentQuestion.question;
  const followUp =
    phase === 'LOBBY' || phase === 'WRITE' || phase === 'GUESS' || !currentQuestion
      ? null
      : currentQuestion.followUp;

  const recentReactions = Array.isArray(room.reactions)
    ? room.reactions
        .filter((r) => nowMs - r.atMs <= 6500)
        .map((r) => ({ seq: r.seq, id: r.id, emoji: r.emoji, text: r.text }))
    : [];

  const isHost = playerOrNull === null;
  const revealUnlocked = isPlayerRevealUnlocked(room, isHost);
  const rules = buildRules(room, { isHost });
  const hidePlayerJoined = rules.twist && !revealUnlocked;

  const publicView = {
    code: room.code,
    joinUrl: buildPlayerJoinUrl(origin, room.code),
    game: room.game,
    rev: room.rev,
    pace: room.pace,
    phase,
    nowMs,
    deadlineMs: room.deadlineMs,
    joined: hidePlayerJoined ? null : room.players.size,
    lobbyReady: room.players.size >= room.minPlayers,
    mode: room.mode,
    rules,
    question,
    followUp,
    cards: buildCards(room),
    reactions: recentReactions,
    result: phase === 'REVEAL'
      ? (revealUnlocked ? cloneResult(room.result, room) : clonePlayerPendingResult(room.result, room))
      : null,
  };

  if (playerOrNull === null) {
    return publicView;
  }

  return {
    ...publicView,
    me: buildMe(room, playerOrNull),
  };
}
