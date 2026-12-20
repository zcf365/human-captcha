export const ALL_SEATS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
export const SEATS = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']);
export const SEAT_SET = new Set(ALL_SEATS);

export const REASONS = Object.freeze(['neat', 'fake', 'joke', 'gut']);
export const REASON_SET = new Set(REASONS);

export const PHASES = Object.freeze(['LOBBY', 'WRITE', 'GUESS', 'FOLLOW', 'VOTE', 'REVEAL']);
export const PHASE_SET = new Set(PHASES);

export const HOST_ACTIONS = new Set(['start', 'reset', 'rematch', 'reveal_next', 'reveal_skip', 'reveal_replay']);
export const PLAYER_ACTIONS = new Set(['write', 'guess', 'follow', 'vote']);
export const ALL_ACTIONS = new Set([...HOST_ACTIONS, ...PLAYER_ACTIONS]);

export const PHASE_ALLOWED_ACTIONS = Object.freeze({
  LOBBY: new Set(['start', 'reset']),
  WRITE: new Set(['write']),
  GUESS: new Set(['guess']),
  FOLLOW: new Set(['follow']),
  VOTE: new Set(['vote']),
  REVEAL: new Set(['rematch', 'reveal_next', 'reveal_skip', 'reveal_replay']),
});

export const REVEAL_STAGE_DURATIONS_MS = Object.freeze({
  1: 2_200,
  2: 2_400,
});

export const NEXT_PHASE = Object.freeze({
  WRITE: 'GUESS',
  GUESS: 'FOLLOW',
  FOLLOW: 'VOTE',
  VOTE: 'REVEAL',
});

export const PHASE_DURATIONS_MS = Object.freeze({
  fast: Object.freeze({
    WRITE: 15_000,
    GUESS: 10_000,
    FOLLOW: 10_000,
    VOTE: 15_000,
  }),
  stage: Object.freeze({
    WRITE: 20_000,
    GUESS: 15_000,
    FOLLOW: 15_000,
    VOTE: 20_000,
  }),
  normal: Object.freeze({
    WRITE: 30_000,
    GUESS: 20_000,
    FOLLOW: 25_000,
    VOTE: 30_000,
  }),
});

export const DRAW_WRITE_DURATIONS_MS = Object.freeze({
  fast: 25_000,
  stage: 35_000,
  normal: 45_000,
});

export const VALID_PACES = new Set(['fast', 'stage', 'normal']);
export const VALID_SOURCES = new Set(['live', 'mixed', 'preset']);
export const VALID_VARIANTS = new Set(['classic', 'all_human', 'solo_human', 'duo', 'couple', 'mimic', 'duel', 'roleplay', 'telepathy', 'custom']);
export const VALID_FORMATS = new Set(['text', 'draw']);
export const VALID_BOT_STYLES = new Set(['standard', 'clumsy', 'mixed']);
export const VALID_AI_THEMES = new Set(['party', 'duo', 'couple', 'mimic', 'duel', 'telepathy', 'roleplay', 'work', 'weird', 'random']);

export const MIN_TOTAL_SEATS = 3;
export const MAX_TOTAL_SEATS = 8;
export const MIN_HUMANS = 1;
export const MAX_HUMANS = 6;
export const MIN_BOTS = 0;
export const MAX_BOTS = 6;
export const MIN_STAGE_SEC = 10;
export const MAX_STAGE_SEC = 90;

export const DRAW_LIMITS = Object.freeze({
  maxStrokes: 18,
  maxPointsPerStroke: 48,
  maxTotalPoints: 320,
});

export const MAX_PLAYERS = 4;
export const WRITE_MAX_CODEPOINTS = 40;
export const FOLLOW_MAX_CODEPOINTS = 30;
export const CUSTOM_PROMPT_MAX_CODEPOINTS = 60;
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const TIMEOUT_PLACEHOLDER = '（超时，没写完）';
export const DRAW_SUBMITTED_PLACEHOLDER = '（已提交手绘）';
export const DRAW_TIMEOUT_PLACEHOLDER = '（超时，未作画）';

export function createGameError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}
