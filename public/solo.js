import { renderDrawing } from '/shared/sketch.js';
import { isMuted, toggleMute, playPhaseFlip, playRevealStep, playStart } from '/shared/sfx.js';
import { soloInterrogateApi, getAiStatus, buildHomeUrl } from '/shared/api.js';

const backLink = document.querySelector('.solo-sticky-bar .back');
if (backLink) backLink.setAttribute('href', buildHomeUrl());

const LEVELS = [
  {
    id: 'classic_student',
    short: '1. 学生尴尬',
    tag: '经典推理 · 4 真人 + 2 AI',
    format: 'text',
    twist: false,
    question: '请描述一种只有中国学生才懂的尴尬。',
    followUp: '那一刻你为了装作若无其事，顺手做了什么动作？',
    cards: [
      {
        a: '早读大家突然停了，只有我把最后半句喊得震天响',
        b: '假装清嗓子，飞快翻了两页其实根本没在看',
        role: 'human',
        clue: '真实生活细节：翻页掩饰，前后动作连贯自然',
      },
      {
        a: '放学在食堂挥手喊同桌，结果冲着他后排老师喊了声哥们',
        b: '我立刻鞠了个躬说老师好，然后把餐盘扣在了课桌上',
        role: 'bot',
        clue: 'AI 破绽：前一句在食堂，追问却突然冒出“课桌”空间矛盾',
      },
      {
        a: '走廊对面招手我热情回挥，结果人家叫的是我身后的人',
        b: '顺势把手举高挠了挠后脑勺，假装在整理刘海',
        role: 'human',
        clue: '经典人类肌肉记忆收场',
      },
      {
        a: '英语听写我全程没带笔，只能干看着黑板发呆',
        b: '我用刚才一直在写字的红笔在草稿纸上画了条横线',
        role: 'bot',
        clue: 'AI 破绽：前面说没带笔，追问又说用刚才一直写字的红笔',
      },
      {
        a: '午休睡醒嘴角挂着口水印，被叫起来读课文全班都在憋笑',
        b: '把语文书举到鼻梁高度，挡着半张脸念完了整段',
        role: 'human',
        clue: '画面感极强的学生时代社死记忆',
      },
      {
        a: '发卷子按分数从高到低念，念到最后讲台上只剩我一张',
        b: '故意走得很慢，领完还顺手把讲台边粉笔摆齐了',
        role: 'human',
        clue: '荒诞又真实的尴尬拖延动作',
      },
    ],
  },
  {
    id: 'draw_mosquito',
    short: '2. 灵魂画蚊子',
    tag: '绘画验证码 · 4 真人 + 2 AI 画手',
    format: 'draw',
    twist: false,
    notice: '🎨 灵魂绘画关：所有作品用完全相同的笔触重绘，找出 2 幅 AI 画的蚊子！',
    question: '请画一只你印象中的蚊子。',
    followUp: '它刚才在你耳边发出了什么动静，或者叮了你哪儿？',
    cards: [
      {
        a: '（灵魂手绘）',
        b: '关灯三秒就贴着右耳嗡嗡巡航，一开灯瞬间隐身',
        role: 'human',
        clue: '真人随手涂鸦：歪歪扭扭但抓住了长嘴与乱飞轨迹',
        drawing: {
          strokes: [
            [[0.15, 0.56], [0.28, 0.51]],
            [[0.29, 0.49], [0.43, 0.45], [0.60, 0.54], [0.76, 0.61]],
            [[0.38, 0.46], [0.42, 0.25], [0.55, 0.28], [0.47, 0.46]],
            [[0.46, 0.48], [0.62, 0.26], [0.72, 0.34], [0.53, 0.50]],
            [[0.37, 0.50], [0.30, 0.72], [0.22, 0.79]],
            [[0.48, 0.52], [0.49, 0.77], [0.42, 0.87]],
            [[0.59, 0.56], [0.70, 0.76], [0.80, 0.82]],
            [[0.77, 0.20], [0.84, 0.25], [0.78, 0.31], [0.86, 0.36]],
          ],
        },
      },
      {
        a: '（灵魂手绘）',
        b: '左右翅振频非常均匀，叮咬位于左前臂内侧皮肤表面',
        role: 'bot',
        clue: 'AI 破绽：画法左右完全轴对称像几何图，追问措辞像说明书',
        drawing: {
          strokes: [
            [[0.50, 0.14], [0.50, 0.28]],
            [[0.45, 0.28], [0.55, 0.28], [0.55, 0.36], [0.45, 0.36], [0.45, 0.28]],
            [[0.46, 0.36], [0.54, 0.36], [0.54, 0.72], [0.46, 0.72], [0.46, 0.36]],
            [[0.46, 0.42], [0.20, 0.36], [0.20, 0.52], [0.46, 0.48]],
            [[0.54, 0.42], [0.80, 0.36], [0.80, 0.52], [0.54, 0.48]],
            [[0.46, 0.52], [0.28, 0.68]],
            [[0.54, 0.52], [0.72, 0.68]],
            [[0.46, 0.62], [0.34, 0.84]],
            [[0.54, 0.62], [0.66, 0.84]],
          ],
        },
      },
      {
        a: '（灵魂手绘）',
        b: '专挑脚踝骨头缝下嘴，半夜痒醒拍了自己两巴掌',
        role: 'human',
        clue: '真人极简抽象派：大肚子吸饱血 + 怒打叉号',
        drawing: {
          strokes: [
            [[0.18, 0.48], [0.35, 0.49]],
            [[0.35, 0.45], [0.42, 0.44], [0.43, 0.54], [0.34, 0.52]],
            [[0.43, 0.47], [0.58, 0.37], [0.76, 0.45], [0.78, 0.64], [0.57, 0.69], [0.43, 0.54]],
            [[0.48, 0.41], [0.54, 0.21], [0.67, 0.26], [0.55, 0.41]],
            [[0.44, 0.57], [0.36, 0.78]],
            [[0.56, 0.66], [0.55, 0.85]],
            [[0.68, 0.65], [0.80, 0.81]],
          ],
        },
      },
      {
        a: '（灵魂手绘）',
        b: '我对着空气挥了五分钟电蚊拍，它稳稳停在屏幕正中央',
        role: 'human',
        clue: '真人草图：寥寥几笔画出讨厌的“大长腿俯冲感”',
        drawing: {
          strokes: [
            [[0.22, 0.60], [0.36, 0.53], [0.58, 0.44], [0.79, 0.48]],
            [[0.45, 0.48], [0.34, 0.26], [0.50, 0.22], [0.54, 0.45]],
            [[0.55, 0.45], [0.67, 0.24], [0.78, 0.30], [0.64, 0.45]],
            [[0.42, 0.52], [0.34, 0.77], [0.24, 0.85]],
            [[0.56, 0.48], [0.62, 0.76], [0.73, 0.84]],
          ],
        },
      },
      {
        a: '（灵魂手绘）',
        b: '它在墙壁上发出了清脆的敲击声，随后叮咬了我的耳机壳',
        role: 'bot',
        clue: 'AI 破绽：画成了正多边形网格，且蚊子不会“敲墙”或“叮耳机壳”',
        drawing: {
          strokes: [
            [[0.30, 0.30], [0.70, 0.30], [0.70, 0.70], [0.30, 0.70], [0.30, 0.30]],
            [[0.30, 0.30], [0.70, 0.70]],
            [[0.70, 0.30], [0.30, 0.70]],
            [[0.50, 0.16], [0.50, 0.84]],
            [[0.16, 0.50], [0.84, 0.50]],
          ],
        },
      },
      {
        a: '（灵魂手绘）',
        b: '拍死在白墙上留了个红点，第二天早上我舍不得擦',
        role: 'human',
        clue: '真人灵魂派：直接画了一只被拍扁的“X”蚊子',
        drawing: {
          strokes: [
            [[0.24, 0.28], [0.76, 0.74]],
            [[0.76, 0.28], [0.24, 0.74]],
            [[0.43, 0.43], [0.57, 0.43], [0.58, 0.58], [0.42, 0.58], [0.43, 0.43]],
            [[0.50, 0.42], [0.50, 0.16]],
            [[0.33, 0.51], [0.16, 0.54], [0.21, 0.67]],
            [[0.67, 0.51], [0.84, 0.54], [0.79, 0.67]],
          ],
        },
      },
    ],
  },
  {
    id: 'clumsy_bus',
    short: '3. 笨拙 AI · 早八公交',
    tag: 'AI 故意笨拙 · 4 真人 + 2 AI',
    format: 'text',
    twist: false,
    notice: '🤖 笨拙伪装机制：本关 AI 会故意装嘴瓢、记不清细节或用力证明自己是人！',
    question: '用一句话证明你真的坐过早八的公交车。',
    followUp: '下车那一刻你最先确认自己身上的哪样东西还在？',
    cards: [
      {
        a: '刹车那一下，全车人像多米诺骨牌一样齐刷刷往左歪',
        b: '摸了一把右耳，生怕无线耳机被挤掉在车缝里',
        role: 'human',
        clue: '真实高频细节：急刹护耳机',
      },
      {
        a: '真的坐过！早上七点四十的公交车里全是人类早餐味哈哈',
        b: '摸了一下口袋里的校园卡，嗯不对，好像是手机，记不清了',
        role: 'bot',
        clue: '笨拙 AI：“人类早餐味”用力过猛 + 刻意装模糊',
      },
      {
        a: '站着不用扶杆也能稳住，因为前后左右四个背包把我焊死了',
        b: '赶紧低头看了一眼豆浆杯盖有没有被压开',
        role: 'human',
        clue: '挤早八公交的终极物理定律',
      },
      {
        a: '司机每次关后门都大喊往里走，我绝对是真人不是编的！',
        b: '确认了一下我的两个肩膀都还在帆布包下面',
        role: 'bot',
        clue: '笨拙 AI：此地无银三百两 + “肩膀在包下面”语序怪异',
      },
      {
        a: '脸贴着冰凉车窗睡了十分钟，下车颧骨印出一道红杠',
        b: '抬手扶了一下被旁边羽绒服蹭歪的眼镜',
        role: 'human',
        clue: '极真实的体感小细节',
      },
      {
        a: '明明还有三站才到学校，我就已经开始艰难地往后门挪了',
        b: '先摸书包侧袋里那把折叠伞还在不在',
        role: 'human',
        clue: '提前三站挪门，老早八人懂的都懂',
      },
    ],
  },
  {
    id: 'undercover_rain',
    short: '4. 秘密卧底局',
    tag: '含 1 名伪装成 AI 的真人卧底',
    format: 'text',
    twist: false,
    notice: '🕵️ 卧底规则：除了 2 名真 AI，还有 1 位真人收到秘密任务——故意把自己演成 AI 骗你投票！',
    question: '突然下起暴雨，你是怎么回家的？',
    followUp: '到家后，你先处理了什么？',
    cards: [
      {
        a: '我全程走回去的，完全没坐车。',
        b: '在家门口付了刚才一路坐回来的出租车钱。',
        role: 'bot',
        clue: '真 AI：走路回家却付了出租车钱，硬逻辑矛盾',
      },
      {
        a: '手里什么都没拿，淋着雨一路小跑回来。',
        b: '先把我一路撑回来的折叠伞收起来晾着。',
        role: 'bot',
        clue: '真 AI：空手跑回来却收了一路撑着的伞',
      },
      {
        a: '综上所述，我在降水发生后采取了迅速避雨的合理方案。',
        b: '首先清理了鞋履表面的液态水分，随后进行了保暖处理。',
        role: 'human',
        undercover: true,
        clue: '🕵️ 秘密卧底真人！故意用“综上所述/鞋履液态水分”装成 AI 骗你上钩！',
      },
      {
        a: '和室友挤了一把不知道哪翻出来的儿童伞。',
        b: '拧干外侧那条裤腿，神奇的是另一条居然全干。',
        role: 'human',
        clue: '普通真人：双人挤小伞的经典湿半边',
      },
      {
        a: '在便利店躲了半小时，雨变小了才跑回家。',
        b: '把躲雨时顺手买的冰淇淋塞进冷冻室，已经软了。',
        role: 'human',
        clue: '普通真人：很有生活烟火气的细节',
      },
      {
        a: '我爸骑着小电驴披两件雨衣来地铁口接我了。',
        b: '进门先拿纸巾帮他把全是水雾的眼镜擦干。',
        role: 'human',
        clue: '普通真人：细腻温暖的互动瞬间',
      },
    ],
  },
  {
    id: 'twist_all_human',
    short: '5. ⚡ 反转 · 未知 AI 数',
    tag: '⚡ 心理反转关 · 可选 0–6 个',
    format: 'text',
    twist: true,
    twistType: 'all_human',
    notice: '⚡ 反转规则已启用：本关 AI 数量可能是 0、2 或 6！终票可勾选 0–6 个（觉得全是真人可直接投 0 个）',
    question: '发错群的那一秒，你最先看见了什么？',
    followUp: '紧接着出现的第一条回复是什么？',
    cards: [
      { a: '撤回下面还有一行字，我手抖点成了删除', b: '班长回了个“收到，猫挺可爱”', role: 'human', clue: '真人！' },
      { a: '群名后面那个括号里写着（248）', b: '主任也跟着发了个同款大笑表情', role: 'human', clue: '真人！' },
      { a: '我发完表情包才看到群公告写着“论文开题答辩通知”', b: '导师秒回了一个句号，我手冰凉', role: 'human', clue: '真人！' },
      { a: '刚喊完“这课好水”，抬头看见授课老师也在群成员里', b: '全群沉默了十分钟，没人敢接下一句', role: 'human', clue: '真人！' },
      { a: '本来要发给闺蜜吐槽，结果头像长得一模一样发给了亲妈', b: '我妈回“回来再说”，吓得我多买了一份水果', role: 'human', clue: '真人！' },
      { a: '手滑把砍价链接甩进了公司全员大群', b: '行政小姐姐默默帮我砍了一刀还私聊提醒撤回', role: 'human', clue: '真人！' },
    ],
  },
  {
    id: 'twist_all_ai',
    short: '6. ⚡ 反转 · 孤岛体验',
    tag: '⚡ 心理反转关 · 可选 0–6 个',
    format: 'text',
    twist: true,
    twistType: 'all_ai',
    notice: '⚡ 反转规则已启用：本关 AI 数量未知（0–6 个）！你是房间里唯一的裁判，请选出所有 AI！',
    question: '你是怎么发现自己坐反方向的？',
    followUp: '下车后你第一眼看了哪块牌子？',
    cards: [
      { a: '车窗外连续三次出现了完全同一栋玻璃大楼', b: '我立刻查看了站台顶部印有“返回原点”的指示牌', role: 'bot', clue: 'AI：逻辑怪异的“返回原点指示牌”' },
      { a: '地图上的导航小蓝点正以匀速远离我的家庭坐标', b: '出口上方写着“往市区方向请换乘本线路反侧”', role: 'bot', clue: 'AI：生硬的“家庭坐标/反侧”措辞' },
      { a: '广播播报的站名与我记忆数据库中的顺序呈镜像排列', b: '我仔细阅读了应急疏散平面图上的出口编号', role: 'bot', clue: 'AI：镜像排列 + 应急疏散图' },
      { a: '列车刚刚驶过昨天去过的那家拉面店，我却从没坐过这条线', b: '站台灯箱写着当前温度与湿度参数', role: 'bot', clue: 'AI：矛盾陈述 + 温度湿度参数' },
      { a: '我抬头看线路图，发现亮灯的下一站居然是我出发前的终点', b: '我拍下了进站闸机旁的票价说明表留作参考', role: 'bot', clue: 'AI：绕口令式站点逻辑' },
      { a: '旁边的乘客都在往反方向看书，我顿时意识到了异常', b: '下车后我确认了出口通道写着“欢迎下次光临”', role: 'bot', clue: 'AI：“往反方向看书”荒诞推理' },
    ],
  },
];

const $ = (id) => document.getElementById(id);
const completedLevels = new Map();
let levelIdx = 0;
let step = 0; // 0: 初猜 (选1个), 1: 追问终票, 2: 揭晓
let firstPick = null;
let picks = [];
let shuffledCards = [];
let sketchCleanups = [];

function clearSketches() {
  for (const fn of sketchCleanups) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  sketchCleanups = [];
}

function loadLevel(idx) {
  levelIdx = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
  step = 0;
  firstPick = null;
  picks = [];
  const lv = LEVELS[levelIdx];
  shuffledCards = lv.cards.map((c) => ({ ...c }));
  for (let i = shuffledCards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledCards[i], shuffledCards[j]] = [shuffledCards[j], shuffledCards[i]];
  }
  paint(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderLevelNav() {
  const nav = $('levelNav');
  nav.replaceChildren();
  LEVELS.forEach((lv, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'level-pill';
    if (i === levelIdx) btn.classList.add('is-active');
    else if (completedLevels.has(lv.id)) btn.classList.add('is-done');
    btn.textContent = completedLevels.has(lv.id) ? `✓ ${lv.short}` : lv.short;
    btn.onclick = () => loadLevel(i);
    nav.appendChild(btn);
  });
}

function paint(animateSketch = false) {
  clearSketches();
  renderLevelNav();

  const lv = LEVELS[levelIdx];
  $('stageTag').textContent = lv.tag;
  $('q').textContent = lv.question;

  const noticeEl = $('modeNotice');
  if (lv.notice) {
    noticeEl.textContent = lv.notice;
    noticeEl.classList.remove('hidden');
  } else {
    noticeEl.classList.add('hidden');
  }

  if (step === 0) {
    $('hint').textContent = '第一步（初猜）：凭第一眼直觉，先选 1 个最让你起疑的角色。';
  } else if (step === 1) {
    $('hint').textContent = lv.twist
      ? `第二步（追问终票）：${lv.followUp} —— ⚡ 反转模式可自由勾选 0–6 个（觉得全员真人请不选直接提交）！`
      : `第二步（追问终票）：${lv.followUp} —— 对照两轮细节，圈出 2 名 AI（可推翻初猜）！`;
  } else {
    $('hint').textContent = `追问回顾：${lv.followUp}`;
  }

  const twistEl = $('twistResult');
  if (step === 2 && lv.twist) {
    twistEl.replaceChildren();
    const strong = document.createElement('strong');
    const span = document.createElement('span');
    if (lv.twistType === 'all_human') {
      strong.textContent = '⚡ 反转真相：本关全员真人（0 名 AI）！';
      span.textContent = picks.length === 0
        ? '神级判断！你识破了所有人的伪装，没有冤枉任何一位真人！'
        : `你一共冤枉了 ${picks.length} 位真人——在人类验证码里，最像 AI 的往往是真人自己！`;
    } else {
      strong.textContent = '⚡ 反转真相：这 6 份全部都是 AI（只有你是真人）！';
      span.textContent = picks.length === 6
        ? '满贯识破！你一举揪出了全部 6 名 AI！'
        : `你抓出了 ${picks.length}/6 名 AI——当整个房间只剩你一个真人时，直觉很容易被群体淹没！`;
    }
    twistEl.append(strong, span);
    twistEl.classList.remove('hidden');
  } else {
    twistEl.classList.add('hidden');
  }

  const grid = $('grid');
  grid.replaceChildren();

  shuffledCards.forEach((card, i) => {
    const seat = 'ABCDEF'[i];
    const isBot = card.role === 'bot';
    const isSelected = picks.includes(i);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'solo-card';
    if (isSelected) btn.classList.add('on');
    btn.setAttribute('aria-pressed', String(isSelected));
    if (step === 2) {
      btn.disabled = true;
      btn.classList.add(isBot ? 'is-reveal-bot' : 'is-reveal-human');
      if (card.undercover) btn.classList.add('is-reveal-undercover');
    }

    const head = document.createElement('div');
    head.className = 'solo-card-head';
    const left = document.createElement('div');
    left.className = 'solo-card-left';
    const seatEl = document.createElement('span');
    seatEl.className = 'solo-seat';
    seatEl.textContent = seat;
    left.appendChild(seatEl);

    if (step === 2) {
      const roleBadge = document.createElement('span');
      roleBadge.className = `solo-badge ${isBot ? 'is-bot' : 'is-human'}`;
      roleBadge.textContent = isBot ? 'AI 角色' : '真人角色';
      left.appendChild(roleBadge);
      if (card.undercover) {
        const uBadge = document.createElement('span');
        uBadge.className = 'solo-badge is-undercover';
        uBadge.textContent = '🕵️ 秘密卧底';
        left.appendChild(uBadge);
      }
    }
    if (step > 0 && firstPick === i) {
      const fBadge = document.createElement('span');
      fBadge.className = 'solo-badge is-first';
      fBadge.textContent = '初猜';
      left.appendChild(fBadge);
    }

    const check = document.createElement('span');
    check.className = 'solo-check';
    check.textContent = isSelected ? '✓' : '';

    head.append(left, check);
    btn.appendChild(head);

    if (lv.format === 'draw' && card.drawing) {
      const wrap = document.createElement('div');
      wrap.className = 'solo-sketch-wrap';
      const canvas = document.createElement('canvas');
      canvas.className = 'solo-sketch';
      wrap.appendChild(canvas);
      btn.appendChild(wrap);
      sketchCleanups.push(renderDrawing(canvas, card.drawing, { animate: animateSketch, durationMs: 1100 }));
    } else {
      const p = document.createElement('p');
      p.className = 'solo-text';
      p.textContent = card.a;
      btn.appendChild(p);
    }

    if (step >= 1) {
      const det = document.createElement('div');
      det.className = 'solo-detail';
      const tag = document.createElement('span');
      tag.className = 'solo-detail-tag';
      tag.textContent = '追问补充';
      det.append(tag, document.createTextNode(card.b));
      btn.appendChild(det);
    }

    if (step === 2 && card.clue) {
      const clue = document.createElement('div');
      clue.className = 'solo-clue';
      clue.textContent = `解析：${card.clue}`;
      btn.appendChild(clue);
    }

    btn.onclick = () => {
      if (step === 2) return;
      if (step === 0) {
        picks = [i];
      } else {
        const maxPick = lv.twist ? 6 : 2;
        if (picks.includes(i)) {
          picks = picks.filter((n) => n !== i);
        } else if (picks.length < maxPick) {
          picks.push(i);
        }
      }
      paint(false);
    };

    grid.appendChild(btn);
  });

  // Feedback & Go CTA
  const fb = $('feedback');
  const go = $('go');
  if (step === 0) {
    fb.textContent = picks.length ? `已初猜 ${'ABCDEF'[picks[0]]}（看完追问后可自由改选）` : '请先点选 1 张最可疑的卡片';
    go.disabled = picks.length !== 1;
    go.textContent = '查看追问 →';
  } else if (step === 1) {
    if (lv.twist) {
      fb.textContent = picks.length === 0
        ? '反转模式：当前选 0 人（认为全员真人），可直接揭晓！'
        : `反转模式：已圈选 ${picks.length} 名 AI（${picks.map((n) => 'ABCDEF'[n]).join('、')}）`;
      go.disabled = false;
      go.textContent = picks.length === 0 ? '提交（全员真人！）' : `揭晓身份（选 ${picks.length} 人）`;
    } else {
      fb.textContent = `终票已选 ${picks.length} / 2${picks.length ? `（${picks.map((n) => 'ABCDEF'[n]).join('、')}）` : ''}`;
      go.disabled = picks.length !== 2;
      go.textContent = '揭晓身份！';
    }
  } else {
    const botIndices = shuffledCards.map((c, idx) => (c.role === 'bot' ? idx : -1)).filter((x) => x >= 0);
    const hits = picks.filter((n) => shuffledCards[n].role === 'bot').length;
    const exact = picks.length === botIndices.length && hits === botIndices.length;
    completedLevels.set(lv.id, exact);
    if (lv.twist) {
      fb.textContent = exact ? `🎉 反转神判！集合完全命中（已通关 ${completedLevels.size}/${LEVELS.length} 关）` : `本关命中 ${hits}/${botIndices.length} · 记住这个心理盲区！`;
    } else {
      const changedText = firstPick !== null && !picks.includes(firstPick) ? ' · 追问后改了主意' : '';
      fb.textContent = `命中 ${hits} / 2${changedText}（已玩 ${completedLevels.size}/${LEVELS.length} 关）`;
    }
    go.disabled = false;
    go.textContent = levelIdx < LEVELS.length - 1 ? `下一关：${LEVELS[levelIdx + 1].short} →` : '从第 1 关重玩';
  }
}

$('go').onclick = () => {
  const lv = LEVELS[levelIdx];
  if (step === 2) {
    loadLevel(levelIdx + 1);
    return;
  }
  if (step === 0) {
    firstPick = picks[0];
    picks = [];
    step = 1;
    playPhaseFlip();
    paint(false);
  } else if (step === 1) {
    step = 2;
    playRevealStep(3, { isTwist: Boolean(lv.twist) });
    paint(false);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

const sfxBtn = $('sfxBtn');
sfxBtn.textContent = isMuted() ? '音效：关' : '音效：开';
sfxBtn.onclick = () => {
  toggleMute();
  sfxBtn.textContent = isMuted() ? '音效：关' : '音效：开';
};

/* -------------------------------------------------------------------------- */
/*  v6 Live DeepSeek Human Verification Examiner Mode                         */
/* -------------------------------------------------------------------------- */

const EXAM_PERSONAS = [
  { id: 'roast', label: '😈 毒舌安检官' },
  { id: 'alien', label: '👽 外星边检官' },
  { id: 'detective', label: '🕵️ 逻辑审讯官' },
];

const exam = {
  activeTab: 'examiner', // 'examiner' | 'levels'
  aiConfigured: false,
  aiModel: '',
  persona: 'roast',
  personaName: '😈 毒舌人类安检官',
  source: 'preset',
  round: 1,
  maxRounds: 4,
  trustScore: 50,
  lastDelta: 0,
  reason: '达到 80% 即可领取人类防伪通关证书！',
  history: [], // [{ role: 'ai'|'user', text }]
  quickHints: [],
  loading: false,
  finished: false,
  verdict: null,
  draft: '',
  error: '',
};

function makeEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

function syncSoloEngineLabels() {
  const isLive = exam.source === 'live' || (exam.history.length === 0 && exam.aiConfigured);
  const badge = $('soloAiBadge');
  if (badge) {
    badge.textContent = isLive ? '在线模型' : '本地题库';
  }
  const tabBtn = $('tabExaminer');
  if (tabBtn) {
    tabBtn.textContent = '自证考场';
  }
}

async function startInterrogation(personaId = exam.persona) {
  exam.persona = personaId;
  exam.round = 1;
  exam.trustScore = 50;
  exam.lastDelta = 0;
  exam.history = [];
  exam.quickHints = [];
  exam.finished = false;
  exam.verdict = null;
  exam.draft = '';
  exam.error = '';
  exam.loading = true;
  renderExaminer();
  try {
    const res = await soloInterrogateApi({ persona: personaId, action: 'start' });
    exam.source = res.source || 'preset';
    exam.personaName = res.personaName || '🤖 人类安检官';
    exam.trustScore = res.trustScore ?? 50;
    exam.reason = res.reason || '回答越真实接地气越加分，说套话立刻扣分！';
    exam.quickHints = Array.isArray(res.quickHints) ? res.quickHints : [];
    exam.history = [{ role: 'ai', text: res.examinerReply }];
    playStart();
  } catch (err) {
    exam.error = err?.message || '连接审讯官失败，请点击重试';
  } finally {
    exam.loading = false;
    renderExaminer();
  }
}

async function submitInterrogationReply() {
  const text = exam.draft.trim();
  if (!text || exam.loading || exam.finished) return;
  exam.history.push({ role: 'user', text });
  exam.draft = '';
  exam.error = '';
  exam.loading = true;
  renderExaminer();
  try {
    const res = await soloInterrogateApi({
      persona: exam.persona,
      action: 'reply',
      history: exam.history.slice(0, -1),
      userReply: text,
      trustScore: exam.trustScore,
      round: exam.round,
    });
    exam.source = res.source || exam.source;
    exam.trustScore = typeof res.trustScore === 'number' ? res.trustScore : exam.trustScore;
    exam.lastDelta = typeof res.delta === 'number' ? res.delta : 0;
    exam.reason = res.reason || '';
    exam.round = res.round || exam.round;
    exam.quickHints = Array.isArray(res.quickHints) ? res.quickHints : [];
    exam.finished = Boolean(res.finished);
    exam.verdict = res.verdict || null;
    exam.history.push({ role: 'ai', text: res.examinerReply });
    if (exam.finished) {
      playRevealStep(3, { isTwist: !exam.verdict?.passed });
    } else {
      playPhaseFlip();
    }
  } catch (err) {
    exam.history.pop();
    exam.draft = text;
    exam.error = err?.message || '审讯官走神了，请再点一次发送';
  } finally {
    exam.loading = false;
    renderExaminer();
  }
}

function renderExaminer() {
  const root = $('examinerView');
  if (!root) return;
  root.replaceChildren();

  // 1. Examiner Persona Selector
  const pRow = makeEl('div', 'persona-row');
  for (const p of EXAM_PERSONAS) {
    const b = makeEl('button', `persona-btn ${exam.persona === p.id ? 'is-active' : ''}`, p.label);
    b.type = 'button';
    b.dataset.examPersona = p.id;
    b.disabled = exam.loading;
    b.onclick = () => startInterrogation(p.id);
    pRow.appendChild(b);
  }
  root.appendChild(pRow);

  // 2. Trust Meter Card
  const trustCard = makeEl('div', 'trust-card');
  const tHead = makeEl('div', 'trust-head');
  const numWrap = makeEl('div', 'trust-num-wrap');
  const toneCls = exam.trustScore < 40 ? 'is-low' : exam.trustScore < 75 ? 'is-mid' : '';
  numWrap.appendChild(makeEl('span', `trust-num ${toneCls}`, `${exam.trustScore}%`));
  numWrap.appendChild(makeEl('span', 'solo-tag', `第 ${Math.min(exam.round, exam.maxRounds)}/${exam.maxRounds} 轮`));
  if (exam.lastDelta !== 0) {
    numWrap.appendChild(
      makeEl(
        'span',
        `trust-delta ${exam.lastDelta > 0 ? 'is-up' : 'is-down'}`,
        exam.lastDelta > 0 ? `+${exam.lastDelta}%` : `${exam.lastDelta}%`,
      ),
    );
  }
  const srcPill = makeEl(
    'span',
    'solo-tag',
    exam.source === 'live' ? '⚡ 在线模型实时审讯' : '📚 预设题库 · 本地评分',
  );
  syncSoloEngineLabels();
  tHead.append(numWrap, srcPill);

  const track = makeEl('div', 'trust-track');
  const fill = makeEl('div', 'trust-fill');
  fill.style.width = `${Math.max(4, exam.trustScore)}%`;
  track.appendChild(fill);

  trustCard.append(tHead, track, makeEl('div', 'trust-reason', exam.reason));
  root.appendChild(trustCard);

  // 3. Chat Interrogation Thread
  const feed = makeEl('div', 'chat-feed');
  for (const msg of exam.history) {
    const bub = makeEl('div', `chat-bubble ${msg.role === 'ai' ? 'is-ai' : 'is-user'}`);
    bub.appendChild(makeEl('span', 'chat-who', msg.role === 'ai' ? exam.personaName : '你（受试人类）'));
    bub.appendChild(document.createTextNode(msg.text));
    feed.appendChild(bub);
  }
  if (exam.loading) {
    const loadingBub = makeEl('div', 'chat-bubble is-ai');
    loadingBub.appendChild(makeEl('span', 'chat-who', exam.personaName));
    loadingBub.appendChild(document.createTextNode('正在盯着你的回答疯狂扫描破绽…'));
    feed.appendChild(loadingBub);
  }
  root.appendChild(feed);

  if (exam.error) {
    root.appendChild(makeEl('div', 'twist-result', exam.error));
  }

  // 4. Finished Certificate OR Active Reply Composer
  if (exam.finished && exam.verdict) {
    const cert = makeEl('section', `cert-card ${exam.verdict.passed ? '' : 'is-fail'}`);
    cert.id = 'humanCertCard';
    cert.appendChild(makeEl('span', 'solo-tag', exam.verdict.passed ? 'OFFICIAL HUMAN CAPTCHA CERTIFICATE' : 'BOT SUSPECT DETECTED'));
    cert.appendChild(makeEl('div', 'cert-rank', exam.verdict.rankTitle));
    cert.appendChild(makeEl('p', 'cert-stamp', exam.verdict.stampComment));
    const acts = makeEl('div', 'cert-actions');
    const retryBtn = makeEl('button', 'solo-go', '🔄 换个考官再考一次');
    retryBtn.type = 'button';
    retryBtn.onclick = () => {
      const nextIdx = (EXAM_PERSONAS.findIndex((x) => x.id === exam.persona) + 1) % EXAM_PERSONAS.length;
      startInterrogation(EXAM_PERSONAS[nextIdx].id);
    };
    const duoLink = makeEl('a', 'solo-chip-btn', '👥 去双人 AI 游戏厅 →');
    duoLink.href = '/duo';
    duoLink.style.justifyContent = 'center';
    acts.append(retryBtn, duoLink);
    cert.appendChild(acts);
    root.appendChild(cert);
    try { cert.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* ignore */ }
    return;
  }

  const comp = makeEl('div', 'exam-composer');
  if (exam.quickHints.length > 0) {
    const hRow = makeEl('div', 'hint-chips');
    for (const h of exam.quickHints) {
      hRow.appendChild(makeEl('span', 'hint-chip', `💡 ${h}`));
    }
    comp.appendChild(hRow);
  }
  const ta = document.createElement('textarea');
  ta.id = 'examReplyInput';
  ta.className = 'exam-textarea';
  ta.maxLength = 100;
  ta.placeholder = '用最真实的大白话证明你是人类（别说“首先/其次”等 AI 套话）…';
  ta.value = exam.draft;
  ta.disabled = exam.loading;
  ta.oninput = (e) => {
    exam.draft = e.target.value;
    sendBtn.disabled = exam.loading || !exam.draft.trim();
  };
  ta.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitInterrogationReply();
    }
  };
  const sendBtn = makeEl('button', 'solo-go', exam.loading ? '审查官扫描中…' : '提交自证回答 →');
  sendBtn.id = 'examSubmitBtn';
  sendBtn.type = 'button';
  sendBtn.style.width = '100%';
  sendBtn.disabled = exam.loading || !exam.draft.trim();
  sendBtn.onclick = submitInterrogationReply;
  comp.append(ta, sendBtn);
  root.appendChild(comp);
}

function switchSoloTab(tab) {
  exam.activeTab = tab;
  $('tabExaminer').classList.toggle('is-active', tab === 'examiner');
  $('tabLevels').classList.toggle('is-active', tab === 'levels');
  $('examinerView').classList.toggle('hidden', tab !== 'examiner');
  $('levelsView').classList.toggle('hidden', tab !== 'levels');
  $('soloDock').classList.toggle('hidden', tab !== 'levels');
  if (tab === 'levels') paint(false);
}

$('tabExaminer').onclick = () => switchSoloTab('examiner');
$('tabLevels').onclick = () => switchSoloTab('levels');

loadLevel(0);
switchSoloTab('examiner');
getAiStatus()
  .then((st) => {
    exam.aiConfigured = Boolean(st?.configured);
    exam.aiModel = st?.model || '';
    syncSoloEngineLabels();
  })
  .catch(() => {})
  .finally(() => {
    startInterrogation('roast');
  });
