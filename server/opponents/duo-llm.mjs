/**
 * v5 Duo Playground & DeepSeek LLM Director/Judge Module
 *
 * Powers:
 * 1. 16 brand-new multiplayer 2-player-friendly prompts (m01-m08 Mimic + u01-u08 Duel, 8 replies each)
 * 2. Live DeepSeek Reveal AI Judge / Roast Commentary for ALL multiplayer rooms
 * 3. Live DeepSeek Player Write Assist (inspiration / undercover AI-disguise helper)
 * 4. 4 Instant 2-Player LLM Mini-Games for /duo:
 *    - duel: 嘴强辩手 · AI 至尊裁判 (2 humans + hidden AI challenger, scored & roasted live)
 *    - mimic: 灵魂模仿秀 · 辨认真假搭子 (1 real friend clue + 2 DeepSeek impostors)
 *    - telepathy: AI 读心术 · 语义默契测评 (0-100% semantic sync judgment + brain-wave report)
 *    - story: 双人 AI 脑洞剧场 (weaves 2 secret actions into hilarious plot-twist chapters)
 */

const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F]/g;

export function cleanShortText(raw, maxLen = 80) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(CONTROL_CHAR_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...cleaned];
  return chars.length > maxLen ? chars.slice(0, maxLen).join('') : cleaned;
}

export function extractJsonObject(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) s = fence[1].trim();
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) return null;
  try {
    const obj = JSON.parse(s.slice(first, last + 1));
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  16 New Multiplayer Prompts: Mimic (m01-m08) + Duel (u01-u08)              */
/* -------------------------------------------------------------------------- */

export const MIMIC_QUESTIONS = Object.freeze([
  {
    id: 'm01',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】假装你是对面的搭子：如果 TA 突然中了 100 万，第一件会干的事？',
    followUp: '继续模仿 TA 的口吻：拿到钱第二天早上会照常上班/上课吗？',
    pairs: [
      { text: '先截十张图确认不是诈骗短信，然后直接点顿贵的', detail: '班还得先去，但老板再说话我心里已经有底气了' },
      { text: '先把购物车躺了半年的东西一口气全清空了', detail: '第二天先请一天病假在家躺平慢慢盘算怎么花' },
    ],
    clumsyPairs: [
      { text: '我觉得应该先理性存一半定期再慢慢规划消费吧', detail: '第二天肯定按时起床保持正常的生活作息习惯' },
      { text: '马上去买一张机票说走就走来一场奢华旅行', detail: '顺便发一条朋友圈告诉所有朋友我财务自由了' },
    ],
    extraBots: [
      { text: '先去把房租或账单全结清，然后买杯最贵奶茶冷静下', detail: '照常去，但是摸鱼的姿态会比昨天嚣张十倍' },
      { text: '嘴上说要低调存起来，手已经点开手机看新装备了', detail: '先去露个面假装无事发生，其实工位上一直在看旅游攻略' },
      { text: '先给爸妈转一笔，再给自己换套顶配电脑或手机', detail: '绝对先睡到自然醒再说，闹钟直接全关掉' },
      { text: '第一时间发消息问我：哥们这事咱俩保密别往外说', detail: '第二天准时出现，然后故意请大家喝咖啡暗爽' },
    ],
  },
  {
    id: 'm02',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】用对面搭子的口吻回答：周末约出门，TA 放鸽子最常用的借口？',
    followUp: '继续演 TA：如果被戳穿其实在躺着，TA 会怎么狡辩？',
    pairs: [
      { text: '哎呀昨天睡太晚头有点晕，咱改天一定补上', detail: '我真的刚准备换衣服呢，谁知道一躺又没起来' },
      { text: '今天天气看着要下雨，感觉出门太遭罪了咱点外卖吧', detail: '我是为了咱俩好，淋湿了感冒多不划算啊' },
    ],
    clumsyPairs: [
      { text: '非常抱歉临时有重要事务需要处理，下次再约', detail: '确实刚刚才忙完手头工作，并不是故意推脱的' },
      { text: '家里突然来亲戚了实在走不开，真不是我想鸽', detail: '亲戚刚走两分钟，我现在累得只想原地躺平' },
    ],
    extraBots: [
      { text: '刚洗完头吹风机好像快坏了，出门怕着凉啊', detail: '头发半干真的会头疼，你要不直接来找我吧' },
      { text: '肚子突然有点不舒服，感觉昨晚那顿不太对劲', detail: '现在好多了但元气大伤，急需在家躺一天回血' },
      { text: '手头还有点活没收尾，弄完天都黑了不如明天', detail: '效率低也是没办法嘛，精神上我已经跟你出门了' },
      { text: '鞋湿了没穿的，而且今天出门肯定到处都在排队', detail: '我这不是帮你省排队时间嘛，改天请喝饮料赔罪' },
    ],
  },
  {
    id: 'm03',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】假装你是对面搭子：TA 心情超差时，最常用的自我解压方式？',
    followUp: '继续模仿 TA：这时候别人来安慰，TA 最想听到啥？',
    pairs: [
      { text: '戴上耳机谁也不理，先去怒点一顿高热量夜宵', detail: '别讲大道理，陪我一起吐槽两句然后吃东西就行' },
      { text: '钻被窝刷手机或者打两把游戏，先把烦恼关机', detail: '啥也别问，给我发几个沙雕表情包或者直接带我飞' },
    ],
    clumsyPairs: [
      { text: '通过规律运动和深呼吸来积极调整自己的负面情绪', detail: '希望得到客观理性的建议帮助我走出低谷期' },
      { text: '一个人去江边吹风散步思考人生的意义和方向', detail: '希望能静静地陪伴我度过这段难熬的时光' },
    ],
    extraBots: [
      { text: '疯狂逛购物软件加满购物车，最后啥也不买图个爽', detail: '直接夸我没错全是对面的锅，我立马就能哄好' },
      { text: '睡一觉解决百分之九十的问题，醒来再吃顿好的', detail: '别劝我早点想开，问我晚上想吃火锅还是烧烤最管用' },
      { text: '打开音乐循环播放几首老歌，顺便吐槽一大段语音', detail: '只要认真听完我发牢骚，附和一句太离谱了就行' },
      { text: '冲进便利店买一堆甜食和冰饮料，边看下饭剧边炫', detail: '递给我一杯满糖冰奶茶，比说一百句加油都好使' },
    ],
  },
  {
    id: 'm04',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】用对面搭子的口吻回答：TA 平时最爱挂在嘴边的一句口头禅或高频词？',
    followUp: '继续演 TA：通常在什么离谱场景下，TA 会脱口而出这句？',
    pairs: [
      { text: '「行吧」「随便」「都行」，其实心里早有答案了', detail: '每次点外卖问吃啥，说随便结果提三个全被否决' },
      { text: '「笑死」「离谱」「真服了」，三句话不离吐槽', detail: '刷到奇葩新闻或者听完别人讲八卦的第一秒必说' },
    ],
    clumsyPairs: [
      { text: '我平时经常说「没关系」「加油」之类充满正能量的词', detail: '在日常工作和学习遇到各种困难的时候经常说' },
      { text: '经常说「这也太绝了吧」和「简直不敢相信」', detail: '每次看到非常震撼的事情就会脱口而出这几句' },
    ],
    extraBots: [
      { text: '「等我五分钟」「马上到」，实际鞋还没穿', detail: '每次约好时间发消息问到哪了，永远回复正在路上' },
      { text: '「明天一定早睡」「最后一把」，全人类通用谎言', detail: '凌晨一点半还在精神抖擞回消息的时候最常立 flag' },
      { text: '「算了不折腾了」「懒得搞」，主打一个随缘摆烂', detail: '发现一件事步骤超过三步，立刻启动节能模式' },
      { text: '「绝了」「我请问呢」，自带强烈的吐槽语气词', detail: '遇到不讲逻辑的操作或者手机卡顿的那一瞬间' },
    ],
  },
  {
    id: 'm05',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】假装你是对面搭子：进奶茶店或点外卖，TA 最常纠结的点是啥？',
    followUp: '继续演 TA：纠结完十分钟，最后大概率还是怎么选？',
    pairs: [
      { text: '怕长胖想点无糖，又觉得花钱喝苦水太亏了', detail: '嘴上纠结半天，最后还是点回万年不变的那一杯' },
      { text: '满减差三块钱凑不凑，凑完发现配送费还更贵', detail: '硬加个平时根本不吃的小吃凑满减，主打不能吃亏' },
    ],
    clumsyPairs: [
      { text: '会认真对比各家店铺的营养成分表和用户好评率', detail: '最终选择性价比最高且最健康的套餐组合下单' },
      { text: '一直在纠结要不要尝试新推出的季节限定特调', detail: '最后通常会听从店员的热情推荐尝试新品' },
    ],
    extraBots: [
      { text: '纠结去冰还是少冰，少冰怕冰块占半杯，去冰怕太甜', detail: '备注写少冰少糖加小料，喝完第一口又嫌不够冰' },
      { text: '滑完整个外卖软件四十家店，觉得哪家都吃腻了', detail: '最后默默点开历史订单，原封不动再来一单' },
      { text: '想吃辣的又怕明天冒痘，想吃清淡又觉得没灵魂', detail: '先点了重口味爽完再说，明天的事交给明天的自己' },
      { text: '看评价图翻了二十条，生怕踩雷花冤枉钱', detail: '挑了半小时饿得受不了，直接盲选送达最快那家' },
    ],
  },
  {
    id: 'm06',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】用对面搭子的口吻回答：TA 手机相册里占比最高的是哪类照片？',
    followUp: '继续模仿 TA：哪类照片 TA 存了一堆却从来不会再点开？',
    pairs: [
      { text: '各种沙雕表情包、聊天截图和随手拍的晚饭', detail: '各种干货攻略和学习资料截图，存完就当学会了' },
      { text: '拍糊了的风景照、路边小猫和一堆随手截的图', detail: '同一角度连拍十五张只发了一张，剩下十四张懒得删' },
    ],
    clumsyPairs: [
      { text: '主要是一些精美的艺术风景摄影和重要工作文档', detail: '每次拍完都会及时整理归类，不会留多余截图' },
      { text: '大多是记录生活的日常自拍和朋友聚会合照', detail: '平时很喜欢翻看以前的照片回忆美好瞬间' },
    ],
    extraBots: [
      { text: '一半是美食打卡照，另一半是忘记删的取件码截图', detail: '收藏夹里的健身教程和做饭步骤图，一次没跟着练过' },
      { text: '全是奇奇怪怪的梗图和准备发群里吐槽的搞笑瞬间', detail: '半夜刷到想买的衣服截图，天亮一看完全不想买了' },
      { text: '天空云朵、路过的小狗小猫，还有没对焦的路牌', detail: '记事用的二维码和临时通知截图，占了几个 G 空间' },
      { text: '屏幕截图占八成，剩下两成是拍给自己看防忘记的备忘', detail: '各种打折活动和电影推荐清单，存完彻底遗忘在相册底' },
    ],
  },
  {
    id: 'm07',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】假装你是对面搭子：如果明天全城断网一天，TA 会先崩溃还是先干嘛？',
    followUp: '继续模仿 TA：熬过前两小时后，TA 会找什么事打发时间？',
    pairs: [
      { text: '先疯狂开关飞行模式十次，确认真断网后直接倒头睡', detail: '睡醒了就开始翻箱倒柜找零食，或者拉着旁边人纯聊天' },
      { text: '第一秒先确认手机还有没有缓存的剧或本地单机游戏', detail: '没缓存的话就去外面瞎逛压马路，顺便观察别人多慌' },
    ],
    clumsyPairs: [
      { text: '完全不会崩溃，正好趁这个难得的机会静心阅读纸质书', detail: '顺便把房间彻底大扫除一遍，享受远离电子设备的宁静' },
      { text: '先重启路由器并拨打客服电话确认网络恢复时间', detail: '之后在阳台泡杯茶晒晒太阳度过悠闲的一天' },
    ],
    extraBots: [
      { text: '每三分钟解锁看一眼左上角信号格，主打一个不死心', detail: '实在无聊就开始整理手机相册里积灰三年的废片' },
      { text: '嘴上喊着没法活了，其实刚好名正言顺不用回消息超爽', detail: '翻出吃灰的纸牌或书瞎翻两页，然后提前进入晚睡模式' },
      { text: '先问一圈大家是不是都断了，知道全员坐牢心里就平衡了', detail: '下楼买袋瓜子坐门口跟人唠嗑，瞬间提前退休五十年' },
      { text: '赶紧翻翻身上还有没有现金，生怕连瓶水都买不了', detail: '在家做顿平时懒得折腾的饭，顺便听本地存的老歌' },
    ],
  },
  {
    id: 'm08',
    format: 'text',
    category: 'mimic',
    question: '【灵魂模仿】用对面搭子的口吻回答：TA 绝对不能忍受的一件生活小事？',
    followUp: '继续演 TA：真撞上这事的时候，TA 表面和内心分别啥反应？',
    pairs: [
      { text: '发消息只说「在吗」不直接说事，或者连发六十秒语音', detail: '表面礼貌回个在的，心里已经默默倒吸三口凉气' },
      { text: '在公共场合手机外放超大声刷短视频，还不戴耳机', detail: '表面皱着眉把耳机音量调大，内心早就吐槽八百句了' },
    ],
    clumsyPairs: [
      { text: '最不能忍受别人不遵守时间观念或者做事缺乏条理', detail: '会礼貌但坚定地向对方提出改进意见和建议' },
      { text: '受不了桌面摆放不整齐或者空气不够流通的环境', detail: '通常会立刻动手整理干净让自己心情舒畅' },
    ],
    extraBots: [
      { text: '刚洗完澡或者躺平准备睡，突然被喊起来干件破事', detail: '嘴上答应马上去，起身那一秒眼神里写满了生无可恋' },
      { text: '耳机线缠成死结，或者急出门时死活找不到另一只袜子', detail: '一边小声嘀咕邪门了一边火速乱翻，血压瞬间拉满' },
      { text: '别人说话故意大喘气吊胃口，讲到一半突然说算了不说了', detail: '表面装作无所谓说那行吧，实际抓心挠肝想撬开对方嘴' },
      { text: '外卖漏给筷子勺子，或者拆快递撕烂了最关键那张说明', detail: '原地盯着包装袋发呆三秒，然后被迫开启手工求生模式' },
    ],
  },
]);

export const DUEL_QUESTIONS = Object.freeze([
  {
    id: 'u01',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】外星人抓走了你们俩只放一个人，用一句话说服外星人放你走！',
    followUp: '外星人追问：如果放了你，你怎么保证不把飞碟位置泄露给地球？',
    pairs: [
      { text: '留我下来太费粮食，把我放回去我帮你把全城外卖带上来', detail: '我这种社恐连小区门卫都不熟，跟谁泄密去啊' },
      { text: '我体内全是熬夜积攒的咖啡因，抓我回去会拉低星际平均寿命', detail: '就算我说见过外星人，我朋友也只会觉得我又熬夜疯了' },
    ],
    clumsyPairs: [
      { text: '请放我离开，我愿意作为地球和平大使促进双边友好交流', detail: '我可以签署星际保密协议，严格遵守相关宇宙法规' },
      { text: '放我走吧，我对宇宙飞船的构造毫无兴趣，绝不添乱', detail: '我记忆力很差，下船三分钟就会把坐标忘得一干二净' },
    ],
    extraBots: [
      { text: '带我走你们飞船 Wi-Fi 肯定不够用，放我回去还能给你们刷五星好评', detail: '放心，我发朋友圈都没人点赞，传播力约等于零' },
      { text: '我明天还有早八和周报，留这儿纯属浪费你们高端科研舱位', detail: '地球人连我说今天早睡都不信，更不可能信我见过飞碟' },
      { text: '放我走我教你做螺蛳粉和烧烤，留我在这我只能帮你们吃空库存', detail: '只要给我打个星际失忆补丁，或者送我张优惠券我就闭嘴' },
      { text: '旁边那位比我聪明抗造多了，留 TA 当样本你们论文肯定发顶刊', detail: '我连昨天晚饭吃啥都想不起来，保密级别天生满级' },
    ],
  },
  {
    id: 'u02',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】约好见面你整整迟到了两小时，怎么用一句话让对方不仅不生气还感动？',
    followUp: '对方冷笑追问：那你现在手里空空如也怎么解释？',
    pairs: [
      { text: '路上连换三家店才找到你最爱那款甜品，结果排到我刚好卖空', detail: '所以我直接把账单额度转成今天全场我买单，随便点！' },
      { text: '我怕你等太久无聊，特意绕路帮咱俩把等会儿排队的号先拿好了', detail: '号码在手机里呢，而且我还带了一颗极其真诚认错的心' },
    ],
    clumsyPairs: [
      { text: '实在抱歉路上交通极度拥堵，我心里一直非常挂念你的等待', detail: '因为赶时间跑得太急，准备好的小礼物落在出租车上了' },
      { text: '迟到两小时是我不对，但我这一路都在认真反思怎么对你更好', detail: '礼物我已经网购直邮到你家了，怕拎着太重影响奔跑速度' },
    ],
    extraBots: [
      { text: '我提前两小时就到了，结果看你在那边状态太好不忍心打扰你独处', detail: '手里空着是为了方便等会儿帮你拎包买单端茶倒水啊' },
      { text: '刚刚在楼下救了只卡住的小猫耽误了，它让我替它向你问好', detail: '小猫被主人抱走了，我总不能抢人家的猫来当伴手礼吧' },
      { text: '我想给你留足两小时期待我的浪漫悬念，你看现在见到我是不是特惊喜', detail: '两手空空是因为最贵重的赔罪礼已经站在你面前任你发落了' },
      { text: '导航把我带沟里了，但我靠想见你的信念一路狂奔才活着赶到', detail: '跑太快把本来买好的奶茶晃撒了，马上进店给你点两杯！' },
    ],
  },
  {
    id: 'u03',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】不小心把吐槽老板/老师的截图发进了大群且超过两分钟撤不回，怎么体面圆场？',
    followUp: '老板在群里回了一个「？」，你接下来怎么接？',
    pairs: [
      { text: '紧接着发一句：大家看看这网上段子多离谱，幸好咱团队氛围超好！', detail: '立刻补一条：刚看到个职场反面教材，正好引以为戒哈哈' },
      { text: '秒回：帮我朋友鉴定的，他天天跟我炫耀羡慕咱这边领导开明', detail: '马上跟进：老板别误会，发错测试素材了，咱正经方案马上发！' },
    ],
    clumsyPairs: [
      { text: '各位不好意思刚刚手机放在口袋里误触发送了无关图片', detail: '诚恳道歉，我会深刻检讨并在私下向您做详细说明' },
      { text: '抱歉抱歉，这是我转发的幽默文章配图，并不是针对任何人', detail: '确实是我发错了群，下次发送前一定仔细核对群名称' },
    ],
    extraBots: [
      { text: '火速狂发五个红包刷屏，配文：手滑发错别人聊天记录，大家先抢红包！', detail: '光速接：老板这个问号太有灵魂了，红包您抢到最大的没？' },
      { text: '淡定补一句：这就是我刚才做的反向用户调研案例，大家觉得真实吗', detail: '面不改色：这是我整理的员工心理痛点样本，一会儿汇报细节！' },
      { text: '立马改备注头像假装号被盗了，发一句：刚手机借表弟玩胡发的！', detail: '顺势回：刚把表弟揍了一顿抢回手机，老板我这就去改 PPT！' },
      { text: '直接连发十张可爱猫猫图盖楼，假装刚才那张图根本不存在', detail: '装傻到底：老板您看这只橘猫像不像咱楼下那只，特肥！' },
    ],
  },
  {
    id: 'u04',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】如果必须给「熬夜玩手机」申请世界非物质文化遗产，你的申遗理由是？',
    followUp: '评委质疑这玩意儿太伤身体，你如何强行升华格局？',
    pairs: [
      { text: '这是当代人类在白天被生活掏空后，唯一自主掌握的深夜主权仪式', detail: '这不叫伤身，叫用黑眼圈向白天的疲惫发起的浪漫和平抗议' },
      { text: '横跨全人类无国界传承，靠一块发光玻璃维系凌晨两点的精神共鸣', detail: '白天靠咖啡续命，晚上靠刷手机修补灵魂，属于生态闭环！' },
    ],
    clumsyPairs: [
      { text: '熬夜玩手机体现了信息时代人类对知识的渴望和高度自律精神', detail: '只要合理控制屏幕亮度并搭配眼保健操就能实现可持续发展' },
      { text: '它记录了现代都市青年的夜间生活方式，具有极高的社会研究价值', detail: '任何文化遗产都有代价，重要的是保留这份独特的时代记忆' },
    ],
    extraBots: [
      { text: '每晚准时启动「再刷五分钟就睡」的非遗口头文学，千年不衰', detail: '评委您昨晚两点不也在刷手机吗，咱这是保护您的日常习俗' },
      { text: '它锻炼了人类单手举机防砸脸的精湛武艺，是体能与意志的双重传承', detail: '哪有艺术家不熬夜，我们只是用生命在深夜守护互联网流量' },
      { text: '凌晨三点的评论区是地球上最真诚的哲学论坛，比白天清醒一百倍', detail: '身体虽然困了，但精神高度亢奋，这是唯心主义的伟大胜利' },
      { text: '它是全球唯一不需要场地器材、躺平就能参与的沉浸式群体行为艺术', detail: '早睡的人失去了整整三分之一人生，我们在用熬夜帮人类延寿！' },
    ],
  },
  {
    id: 'u05',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】你在朋友家把 TA 最心爱的限量手办/摆件碰摔断了，开口第一句怎么救场？',
    followUp: '朋友盯着地上的残骸沉默三秒，你第二招怎么稳住局面？',
    pairs: [
      { text: '别动！它刚才自己往下跳，我冒着生命危险替它挡了一下才只断一条腿', detail: '立刻掏手机打开同款页面：今天买新的加双倍奶茶，别哭哥们' },
      { text: '好消息：它现在升级成全球唯一战损限定款了，坏消息是我干的', detail: '光速下单同款再买瓶顶级胶水，顺便承包你这周全部洗碗！' },
    ],
    clumsyPairs: [
      { text: '实在非常抱歉是我太不小心了，请告诉我价格我全额照价赔偿', detail: '我现在马上帮你把碎片清理干净，绝不推卸任何责任' },
      { text: '哎呀太对不起了，我真不是故意碰倒它的，还能用胶水粘好吗', detail: '不管多少钱我都买一个新的赔给你，真的万分愧疚' },
    ],
    extraBots: [
      { text: '先别看地上，先看我这张充满诚意且随时准备转账的脸', detail: '直接把手机付款码递过去：别客气，连精神损失费一起扫！' },
      { text: '完了，它刚才替咱俩挡了一灾，这是灵验的护身手办啊！', detail: '为了答谢它救命之恩，我立刻请一尊全新的供回原位！' },
      { text: '你先深呼吸，我觉得咱俩的友谊绝对值不止一个限量手办对吧', detail: '话音刚落先把最新加强版加进购物车给你看结算页面！' },
      { text: '我刚才证明了牛顿万有引力在你家客厅依然有效，现在开始谈赔偿', detail: '立刻跪地收集碎片并承诺包顿大餐加原价双倍赔付新摆件' },
    ],
  },
  {
    id: 'u06',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】面试被问「你最大的缺点是什么」，怎么把「爱摸鱼/拖延」吹成顶级优势？',
    followUp: '面试官眉毛一挑追问：那如果项目明天就上线，你怎么办？',
    pairs: [
      { text: '我过于追求极致的投入产出比，擅长在截止前用最短时间爆发最高产能', detail: '正好激发我核心的极限抗压模式，保证卡点前高质量丝滑交付！' },
      { text: '我非常注重劳逸结合与战略留白，绝不为了假装忙碌而制造无效内耗', detail: '今天直接切入全速冲刺档，之前省下来的精力全为这一刻准备！' },
    ],
    clumsyPairs: [
      { text: '我最大的缺点是有时候太追求完美，导致前期思考准备时间比较长', detail: '面对紧急上线我会主动加班加点，确保按时保质完成任务' },
      { text: '我比较擅长多线程工作，偶尔会在非关键任务上放松一下节奏', detail: '只要明确优先级，我绝对能立刻集中全部注意力攻克难关' },
    ],
    extraBots: [
      { text: '我擅长在低功耗待机状态下潜意识思考方案，从不浪费公司一度电', detail: '只要发令枪一响，我能瞬间满血唤醒，效率直接翻三倍！' },
      { text: '我最大的缺点是太容易发现流程冗余，总忍不住提前优化掉多余步骤', detail: '明天上线正好检验我的精简交付法，少走弯路一次过审！' },
      { text: '我对时间管理有着极度自信的延迟满足策略，能顶住高压把控节奏', detail: '放心，我是典型的大赛型选手，离 DDL 越近代码写得越神！' },
      { text: '我经常主动给大脑做碎片化散热，以确保关键决策时算力 100% 在线', detail: '现在冷却完毕算力全满，今晚通宵帮您把上线文档都写透！' },
    ],
  },
  {
    id: 'u07',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】突然穿越回十年前，只能给当年的自己留一句 20 字以内的狠话忠告？',
    followUp: '十年前的你一脸不信地问：你凭啥证明你真是未来的我？',
    pairs: [
      { text: '别为了凑单买破烂，赶紧攒钱买黄金和早睡！', detail: '直接报出你昨晚偷偷藏在抽屉最底下的黑历史日记！' },
      { text: '离那个让你内耗的人远点，你以后可比现在酷多了', detail: '掀开袖子指给你看左胳膊那颗只有咱俩知道的小痣！' },
    ],
    clumsyPairs: [
      { text: '请珍惜青春时光努力学习，未来一定会感谢拼搏的自己', detail: '我可以准确说出你现在的银行卡密码和最喜欢的老师名字' },
      { text: '保持身体健康多锻炼，抓住每一个改变命运的机会', detail: '我不仅长得跟你一模一样，还记得你小时候所有糗事' },
    ],
    extraBots: [
      { text: '别剪那个灾难刘海！顺便把压岁钱全藏好别乱借！', detail: '说出你昨天刚起的新网名，尴尬到你当场脚趾抠地！' },
      { text: '现在让你睡不着的那点破事，五年后连名字都想不起', detail: '报出你暗恋那人的首字母，看你耳朵瞬间红透信不信！' },
      { text: '少熬夜多护发，你十年后发际线的命运就握在你手里', detail: '直接掏出手机给你看你十年后还在用的同款社死表情包！' },
      { text: '千万别去学那门你根本不爱的坑爹课，去学做饭和理财', detail: '我连你考试前偷偷拜过哪个转发锦鲤都记得一清二楚！' },
    ],
  },
  {
    id: 'u08',
    format: 'text',
    category: 'duel',
    question: '【嘴强PK】如果你竞选「地球摸鱼协会终身名誉会长」，你的核心竞选口号是？',
    followUp: '竞争对手抨击你太卷了根本不配摸鱼，你怎么反击？',
    pairs: [
      { text: '工作是老板的，带薪拉屎和发呆才是写进人类基因的合法权益！', detail: '他连竞选演讲稿都写了三千字，到底谁在偷偷内卷一目了然！' },
      { text: '把八小时的活缩成两小时干完，剩下六小时体面优雅地养精蓄锐！', detail: '我这叫高效摸鱼技术革新，他那是连摸鱼都不会的纯摆烂！' },
    ],
    clumsyPairs: [
      { text: '倡导科学工作休息平衡，提升全球职场幸福感与健康水平', detail: '我平时只是效率比较高，其实内心非常向往轻松惬意的生活' },
      { text: '拒绝无意义加班内卷，让每一位打工人都能拥有自由喘息的空间', detail: '我参加竞选也是为了帮大家争取更多摸鱼福利，绝不是为了卷' },
    ],
    extraBots: [
      { text: '能躺绝不坐、能明天绝不今天，本会长带头准点下班一秒不留！', detail: '我连竞选海报都是让 AI 帮我画的，这还不够松弛吗？' },
      { text: '给每个人配一块防窥膜，让人类在工位上重拾灵魂的绝对自由！', detail: '他为了打败我居然熬夜准备黑料，建议直接开除出摸鱼协会！' },
      { text: '喝着带薪咖啡看着免费空调，只要屏幕开着文档谁也别想抓包！', detail: '别听他造谣，我简历上写的全能全栈其实指全能全躺！' },
      { text: '不卷不躁不内耗，谁要是周末发工作消息直接罚请全员喝奶茶！', detail: '我今天能来现场演讲都是咬牙从床上爬起来的，含金量拉满！' },
    ],
  },
]);

export const DUO_STORY_OPENERS = Object.freeze([
  '凌晨三点，你们俩被困在海底捞电梯里，手边只有一包卫龙辣条和一只突然开口说话的塑料拖鞋……',
  '刚花 9 块 9 买的二手扫地机器人突然连上客厅蓝牙音箱，宣布它正式接管这间屋子的主权……',
  '你们受邀参加神秘富豪的闭门晚宴，刚推开门就发现桌上放着一只戴墨镜的橘猫和两张一百万支票……',
  '周末去公园散步，一块发光的陨石掉在你们脚边，里面蹦出一张纸条：你们俩已被选为地球临时值班员……',
  '点外卖备注“多放香菜”，结果骑手敲门递来一个密码铁箱，低声说“暗号对了再打开”就骑车飞走了……',
  '通宵打游戏突然停电，窗外飘来一艘像巨大奶茶杯的飞碟，探照灯精准打在了你们俩身上……',
]);

export const DUO_TELEPATHY_PROMPTS = Object.freeze([
  '说到「熬夜续命」，你脑海里第一个蹦出来的词或东西？',
  '如果现在立刻免单吃一顿夜宵，脑子里第一个飘过的美食？',
  '周末宅家一整天，除了睡觉你最容易沉迷的一件事？',
  '说一个一听就瞬间让人血压飙升的生活小瞬间？',
  '如果突然天降三天带薪假期，你第一个想去的地方或城市？',
  '选一个最想立刻拥有的懒人超能力？',
  '便利店结账时，最容易顺手多拿的一样东西？',
  '说一样这辈子最抗拒的食物或配菜？',
]);

/* -------------------------------------------------------------------------- */
/*  1. Live DeepSeek Reveal AI Commentary / Judge (ALL Multiplayer Modes)     */
/* -------------------------------------------------------------------------- */

function buildLocalFallbackCommentary(room, result) {
  const seats = Array.isArray(result?.seats) ? result.seats : [];
  const isDuel = room.variant === 'duel';
  const isDuo = room.variant === 'duo' || room.variant === 'couple';
  const isMimic = room.variant === 'mimic';

  const scores = {};
  if (isDuel) {
    for (const s of seats) {
      const txt = room.seats?.[s.seat]?.text || '';
      const det = room.seats?.[s.seat]?.detail || '';
      const base = txt.startsWith('（超时') ? 62 : 76 + ((txt.length * 7 + det.length * 3 + s.seat.charCodeAt(0)) % 22);
      scores[s.seat] = Math.min(98, Math.max(60, base));
    }
  }

  const validVotes = Number(result?.validVotes || 0);
  if (validVotes === 0 && !isDuel) {
    return {
      source: 'preset',
      headline: '⏱️ 本局无人提交终票，仅揭晓真实身份',
      mvpSeat: null,
      mvpSeats: [],
      mvpTitle: '',
      mvpReason: '',
      scores: null,
      roasts: [],
      duoVerdict: (isMimic || isDuo) ? '本局未收到有效终票，直接对照上方真实身份复盘吧！' : '',
    };
  }

  // Authoritative per-player vote records from server state.
  // Strictly distinguishes abstained (`targets === null`) from active empty vote (`targets = []`).
  const playerRecords = [];
  if (room?.players && typeof room.players.values === 'function') {
    for (const player of room.players.values()) {
      if (!player || typeof player.seat !== 'string' || player.seat.length === 0) continue;
      const voted = Array.isArray(player.targets);
      playerRecords.push({
        seat: player.seat,
        voted,
        targets: voted ? [...player.targets] : null,
        hits: voted && typeof player.hits === 'number' ? player.hits : null,
        exactMatch: voted && player.exactMatch === true,
      });
    }
  }
  playerRecords.sort((a, b) => a.seat.localeCompare(b.seat));

  const exactWinnerSeats = playerRecords
    .filter((p) => p.voted && p.exactMatch)
    .map((p) => p.seat);

  const botSeats = seats.filter((s) => s.role === 'bot');
  const humanSeats = seats.filter((s) => s.role === 'human');
  const totalHumans = Number(result?.humanCount ?? humanSeats.length);
  const allHumansVoted = totalHumans > 0 && validVotes >= totalHumans;
  const allBotsCaughtByTeam = botSeats.length > 0 && botSeats.every((s) => Number(s.votes || 0) > 0);
  const minBotVotes = botSeats.length > 0
    ? Math.min(...botSeats.map((s) => Number(s.votes || 0)))
    : 0;

  const successfulUndercovers = (
    Array.isArray(result?.undercovers) && result.undercovers.length > 0
      ? result.undercovers
      : (result?.undercover ? [result.undercover] : [])
  ).filter((u) => u && u.success && typeof u.seat === 'string');

  const framedSeats = Array.isArray(result?.framed) ? result.framed.filter(Boolean) : [];
  const hiddenSeats = Array.isArray(result?.hidden) ? result.hidden.filter(Boolean) : [];
  const hasDistinctHiddenBot = hiddenSeats.length > 0 && (minBotVotes === 0 || hiddenSeats.length < botSeats.length);

  let mvpSeats = [];
  let mvpSeat = null;
  let mvpTitle = '';
  let mvpReason = '';

  if (isDuel && Object.keys(scores).length > 0) {
    mvpSeat = Object.entries(scores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    mvpSeats = [mvpSeat];
    const mvpRole = seats.find((s) => s.seat === mvpSeat)?.role;
    mvpTitle = mvpRole === 'bot' ? '🤖 AI 踢馆反杀王' : '⚔️ 嘴强王者 MVP';
    mvpReason = mvpRole === 'bot'
      ? `离谱！AI 席位 ${mvpSeat} 竟然凭 ${scores[mvpSeat]} 分力压人类夺冠！`
      : `脑洞清奇、嘴硬有理，以 ${scores[mvpSeat]} 分拿下本局嘴强冠军！`;
  } else if (result?.twistType === 'all_human') {
    if (exactWinnerSeats.length > 0) {
      mvpSeats = [...exactWinnerSeats];
      mvpSeat = mvpSeats.join('、');
      mvpTitle = '🧠 全真清醒担当';
      if (allHumansVoted && exactWinnerSeats.length === totalHumans) {
        mvpReason = '全员主动提交 0 名 AI，集体看穿了全员真人的反转局！';
      } else if (exactWinnerSeats.length === 1) {
        mvpReason = '在全员真人的反转局中主动提交 0 名 AI，顶住疑心看穿了真相！';
      } else {
        mvpReason = `${mvpSeat} 号并列主动提交 0 名 AI，顶住疑心看穿了全员真人真相！`;
      }
    } else if (framedSeats.length > 0) {
      mvpSeats = [...framedSeats];
      mvpSeat = mvpSeats.join('、');
      mvpTitle = '😭 最佳背锅人类';
      mvpReason = '0 名 AI 的反转局里，硬生生被真朋友投成头号嫌疑人！';
    }
  } else if (successfulUndercovers.length > 0) {
    mvpSeats = successfulUndercovers.map((u) => u.seat);
    mvpSeat = mvpSeats.join('、');
    mvpTitle = '🕵️ 影帝级卧底';
    mvpReason = successfulUndercovers.length === 1
      ? `成功装成 AI 骗走 ${successfulUndercovers[0].votes} 票，演得比算法还丝滑！`
      : `${mvpSeat} 号双双骗票达标，演得比算法还丝滑！`;
  } else if (isDuo || isMimic) {
    if (result?.couple?.outcome === 'mutual' && exactWinnerSeats.length > 0) {
      mvpSeats = [...exactWinnerSeats];
      mvpSeat = mvpSeats.join('、');
      mvpTitle = isMimic ? '👯 灵魂互穿拍档' : '✨ 默契真同伴';
      mvpReason = '双向精准锁定彼此，AI 冒充者毫无还手之力！';
    } else if (hiddenSeats.length > 0) {
      mvpSeats = [...hiddenSeats];
      mvpSeat = mvpSeats.join('、');
      mvpTitle = '👻 隐身大师 AI';
      mvpReason = '成功冒充熟人骗走终票，演得比真同伴还像！';
    } else if (exactWinnerSeats.length > 0) {
      mvpSeats = [...exactWinnerSeats];
      mvpSeat = mvpSeats.join('、');
      mvpTitle = '✨ 慧眼识同伴';
      mvpReason = '在 AI 冒充者中精准锁中了真正的同伴！';
    }
  } else if (exactWinnerSeats.length > 0) {
    mvpSeats = [...exactWinnerSeats];
    mvpSeat = mvpSeats.join('、');
    mvpTitle = '🔥 人类鉴别大师';
    if (allHumansVoted && exactWinnerSeats.length === totalHumans) {
      mvpReason = '全员眼神雪亮，彻底看穿全部 AI 伪装！';
    } else if (exactWinnerSeats.length === 1) {
      mvpReason = '在已提交终票的玩家中精准锁定全部 AI，零误伤！';
    } else {
      mvpReason = `${mvpSeat} 号并列精准锁定全部 AI，零误伤！`;
    }
  } else if (hasDistinctHiddenBot) {
    mvpSeats = [...hiddenSeats];
    mvpSeat = mvpSeats.join('、');
    mvpTitle = '👻 隐身大师 AI';
    mvpReason = minBotVotes === 0
      ? '0 票全身而退，成功骗过已投票玩家的直觉！'
      : '混在人群中票数最低，隐藏得比其他 AI 更深！';
  } else if (framedSeats.length > 0) {
    mvpSeats = [...framedSeats];
    mvpSeat = mvpSeats.join('、');
    mvpTitle = '😭 最佳背锅人类';
    mvpReason = '明明是活生生的人类，却被真朋友投成头号嫌疑人！';
  }

  let headline = '🤖 赛后复盘：人类与 AI 的荒诞博弈落幕！';
  if (isDuel) {
    const mvpRole = seats.find((s) => s.seat === mvpSeat)?.role;
    headline = mvpRole === 'bot'
      ? `😱 人类防线失守！AI（${mvpSeat} 号）赢下嘴强 PK！`
      : `⚔️ 嘴强王者诞生：${mvpSeat} 号荣登本局口才榜首！`;
  } else if (result?.twistType === 'all_human') {
    if (exactWinnerSeats.length > 0) {
      headline = allHumansVoted && exactWinnerSeats.length === totalHumans
        ? '⚡ 全员识破反转！大家都看穿了本局 0 名 AI 的全员真人真相！'
        : `⚡ 反转识破！${exactWinnerSeats.join('、')} 号看穿了本局 0 名 AI 的全员真人真相！`;
    } else {
      headline = allHumansVoted
        ? '😂 全员真人互疑翻车！0 名 AI 的局被你们投出满屏冤案！'
        : '😂 反转互疑翻车！0 名 AI 的局里，已投票玩家全投向了真朋友！';
    }
  } else if (isMimic) {
    headline = result?.couple?.outcome === 'mutual'
      ? '👯 灵魂互穿成功！你们把对方演得比本人还像！'
      : '👯 模仿秀翻车现场：AI 居然比你更像你搭子！';
  } else if (isDuo) {
    headline = result?.couple?.outcome === 'mutual'
      ? '✨ 双向锁死成功！AI 冒充者毫无还手之力！'
      : '🤖 AI 冒充成功截胡，赶紧当面复盘口供！';
  } else if (result?.allCaught && validVotes > 0) {
    headline = allHumansVoted
      ? '🎯 人类大获全胜！全场 AI 伪装全部暴露！'
      : '🎯 精准识破！已投票玩家全部锁定隐藏 AI！';
  } else if (exactWinnerSeats.length > 0) {
    headline = exactWinnerSeats.length === 1
      ? `🎯 ${exactWinnerSeats[0]} 号慧眼独具，单独精准锁定全部隐藏 AI！`
      : `🎯 ${exactWinnerSeats.join('、')} 号眼神雪亮，并列精准锁定全部隐藏 AI！`;
  } else if (allBotsCaughtByTeam) {
    headline = framedSeats.length > 0
      ? `🤝 团队合力识破全部 AI，但无人单独全中（${framedSeats.join('、')} 号顺带背锅）！`
      : '🤝 团队合力识破全部 AI，但本局无人单独全中！';
  } else if (framedSeats.length > 0) {
    headline = `😂 ${framedSeats.join('、')} 号太冤了，被真朋友当成 AI 狂投！`;
  }

  const humanDuelRoasts = [
    '嘴硬中带着一丝荒诞真诚，建议直接保送奇葩辩论队',
    '角度极其清奇，听完居然莫名觉得有点道理',
    '主打一个胡说八道但理直气壮，气场完全压住全场',
    '脑回路拐了三个弯，连裁判都差点没跟上节奏',
  ];
  const humanFramedRoasts = [
    (v) => `被投 ${v} 票冤枉成 AI，建议立刻排查自己是不是在用客服口吻说话`,
    (v) => `喜提 ${v} 张怀疑票！明明是活人却写出了一股“官方标准答案”味`,
    (v) => `惨遭 ${v} 人围攻，下次记得故意留个错别字自证人类身份`,
    (v) => `获投 ${v} 票荣登背锅席，全场最需要发张人类体检报告的选手`,
  ];
  const humanSafeRoasts = [
    '人类气息溢出屏幕，0 人怀疑你是机器！',
    '细节真实得像刚发生过，彻底通过人类防伪安检！',
    '毫无破绽的大白话输出，同桌一眼认出是真人类！',
    '接地气到 AI 根本学不来，安全下车！',
  ];
  const botRoasts = [
    (v) => (v === 0 ? '演得极其自然，成功在人类眼皮底下 0 票隐身！' : `虽然后台是 AI，但仅被投 ${v} 票也算演尽全力了`),
    (v) => (v === 0 ? '全程零票潜伏，堪称本局图灵测试终极赢家！' : `伪装到最后还是被 ${v} 位火眼金睛识破了破绽`),
    (v) => (v === 0 ? '混进人群毫无违和感，居然 0 票成功潜伏！' : `被 ${v} 人揪出马脚，下一局得再练练人类口癖`),
  ];
  const roasts = [];
  let humanIdx = 0;
  let framedIdx = 0;
  let safeIdx = 0;
  let botIdx = 0;
  for (const s of seats.slice(0, isDuel ? seats.length : 3)) {
    const txt = room.seats?.[s.seat]?.text || '';
    const isBot = s.role === 'bot';
    if (isDuel) {
      const roastLine = isBot
        ? '【AI 踢馆】这波诡辩居然有点逻辑，差点把裁判都忽悠瘸了'
        : (txt.startsWith('（超时') ? '超时交白卷，主打一个此时无声胜有声' : humanDuelRoasts[humanIdx++ % humanDuelRoasts.length]);
      roasts.push({
        seat: s.seat,
        score: scores[s.seat],
        text: roastLine,
      });
    } else if (isBot) {
      roasts.push({
        seat: s.seat,
        text: botRoasts[botIdx++ % botRoasts.length](s.votes),
      });
    } else if (s.votes > 0) {
      roasts.push({
        seat: s.seat,
        text: humanFramedRoasts[framedIdx++ % humanFramedRoasts.length](s.votes),
      });
    } else {
      roasts.push({
        seat: s.seat,
        text: humanSafeRoasts[safeIdx++ % humanSafeRoasts.length],
      });
    }
  }

  let duoVerdict = '';
  if (isMimic) {
    duoVerdict = result?.couple?.outcome === 'mutual'
      ? '默契评级 S+：你们对彼此的口癖和脑回路简直了如指掌！'
      : '默契评级 B：你们俩互相模仿的滤镜有点厚，被 AI 顺手偷了家！';
  } else if (isDuo) {
    duoVerdict = result?.couple?.outcome === 'mutual'
      ? '默契评级 S：哪怕混进一群 AI 冒充者，你们还是一眼锁死了彼此！'
      : '默契评级 B+：AI 冒充者太狡猾，下一局记得偷偷埋点只有你们懂的梗！';
  } else if (isDuel) {
    duoVerdict = `裁判总评：本局最高分 ${scores[mvpSeat] || 90} 分（${mvpSeat} 号），嘴强之战难分伯仲！`;
  }

  return {
    source: 'preset',
    headline,
    mvpSeat,
    mvpSeats,
    mvpTitle,
    mvpReason,
    scores: isDuel ? scores : null,
    roasts,
    duoVerdict,
  };
}

export function generateRoomCommentary({ room, result }) {
  // Privacy boundary (05-bots.md): NEVER transmit multiplayer human answers,
  // follow-ups, vote counts, or seat labels to external LLMs during REVEAL.
  // Always generate room recap commentary locally from structured scoring results.
  return buildLocalFallbackCommentary(room, result);
}

/* -------------------------------------------------------------------------- */
/*  2. Live DeepSeek Mobile Write Assist (Human Inspiration / Undercover AI)  */
/* -------------------------------------------------------------------------- */

export async function generateWriteAssist({
  callLlm,
  config,
  question,
  mode = 'human',
  roleplayMask = null,
  challenge = null,
}) {
  const isUndercover = mode === 'undercover';
  const fallbackHuman = [
    '讲真当时脑子一片空白，只顾着表面装镇定',
    '每次遇到这种事都尴尬到想连夜换个星球生活',
  ];
  const fallbackUndercover = [
    '这种情况确实令人感到些许困扰，建议保持冷静妥善处理',
    '从理性角度来看，提前做好规划可以有效避免类似尴尬',
  ];
  const fallback = {
    source: 'preset',
    suggestions: isUndercover ? fallbackUndercover : fallbackHuman,
  };

  if (!config || !callLlm) return fallback;

  // Privacy boundary: generate inspiration strictly from the prompt/mask/challenge.
  // Never forward any player-typed draft text to external LLMs.
  const rulesNote = [
    roleplayMask ? `全员必须代入角色面具「${roleplayMask.name}」：${roleplayMask.rule}` : '',
    challenge && challenge.id !== 'none' ? `必须严格遵守规则挑战：${challenge.aiRule || challenge.desc}` : '',
  ].filter(Boolean).join('\n');

  const stylePrompt = isUndercover
    ? '该玩家是【秘密卧底】，任务是故意把回答写得略像 AI 客服或工整总结，骗别人把票投给自己，但又不能太假直接暴露在玩梗。'
    : '该玩家是普通真人，想要 2 条极其自然、接地气、像朋友微信聊天的短句灵感（不要官话，不要句号结尾太呆板）。';

  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是社交游戏《人类验证码》的实时灵感助手。',
            stylePrompt,
            '严格只输出 JSON：{"suggestions":["灵感1(8-28字)","灵感2(8-28字)"]}',
            '两条灵感风格必须明显不同，每条不超过 34 字。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `题目：${cleanShortText(question, 100)}\n${rulesNote}`,
        },
      ],
      temperature: 0.95,
      max_tokens: 200,
    },
    timeoutMs: 7_000,
  });

  if (!res?.ok || !res.content) return fallback;
  const parsed = extractJsonObject(res.content);
  if (!parsed || !Array.isArray(parsed.suggestions)) return fallback;
  const cleaned = parsed.suggestions
    .map((s) => cleanShortText(s, 36))
    .filter((s) => [...s].length >= 2);
  if (cleaned.length < 1) return fallback;
  return {
    source: 'live',
    suggestions: cleaned.slice(0, 2),
  };
}

/* -------------------------------------------------------------------------- */
/*  3. /duo Instant 2-Player LLM Playground Engines (4 Mini-Games!)           */
/* -------------------------------------------------------------------------- */

export async function duoGeneratePrompt({ callLlm, config, gameType = 'duel', recent = [] }) {
  const recentSet = new Set((Array.isArray(recent) ? recent : []).map((s) => cleanShortText(s, 80)));

  const pickPreset = (arr) => {
    const unused = arr.filter((x) => !recentSet.has(x));
    const pool = unused.length > 0 ? unused : arr;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  let fallbackPrompt = '';
  if (gameType === 'duel') fallbackPrompt = pickPreset(DUEL_QUESTIONS.map((q) => q.question.replace(/^【[^】]+】/, '')));
  else if (gameType === 'mimic') fallbackPrompt = pickPreset(MIMIC_QUESTIONS.map((q) => q.question.replace(/^【[^】]+】/, '')));
  else if (gameType === 'telepathy') fallbackPrompt = pickPreset(DUO_TELEPATHY_PROMPTS);
  else fallbackPrompt = pickPreset(DUO_STORY_OPENERS);

  if (!config || !callLlm) {
    return { ok: true, source: 'preset', prompt: fallbackPrompt };
  }

  const instructions = {
    duel: '出一道适合 2 个朋友互怼/脑洞辩论的搞笑困境题（20-38字），比如社死救场、奇葩说服、荒诞申遗。',
    mimic: '出一道适合 2 个熟人/朋友互相模仿对方的题目（20-38字），开头如「假装你是对面搭子：……」或「用对面搭子的口吻回答：……」，不要涉及恋爱肉麻内容，适合任何两位朋友。',
    telepathy: '出一道适合 2 个人同时写出脑海第一反应词的「心灵感应」生活趣味题（16-32字）。',
    story: '写一段荒诞爆笑的双人冒险开场设定（32-55字），结尾用「……」留悬念，方便两位玩家各自输入奇葩行动。',
  };

  const avoid = recent.slice(-8).map((x) => cleanShortText(x, 45)).filter(Boolean);
  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是双人派对小游戏的创意出题导演。',
            instructions[gameType] || instructions.duel,
            '严格只输出 JSON：{"prompt":"题目文本"}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: avoid.length > 0 ? `请生成一道全新题目，避开以下近期题：${avoid.join(' / ')}` : '请生成一道极具节目效果的新题目！',
        },
      ],
      temperature: 1.0,
      max_tokens: 140,
    },
    timeoutMs: 7_500,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  const livePrompt = cleanShortText(parsed?.prompt, 70);
  if (!livePrompt || [...livePrompt].length < 8 || recentSet.has(livePrompt)) {
    return { ok: true, source: 'preset', prompt: fallbackPrompt };
  }
  return { ok: true, source: 'live', prompt: livePrompt };
}

export async function duoDuelJudge({ callLlm, config, prompt, p1Name, p1Text, p2Name, p2Text }) {
  const n1 = cleanShortText(p1Name, 10) || '玩家 1';
  const n2 = cleanShortText(p2Name, 10) || '玩家 2';
  const t1 = cleanShortText(p1Text, 60);
  const t2 = cleanShortText(p2Text, 60);

  const fallbackAiReply = '这事其实真不赖我，纯属宇宙熵增导致的不可抗力，建议先点杯奶茶压压惊';
  const s1 = 76 + ((t1.length * 5) % 20);
  const s2 = 76 + ((t2.length * 7 + 3) % 20);
  const sAi = 80 + (((t1.length + t2.length) * 3) % 16);
  const maxS = Math.max(s1, s2, sAi);
  const fallbackWinner = s1 === maxS ? 'p1' : s2 === maxS ? 'p2' : 'ai';

  const fallback = {
    source: 'preset',
    aiReply: fallbackAiReply,
    scores: { p1: s1, p2: s2, ai: sAi },
    winner: fallbackWinner,
    winnerLabel: fallbackWinner === 'p1' ? `🏆 ${n1} 嘴强封王！` : fallbackWinner === 'p2' ? `🏆 ${n2} 嘴强封王！` : '🤖 DeepSeek 踢馆反杀两位人类！',
    verdict: '两位人类的嘴硬功力旗鼓相当，但裁判觉得这波逻辑清奇得让人无法反驳！',
    roasts: {
      p1: `${n1} 这波思路极其清奇，嘴硬里带着三分真诚！`,
      p2: `${n2} 角度刁钻，听完差点把对面说服了！`,
      ai: '本裁判顺手下场踢馆，人类可别被算法卷赢了！',
    },
  };

  if (!config || !callLlm) return fallback;

  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是双人嘴强 PK 小游戏的毒舌搞笑 AI 裁判（同时会派一个「隐藏 AI 踢馆选手」同台竞技）。',
            '你需要：',
            '1. 先为「AI 踢馆选手」写一句爆笑接地气、15-35字的同题回答(aiReply)。',
            '2. 公平又毒舌地给三位选手打分（p1、p2、ai，60-99 整数，尽量拉开分差不要平局！）。',
            '3. 选出最高分者作为 winner ("p1" / "p2" / "ai")，分别写一句犀利搞笑的点评(roasts)和总评(verdict)。',
            '严格只输出 JSON：',
            '{"aiReply":"...","scores":{"p1":88,"p2":93,"ai":85},"winner":"p2","verdict":"32字以内总评","roasts":{"p1":"26字以内毒舌点评","p2":"26字以内毒舌点评","ai":"24字以内自嘲点评"}}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `题目：${cleanShortText(prompt, 80)}\n${n1} 的回答：「${t1}」\n${n2} 的回答：「${t2}」`,
        },
      ],
      temperature: 0.95,
      max_tokens: 420,
    },
    timeoutMs: 9_000,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  if (!parsed || !parsed.scores) return fallback;

  const clamp = (v, def) => (Number.isFinite(Number(v)) ? Math.max(55, Math.min(99, Math.round(Number(v)))) : def);
  const scores = {
    p1: clamp(parsed.scores.p1, s1),
    p2: clamp(parsed.scores.p2, s2),
    ai: clamp(parsed.scores.ai, sAi),
  };
  let winner = parsed.winner;
  if (winner !== 'p1' && winner !== 'p2' && winner !== 'ai') {
    const top = Math.max(scores.p1, scores.p2, scores.ai);
    winner = scores.p1 === top ? 'p1' : scores.p2 === top ? 'p2' : 'ai';
  }
  return {
    source: 'live',
    aiReply: cleanShortText(parsed.aiReply, 45) || fallback.aiReply,
    scores,
    winner,
    winnerLabel: winner === 'p1' ? `🏆 ${n1} 嘴强封王！` : winner === 'p2' ? `🏆 ${n2} 嘴强封王！` : '🤖 DeepSeek 踢馆反杀两位人类！',
    verdict: cleanShortText(parsed.verdict, 55) || fallback.verdict,
    roasts: {
      p1: cleanShortText(parsed.roasts?.p1, 40) || fallback.roasts.p1,
      p2: cleanShortText(parsed.roasts?.p2, 40) || fallback.roasts.p2,
      ai: cleanShortText(parsed.roasts?.ai, 40) || fallback.roasts.ai,
    },
  };
}

export async function duoMimicGenerate({ callLlm, config, prompt, p1Name, p2Name, realClue, fakeCount = 2 }) {
  const n1 = cleanShortText(p1Name, 10) || '玩家 1';
  const n2 = cleanShortText(p2Name, 10) || '玩家 2';
  const clue = cleanShortText(realClue, 50);
  const count = Number(fakeCount) === 3 ? 3 : 2;

  const fallbackFakes = [
    '嘴上说无所谓，其实偷偷打开手机已经开始研究半天了',
    '先叹一口气说太麻烦了，然后默默把这事按自己方式搞定',
    '一边吐槽离谱一边手已经点进去了，主打一个口嫌体正直',
  ].slice(0, count);

  let fakes = fallbackFakes;
  let source = 'preset';
  let roast = `${n1} 写得极具生活味，看看 ${n2} 能不能在 ${count + 1} 张卡里一眼识破谁是 AI 冒充的！`;

  if (config && callLlm) {
    const res = await callLlm({
      config,
      bodyObj: {
        model: config.model,
        messages: [
          {
            role: 'system',
            content: [
              '你是《人类验证码》双人「灵魂模仿秀」的顶级拟人 AI 冒充生成器。',
              `${n1} 刚刚写了一条模仿/描述 ${n2} 的真实线索。你要模仿这条线索的字数长短、口语化程度、标点习惯，再虚构 ${count} 条同样像真人熟人随手写出来的「高仿假答案」用来迷惑 ${n2}！`,
              '要求：',
              `1. ${count} 条假答案必须和真实线索字数接近、语气接地气，绝对不能出现“首先/其次/建议/非常”等 AI 腔！`,
              `2. ${count} 条假答案必须内容具体、互不雷同，且不能抄袭原句核心词。`,
              '3. 再写一句 26 字以内的揭晓点评(roast)。',
              `严格只输出 JSON：{"fakes":[共${count}条假答案字符串],"roast":"揭晓时展示的幽默点评"}`,
            ].join('\n'),
          },
          {
            role: 'user',
            content: `题目：${cleanShortText(prompt, 80)}\n${n1} 的真实回答（模仿 ${n2}）：「${clue}」`,
          },
        ],
        temperature: 0.95,
        max_tokens: 320,
      },
      timeoutMs: 8_500,
    });

    const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
    if (parsed && Array.isArray(parsed.fakes)) {
      const cleaned = parsed.fakes.map((s) => cleanShortText(s, 48)).filter((s) => [...s].length >= 2 && s !== clue);
      if (cleaned.length >= count) {
        fakes = cleaned.slice(0, count);
        source = 'live';
        if (parsed.roast) roast = cleanShortText(parsed.roast, 46) || roast;
      }
    }
  }

  // Shuffle 1 real + N AI impostors into cards labeled A..D
  const rawCards = [{ text: clue, isReal: true }, ...fakes.map((t) => ({ text: t, isReal: false }))];
  for (let i = rawCards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rawCards[i], rawCards[j]] = [rawCards[j], rawCards[i]];
  }
  const labels = ['A', 'B', 'C', 'D'];
  const cards = rawCards.map((c, idx) => ({ id: labels[idx], text: c.text, isReal: c.isReal }));

  return { source, cards, roast };
}

export async function duoTelepathyJudge({ callLlm, config, prompt, p1Name, p1Text, p2Name, p2Text, round = 1, prevPair = null }) {
  const n1 = cleanShortText(p1Name, 10) || '玩家 1';
  const n2 = cleanShortText(p2Name, 10) || '玩家 2';
  const t1 = cleanShortText(p1Text, 40);
  const t2 = cleanShortText(p2Text, 40);
  const curRound = Math.max(1, Math.min(3, Number(round) || 1));

  const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '');
  const a = norm(t1);
  const b = norm(t2);
  let fallbackScore = 38;
  if (a && a === b) fallbackScore = 100;
  else if (a && b && (a.includes(b) || b.includes(a))) fallbackScore = 88;
  else {
    const setA = new Set([...a]);
    const overlap = [...new Set([...b])].filter((ch) => setA.has(ch)).length;
    fallbackScore = Math.min(82, 32 + overlap * 18);
  }

  const fallbackConverged = fallbackScore >= 85;
  const fallbackTitle = fallbackConverged
    ? (curRound === 1 ? '⭐⭐⭐ 一发同频双胞胎' : curRound === 2 ? '⭐⭐ 二步合体成功！' : '⭐ 绝杀压哨同频！')
    : fallbackScore >= 60
      ? '🧠 差一点点就接通！'
      : '🛸 跨服聊天艺术家';
  const fallback = {
    source: 'preset',
    round: curRound,
    syncScore: fallbackScore,
    converged: fallbackConverged,
    title: fallbackTitle,
    analysis: fallbackConverged
      ? `${n1} 想的是「${t1}」，${n2} 想的是「${t2}」——脑电波彻底合体成功！`
      : `${n1} 奔向了「${t1}」，${n2} 拐去了「${t2}」，下一轮试着往两词交集靠拢！`,
    funComment: fallbackConverged
      ? '你们俩绝对连着同一个脑内 Wi-Fi！'
      : `请根据「${t1}」+「${t2}」共同联想出下一个词，把频道校准到一起！`,
  };

  if (!config || !callLlm) return fallback;

  const roundContext = curRound > 1 && Array.isArray(prevPair) && prevPair.length === 2
    ? `这是第 ${curRound}/3 步「脑电波迫近合体」！上一轮两人分别写了「${cleanShortText(prevPair[0], 30)}」和「${cleanShortText(prevPair[1], 30)}」，这一轮他们尝试写出能同时衔接这两个词的共同词！`
    : `这是第 1/3 步首轮默契测试，原题：「${cleanShortText(prompt, 70)}」`;

  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是双人「🧠 默契迫近 · AI 读心术」的幽默鉴定官（类似经典桌游 Mind Meld 脑电波合体！）。',
            '两位玩家互不沟通写下一个词。请根据【语义重合度、生活场景同源度、文化梗关联】打 0-100 默契分(syncScore)：',
            '- 完全一样、同义词或同一具体事物（如“冰美式”vs“瑞幸”、“夏天”vs“盛夏”）：85-100分（判定同频合体成功！）',
            '- 同一大类/强关联（如“西瓜”vs“空调”、“烧烤”vs“啤酒”）：60-84分（未完全合体，下一轮继续迫近）',
            '- 八竿子打不着但有反差喜感：15-59分',
            '严格只输出 JSON：{"syncScore":86,"title":"4-8字搞笑默契称号","analysis":"36字以内脑电波关联解析","funComment":"28字以内点评或下一轮迫近引导"}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: `${roundContext}\n${n1} 本轮写的是：「${t1}」\n${n2} 本轮写的是：「${t2}」`,
        },
      ],
      temperature: 0.85,
      max_tokens: 240,
    },
    timeoutMs: 8_000,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  if (!parsed) return fallback;
  const syncScore = Number.isFinite(Number(parsed.syncScore))
    ? Math.max(0, Math.min(100, Math.round(Number(parsed.syncScore))))
    : fallback.syncScore;
  const converged = syncScore >= 85;
  return {
    source: 'live',
    round: curRound,
    syncScore,
    converged,
    title: cleanShortText(parsed.title, 14) || fallback.title,
    analysis: cleanShortText(parsed.analysis, 58) || fallback.analysis,
    funComment: cleanShortText(parsed.funComment, 44) || fallback.funComment,
  };
}

export async function duoStoryDirect({
  callLlm,
  config,
  scene,
  history = '',
  p1Name,
  p1Action,
  p2Name,
  p2Action,
  chapter = 1,
  hp = 3,
  progress = 0,
}) {
  const n1 = cleanShortText(p1Name, 10) || '玩家 1';
  const n2 = cleanShortText(p2Name, 10) || '玩家 2';
  const a1 = cleanShortText(p1Action, 50);
  const a2 = cleanShortText(p2Action, 50);
  const chap = Math.max(1, Math.min(3, Number(chapter) || 1));
  const curHp = Math.max(1, Math.min(3, Number(hp) || 3));
  const curProg = Math.max(0, Math.min(100, Number(progress) || 0));

  const fallbackHpDelta = chap === 2 ? -1 : 0;
  const fallbackProgDelta = chap === 3 ? Math.max(35, 100 - curProg) : 38;
  const nextHp = Math.max(0, Math.min(3, curHp + fallbackHpDelta));
  const nextProg = Math.max(0, Math.min(100, curProg + fallbackProgDelta));
  const fallbackEnding = nextHp <= 0 ? 'defeat' : (nextProg >= 100 || chap >= 3 ? 'victory' : null);

  const fallback = {
    source: 'preset',
    chapter: chap,
    story: `电光火石间，${n1} 毫不犹豫选择「${a1}」，而旁边的 ${n2} 竟然反手来了一招「${a2}」！两股离谱操作在半空对撞，直接把现场 NPC 干沉默了三秒，局面瞬间朝意想不到的方向狂奔！`,
    cliffhanger: fallbackEnding === 'victory'
      ? '🎉 凭借离谱但有效的配合，你们居然奇迹般全员脱险通关！'
      : fallbackEnding === 'defeat'
        ? '💀 两位神级互坑队友成功团灭，全剧终！'
        : '就在你们以为稳了的时候，门口突然响起急促的倒计时滴答声……下一秒你们怎么破局？',
    p1Badge: '🎭 野生破局手',
    p2Badge: '⚡ 反转制造机',
    chaosScore: 86,
    hpDelta: fallbackHpDelta,
    progressDelta: fallbackProgDelta,
    hp: nextHp,
    progress: nextProg,
    ending: fallbackEnding,
    quickChoices: fallbackEnding
      ? []
      : ['假装自己是现场工作人员大摇大摆走出去', '立刻把锅甩给旁边那个看起来最无辜的 NPC'],
  };

  if (!config || !callLlm) return fallback;

  const res = await callLlm({
    config,
    bodyObj: {
      model: config.model,
      messages: [
        {
          role: 'system',
          content: [
            '你是双人互动跑团喜剧「📖 双人 AI 生存剧场」的爆笑 GM（地下城主）！',
            `当前第 ${chap}/3 章，队伍当前生命值 HP=${curHp}/3，脱险进度=${curProg}%。`,
            '两位玩家互不知道对方写了什么，各自提交了一个秘密行动。请你把两人的行动缝合出神级化学反应或互坑反转，并作为 GM 结算本回合的胜负奖惩：',
            '1. story（85-135字）：画面感极强、爆笑流畅地演绎两人行动的连锁后果！',
            '2. hpDelta（-1 或 0）：如果两人操作互相坑害或太作死扣 1 血（-1），否则 0。',
            '3. progressDelta（15 到 45 的整数）：推动脱险进度的百分比；如果是第 3 章且 HP 扣完后仍 >0，请确保总进度达 100 并给出爆笑大结局！',
            '4. quickChoices：给下一章准备 2 个超好玩的 12-22 字快捷行动选项（如果本局已完结则填空数组 []）。',
            '5. 颁发搞笑称号(p1Badge, p2Badge)和离谱指数(chaosScore: 60-100)。',
            '严格只输出 JSON：{"story":"...","cliffhanger":"...","p1Badge":"...","p2Badge":"...","chaosScore":92,"hpDelta":0,"progressDelta":35,"quickChoices":["选项1","选项2"]}',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            `开场设定：${cleanShortText(scene, 90)}`,
            history ? `前情提要：${cleanShortText(history, 160)}` : '',
            `第 ${chap} 章：`,
            `${n1} 的秘密行动：「${a1}」`,
            `${n2} 的秘密行动：「${a2}」`,
          ].filter(Boolean).join('\n'),
        },
      ],
      temperature: 0.96,
      max_tokens: 460,
    },
    timeoutMs: 9_500,
  });

  const parsed = res?.ok && res.content ? extractJsonObject(res.content) : null;
  if (!parsed || !parsed.story) return fallback;
  const hpDelta = Number(parsed.hpDelta) <= -1 ? -1 : 0;
  const rawProg = Number(parsed.progressDelta);
  const progressDelta = Number.isFinite(rawProg) ? Math.max(10, Math.min(55, Math.round(rawProg))) : fallbackProgDelta;
  const finalHp = Math.max(0, Math.min(3, curHp + hpDelta));
  const finalProg = Math.max(0, Math.min(100, curProg + (chap >= 3 && finalHp > 0 ? Math.max(progressDelta, 100 - curProg) : progressDelta)));
  const ending = finalHp <= 0 ? 'defeat' : (finalProg >= 100 || chap >= 3 ? 'victory' : null);
  const quickChoices = !ending && Array.isArray(parsed.quickChoices)
    ? parsed.quickChoices.map((x) => cleanShortText(x, 28)).filter(Boolean).slice(0, 2)
    : [];

  return {
    source: 'live',
    chapter: chap,
    story: cleanShortText(parsed.story, 190) || fallback.story,
    cliffhanger: cleanShortText(parsed.cliffhanger, 60) || fallback.cliffhanger,
    p1Badge: cleanShortText(parsed.p1Badge, 12) || fallback.p1Badge,
    p2Badge: cleanShortText(parsed.p2Badge, 12) || fallback.p2Badge,
    chaosScore: Number.isFinite(Number(parsed.chaosScore))
      ? Math.max(50, Math.min(100, Math.round(Number(parsed.chaosScore))))
      : fallback.chaosScore,
    hpDelta,
    progressDelta,
    hp: finalHp,
    progress: finalProg,
    ending,
    quickChoices: ending ? [] : (quickChoices.length >= 2 ? quickChoices : fallback.quickChoices),
  };
}
