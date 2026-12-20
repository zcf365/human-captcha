import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  MAX_DETAIL_CODEPOINTS,
  MAX_TEXT_CODEPOINTS,
  countCodePoints,
  createReadonlyBankCopy,
  validateQuestionBank,
} from '../../server/opponents/bank.mjs';
import {
  normalizeForDedup,
  pairsConflict,
  parseAndValidateModelOutput,
  resolveGeneratedPairs,
  validateReplyField,
} from '../../server/opponents/filter.mjs';
import {
  PERSONAS,
  SYSTEM_PROMPT,
  buildChatRequestBody,
} from '../../server/opponents/prompts.mjs';

const RAW_QUESTIONS = JSON.parse(
  readFileSync(new URL('../../server/opponents/questions.json', import.meta.url), 'utf8'),
);

describe('question bank management and validation', () => {
  it('loads all 16 questions matching questions.json with valid structure and code point bounds', () => {
    const bank = createReadonlyBankCopy();
    assert.equal(bank.length, 16);
    assert.deepEqual(bank, RAW_QUESTIONS);

    const seenIds = new Set();
    const seenQuestions = new Set();
    for (let i = 0; i < bank.length; i += 1) {
      const q = bank[i];
      assert.equal(q.id, `q${String(i + 1).padStart(2, '0')}`);
      assert.ok(q.question.trim().length > 0);
      assert.ok(q.followUp.trim().length > 0);
      assert.equal(q.pairs.length, 2);
      seenIds.add(q.id);
      seenQuestions.add(q.question);

      for (const pair of q.pairs) {
        assert.ok(countCodePoints(pair.text) >= 1 && countCodePoints(pair.text) <= MAX_TEXT_CODEPOINTS);
        assert.ok(countCodePoints(pair.detail) >= 1 && countCodePoints(pair.detail) <= MAX_DETAIL_CODEPOINTS);
        // All bundled presets must also pass the live reply filter without false positives.
        assert.equal(validateReplyField(pair.text, MAX_TEXT_CODEPOINTS), pair.text, `preset text failed filter: ${q.id}`);
        assert.equal(validateReplyField(pair.detail, MAX_DETAIL_CODEPOINTS), pair.detail, `preset detail failed filter: ${q.id}`);
      }
    }

    assert.equal(seenIds.size, 16);
    assert.equal(seenQuestions.size, 16);
  });

  it('returns deeply frozen bank copies that cannot be mutated to pollute the bank', () => {
    const bank1 = createReadonlyBankCopy();
    const bank2 = createReadonlyBankCopy();
    const originalText = bank1[0].pairs[0].text;

    assert.notEqual(bank1, bank2);
    assert.ok(Object.isFrozen(bank1));
    assert.ok(Object.isFrozen(bank1[0]));
    assert.ok(Object.isFrozen(bank1[0].pairs));
    assert.ok(Object.isFrozen(bank1[0].pairs[0]));

    assert.throws(() => {
      // @ts-ignore testing runtime immutability
      bank1.push({});
    }, TypeError);
    assert.throws(() => {
      // @ts-ignore testing runtime immutability
      bank1[0].question = 'tampered';
    }, TypeError);
    assert.throws(() => {
      // @ts-ignore testing runtime immutability
      bank1[0].pairs[0].text = 'tampered';
    }, TypeError);

    assert.equal(bank1[0].pairs[0].text, originalText);
    assert.equal(bank2[0].pairs[0].text, originalText);
  });

  it('rejects malformed banks during structural validation', () => {
    assert.throws(() => validateQuestionBank({}), /array/i);
    assert.throws(() => validateQuestionBank(RAW_QUESTIONS.slice(0, 15)), /16/);

    const badPairsLen = structuredClone(RAW_QUESTIONS);
    badPairsLen[0].pairs = [badPairsLen[0].pairs[0]];
    assert.throws(() => validateQuestionBank(badPairsLen), /2 preset pairs/i);

    const tooLongText = structuredClone(RAW_QUESTIONS);
    tooLongText[0].pairs[0].text = '字'.repeat(41);
    assert.throws(() => validateQuestionBank(tooLongText), /text/i);

    const tooLongDetail = structuredClone(RAW_QUESTIONS);
    tooLongDetail[0].pairs[1].detail = '字'.repeat(31);
    assert.throws(() => validateQuestionBank(tooLongDetail), /detail/i);

    const dupId = structuredClone(RAW_QUESTIONS);
    dupId[1].id = dupId[0].id;
    assert.throws(() => validateQuestionBank(dupId), /Duplicate question id/i);
  });
});

describe('prompts and persona isolation', () => {
  it('defines distinct personas following 05-bots.md and never embeds question.pairs or extraneous data', () => {
    assert.equal(PERSONAS.length, 6);
    assert.equal(new Set(PERSONAS.map((p) => p.id)).size, 6);
    assert.notEqual(PERSONAS[0].stylePrompt, PERSONAS[1].stylePrompt);
    assert.match(SYSTEM_PROMPT, /真实普通人玩家|虚构玩家/);
    assert.match(SYSTEM_PROMPT, /40/);
    assert.match(SYSTEM_PROMPT, /30/);
    assert.match(PERSONAS[0].stylePrompt, /细节/);
    assert.match(PERSONAS[1].stylePrompt, /自嘲/);

    const pollutedQuestion = {
      ...structuredClone(RAW_QUESTIONS[0]),
      roomCode: '998877',
      seat: 'C',
      playerAnswer: '真人悄悄写的秘密内容',
      contact: '13800138000',
      sessionToken: 'secret-token-xyz',
    };

    for (const persona of PERSONAS) {
      const body = buildChatRequestBody({
        model: 'demo-model',
        persona,
        question: pollutedQuestion,
      });

      assert.equal(body.model, 'demo-model');
      assert.ok(body.temperature >= 0.8 && body.temperature <= 1.0);
      assert.ok(body.max_tokens >= 180);
      assert.equal(body.messages.length, 2);
      assert.equal(body.messages[0].role, 'system');
      assert.equal(body.messages[1].role, 'user');

      const serialized = JSON.stringify(body);
      assert.ok(serialized.includes(RAW_QUESTIONS[0].question));
      assert.ok(serialized.includes(RAW_QUESTIONS[0].followUp));

      // Must NEVER include preset pairs or any player/room/session info.
      for (const pair of RAW_QUESTIONS[0].pairs) {
        assert.ok(!serialized.includes(pair.text), 'prompt leaked preset text');
        assert.ok(!serialized.includes(pair.detail), 'prompt leaked preset detail');
      }
      assert.ok(!serialized.includes('998877'));
      assert.ok(!serialized.includes('真人悄悄写的秘密内容'));
      assert.ok(!serialized.includes('13800138000'));
      assert.ok(!serialized.includes('secret-token-xyz'));
    }
  });
});

describe('strict JSON parsing, content filtering, and deduplication', () => {
  it('accepts valid strict JSON and exact code point limits including emojis', () => {
    const valid = parseAndValidateModelOutput(
      JSON.stringify({
        text: '微信群名后边跳出来两百多人，我手抖了',
        detail: '我妈发了个问号过来',
      }),
    );
    assert.deepEqual(valid, {
      text: '微信群名后边跳出来两百多人，我手抖了',
      detail: '我妈发了个问号过来',
    });

    // Natural everyday phrases must not trigger false positives
    const naturalAccepted = [
      { text: 'QQ群里突然安静了三秒', detail: '我赶紧发了个猫猫表情' },
      { text: '100块钱买了两斤苹果', detail: '老板说v2.0新称很准' },
      { text: 'A班老师走过来敲了敲桌子', detail: '我把手机塞进抽屉了' },
    ];
    for (const item of naturalAccepted) {
      assert.deepEqual(parseAndValidateModelOutput(JSON.stringify(item)), item);
    }

    // Exact code point boundary: 40 emojis (80 UTF-16 code units, 40 Unicode code points) & 30 emojis
    const exactEmoji = parseAndValidateModelOutput(
      JSON.stringify({
        text: '😀'.repeat(40),
        detail: '😅'.repeat(30),
      }),
    );
    assert.ok(exactEmoji);
    assert.equal(countCodePoints(exactEmoji.text), 40);
    assert.equal(countCodePoints(exactEmoji.detail), 30);
  });

  it('rejects malformed JSON, missing/extra keys, and non-strings while unwrapping fenced JSON cleanly', () => {
    const badInputs = [
      null,
      undefined,
      123,
      '',
      '   ',
      'not json',
      '[]',
      'null',
      '"hello"',
      '{"text":"只有第一句"}',
      '{"detail":"只有第二句"}',
      '{"text":123,"detail":"数字不行"}',
      '{"text":"第一句","detail":"第二句","extra":"多余说明"}',
    ];

    for (const input of badInputs) {
      assert.equal(parseAndValidateModelOutput(input), null, `expected rejection for: ${String(input)}`);
    }

    // Markdown-fenced strict JSON is cleanly unwrapped
    assert.deepEqual(
      parseAndValidateModelOutput('```json\n{"text":"我吃薯片","detail":"塞桌洞了"}\n```'),
      { text: '我吃薯片', detail: '塞桌洞了' },
    );
  });

  it('filters empty, control chars, URLs, contacts, prefixes, AI self-disclosure, and profanity; enforces length caps', () => {
    // Strict validateReplyField rejects overlong strings; model parser clamps gracefully
    assert.equal(validateReplyField('字'.repeat(41), MAX_TEXT_CODEPOINTS), null);
    assert.equal(validateReplyField('😀'.repeat(41), MAX_TEXT_CODEPOINTS), null);
    const clamped = parseAndValidateModelOutput(JSON.stringify({ text: '字'.repeat(45), detail: '后来塞抽屉里了' }));
    assert.equal(countCodePoints(clamped.text), 40);

    const rejectedTexts = [
      '',
      '   ',
      '。。。！？',
      '带空字符\u0000测试',
      '带控制符\u001b测试',
      '点击 https://example.com 看详情',
      '打开 http://test.cn/abc',
      '去 www.baidu.com 查一下',
      '直接看 example.com 就行',
      '打开 news.baidu.com 看看',
      '转发 mp.weixin.qq.com/s/123',
      '联系我 13800138000',
      '电话 139-1234-5678 打给我',
      '发邮件到 demo@example.com',
      '加我微信 abc12345 细聊',
      '微信号是 test_888',
      '微信zhangsan99',
      'QQ12345678',
      '加我QQ号 123456789',
      'vx: my_handle_99',
      '留个联系方式吧',
      '甲：塑料袋突然响了',
      '乙：其实我藏起来了',
      '回答：我赶紧吞下去了',
      '第一句：吸管响了',
      'AI: 我正在吃饼干',
      '机器人：我在吃糖',
      '玩家A：把袋子捏扁了',
      '```塑料袋响了```',
      '**塑料袋响了**',
      '作为AI我不会偷吃东西',
      '我是AI，没有上过课',
      '作为人工智能我只能编一个',
      '我只是一个大语言模型',
      '语言模型没吃过零食',
      'ChatGPT觉得薯片最响',
      '我是Claude助手',
      'Gemini来回答这道题',
      '机器人助手不会吃东西',
      '虚拟助手没有同桌',
      '你个傻逼别说话了',
      '草泥马太吵了',
      '这是色情内容',
      'fuck this class',
    ];

    for (const bad of rejectedTexts) {
      assert.equal(
        parseAndValidateModelOutput(JSON.stringify({ text: bad, detail: '后来塞抽屉里了' })),
        null,
        `expected text to be filtered: ${JSON.stringify(bad)}`,
      );
    }

    // Detail > 30 code points rejected
    assert.equal(validateReplyField('字'.repeat(31), MAX_DETAIL_CODEPOINTS), null);
    const clampedDetail = parseAndValidateModelOutput(
      JSON.stringify({ text: '塑料袋响了一下', detail: '字'.repeat(35) }),
    );
    assert.equal(countCodePoints(clampedDetail.detail), 30);
    assert.equal(validateReplyField('😀'.repeat(31), MAX_DETAIL_CODEPOINTS), null);
    const clampedEmojiDetail = parseAndValidateModelOutput(
      JSON.stringify({ text: '塑料袋响了一下', detail: '😀'.repeat(31) }),
    );
    assert.equal(countCodePoints(clampedEmojiDetail.detail), 30);
  });

  it('normalizes punctuation/whitespace/case for deduplication and resolves fallbacks accurately', () => {
    assert.equal(normalizeForDedup('老师说，最后一排！'), normalizeForDedup('老师说 最后一排。'));
    assert.equal(normalizeForDedup('选 C～'), normalizeForDedup('选c!'));

    const presetPairs = [
      { text: '预设一首句。', detail: '预设一追问！' },
      { text: '预设二首句', detail: '预设二追问' },
    ];

    assert.equal(
      pairsConflict({ text: '预设一首句', detail: '不一样' }, presetPairs[0]),
      true,
    );
    assert.equal(
      pairsConflict({ text: '不一样', detail: '预设一追问' }, presetPairs[0]),
      true,
    );
    assert.equal(
      pairsConflict({ text: '全新首句', detail: '全新追问' }, presetPairs[0]),
      false,
    );

    // Conflict with preset[1] when slot 1 fails -> picks preset[0] instead
    const mixed = resolveGeneratedPairs(
      [{ text: '预设二首句！', detail: '独特追问' }, null],
      presetPairs,
    );
    assert.equal(mixed.source, 'mixed');
    assert.deepEqual(mixed.pairs, [
      { text: '预设二首句！', detail: '独特追问' },
      { text: '预设一首句。', detail: '预设一追问！' },
    ]);

    // Conflicts with BOTH presets -> full preset fallback
    const fullFallback = resolveGeneratedPairs(
      [{ text: '预设一首句', detail: '预设二追问！' }, null],
      presetPairs,
    );
    assert.equal(fullFallback.source, 'preset');
    assert.deepEqual(fullFallback.pairs, presetPairs);
  });
});
