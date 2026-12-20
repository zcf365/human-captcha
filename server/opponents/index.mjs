import { clonePair, createReadonlyBankCopy, deepFreeze } from './bank.mjs';
import {
  COUPLE_TEXT_QUESTIONS,
  DRAW_QUESTIONS,
  EXTRA_TEXT_QUESTIONS,
  getExtraBotPairs,
} from './extras.mjs';
import { TELEPATHY_QUESTIONS } from './arcade.mjs';
import {
  DUEL_QUESTIONS,
  MIMIC_QUESTIONS,
  duoDuelJudge,
  duoGeneratePrompt,
  duoMimicGenerate,
  duoStoryDirect,
  duoTelepathyJudge,
  generateRoomCommentary,
  generateWriteAssist,
} from './duo-llm.mjs';
import {
  duoBombStart,
  duoBombStep,
  soloInterrogateTurn,
} from './v6-games.mjs';
import {
  normalizeForDedup,
  parseAndValidateBatchOutput,
  parseAndValidateModelOutput,
  parseAndValidateQuestionOutput,
  resolveGeneratedBatch,
} from './filter.mjs';
import {
  buildBatchAnswersRequestBody,
  buildChatRequestBody,
  buildGenerateQuestionRequestBody,
  getPersonasForStyle,
} from './prompts.mjs';

const DEFAULT_TIMEOUT_MS = 13_000;
const QUESTION_TIMEOUT_MS = 8_500;
const CONTROL_CHAR_RE = /[\r\n\u0000-\u001F\u007F]/;

// Block cloud metadata SSRF hosts while allowing legitimate public AI APIs and local WorkBuddy/Ollama gateways.
const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  '100.100.100.200',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '[::]',
]);

function readCleanString(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return '';
  return trimmed;
}

function readCleanEnv(env, ...keys) {
  if (!env || typeof env !== 'object') return '';
  for (const key of keys) {
    const cleaned = readCleanString(env[key]);
    if (cleaned) return cleaned;
  }
  return '';
}

export function isSafeEndpointUrl(endpoint) {
  if (!endpoint || /\s/.test(endpoint)) return false;
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || BLOCKED_HOSTS.has(host)) return false;
    if (host.startsWith('169.254.')) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalize OpenAI-compatible base URLs into full `/chat/completions` endpoints automatically.
 * Supports passing either full URL (`.../chat/completions`) or base URL (`https://api.deepseek.com/v1` or `https://api.deepseek.com`).
 */
export function normalizeChatEndpoint(raw) {
  const trimmed = readCleanString(raw);
  if (!trimmed || !isSafeEndpointUrl(trimmed)) return '';
  const cleaned = trimmed.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(cleaned)) return cleaned;
  if (/\/v\d+(?:alpha|beta)?$/i.test(cleaned) || /\/paas\/v\d+$/i.test(cleaned) || /\/compatible-mode\/v\d+$/i.test(cleaned)) {
    return `${cleaned}/chat/completions`;
  }
  return `${cleaned}/v1/chat/completions`;
}

function inferDefaultModel(endpoint) {
  const lower = String(endpoint || '').toLowerCase();
  if (lower.includes('deepseek')) return 'deepseek-chat';
  if (lower.includes('bigmodel')) return 'glm-4-flash';
  if (lower.includes('siliconflow')) return 'Qwen/Qwen2.5-7B-Instruct';
  if (lower.includes('moonshot')) return 'moonshot-v1-8k';
  if (lower.includes('dashscope')) return 'qwen-turbo';
  if (lower.includes('hunyuan')) return 'hunyuan-turbo';
  if (lower.includes('groq')) return 'llama-3.3-70b-versatile';
  if (lower.includes('openrouter')) return 'google/gemini-2.0-flash-exp:free';
  return 'gpt-4o-mini';
}

function isLocalOrGatewayHost(endpoint) {
  try {
    const host = new URL(endpoint).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host.endsWith('.internal') || host.endsWith('.local');
  } catch {
    return false;
  }
}

/**
 * Resolve live AI config from either a room/request override OR WorkBuddy/CloudBase/OpenAI environment variables.
 * Supports keyless mode when talking to a local/WorkBuddy gateway (`allowNoKey: true` or loopback/internal host or `AI_ALLOW_NO_KEY=1`).
 */
export function resolveLiveConfig(env, override = null) {
  if (override && typeof override === 'object') {
    const rawEndpoint = readCleanString(override.endpoint);
    if (rawEndpoint) {
      const endpoint = normalizeChatEndpoint(rawEndpoint);
      if (isSafeEndpointUrl(endpoint)) {
        const apiKey = readCleanString(override.apiKey);
        const allowNoKey = Boolean(override.allowNoKey) || isLocalOrGatewayHost(endpoint);
        if (apiKey || allowNoKey) {
          const model = readCleanString(override.model) || inferDefaultModel(endpoint);
          return {
            endpoint,
            model,
            apiKey,
            source: 'room',
            keyless: !apiKey,
          };
        }
      }
    }
  }

  const rawEndpoint = readCleanEnv(
    env,
    'AI_ENDPOINT',
    'WORKBUDDY_AI_ENDPOINT',
    'CODEBUDDY_AI_ENDPOINT',
    'CLOUDBASE_AI_ENDPOINT',
    'OPENAI_BASE_URL',
    'DEEPSEEK_BASE_URL',
  );
  const apiKey = readCleanEnv(
    env,
    'AI_API_KEY',
    'WORKBUDDY_AI_API_KEY',
    'CODEBUDDY_API_KEY',
    'OPENAI_API_KEY',
    'DEEPSEEK_API_KEY',
    'HUNYUAN_API_KEY',
    'CLOUDBASE_API_KEY',
  );
  const rawModel = readCleanEnv(
    env,
    'AI_MODEL',
    'WORKBUDDY_AI_MODEL',
    'CODEBUDDY_AI_MODEL',
    'OPENAI_MODEL',
  );

  // WorkBuddy keyless cloud gateway: reached through the official SDK in Node,
  // not via a raw OpenAI-compatible fetch. The publishable key is a public
  // client identifier (safe to ship), not a secret.
  const wbPublishableKey = readCleanEnv(env, 'WORKBUDDY_AI_PUBLISHABLE_KEY');
  const wbRawEndpoint = readCleanEnv(env, 'WORKBUDDY_AI_ENDPOINT', 'CLOUDBASE_AI_ENDPOINT');
  if (wbPublishableKey && wbRawEndpoint) {
    let sdkEndpoint = wbRawEndpoint.replace(/\/+$/, '');
    // The SDK needs the app origin/base, not a chat/completions path.
    sdkEndpoint = sdkEndpoint.replace(/\/v?\d*\/chat\/completions$/i, '').replace(/\/chat\/completions$/i, '');
    if (isSafeEndpointUrl(sdkEndpoint)) {
      const wbModel = readCleanEnv(env, 'WORKBUDDY_AI_MODEL', 'AI_MODEL') || 'deepseek-v4.1-flash';
      return {
        endpoint: sdkEndpoint,
        model: wbModel,
        apiKey: '',
        source: 'workbuddy_cloud',
        keyless: true,
        workbuddyCloud: true,
        publishableKey: wbPublishableKey,
      };
    }
  }

  // Auto-infer endpoint if only a well-known provider key is set
  let effectiveRawEndpoint = rawEndpoint;
  if (!effectiveRawEndpoint && apiKey) {
    if (readCleanEnv(env, 'DEEPSEEK_API_KEY')) effectiveRawEndpoint = 'https://api.deepseek.com/v1/chat/completions';
    else if (readCleanEnv(env, 'HUNYUAN_API_KEY')) effectiveRawEndpoint = 'https://api.hunyuan.cloud.tencent.com/v1/chat/completions';
    else if (readCleanEnv(env, 'OPENAI_API_KEY')) effectiveRawEndpoint = 'https://api.openai.com/v1/chat/completions';
  }

  if (!effectiveRawEndpoint) return null;
  const endpoint = normalizeChatEndpoint(effectiveRawEndpoint);
  if (!isSafeEndpointUrl(endpoint)) return null;

  const allowNoKey = readCleanEnv(env, 'AI_ALLOW_NO_KEY') === '1'
    || readCleanEnv(env, 'AI_ALLOW_NO_KEY').toLowerCase() === 'true'
    || isLocalOrGatewayHost(endpoint)
    || Boolean(readCleanEnv(env, 'WORKBUDDY_AI_ENDPOINT', 'CLOUDBASE_AI_ENDPOINT'));

  if (!apiKey && !allowNoKey) return null;

  const model = rawModel || inferDefaultModel(endpoint);
  const hasWorkBuddyEnv = Boolean(readCleanEnv(env, 'WORKBUDDY_AI_ENDPOINT', 'CODEBUDDY_AI_ENDPOINT', 'CLOUDBASE_AI_ENDPOINT', 'WORKBUDDY_AI_API_KEY', 'CODEBUDDY_API_KEY'));

  return {
    endpoint,
    model,
    apiKey,
    source: hasWorkBuddyEnv ? 'workbuddy_env' : 'env',
    keyless: !apiKey,
  };
}

async function callChatCompletion({ fetchFn, config, bodyObj, abortSignal }) {
  if (abortSignal?.aborted) return null;

  // WorkBuddy keyless gateway: delegate to the official SDK (streaming under
  // the hood) and shape the result like a non-streaming completion.
  if (config?.workbuddyCloud) {
    try {
      const { callWorkBuddyCloud } = await import('./workbuddy-sdk.mjs');
      return await callWorkBuddyCloud({
        endpoint: config.endpoint,
        publishableKey: config.publishableKey,
        model: config.model,
        bodyObj,
        abortSignal,
      });
    } catch {
      return { ok: false, status: 0, content: null };
    }
  }

  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  let onAbort;
  const abortPromise = new Promise((resolve) => {
    onAbort = () => resolve(null);
    if (abortSignal?.aborted) {
      resolve(null);
    } else if (abortSignal) {
      abortSignal.addEventListener('abort', onAbort, { once: true });
    }
  });

  const requestPromise = (async () => {
    const response = await fetchFn(config.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal: abortSignal,
    });

    if (abortSignal?.aborted) return null;
    if (!response || !response.ok || typeof response.json !== 'function') {
      return { ok: false, status: response?.status || 0, content: null };
    }

    const payload = await response.json();
    if (abortSignal?.aborted) return null;

    const content = payload?.choices?.[0]?.message?.content;
    return { ok: true, status: response.status, content: typeof content === 'string' ? content : null };
  })().catch(() => null);

  try {
    return await Promise.race([requestPromise, abortPromise]);
  } finally {
    if (abortSignal && onAbort) {
      abortSignal.removeEventListener('abort', onAbort);
    }
  }
}

function buildCombinedBank() {
  const baseText = createReadonlyBankCopy().map((q) => ({
    ...q,
    format: 'text',
    category: 'classic',
    pairs: q.pairs.map((p) => ({ text: p.text, detail: p.detail })),
  }));
  const extraText = EXTRA_TEXT_QUESTIONS.map((q) => structuredClone(q));
  const coupleText = COUPLE_TEXT_QUESTIONS.map((q) => structuredClone(q));
  const telepathyText = TELEPATHY_QUESTIONS.map((q) => structuredClone(q));
  const mimicText = MIMIC_QUESTIONS.map((q) => structuredClone(q));
  const duelText = DUEL_QUESTIONS.map((q) => structuredClone(q));
  const drawBank = DRAW_QUESTIONS.map((q) => structuredClone(q));
  return deepFreeze([...baseText, ...extraText, ...coupleText, ...telepathyText, ...mimicText, ...duelText, ...drawBank]);
}

export function createOpponents({ env = process.env, fetchImpl, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const bank = buildCombinedBank();
  const envLiveConfig = resolveLiveConfig(env);
  const mode = envLiveConfig ? 'live' : 'preset';
  const effectiveTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : DEFAULT_TIMEOUT_MS;

  function getAiStatus(overrideConfig = null) {
    const cfg = resolveLiveConfig(env, overrideConfig);
    if (!cfg) {
      return {
        configured: false,
        source: 'none',
        model: null,
        endpointHost: null,
        keyless: false,
      };
    }
    let endpointHost = '';
    try {
      endpointHost = new URL(cfg.endpoint).host;
    } catch {
      endpointHost = '';
    }
    return {
      configured: true,
      source: cfg.source,
      model: cfg.model,
      endpointHost,
      keyless: Boolean(cfg.keyless),
    };
  }

  /**
   * Synchronously resolve shuffled, non-repeating preset replies for ANY count (0..6) and style.
   */
  function getPresetReplies(question, count = 2, botStyle = 'standard', opts = {}) {
    return getExtraBotPairs(question, count, botStyle, opts);
  }

  /**
   * Generate 1..6 distinct opponent answer pairs for a round using live AI (if configured via env or room aiConfig).
   * Uses a single batch completion so all N bots avoid duplicate jokes and span diverse tones & lengths!
   */
  async function generate(question, signal, options = {}) {
    const botCount = Math.max(1, Math.min(6, Number(options?.botCount) || 2));
    const botStyle = options?.botStyle === 'clumsy' || options?.botStyle === 'mixed'
      ? options.botStyle
      : 'standard';
    const variant = typeof options?.variant === 'string' ? options.variant : 'classic';
    const recentReplies = Array.isArray(options?.recentReplies) ? options.recentReplies : [];
    const excludeSet = new Set(recentReplies.map((r) => normalizeForDedup(r)).filter(Boolean));
    const isDraw = question?.format === 'draw';

    const fallbackPairs = getExtraBotPairs(question, botCount, botStyle, {
      random: options?.random || Math.random,
      excludeTexts: excludeSet,
    });

    const liveConfig = resolveLiveConfig(env, options?.aiConfig || null);

    if (!liveConfig || isDraw) {
      return {
        pairs: isDraw ? fallbackPairs : fallbackPairs.map(clonePair),
        source: 'preset',
      };
    }

    if (signal?.aborted) {
      return {
        pairs: fallbackPairs.map(clonePair),
        source: 'preset',
      };
    }

    const activeFetch = fetchImpl ?? globalThis.fetch;
    if (typeof activeFetch !== 'function') {
      return {
        pairs: fallbackPairs.map(clonePair),
        source: 'preset',
      };
    }

    const sharedController = new AbortController();
    let timeoutId = null;
    let onExternalAbort = null;
    let externallyAborted = false;

    try {
      if (signal && typeof signal.addEventListener === 'function') {
        onExternalAbort = () => {
          externallyAborted = true;
          sharedController.abort(signal.reason ?? new Error('Opponents generation aborted'));
        };
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      timeoutId = setTimeout(() => {
        sharedController.abort(new Error('Opponents generation timeout'));
      }, effectiveTimeoutMs);

      const batchBody = buildBatchAnswersRequestBody({
        model: liveConfig.model,
        question,
        botCount,
        botStyle,
        variant,
        roleplayMask: options?.roleplayMask || null,
        challenge: options?.challenge || null,
        recentReplies,
      });

      const res = await callChatCompletion({
        fetchFn: activeFetch,
        config: liveConfig,
        bodyObj: batchBody,
        abortSignal: sharedController.signal,
      });

      if (externallyAborted || signal?.aborted) {
        return { pairs: fallbackPairs.map(clonePair), source: 'preset' };
      }

      let livePairs = res?.ok && res.content
        ? parseAndValidateBatchOutput(res.content, botCount, excludeSet)
        : [];

      // Fallback single-pair parsing if a custom mock/provider responded with legacy {text, detail}
      if (livePairs.length === 0 && res?.ok && res.content && botCount <= 2) {
        const single = parseAndValidateModelOutput(res.content);
        if (single) livePairs = [single];
      }

      // If batch returned fewer than needed AND time remains, try legacy per-persona call only when botCount === 2 and batch completely failed parsing
      if (livePairs.length === 0 && botCount === 2 && !sharedController.signal.aborted && res?.ok) {
        const personas = getPersonasForStyle(botStyle, 2, variant);
        const pairResults = await Promise.all(
          personas.map(async (persona) => {
            const r = await callChatCompletion({
              fetchFn: activeFetch,
              config: liveConfig,
              bodyObj: buildChatRequestBody({ model: liveConfig.model, persona, question }),
              abortSignal: sharedController.signal,
            });
            return r?.ok && r.content ? parseAndValidateModelOutput(r.content) : null;
          }),
        );
        livePairs = pairResults.filter(Boolean);
      }

      return resolveGeneratedBatch(livePairs, fallbackPairs, botCount);
    } catch {
      return {
        pairs: fallbackPairs.map(clonePair),
        source: 'preset',
      };
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      if (signal && onExternalAbort && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  /**
   * Real-time AI Question Generator: creates a brand-new, logically tight { question, followUp }.
   */
  async function generateQuestion({
    theme = 'party',
    format = 'text',
    recentQuestions = [],
    aiConfig = null,
    signal = null,
  } = {}) {
    const liveConfig = resolveLiveConfig(env, aiConfig);
    if (!liveConfig) {
      return { ok: false, source: 'preset', reason: '未配置实时 AI 接口', question: null };
    }
    const activeFetch = fetchImpl ?? globalThis.fetch;
    if (typeof activeFetch !== 'function') {
      return { ok: false, source: 'preset', reason: '当前运行环境不支持 fetch', question: null };
    }

    const controller = new AbortController();
    let onExt = null;
    if (signal && typeof signal.addEventListener === 'function') {
      onExt = () => controller.abort();
      signal.addEventListener('abort', onExt, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), QUESTION_TIMEOUT_MS);

    try {
      const bodyObj = buildGenerateQuestionRequestBody({
        model: liveConfig.model,
        theme,
        format,
        recentQuestions,
      });
      const res = await callChatCompletion({
        fetchFn: activeFetch,
        config: liveConfig,
        bodyObj,
        abortSignal: controller.signal,
      });
      if (!res || !res.ok || !res.content) {
        return {
          ok: false,
          source: 'preset',
          reason: res?.errorMessage || (res?.status ? `AI 接口返回 HTTP ${res.status}` : 'AI 出题请求超时或连接失败'),
          question: null,
        };
      }
      const parsed = parseAndValidateQuestionOutput(res.content);
      if (!parsed) {
        return { ok: false, source: 'preset', reason: 'AI 返回的题目格式不符合规范', question: null };
      }

      // Check not duplicating recentQuestions
      const normQ = normalizeForDedup(parsed.question);
      const recentSet = new Set(recentQuestions.map((r) => normalizeForDedup(r)));
      if (recentSet.has(normQ)) {
        return { ok: false, source: 'preset', reason: 'AI 生成题目与近期重复', question: null };
      }

      return {
        ok: true,
        source: 'live',
        question: {
          id: `ai_${Date.now().toString(36)}`,
          format: format === 'draw' ? 'draw' : 'text',
          category: theme === 'couple' ? 'couple' : 'party',
          question: parsed.question,
          followUp: parsed.followUp,
          pairs: [],
          aiGenerated: true,
        },
      };
    } catch {
      return { ok: false, source: 'preset', reason: 'AI 出题异常', question: null };
    } finally {
      clearTimeout(timer);
      if (signal && onExt && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onExt);
      }
    }
  }

  /**
   * Lightweight connectivity check for Host Studio "测试连通".
   */
  async function testConnection(overrideConfig = null) {
    const liveConfig = resolveLiveConfig(env, overrideConfig);
    if (!liveConfig) {
      return { ok: false, error: '接口地址无效或缺少密钥（仅本地/内网网关支持留空密钥）' };
    }
    const activeFetch = fetchImpl ?? globalThis.fetch;
    if (typeof activeFetch !== 'function') {
      return { ok: false, error: '当前运行环境不支持网络请求' };
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    try {
      const res = await callChatCompletion({
        fetchFn: activeFetch,
        config: liveConfig,
        bodyObj: {
          model: liveConfig.model,
          messages: [{ role: 'user', content: '回复一个字：好' }],
          max_tokens: 8,
          temperature: 0,
        },
        abortSignal: controller.signal,
      });
      const latencyMs = Date.now() - started;
      if (!res || !res.ok) {
        return {
          ok: false,
          latencyMs,
          model: liveConfig.model,
          error: res?.errorMessage || (res?.status ? `接口返回 HTTP ${res.status}，请检查地址、模型名或密钥` : '连接超时或被拒绝'),
        };
      }
      return {
        ok: true,
        latencyMs,
        model: liveConfig.model,
        keyless: Boolean(liveConfig.keyless),
      };
    } catch {
      return { ok: false, error: '网络请求失败' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function invokeLlmWithTimeout({ config, bodyObj, timeoutMs: reqTimeout = 8_500 }) {
    const activeFetch = fetchImpl ?? globalThis.fetch;
    if (!config || typeof activeFetch !== 'function') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), reqTimeout);
    try {
      return await callChatCompletion({
        fetchFn: activeFetch,
        config,
        bodyObj,
        abortSignal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function generateCommentary(room, result) {
    // Privacy boundary: multiplayer room commentary is strictly local template only.
    return generateRoomCommentary({ room, result });
  }

  async function assistWrite({ question, mode = 'human', roleplayMask = null, challenge = null, aiConfig = null }) {
    const config = resolveLiveConfig(env, aiConfig);
    return generateWriteAssist({
      callLlm: invokeLlmWithTimeout,
      config,
      question,
      mode,
      roleplayMask,
      challenge,
    });
  }

  async function runDuoPrompt({ gameType = 'duel', recent = [], aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoGeneratePrompt({ callLlm: invokeLlmWithTimeout, config, gameType, recent });
  }

  async function runDuoDuelJudge({ prompt, p1Name, p1Text, p2Name, p2Text, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoDuelJudge({ callLlm: invokeLlmWithTimeout, config, prompt, p1Name, p1Text, p2Name, p2Text });
  }

  async function runDuoMimicGenerate({ prompt, p1Name, p2Name, realClue, fakeCount = 2, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoMimicGenerate({ callLlm: invokeLlmWithTimeout, config, prompt, p1Name, p2Name, realClue, fakeCount });
  }

  async function runDuoTelepathyJudge({ prompt, p1Name, p1Text, p2Name, p2Text, round = 1, prevPair = null, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoTelepathyJudge({ callLlm: invokeLlmWithTimeout, config, prompt, p1Name, p1Text, p2Name, p2Text, round, prevPair });
  }

  async function runDuoStoryDirect({ scene, history, p1Name, p1Action, p2Name, p2Action, chapter, hp, progress, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoStoryDirect({ callLlm: invokeLlmWithTimeout, config, scene, history, p1Name, p1Action, p2Name, p2Action, chapter, hp, progress });
  }

  async function runSoloInterrogate({ persona, action, history, userReply, trustScore, round, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return soloInterrogateTurn({ callLlm: invokeLlmWithTimeout, config, persona, action, history, userReply, trustScore, round });
  }

  async function runDuoBombStart({ recent = [], aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoBombStart({ callLlm: invokeLlmWithTimeout, config, recent });
  }

  async function runDuoBombStep({ secretToken, word, usedWords = [], round = 1, aiConfig = null } = {}) {
    const config = resolveLiveConfig(env, aiConfig);
    return duoBombStep({ callLlm: invokeLlmWithTimeout, config, secretToken, word, usedWords, round });
  }

  return {
    mode,
    bank,
    getAiStatus,
    generate,
    generateQuestion,
    testConnection,
    getPresetReplies,
    generateCommentary,
    assistWrite,
    runDuoPrompt,
    runDuoDuelJudge,
    runDuoMimicGenerate,
    runDuoTelepathyJudge,
    runDuoStoryDirect,
    runSoloInterrogate,
    runDuoBombStart,
    runDuoBombStep,
  };
}
