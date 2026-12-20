import { SEATS } from './constants.mjs';
import { COUPLE_SPARK_CARDS } from '../opponents/extras.mjs';
import { computeTelepathyMatches } from '../opponents/arcade.mjs';

function recordPlayerCareer(room, framedSeats = []) {
  const framedSet = new Set(framedSeats);
  for (const player of room.players.values()) {
    if (!player.career) {
      player.career = { games: 0, totalHits: 0, perfectGames: 0, framedCount: 0 };
    }
    // Snapshot career before recording this round so Stage 1 & Stage 2 player views
    // cannot infer hits / exactMatch / framed status from career deltas.
    player.preRevealCareer = {
      games: player.career.games,
      totalHits: player.career.totalHits,
      perfectGames: player.career.perfectGames,
      framedCount: player.career.framedCount,
    };
    player.career.games += 1;
    if (typeof player.hits === 'number' && player.hits > 0) {
      player.career.totalHits += player.hits;
    }
    if (player.exactMatch === true) {
      player.career.perfectGames += 1;
    }
    if (player.seat && framedSet.has(player.seat)) {
      player.career.framedCount += 1;
    }
  }
}

/**
 * Compute and freeze REVEAL result and per-player hits/exactMatch.
 * Supports:
 * - Any custom (humanCount 1..6, botCount 0..6, total 3..8 seats)
 * - Couple / Two-Human Partner-Finding mode (`variant === 'couple'`, `scoringMode === 'couple'`)
 * - Exact-count AI hunting (`!twist & botCount > 0`): hits / (botCount * validVotes)
 * - Twist AI hunting (`twist === true` or `botCount === 0`): exact bot-set match scoring
 * - Multiple undercover secret missions (0..2 seats) with adaptive targetVotes
 */
export function computeResult(room) {
  const activeSeats = Array.isArray(room.activeSeats) && room.activeSeats.length > 0
    ? room.activeSeats
    : SEATS;

  const seatStats = new Map();
  for (const seat of activeSeats) {
    const entry = room.seats[seat];
    seatStats.set(seat, {
      seat,
      role: entry.role,
      votes: 0,
      reasons: {
        neat: 0,
        fake: 0,
        joke: 0,
        gut: 0,
      },
    });
  }

  const botSeatSet = new Set(
    activeSeats.filter((seat) => room.seats[seat]?.role === 'bot'),
  );
  const humanSeatCount = activeSeats.length - botSeatSet.size;
  const botCount = botSeatSet.size;
  const isDuo = room.variant === 'duo' || room.variant === 'couple' || room.variant === 'mimic';
  const isTwist = !isDuo && (Boolean(room.twist) || botCount === 0);

  let validVotes = 0;
  let totalHits = 0;
  let exactMatches = 0;
  let paired = 0;
  let changed = 0;
  const couplePairs = [];

  for (const player of room.players.values()) {
    if (player.guess !== null) {
      const targetStat = seatStats.get(player.guess.target);
      if (targetStat) {
        targetStat.reasons[player.guess.reason] += 1;
      }
    }

    if (player.targets !== null) {
      validVotes += 1;
      let playerHits = 0;
      for (const targetSeat of player.targets) {
        const targetStat = seatStats.get(targetSeat);
        if (targetStat) {
          targetStat.votes += 1;
          if (isDuo) {
            if (targetStat.role === 'human' && targetSeat !== player.seat) {
              playerHits += 1;
            }
          } else if (targetStat.role === 'bot') {
            playerHits += 1;
          }
        }
      }
      player.hits = playerHits;
      totalHits += playerHits;

      let isExact;
      if (isDuo) {
        const picked = player.targets[0] || null;
        const pickedRole = picked ? (seatStats.get(picked)?.role || null) : null;
        isExact = picked !== null && pickedRole === 'human' && picked !== player.seat;
        couplePairs.push({
          seat: player.seat,
          picked,
          pickedRole,
          foundPartner: isExact,
        });
      } else {
        isExact =
          player.targets.length === botCount &&
          player.targets.every((s) => botSeatSet.has(s));
      }
      player.exactMatch = isExact;
      if (isExact) {
        exactMatches += 1;
      }

      if (player.guess !== null) {
        paired += 1;
        if (!player.targets.includes(player.guess.target)) {
          changed += 1;
        }
      }
    } else {
      player.hits = null;
      player.exactMatch = null;
      if (isDuo && player.seat) {
        couplePairs.push({
          seat: player.seat,
          picked: null,
          pickedRole: null,
          foundPartner: false,
        });
      }
    }
  }

  const seats = activeSeats.map((seat) => seatStats.get(seat));

  if (isDuo) {
    couplePairs.sort((a, b) => a.seat.localeCompare(b.seat));
    const rate = validVotes === 0 ? null : Math.round((100 * exactMatches) / validVotes);
    let outcome = 'incomplete';
    if (validVotes >= 2) {
      if (exactMatches >= 2) outcome = 'mutual';
      else if (exactMatches === 1) outcome = 'one_sided';
      else outcome = 'both_fooled';
    }
    const cardBucket = COUPLE_SPARK_CARDS[outcome === 'incomplete' ? 'one_sided' : outcome] || COUPLE_SPARK_CARDS.mutual;
    const sparkCard = cardBucket[(Number(room.game || 1) - 1 + activeSeats.length) % cardBucket.length];

    // In Couple Mode, `hidden` highlights the AI impostor(s) who tricked a human into picking them!
    const botSeats = seats.filter((s) => s.role === 'bot');
    let impostors = [];
    if (validVotes > 0 && botSeats.length > 0) {
      let maxBotVotes = 0;
      for (const s of botSeats) {
        if (s.votes > maxBotVotes) maxBotVotes = s.votes;
      }
      if (maxBotVotes >= 1) {
        impostors = botSeats.filter((s) => s.votes === maxBotVotes).map((s) => s.seat);
      }
    }

    recordPlayerCareer(room, []);

    return {
      seats,
      validVotes,
      hits: totalHits,
      rate,
      paired,
      changed,
      framed: [],
      hidden: impostors,
      allCaught: outcome === 'mutual',
      source: botCount === 0 ? 'preset' : (room.botSource ?? 'preset'),
      scoringMode: 'couple',
      twistType: null,
      humanCount: humanSeatCount,
      botCount,
      exactMatches,
      undercover: null,
      undercovers: [],
      couple: {
        outcome,
        mutualMatch: outcome === 'mutual',
        pairs: couplePairs,
        sparkCard,
      },
      telepathy: null,
      roleplayMask: room.activeMask ? { id: room.activeMask.id, name: room.activeMask.name, badge: room.activeMask.badge } : null,
      aiCommentary: null,
      aiCommentaryPending: false,
    };
  }

  const rate =
    validVotes === 0
      ? null
      : isTwist
        ? Math.round((100 * exactMatches) / validVotes)
        : Math.round((100 * totalHits) / (botCount * validVotes));

  let framed = [];
  if (validVotes > 0) {
    let maxHumanVotes = 0;
    for (const s of seats) {
      if (s.role === 'human' && s.votes > maxHumanVotes) {
        maxHumanVotes = s.votes;
      }
    }
    if (maxHumanVotes >= 1) {
      framed = seats
        .filter((s) => s.role === 'human' && s.votes === maxHumanVotes)
        .map((s) => s.seat);
    }
  }

  const botSeats = seats.filter((s) => s.role === 'bot');
  const allCaught = isTwist
    ? validVotes > 0 && exactMatches === validVotes
    : validVotes > 0 && botSeats.length > 0 && botSeats.every((s) => s.votes === validVotes);

  let hidden = [];
  if (validVotes > 0 && !allCaught && botSeats.length > 0) {
    let minBotVotes = Infinity;
    for (const s of botSeats) {
      if (s.votes < minBotVotes) {
        minBotVotes = s.votes;
      }
    }
    hidden = botSeats
      .filter((s) => s.votes === minBotVotes)
      .map((s) => s.seat);
  }

  const undercoverSeats = Array.isArray(room.undercoverSeats) ? room.undercoverSeats : [];
  const targetVotes = room.undercoverTargetVotes ?? Math.min(2, Math.max(1, humanSeatCount - 1));
  const undercovers = undercoverSeats.map((seat) => {
    const uStat = seatStats.get(seat);
    const uVotes = uStat ? uStat.votes : 0;
    return {
      seat,
      votes: uVotes,
      targetVotes,
      success: validVotes > 0 && uVotes >= targetVotes,
    };
  });

  let twistType = null;
  if (isTwist) {
    if (botCount === 0) twistType = 'all_human';
    else if (humanSeatCount === 1) twistType = 'solo_human';
    else twistType = 'custom_twist';
  }

  recordPlayerCareer(room, framed);
  const telepathy = room.variant === 'telepathy' ? computeTelepathyMatches(room) : null;

  return {
    seats,
    validVotes,
    hits: totalHits,
    rate,
    paired,
    changed,
    framed,
    hidden,
    allCaught,
    source: botCount === 0 ? 'preset' : (room.botSource ?? 'preset'),
    scoringMode: isTwist ? 'exact_set' : 'classic',
    twistType,
    humanCount: humanSeatCount,
    botCount,
    exactMatches,
    undercover: undercovers[0] || null,
    undercovers,
    couple: null,
    telepathy,
    roleplayMask: room.activeMask ? { id: room.activeMask.id, name: room.activeMask.name, badge: room.activeMask.badge } : null,
    aiCommentary: null,
    aiCommentaryPending: false,
  };
}
