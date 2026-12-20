import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createOpponents } from '../../server/opponents/index.mjs';

const VALID_ENV = {
  AI_ENDPOINT: 'https://api.mock-llm.example/v1/chat/completions',
  AI_MODEL: 'mock-gpt-model',
  AI_API_KEY: 'sk-test-secret-do-not-leak',
};

function makeChatResponse(content, { status = 200, ok = status >= 200 && status < 300 } = {}) {
  return {
    ok,
    status,
    async json() {
      return {
        choices: [
          {
            message: {
              content,
            },
          },
        ],
      };
    },
  };
}

function delayWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

describe('createOpponents mode detection and preset mode (T11)', () => {
  it('enters preset mode when env is empty or endpoint/key is missing/invalid, making 0 fetch calls', async () => {
    const invalidEnvs = [
      {},
      { AI_ENDPOINT: VALID_ENV.AI_ENDPOINT, AI_MODEL: VALID_ENV.AI_MODEL },
      { AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: '   ', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: VALID_ENV.AI_ENDPOINT, AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: ' ' },
      { AI_ENDPOINT: 'ftp://mock-llm.local/v1', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: 'file:///etc/passwd', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: 'not-a-url', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: '/v1/chat/completions', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
      { AI_ENDPOINT: 'https://', AI_MODEL: VALID_ENV.AI_MODEL, AI_API_KEY: VALID_ENV.AI_API_KEY },
    ];

    for (const env of invalidEnvs) {
      let fetchCalls = 0;
      const opponents = createOpponents({
        env,
        fetchImpl: async () => {
          fetchCalls += 1;
          throw new Error('fetchImpl must not be called in preset mode');
        },
      });

      assert.equal(opponents.mode, 'preset', `expected preset mode for env=${JSON.stringify(env)}`);
      const q = opponents.bank[0];
      const result = await opponents.generate(q);

      assert.equal(fetchCalls, 0);
      assert.equal(result.source, 'preset');
      assert.equal(result.pairs.length, 2);
      assert.notEqual(result.pairs[0].text, result.pairs[1].text);

      // Mutating returned pairs must not mutate question.pairs or bank.
      result.pairs[0].text = 'mutated-by-caller';
      assert.notEqual(opponents.bank[0].pairs[0].text, 'mutated-by-caller');
    }
  });

  it('enters live mode for valid http:// and https:// endpoints with whitespace trimmed', () => {
    const httpOpp = createOpponents({
      env: {
        AI_ENDPOINT: '  http://127.0.0.1:8080/v1/chat/completions  ',
        AI_MODEL: ' local-model ',
        AI_API_KEY: ' key-123 ',
      },
      fetchImpl: async () => makeChatResponse('{"replies":[]}'),
    });
    assert.equal(httpOpp.mode, 'live');

    const httpsOpp = createOpponents({
      env: VALID_ENV,
      fetchImpl: async () => makeChatResponse('{"replies":[]}'),
    });
    assert.equal(httpsOpp.mode, 'live');
  });
});

describe('createOpponents live generation, contracts, and privacy (T11)', () => {
  it('makes 1 fast batch POST with Bearer auth, zero preset/player leakage, returning source=live', async () => {
    const requests = [];
    const batchPayload = {
      replies: [
        { text: '薯片包装袋一捏就像放鞭炮', detail: '我直接压在课本底下了' },
        { text: '我嚼脆骨的时候全班突然安静', detail: '假装咳嗽顺手吞下去了' },
      ],
    };

    const opponents = createOpponents({
      env: VALID_ENV,
      fetchImpl: async (url, init) => {
        requests.push({ url, init });
        await delayWithSignal(10, init.signal);
        return makeChatResponse(JSON.stringify(batchPayload));
      },
    });

    assert.equal(opponents.mode, 'live');
    const q = {
      ...structuredClone(opponents.bank[0]),
      roomCode: '042001',
      players: [{ seat: 'A', text: '真人回答不应泄露', phone: '13800138000' }],
    };

    const result = await opponents.generate(q);

    assert.equal(requests.length, 1, 'batch mode sends 1 call for N bots');
    assert.equal(result.source, 'live');
    assert.deepEqual(result.pairs, batchPayload.replies);

    const req = requests[0];
    assert.equal(req.url, VALID_ENV.AI_ENDPOINT);
    assert.equal(req.init.method, 'POST');
    assert.equal(req.init.headers.Authorization, `Bearer ${VALID_ENV.AI_API_KEY}`);
    assert.equal(req.init.headers['Content-Type'], 'application/json');
    assert.ok(req.init.signal instanceof AbortSignal);

    const body = JSON.parse(req.init.body);
    assert.equal(body.model, VALID_ENV.AI_MODEL);
    assert.equal(body.messages.length, 2);

    // Ensure question.pairs and player/room metadata NEVER leak into request payload.
    for (const presetPair of q.pairs) {
      assert.ok(!req.init.body.includes(presetPair.text));
      assert.ok(!req.init.body.includes(presetPair.detail));
    }
    assert.ok(!req.init.body.includes('042001'));
    assert.ok(!req.init.body.includes('真人回答不应泄露'));
    assert.ok(!req.init.body.includes('13800138000'));
  });

  it('degrades to mixed when batch returns only 1 valid reply, and to preset on HTTP 500 or network error', async () => {
    {
      const opponents = createOpponents({
        env: VALID_ENV,
        fetchImpl: async () =>
          makeChatResponse(
            JSON.stringify({
              replies: [
                { text: '辣条袋子撕不开还响了一声', detail: '塞进铅笔盒装没事' },
                { text: '作为AI我无法偷吃零食', detail: '我是大语言模型' }, // filtered!
              ],
            }),
          ),
      });

      const result = await opponents.generate(opponents.bank[0]);
      assert.equal(result.source, 'mixed');
      assert.equal(result.pairs.length, 2);
      assert.deepEqual(result.pairs[0], { text: '辣条袋子撕不开还响了一声', detail: '塞进铅笔盒装没事' });
      assert.notEqual(result.pairs[1].text, result.pairs[0].text);
    }

    {
      const opponents = createOpponents({
        env: VALID_ENV,
        fetchImpl: async () => makeChatResponse('Internal Server Error', { status: 500, ok: false }),
      });

      const result = await opponents.generate(opponents.bank[0]);
      assert.equal(result.source, 'preset');
      assert.equal(result.pairs.length, 2);
    }

    {
      const opponents = createOpponents({
        env: VALID_ENV,
        fetchImpl: async () => {
          throw new Error('ECONNRESET');
        },
      });

      const result = await opponents.generate(opponents.bank[0]);
      assert.equal(result.source, 'preset');
      assert.equal(result.pairs.length, 2);
    }
  });
});

describe('createOpponents deduplication, timeout, filtering, and abort (T11)', () => {
  it('deduplicates identical normalized text or detail inside a batch and pads cleanly with preset (mixed)', async () => {
    const opponents = createOpponents({
      env: VALID_ENV,
      fetchImpl: async () =>
        makeChatResponse(
          JSON.stringify({
            replies: [
              { text: '薯片袋子一捏就响！', detail: '赶紧塞进了桌洞里' },
              { text: '薯片袋子一捏就响', detail: '我假装低头系鞋带' },
            ],
          }),
        ),
    });

    const result = await opponents.generate(opponents.bank[0]);
    assert.equal(result.source, 'mixed');
    assert.equal(result.pairs.length, 2);
    assert.equal(result.pairs[0].text, '薯片袋子一捏就响！');
    assert.notEqual(result.pairs[1].text, '薯片袋子一捏就响');
  });

  it('enforces shared deadline timeoutMs, aborts slow fetches, and returns preset promptly', async () => {
    let aborted = false;
    const opponents = createOpponents({
      env: VALID_ENV,
      timeoutMs: 45,
      fetchImpl: async (_url, init) => {
        init.signal?.addEventListener('abort', () => {
          aborted = true;
        });
        await delayWithSignal(400, init.signal);
        return makeChatResponse(JSON.stringify({ replies: [{ text: '迟到了', detail: '晚了' }] }));
      },
    });

    const t0 = Date.now();
    const result = await opponents.generate(opponents.bank[0]);
    const elapsed = Date.now() - t0;

    assert.equal(aborted, true);
    assert.equal(result.source, 'preset');
    assert.equal(result.pairs.length, 2);
    assert.ok(elapsed < 350, `timeout took too long: ${elapsed}ms`);
  });

  it('aborts downstream fetches immediately on external AbortController.abort() and cleans up listeners', async () => {
    let aborted = false;
    const controller = new AbortController();

    const opponents = createOpponents({
      env: VALID_ENV,
      timeoutMs: 500,
      fetchImpl: async (_url, init) => {
        init.signal?.addEventListener('abort', () => {
          aborted = true;
        });
        await delayWithSignal(300, init.signal);
        return makeChatResponse(JSON.stringify({ replies: [{ text: '不会被采用', detail: '取消了' }] }));
      },
    });

    const p = opponents.generate(opponents.bank[0], controller.signal);
    setTimeout(() => controller.abort(new Error('phase ended')), 15);
    const result = await p;

    assert.equal(aborted, true);
    assert.equal(result.source, 'preset');
    assert.equal(result.pairs.length, 2);
  });

  it('handles malformed OpenAI response envelopes and malformed question input without throwing, and exposes immutable 72-question bank', async () => {
    const opponents = createOpponents({
      env: VALID_ENV,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        async json() {
          return { choices: [{ message: { content: null } }] };
        },
      }),
    });

    assert.equal(opponents.bank.length, 72);
    assert.ok(Object.isFrozen(opponents.bank));

    const r1 = await opponents.generate(opponents.bank[0]);
    assert.equal(r1.source, 'preset');
    assert.equal(r1.pairs.length, 2);

    const r2 = await opponents.generate(null);
    assert.equal(r2.source, 'preset');
    assert.equal(r2.pairs.length, 2);
  });
});
