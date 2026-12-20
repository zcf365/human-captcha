import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGame } from '../../server/game/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');

export function loadQuestionsBank() {
  const filePath = path.join(PROJECT_ROOT, 'server/opponents/questions.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function loadExampleFixture() {
  const filePath = path.join(PROJECT_ROOT, 'tests/fixtures/example.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function createClock(startMs = 1_800_000_000_000) {
  let current = startMs;
  return {
    now: () => current,
    set: (ms) => {
      current = ms;
    },
    advance: (deltaMs) => {
      current += deltaMs;
      return current;
    },
  };
}

export function createSeqRandom(values, fallback = 0.5) {
  let idx = 0;
  return () => {
    if (idx < values.length) {
      const v = values[idx];
      idx += 1;
      return v;
    }
    return fallback;
  };
}

export function createPresetOpponents(bank = loadQuestionsBank(), overrides = {}) {
  return {
    mode: overrides.mode ?? 'preset',
    bank,
    generate:
      overrides.generate ??
      (async (question) => ({
        pairs: question.pairs.map((p) => ({ text: p.text, detail: p.detail })),
        source: 'preset',
      })),
  };
}

/**
 * Random sequence that yields:
 * - Room code "042517" (first call: 0.042517)
 * - Fisher-Yates shuffle of ['A','B','C','D','E','F'] -> ['A','C','D','E','B','F']
 *   so players 0..3 get seats A, C, D, E; bot0 gets B; bot1 gets F.
 */
export const EXAMPLE_RANDOM_SEQ = [0.042517, 0.9, 0.25, 0.3, 0.4, 0.6];

export function setupFullRoom(options = {}) {
  const clock = options.clock ?? createClock(1_800_000_000_000);
  const bank = options.bank ?? loadQuestionsBank();
  const opponents = options.opponents ?? createPresetOpponents(bank);
  const random = options.random ?? createSeqRandom(EXAMPLE_RANDOM_SEQ);
  const origin = options.origin ?? 'http://192.168.1.8:3000';

  const game = createGame({
    now: clock.now,
    random,
    opponents,
    origin,
  });

  const host = game.create({
    pace: options.pace ?? 'stage',
    deck: options.deck ?? 'q01',
  });
  const players = [];
  for (let i = 0; i < 4; i += 1) {
    players.push(game.join(host.code));
  }

  return { game, clock, host, players, code: host.code, bank };
}

export function mapPlayersBySeat(game, code, players) {
  const bySeat = new Map();
  for (const p of players) {
    const v = game.view(code, p.token);
    bySeat.set(v.me.seat, p);
  }
  return bySeat;
}

export function collectAllObjectKeys(obj, keys = new Set()) {
  if (obj === null || typeof obj !== 'object') return keys;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      collectAllObjectKeys(item, keys);
    }
    return keys;
  }
  for (const [k, v] of Object.entries(obj)) {
    keys.add(k);
    collectAllObjectKeys(v, keys);
  }
  return keys;
}
