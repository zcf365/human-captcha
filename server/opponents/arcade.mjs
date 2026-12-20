/**
 * v4 Party Arcade Module for Human CAPTCHA:
 * - Roleplay Masks (8 hilarious personas for `variant: 'roleplay'`)
 * - Telepathy Mind-Sync Question Bank (`t01`-`t08`, 8 distinct replies each) + Sync/Clash Detector
 * - Rule Challenge Overlays (`ban_char`, `exact_6`, `sarcasm`, `question_only`) + Compliance Checker
 * - Anonymous Live Danmaku Reactions (`REACTION_PRESETS`)
 * - Reveal Party Wheel (`PARTY_WHEEL_ITEMS`)
 */

export const ROLEPLAY_MASKS = Object.freeze([
  { id: 'cat', name: '高冷傲娇的猫', badge: '🐱 傲娇猫主子', rule: '用高傲猫咪的视角作答，觉得人类大惊小怪，偶尔暴露对罐头/纸箱的执念' },
  { id: 'ancient', name: '刚穿越来的古代书生', badge: '📜 穿越书生', rule: '带点古风文言感（如“在下”“甚是离奇”），但混入现代日常反差感' },
  { id: 'alien', name: '假装人类的外星观察员', badge: '👽 外星卧底', rule: '用一本正经的田野调查口吻描述人类日常（比如把吃饭叫“补充碳水燃料”）' },
  { id: 'ceo', name: '极度社恐的霸道总裁', badge: '🕶️ 社恐霸总', rule: '嘴上硬装霸气冷酷放狠话，字里行间却藏不住社恐尴尬和小心翼翼' },
  { id: 'auntie', name: '热心嘴碎的东北大姨', badge: '🧣 热心大姨', rule: '极其热情接地气，说话自带热乎劲儿，动不动关心吃没吃饱、穿没穿暖' },
  { id: 'coder', name: '连熬三夜的崩溃程序员', badge: '💻 崩溃码农', rule: '满脑子需求、Bug、冰美式和“重启试试”，把生活小事类比成系统故障' },
  { id: 'detective', name: '过度推理的侦探迷', badge: '🔍 戏精侦探', rule: '把鸡毛蒜皮的小事当成惊天密室悬案来分析，张口就是“真相只有一个”的架势' },
  { id: 'slacker', name: '极度敷衍的佛系咸鱼', badge: '🐟 佛系咸鱼', rule: '能躺绝不坐、懒得废话，用极其平静摆烂的语气面对一切离谱事' },
]);

export const CHALLENGE_MODES = Object.freeze({
  none: {
    id: 'none',
    label: '无特殊约束',
    short: '常规',
    desc: '自由发挥，1–40 字任意回答',
    aiRule: '',
  },
  ban_char: {
    id: 'ban_char',
    label: '🚫 禁字令（禁「我/的/了」）',
    short: '禁我/的/了',
    desc: '第一轮回答严禁出现「我」「的」「了」三个字！',
    aiRule: '第一轮 text 中绝对禁止出现「我」「的」「了」这三个汉字（一个都不能有！）',
    bannedChars: ['我', '的', '了'],
  },
  exact_6: {
    id: 'exact_6',
    label: '🔢 六字真言（刚好 6 字）',
    short: '刚好 6 字',
    desc: '第一轮回答（不含标点空格）必须不多不少刚好 6 个字！',
    aiRule: '第一轮 text 必须不多不少刚好 6 个汉字（不要加标点符号）',
    exactLength: 6,
  },
  sarcasm: {
    id: 'sarcasm',
    label: '🙃 阴阳反话模式',
    short: '反话模式',
    desc: '必须正话反说，或者用夸张的阴阳怪气口吻回答！',
    aiRule: '第一轮 text 必须用正话反说或幽默的阴阳怪气反讽口吻来表达，不能老老实实直说',
  },
  question_only: {
    id: 'question_only',
    label: '❓ 只能用反问句',
    short: '只能反问',
    desc: '第一轮回答必须是一句反问句，以问号「？」结尾！',
    aiRule: '第一轮 text 必须是一句带情绪的反问句，并且严格以中文问号「？」结尾',
  },
});

export const VALID_CHALLENGES = new Set(['none', 'random', 'ban_char', 'exact_6', 'sarcasm', 'question_only']);

export const REACTION_PRESETS = Object.freeze([
  { id: 'laugh', emoji: '😂', text: '笑死我了' },
  { id: 'ai', emoji: '🤖', text: '绝对是AI!' },
  { id: 'sus', emoji: '🤨', text: '太可疑了' },
  { id: 'fire', emoji: '🔥', text: '演得太像' },
  { id: 'innocent', emoji: '😱', text: '冤枉啊!' },
]);

export const REACTION_MAP = Object.freeze(Object.fromEntries(REACTION_PRESETS.map((r) => [r.id, r])));

export const PARTY_WHEEL_ITEMS = Object.freeze([
  '🎤 用「AI 客服」的礼貌机械语气，向全场人真诚道歉 10 秒钟！',
  '📻 用「新闻联播播音腔」把你刚才第一轮写的回答深情朗读一遍！',
  '🎭 现场模仿刚才骗过你的那张 AI 口供，加上动作演一遍！',
  '🗣️ 真心话时间：选在场任意一个人，由 TA 问你一个必须说实话的问题！',
  '🚫 下一局特权：你可以为全场指定下一局开启「禁字令（禁我/的/了）」或「刚好 6 字」！',
  '👏 彩虹屁挑战：用 15 秒不带重复地夸一夸刚才最冤枉的那位真人玩家！',
  '🤖 图灵自证：用 3 秒钟说出 3 样你现在冰箱/桌面上的真实物品证明你是人类！',
  '🐱 角色附体：下一轮聊天前 1 分钟，你说话结尾必须带一个「喵」或「收到，人类」！',
  '🥤 现场福利：输家/认错最多的人负责给赢家倒杯水或递个零食！',
  '📱 表情包对决：向在场所有人展示你微信最近用过的第一个表情包并解释语境！',
  '⚡ 极速二选一：如果以后只能保留「空调」和「Wi-Fi」二选一，3 秒内作答并辩护！',
  '🏆 反转豁免：恭喜抽到安全签！指定任意另一位玩家代替你再转一次！',
]);

/**
 * Validate whether a Round 1 text obeys the active challenge overlay.
 */
export function checkChallengeCompliance(challengeId, rawText) {
  const text = String(rawText || '').trim();
  if (!challengeId || challengeId === 'none' || !text) {
    return { ok: true, hint: '' };
  }
  if (challengeId === 'ban_char') {
    const hits = ['我', '的', '了'].filter((ch) => text.includes(ch));
    if (hits.length > 0) {
      return { ok: false, hint: `破戒啦！包含了禁字：${hits.join('、')}` };
    }
    return { ok: true, hint: '完美避开「我/的/了」✓' };
  }
  if (challengeId === 'exact_6') {
    const core = text.replace(/[\p{P}\s]+/gu, '');
    const len = [...core].length;
    if (len !== 6) {
      return { ok: false, hint: `当前有效字数 ${len} 字（需刚好 6 字）` };
    }
    return { ok: true, hint: '刚好 6 字 ✓' };
  }
  if (challengeId === 'question_only') {
    if (!/[?？]$/.test(text)) {
      return { ok: false, hint: '请用反问句并以问号「？」结尾' };
    }
    return { ok: true, hint: '反问句达标 ✓' };
  }
  return { ok: true, hint: '保持反话/阴阳口吻即可 ✓' };
}

/**
 * Normalize text into core Chinese/alphanumeric tokens for Telepathy Mind-Sync comparison.
 */
function extractCoreTerm(str) {
  return String(str || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, '')
    .replace(/^(?:必须是|肯定是|绝对是|当然是|一定是|大概是|好像是|就是|应该是|想吃|想要|最怕|最爱|一只|一杯|一碗|一个|一份|冰镇|冰的|热的)/g, '')
    .replace(/(?:吧|呀|啊|呢|了|哦|嘛|哈哈|哈哈哈)$/g, '');
}

function termsMatch(aRaw, bRaw) {
  const a = extractCoreTerm(aRaw);
  const b = extractCoreTerm(bRaw);
  if (!a || !b || a.length < 1 || b.length < 1) return false;
  if (a === b) return true;
  // Substring overlap when shorter term is >= 2 chars (e.g. "西瓜" vs "冰西瓜", "烧烤" vs "路边烧烤")
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if ([...shorter].length >= 2 && longer.includes(shorter)) return true;
  // Shared 2-char bigram overlap for short telepathy phrases
  if ([...a].length >= 2 && [...b].length >= 2 && [...a].length <= 10 && [...b].length <= 10) {
    const charsA = [...a];
    for (let i = 0; i < charsA.length - 1; i += 1) {
      const bi = charsA[i] + charsA[i + 1];
      if (b.includes(bi)) return true;
    }
  }
  return false;
}

/**
 * Detect Human↔Human telepathy syncs AND hilarious Human↔AI mind-clashes!
 */
export function computeTelepathyMatches(room) {
  const activeSeats = Array.isArray(room.activeSeats) ? room.activeSeats : [];
  const entries = activeSeats
    .map((seat) => ({
      seat,
      role: room.seats?.[seat]?.role || 'human',
      text: room.seats?.[seat]?.text || '',
    }))
    .filter((e) => e.text && !e.text.startsWith('（超时'));

  const humanSyncPairs = [];
  const humanBotClashes = [];

  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const a = entries[i];
      const b = entries[j];
      if (!termsMatch(a.text, b.text)) continue;
      if (a.role === 'human' && b.role === 'human') {
        humanSyncPairs.push({ seats: [a.seat, b.seat], texts: [a.text, b.text] });
      } else if (a.role !== b.role) {
        const human = a.role === 'human' ? a : b;
        const bot = a.role === 'bot' ? a : b;
        humanBotClashes.push({ humanSeat: human.seat, botSeat: bot.seat, humanText: human.text, botText: bot.text });
      }
    }
  }

  return {
    humanSyncPairs,
    humanBotClashes,
    syncCount: humanSyncPairs.length,
    clashCount: humanBotClashes.length,
  };
}

/**
 * 8 Dedicated Telepathy Mind-Sync Prompts (t01-t08), each with 8 unique short replies!
 */
export const TELEPATHY_QUESTIONS = Object.freeze([
  {
    id: 't01',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】说到夏天，你脑海里第一个蹦出来的词或东西？',
    followUp: '如果这玩意儿今年夏天突然消失了，你打算拿啥替代？',
    pairs: [
      { text: '冰西瓜', detail: '只能啃冻葡萄或者狂炫绿豆冰沙顶着了' },
      { text: '空调', detail: '抱着电风扇加湿毛巾，或者直接去商场蹭凉' },
    ],
    clumsyPairs: [
      { text: '肯定是冰阔落加冰块啊', detail: '没有的话就喝冰镇酸梅汤吧，虽然差点意思' },
      { text: '晚上嗡嗡响的大蚊子', detail: '那我简直求之不得，完全不需要替代品哈哈' },
    ],
    extraBots: [
      { text: '冰美式', detail: '改喝冰红茶续命，反正得是冰的带点劲' },
      { text: '电风扇', detail: '买把大蒲扇手动摇，顺便练练臂力' },
      { text: '小龙虾', detail: '那就换烤生蚝配毛豆，夜宵摊不能没灵魂' },
      { text: '大太阳', detail: '每天阴天吹微风不是挺爽的，干嘛要替代' },
    ],
  },
  {
    id: 't02',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】凌晨两点突然饿醒，脑子里第一个飘过的夜宵？',
    followUp: '吃它的时候，你觉得绝对不能少哪样灵魂配料或搭档？',
    pairs: [
      { text: '泡面', detail: '必须窝个溏心蛋，再配一根淀粉肠' },
      { text: '烧烤', detail: '冰啤酒或者冰可乐，少了就觉得干巴' },
    ],
    clumsyPairs: [
      { text: '刚出锅的炸鸡汉堡', detail: '必须挤满番茄酱，再来一杯去冰可乐' },
      { text: '楼下小摊的烤冷面', detail: '一定要多放酸甜酱，再加个蛋和卫龙辣条' },
    ],
    extraBots: [
      { text: '螺蛳粉', detail: '腐竹和酸笋必须加双份，闻着就上头' },
      { text: '小馄饨', detail: '多撒点紫菜虾皮，淋两滴香醋和辣椒油' },
      { text: '炒粉', detail: '锅气要足，再配一瓶冰镇豆奶绝杀' },
      { text: '关东煮', detail: '萝卜和魔芋丝是底线，最后必须喝热汤' },
    ],
  },
  {
    id: 't03',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】逛便利店或超市，最容易顺手多拿的一样东西？',
    followUp: '明明本来没打算买，你是被哪一点瞬间拿捏的？',
    pairs: [
      { text: '薯片', detail: '正好看到出了个没见过的新奇限定口味' },
      { text: '酸奶', detail: '冷柜上面贴了个买二送一的黄色大标签' },
    ],
    clumsyPairs: [
      { text: '收银台旁边的口香糖', detail: '排队结账太无聊了，手就自己伸过去了' },
      { text: '一瓶新品果味饮料', detail: '包装配色实在太好看了，盲买试试踩不踩雷' },
    ],
    extraBots: [
      { text: '湿巾', detail: '总觉得包里好像快用完了，囤一包安心' },
      { text: '辣条', detail: '路过零食架突然馋虫上脑，心想就吃一小包' },
      { text: '冰淇淋', detail: '冰柜就在出口处，不拿一根感觉白来了' },
      { text: '面包', detail: '想着明天早上能当早饭，结果当晚就拆了' },
    ],
  },
  {
    id: 't04',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】选一个最想拥有的懒人超能力？',
    followUp: '拿到这个能力的第一天，你最先拿它干嘛？',
    pairs: [
      { text: '瞬间移动', detail: '早上多睡四十分钟，卡点前一秒闪现到教室或工位' },
      { text: '时间暂停', detail: '先把今天欠下的觉一口气补满十二个小时' },
    ],
    clumsyPairs: [
      { text: '隔空取物', detail: '冬天窝在被窝里直接隔空关灯拿手机充电线' },
      { text: '吃啥都不胖', detail: '先去自助餐和甜品店从头到尾横扫一遍再说' },
    ],
    extraBots: [
      { text: '分身术', detail: '派一个去上班上课，本体在家安心打游戏' },
      { text: '一键打扫', detail: '打个响指把满屋子快递盒和脏衣服全归位' },
      { text: '读心术', detail: '先听听老板今天到底想不想让我早点下班' },
      { text: '秒睡开关', detail: '晚上十一点准时一键关机，彻底告别失眠' },
    ],
  },
  {
    id: 't05',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】周末补觉时，最容易把你瞬间气醒的声音？',
    followUp: '被吵醒那一秒，你的第一动作是什么？',
    pairs: [
      { text: '楼上电钻装修', detail: '把枕头死死捂在耳朵上，祈祷它三秒后停' },
      { text: '忘记关的工作日闹钟', detail: '摸黑一巴掌拍掉，嘴里骂自己昨晚忘关了' },
    ],
    clumsyPairs: [
      { text: '窗外大喇叭收废品', detail: '翻个身把被子蒙过头顶，假装自己还在梦里' },
      { text: '微信语音连环震动', detail: '眯着一只眼扫一眼是谁，不紧急直接静音' },
    ],
    extraBots: [
      { text: '楼下广场舞', detail: '默默起身把窗户反锁，顺便看一眼才几点' },
      { text: '快递外卖电话', detail: '清两下嗓子假装自己早就醒了，说放门口' },
      { text: '蚊子贴耳嗡嗡叫', detail: '猛地坐起来开灯，跟它展开殊死搏斗' },
      { text: '窗外突然刮大风摔门', detail: '心脏猛跳两下，原地发呆五秒确认没事' },
    ],
  },
  {
    id: 't06',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】突然天降一万块且必须在今晚花光，你第一个买啥？',
    followUp: '买完之后，你会第一个发消息向谁炫耀？',
    pairs: [
      { text: '换台新手机', detail: '发个开箱照甩进熟人群，配文随便买的' },
      { text: '订张机票直接去玩', detail: '直接把行程截图发给最好的搭子问走不走' },
    ],
    clumsyPairs: [
      { text: '先把购物车全清空了', detail: '先不告诉别人，等快递堆满门口拍张大合照' },
      { text: '请全家或朋友吃顿顶级大餐', detail: '立刻拉个小群喊大家今晚别吃饭我买单' },
    ],
    extraBots: [
      { text: '买台顶配电脑或游戏机', detail: '发给开黑群兄弟们，让他们今晚见识下高帧率' },
      { text: '买金豆豆或金条', detail: '发给我妈看，顺便证明我终于学会理财了' },
      { text: '把房租水电先交满', detail: '谁也不炫耀，自己偷偷开心三个月不用愁' },
      { text: '买张超贵人体工学椅', detail: '发条朋友圈感叹，打工人终于对腰好点了' },
    ],
  },
  {
    id: 't07',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】说一样你这辈子最抗拒的食物或食材？',
    followUp: '在聚餐桌上躲不开它时，你怎么体面避雷？',
    pairs: [
      { text: '香菜', detail: '提前默默拿筷子把表面那层拨到碗边上' },
      { text: '苦瓜', detail: '笑着说最近上火吃不得太寒的，赶紧夹别的菜' },
    ],
    clumsyPairs: [
      { text: '折耳根', detail: '闻到味就礼貌退后半步，专攻离它最远那盘' },
      { text: '肥肉', detail: '假装在控脂减肥，偷偷把肥的那半边留盘底' },
    ],
    extraBots: [
      { text: '榴莲', detail: '屏住呼吸微笑说你们多吃，我去倒杯水' },
      { text: '胡萝卜', detail: '每次吃盖饭都像做手术一样精准挑得干干净净' },
      { text: '芹菜', detail: '只夹旁边的肉丝，装作根本没看见绿色的' },
      { text: '内脏', detail: '直接坦白我不吃这个，顺手转盘给爱吃的朋友' },
    ],
  },
  {
    id: 't08',
    format: 'text',
    category: 'telepathy',
    question: '【心灵感应】放假宅家一整天，除了睡觉你最杀时间的一件事？',
    followUp: '干完抬头一看表，通常已经到了什么离谱点？',
    pairs: [
      { text: '刷短视频', detail: '觉得才刷十分钟，结果天都彻底黑透了' },
      { text: '打游戏', detail: '说好赢一把就停，结果直接干到凌晨两点' },
    ],
    clumsyPairs: [
      { text: '追剧看番', detail: '连看了八集，肚子咕咕叫才发现晚饭早过了' },
      { text: '瘫在床上看小说', detail: '屏幕弹出低电量提示，一看居然下午五点了' },
    ],
    extraBots: [
      { text: '挑外卖选吃什么', detail: '滑了四十分钟软件，最后还是点了楼下盖饭' },
      { text: '听歌发呆放空', detail: '歌单循环了两轮，才发现午后太阳都晒屁股了' },
      { text: '逛购物软件比价', detail: '加了一堆东西进购物车，天黑了啥也没买' },
      { text: '拼乐高或整理房间', detail: '越理越乱停不下来，搞完腰都直不起来了' },
    ],
  },
]);
