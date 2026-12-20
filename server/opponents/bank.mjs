import { readFileSync } from 'node:fs';

const QUESTIONS_URL = new URL('./questions.json', import.meta.url);
const CONTROL_CHAR_RE = /[\r\n\t\u0000-\u001F\u007F-\u009F\u2028\u2029]/;

export const EXPECTED_BANK_SIZE = 16;
export const MAX_TEXT_CODEPOINTS = 40;
export const MAX_DETAIL_CODEPOINTS = 30;

/**
 * Count Unicode code points in a string.
 * @param {string} value
 * @returns {number}
 */
export function countCodePoints(value) {
  return [...value].length;
}

/**
 * Deeply clone a single { text, detail } pair into a plain mutable object.
 * @param {{ text: string, detail: string }} pair
 * @returns {{ text: string, detail: string }}
 */
export function clonePair(pair) {
  return {
    text: String(pair.text),
    detail: String(pair.detail),
  };
}

/**
 * Deeply clone a 2-element pairs array.
 * @param {Array<{ text: string, detail: string }>} pairs
 * @returns {[{ text: string, detail: string }, { text: string, detail: string }]}
 */
export function clonePairs(pairs) {
  return [clonePair(pairs[0]), clonePair(pairs[1])];
}

/**
 * Deeply clone a question entry preserving the canonical JSON shape.
 * @param {{ id: string, question: string, followUp: string, pairs: Array<{ text: string, detail: string }> }} item
 */
export function cloneQuestion(item) {
  return {
    id: item.id,
    question: item.question,
    followUp: item.followUp,
    pairs: clonePairs(item.pairs),
  };
}

/**
 * Deeply clone the entire question bank.
 * @param {Array<object>} bank
 */
export function cloneBank(bank) {
  return bank.map(cloneQuestion);
}

/**
 * Recursively freeze an object or array in place.
 * @template T
 * @param {T} target
 * @returns {T}
 */
export function deepFreeze(target) {
  if (target && typeof target === 'object') {
    for (const value of Object.values(target)) {
      deepFreeze(value);
    }
    Object.freeze(target);
  }
  return target;
}

function isValidPresetText(value, maxCodePoints) {
  if (typeof value !== 'string') return false;
  if (CONTROL_CHAR_RE.test(value)) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return countCodePoints(trimmed) <= maxCodePoints;
}

/**
 * Validate structure and constraints of the question bank.
 * @param {unknown} rawBank
 * @param {{ expectedLength?: number }} [options]
 */
export function validateQuestionBank(rawBank, { expectedLength = EXPECTED_BANK_SIZE } = {}) {
  if (!Array.isArray(rawBank)) {
    throw new Error('Question bank must be an array.');
  }
  if (expectedLength !== null && rawBank.length !== expectedLength) {
    throw new Error(`Question bank must contain exactly ${expectedLength} questions, got ${rawBank.length}.`);
  }

  const seenIds = new Set();
  const seenQuestions = new Set();

  for (let i = 0; i < rawBank.length; i += 1) {
    const entry = rawBank[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Question at index ${i} must be a plain object.`);
    }

    const { id, question, followUp, pairs } = entry;
    if (typeof id !== 'string' || !id.trim()) {
      throw new Error(`Question at index ${i} has invalid id.`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate question id: ${id}.`);
    }
    seenIds.add(id);

    if (typeof question !== 'string' || !question.trim() || CONTROL_CHAR_RE.test(question)) {
      throw new Error(`Question ${id} has invalid question text.`);
    }
    if (seenQuestions.has(question)) {
      throw new Error(`Duplicate question text in ${id}.`);
    }
    seenQuestions.add(question);

    if (typeof followUp !== 'string' || !followUp.trim() || CONTROL_CHAR_RE.test(followUp)) {
      throw new Error(`Question ${id} has invalid followUp text.`);
    }

    if (!Array.isArray(pairs) || pairs.length !== 2) {
      throw new Error(`Question ${id} must contain exactly 2 preset pairs.`);
    }

    for (let j = 0; j < pairs.length; j += 1) {
      const pair = pairs[j];
      if (!pair || typeof pair !== 'object' || Array.isArray(pair)) {
        throw new Error(`Question ${id} pair[${j}] must be an object.`);
      }
      if (!isValidPresetText(pair.text, MAX_TEXT_CODEPOINTS)) {
        throw new Error(`Question ${id} pair[${j}].text exceeds constraints (1-${MAX_TEXT_CODEPOINTS} code points).`);
      }
      if (!isValidPresetText(pair.detail, MAX_DETAIL_CODEPOINTS)) {
        throw new Error(`Question ${id} pair[${j}].detail exceeds constraints (1-${MAX_DETAIL_CODEPOINTS} code points).`);
      }
    }
  }

  return cloneBank(rawBank);
}

/**
 * Load and validate questions.json from disk.
 * @param {URL | string} [fileUrl]
 */
export function loadQuestionBank(fileUrl = QUESTIONS_URL) {
  const rawJson = readFileSync(fileUrl, 'utf8');
  const parsed = JSON.parse(rawJson);
  return deepFreeze(validateQuestionBank(parsed));
}

const CANONICAL_BANK = loadQuestionBank(QUESTIONS_URL);

/**
 * Return a fresh, deeply frozen copy of the canonical 16-question bank.
 */
export function createReadonlyBankCopy() {
  return deepFreeze(cloneBank(CANONICAL_BANK));
}

/**
 * Safely extract a 2-element fallback pairs array for a given question.
 * Never throws even if caller passes an incomplete or malformed question object.
 * @param {unknown} question
 * @returns {[{ text: string, detail: string }, { text: string, detail: string }]}
 */
export function extractFallbackPairs(question) {
  if (
    question &&
    typeof question === 'object' &&
    Array.isArray(question.pairs) &&
    question.pairs.length >= 2 &&
    question.pairs[0] &&
    question.pairs[1] &&
    typeof question.pairs[0].text === 'string' &&
    typeof question.pairs[0].detail === 'string' &&
    typeof question.pairs[1].text === 'string' &&
    typeof question.pairs[1].detail === 'string'
  ) {
    return clonePairs(question.pairs);
  }

  if (question && typeof question === 'object' && typeof question.id === 'string') {
    const matched = CANONICAL_BANK.find((item) => item.id === question.id);
    if (matched) {
      return clonePairs(matched.pairs);
    }
  }

  return clonePairs(CANONICAL_BANK[0].pairs);
}
