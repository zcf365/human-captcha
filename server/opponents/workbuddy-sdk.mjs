/**
 * WorkBuddy keyless LLM gateway adapter (server-side).
 *
 * The game generates AI opponent replies & questions on the SERVER, so model
 * calls must happen there too. WorkBuddy's keyless gateway is exposed via the
 * official streaming SDK (`@tencent-ai/workbuddy-cloud-sdk`); this adapter
 * reuses a cached SDK client, forwards temperature/max_tokens, respects
 * AbortSignal cleanly (SDK returns silently on abort!), and preserves upstream
 * error status/kind for diagnostics.
 *
 * Only loaded when WORKBUDDY_AI_PUBLISHABLE_KEY is configured. If the SDK is
 * missing or the call fails, callers seamlessly fall back to preset opponents.
 */

let cachedFactory = null;
const cloudClientCache = new Map();

async function getCreateCloud() {
  if (cachedFactory) return cachedFactory;
  try {
    const mod = await import('@tencent-ai/workbuddy-cloud-sdk');
    cachedFactory = mod.createWorkBuddyCloud;
    return cachedFactory;
  } catch {
    return null;
  }
}

async function getOrCreateClient(endpoint, publishableKey) {
  const cacheKey = `${endpoint}|${publishableKey}`;
  if (cloudClientCache.has(cacheKey)) {
    return cloudClientCache.get(cacheKey);
  }
  const createCloud = await getCreateCloud();
  if (!createCloud) return null;
  const client = createCloud({ endpoint, publishableKey });
  cloudClientCache.set(cacheKey, client);
  if (cloudClientCache.size > 12) {
    const oldest = cloudClientCache.keys().next().value;
    cloudClientCache.delete(oldest);
  }
  return client;
}

/**
 * Call the WorkBuddy keyless gateway and accumulate the full reply text.
 * @param {{
 *   endpoint: string, publishableKey: string, model: string,
 *   bodyObj: object, abortSignal?: AbortSignal,
 * }} opts
 * @returns {Promise<{ok: boolean, status: number, content: string|null, errorMessage?: string}>}
 */
export async function callWorkBuddyCloud({ endpoint, publishableKey, model, bodyObj, abortSignal }) {
  if (abortSignal?.aborted) {
    return { ok: false, status: 0, content: null, errorMessage: '请求已超时中止' };
  }

  const cloud = await getOrCreateClient(endpoint, publishableKey);
  if (!cloud) {
    return { ok: false, status: 0, content: null, errorMessage: 'WorkBuddy Cloud SDK 未加载' };
  }

  // Shallow-copy messages so caller's array is NEVER mutated in place.
  const messages = Array.isArray(bodyObj?.messages) ? bodyObj.messages.map((m) => ({ ...m })) : [];
  // The gateway requires a system message first; ensure one is always present.
  if (!messages.length || messages[0]?.role !== 'system') {
    messages.unshift({ role: 'system', content: 'You are a helpful assistant. Be concise and helpful.' });
  }

  const reqParams = {
    model: model || 'deepseek-v4.1-flash',
    messages,
    stream: true,
    signal: abortSignal,
  };
  if (typeof bodyObj?.temperature === 'number' && Number.isFinite(bodyObj.temperature)) {
    reqParams.temperature = bodyObj.temperature;
  }
  if (typeof bodyObj?.max_tokens === 'number' && Number.isFinite(bodyObj.max_tokens) && bodyObj.max_tokens > 0) {
    reqParams.max_tokens = Math.round(bodyObj.max_tokens);
  }

  let content = '';
  try {
    for await (const chunk of cloud.llm.chat.completions.create(reqParams)) {
      if (abortSignal?.aborted) {
        return { ok: false, status: 0, content: null, errorMessage: 'AI 响应超时' };
      }
      const delta = chunk?.choices?.[0]?.delta?.content;
      if (delta) content += delta;
    }

    // Critical: WorkBuddy SDK returns silently (without throwing) on AbortSignal!
    if (abortSignal?.aborted) {
      return { ok: false, status: 0, content: null, errorMessage: 'AI 响应超时' };
    }

    const trimmed = content.trim();
    if (!trimmed) {
      return { ok: false, status: 200, content: null, errorMessage: 'AI 返回了空内容' };
    }
    return { ok: true, status: 200, content: trimmed };
  } catch (err) {
    if (abortSignal?.aborted) {
      return { ok: false, status: 0, content: null, errorMessage: 'AI 响应超时' };
    }
    const status = Number.isInteger(err?.status) ? err.status : 0;
    const kind = typeof err?.kind === 'string' ? err.kind : (typeof err?.code === 'string' ? err.code : '');
    let errorMessage = '';
    if (kind === 'credits-exhausted') errorMessage = '云端 AI 积分/额度已耗尽';
    else if (kind === 'rate-limited' || status === 429) errorMessage = 'AI 网关请求频率受限 (429)';
    else if (typeof err?.message === 'string' && err.message.trim()) errorMessage = err.message.trim().slice(0, 120);
    return { ok: false, status, content: null, errorMessage };
  }
}
