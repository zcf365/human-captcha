/**
 * v3 Overhauled Content Bank for Human CAPTCHA Deploy:
 * - Complete per-question extraBots & clumsyPairs for ALL 16 base questions (q01-q16) — ZERO generic repetition!
 * - 12 rich contemporary party/work/social/midnight prompts (q17-q28), 8 unique replies each
 * - 12 dedicated Couple / Two-Human Bonding prompts (c01-c12) + 2 Couple Draw prompts (cd01-cd02)
 * - 6 Party Draw puzzles (d01-d06) with distinct vector strokes
 * - Shuffled anti-repetition sampling (`excludeTexts`) + Couple Spark Cards for post-reveal bonding
 */

/**
 * Dedicated supplements for q01-q16 so EVERY single base question has 8 unique, strictly on-topic replies
 * (2 base pairs + 4 extraBots + 2 clumsyPairs). Never falls back to mismatched generic lines!
 */
export const BASE_SUPPLEMENTS = Object.freeze({
  q01: {
    clumsyPairs: [
      { text: '大概是塑料袋沙沙响吧，当时手心全是汗超慌的', detail: '好像塞桌肚里了，下课才想起来忘了吃' },
      { text: '咬薯片咔嚓那一下！全班回头看我差点直接噎住', detail: '我赶紧假装咳嗽两声，其实真有点呛到' },
    ],
    extraBots: [
      { text: '易拉罐拉环啪的一声，在教室里像发令枪', detail: '赶紧用课本盖住罐口，泡沫沾了一书皮' },
      { text: '辣条刚撕开条缝，香味直接飘到讲台第一排', detail: '整包原封不动塞进了笔袋拉链里' },
      { text: '静音室里自己咽口水都觉得像打雷一样响', detail: '剩下半块小面包压在胳膊下面当垫子' },
      { text: '咬到冰块咯嘣一声，前排回头还以为我牙崩了', detail: '硬忍着化在嘴里，舌头冻得半天没知觉' },
    ],
  },
  q02: {
    clumsyPairs: [
      { text: '我明明说不要辣的，阿姨手一抖浇了一大勺红油', detail: '我说的是微辣吧…不对我记得说不要辣' },
      { text: '低头一看盘子里躺着我从没点过的青椒炒蛋', detail: '我小声补了句，阿姨我刚刚要的是土豆丝' },
    ],
    extraBots: [
      { text: '我要半份米饭，阿姨笑眯眯扣上来两座小山', detail: '我说的是少一点，给半勺米饭就行' },
      { text: '盘子里多了一只大鸡腿，但我只刷了八块钱', detail: '本来点的番茄炒蛋，阿姨听成加鸡腿' },
      { text: '紫菜汤里飘着一股浓醋味，喝一口直接精神了', detail: '我说麻烦加一点汤，她听成了多加点醋' },
      { text: '老板大喊一声微辣打包，可我打算在店里吃', detail: '我要的是不辣堂食，两个词全听反了' },
    ],
  },
  q03: {
    clumsyPairs: [
      { text: '对着背影喊了声哥们，转过来是个完全陌生的大叔', detail: '门一开我就低头狂刷手机侧身溜出去了' },
      { text: '聊了两句今天挺冷的，人家礼貌嗯嗯我才醒悟', detail: '慌得按错成关门键，差点把自己夹门口' },
    ],
    extraBots: [
      { text: '伸出去打招呼的手顺势举高，假装在抓头发', detail: '等门一开抢在所有人前面跨了出去' },
      { text: '脱口而出不好意思你背影太像我发小了', detail: '赶紧拐进楼梯间，宁愿爬三层也不坐了' },
      { text: '干脆对着空气又挥了挥，假装在叫他后面的人', detail: '一路目不斜视往前走，坚决不回头看' },
      { text: '秒切严肃表情，假装刚才只是咳嗽清嗓子', detail: '假装突然想起落了东西，原地转身掉头' },
    ],
  },
  q04: {
    clumsyPairs: [
      { text: '百米冲刺到站台车门刚好合上，司机还看了我一眼', detail: '一手拎豆浆一手抓着缠成团的耳机线' },
      { text: '挤上车才发现鞋带散了，刹车差点自己踩自己一脚', detail: '手里死死攥着刚买的热包子，烫得倒手' },
    ],
    extraBots: [
      { text: '狂奔两百米追上公交，发现人家其实在等红灯', detail: '左手书包带，右手半杯晃匀了的冰美式' },
      { text: '人挤进地铁门了，双肩包还被门轻轻夹在外面', detail: '手里捏着早就折弯了的交通卡' },
      { text: '坐下喘气才发现卫衣穿反了，洗水标在脖子前飘', detail: '紧紧抓着还没塞进兜里的半根油条' },
      { text: '跑太急拖鞋飞出去一只，在斑马线中间回头捡', detail: '手里拎着装电脑的帆布袋，生怕磕地上' },
    ],
  },
  q05: {
    clumsyPairs: [
      { text: '发完一秒发现群头像不对，手抖得连撤回都点不准', detail: '好像有人回了个问号，我吓得直接锁屏了' },
      { text: '把吐槽周末加班的表情包甩进了部门大群里', detail: '同事秒回了一串哈哈哈哈帮我刷屏救场' },
    ],
    extraBots: [
      { text: '刚想撤回结果手机卡了两秒，眼睁睁看着已读涨了', detail: '平时从不说话的同事突然冒出来发了个点赞' },
      { text: '把给朋友的语音发进了工作群，开口第一句就是卧槽', detail: '老板淡淡回了句，注意一下措辞' },
      { text: '凌晨两点在相亲相爱一家人群里发了个拼单链接', detail: '二姨五秒后秒回，这个拼完多少钱呀' },
      { text: '群里本来静悄悄，我一发完上面立刻显示对方正在输入', detail: '班主任回了个微笑表情，什么字都没打' },
    ],
  },
  q06: {
    clumsyPairs: [
      { text: '我躲被窝刷视频手滑点赞，结果屏幕突然爆亮照出脸', detail: '有人小声问了句，几点了怎么还不睡啊' },
      { text: '刚关灯十分钟我就忍不住翻身，床板咯吱响了三声', detail: '隔壁床幽幽来了一句，你也没睡着对吧' },
    ],
    extraBots: [
      { text: '黑暗里突然飘来一声饿了，接着响起拆薯片的声音', detail: '全屋异口同声问他，还剩多少分一口' },
      { text: '有人手机忘关静音，外卖骑手一个电话震醒全屋', detail: '我直接坐起来问，点的烧烤还是炸鸡' },
      { text: '本来鸦雀无声，斜对面被窝里突然憋不住笑出猪叫', detail: '大家齐刷刷喊他把刚才那个视频发群里' },
      { text: '窗外刚过十二点，有人在黑暗里叹了口超长的气', detail: '我接了句，你也明天早八不想起吧' },
    ],
  },
  q07: {
    clumsyPairs: [
      { text: '我本来想砍一半，嘴瓢把八十喊成了一百八', detail: '太丢人了赶紧摆手说算了算了转身就跑' },
      { text: '砍了十分钟便宜了两块钱，老板像看傻子一样看我', detail: '最后还是掏钱买了，感觉不买对不起他' },
    ],
    extraBots: [
      { text: '放狠话说超过五十我不要，结果人家标价本来就三十五', detail: '脸红着掏出三十五扫码，拿了东西秒撤' },
      { text: '拉着朋友演双簧假装要走，老板居然头也不抬说慢走', detail: '走出去十米又灰溜溜折回来按原价买了' },
      { text: '跟景区分店老板磨破嘴皮，转身发现网购便宜一半', detail: '假装说去取点现金，直接顺着巷子溜了' },
      { text: '我问能不能抹个零，老板直接把九十八抹成了一百', detail: '笑着说您真幽默，放下东西赶紧溜了' },
    ],
  },
  q08: {
    clumsyPairs: [
      { text: '听了两分钟一个词听不懂，以为自己退化太严重了', detail: '冲门口保安尴尬笑了下，小声说不好意思' },
      { text: '环顾四周发现全屋都穿着正装，只有我穿个短裤', detail: '我说了句走错门了打扰各位，飞快退出来' },
    ],
    extraBots: [
      { text: '黑板上画满了我连符号都不认识的微积分公式', detail: '冲旁边哥们点点头，借过借过我找错楼了' },
      { text: '推门进去发现全屋十二个人齐刷刷盯着我鼓掌', detail: '硬着头皮说了句各位继续，顺手带上了门' },
      { text: '坐下才发现老师讲的居然是纯法语，我选的是英语', detail: '弯着腰跟后排摆摆手，小声说了声抱歉' },
      { text: '看到白板上写着年度预算复盘，可我只是来面试的', detail: '对离门最近的姐姐说，不好意思进错屋了' },
    ],
  },
  q09: {
    clumsyPairs: [
      { text: '点了个番茄牛腩饭，打开只有满满一盒白米饭', detail: '先愣了五秒怀疑自己眼神，赶紧拍图找客服' },
      { text: '备注写多放点辣椒，老板真给我单装了半斤干辣椒', detail: '忍不住笑出声，挑出两颗其他的全收起来了' },
    ],
    extraBots: [
      { text: '冰美式送到居然还是滚烫的，杯身贴着热饮勿烫', detail: '先喝了一口确认没中毒，然后默默给个好评' },
      { text: '点了份无骨鸡爪，打开塑料袋里还附赠了一把剪刀', detail: '盯着那把剪刀看了半天，决定先发给朋友看' },
      { text: '拌面没给拌料包，但贴心附赠了三包番茄酱', detail: '翻了遍袋子底部，最后去厨房自己拌了老干妈' },
      { text: '备注写不要葱花，结果老板把葱单独装了个小盒', detail: '觉得店家挺较真，把那盒葱放进冰箱留着了' },
    ],
  },
  q10: {
    clumsyPairs: [
      { text: '环境太吵我一直笑着点头，结果人家在说自己生病了', detail: '人家皱着眉问我，这事很好笑吗' },
      { text: '我顺嘴接了句确实不错，其实根本没听清前半句', detail: '他愣了一下回我，你真觉得被扣工资不错？' },
    ],
    extraBots: [
      { text: '理发师在吹风机轰鸣里问我话，我全程嗯嗯好', detail: '吹完他拍拍我说，那今天给你办个三千的卡' },
      { text: '听不清外卖员说啥，连着说了两声放门口就行', detail: '电话那头沉默两秒说，我是你快递柜客服' },
      { text: '对方方言太重我一直附和是呀是呀，结果是在问我姓啥', detail: '大爷乐了，说小伙子你贵姓是呀啊' },
      { text: '开会走神被人点名，我脱口而出我完全同意', detail: '经理笑着问我，那具体让你先做第一版行不' },
    ],
  },
  q11: {
    clumsyPairs: [
      { text: '先原地石化三秒，然后把背包里每个暗袋全翻了个底朝天', detail: '最后找房东拿备用钥匙，还被念叨了十分钟' },
      { text: '不信邪地拧了三下门把手，幻想门其实没锁严实', detail: '叫了开锁师傅，十秒钟打开收了我一百五' },
    ],
    extraBots: [
      { text: '站在门口倒带回忆，刚才出门到底听没听见锁门声', detail: '坐楼道台阶等到室友下班回来救我' },
      { text: '下意识伸手摸门框上面，虽然我从没往那放过钥匙', detail: '翻微信找了三家开锁，挑了个最便宜的' },
      { text: '先看手机电量够不够撑到救兵来，顺便骂自己蠢', detail: '打车去我妈公司拿备用钥匙再折返' },
      { text: '对着智能锁的指纹区按了半天，才想起租的是老锁', detail: '靠着门刷了半小时手机，等对象带钥匙回来' },
    ],
  },
  q12: {
    clumsyPairs: [
      { text: '镜子里我的刘海短得像狗啃过，但我嘴上还是说挺好', detail: '刚拐过街角立刻下单买了两顶鸭舌帽' },
      { text: '刚想开口阻止，地上已经落了一大撮黑头发了', detail: '飞快扫完码逃跑，发誓半年不再进这家店' },
    ],
    extraBots: [
      { text: '明明只要修发尾，剪完两侧凉飕飕的像开了空调', detail: '低头猛冲回家，先冲了个头企图拯救发型' },
      { text: '坐下时还挺期待，剪完感觉自己像颗刚剥壳的卤蛋', detail: '赶紧拍照发闺蜜群，问大家还能不能抢救' },
      { text: '他剪着剪着突然沉默了，然后开始疯狂给我吹造型', detail: '出门一阵风吹散了定型，当场原地破防' },
      { text: '我摘下眼镜啥也看不清，戴上那一秒差点认不出自己', detail: '绕路避开了熟人常去的奶茶店偷偷回家' },
    ],
  },
  q13: {
    clumsyPairs: [
      { text: '不小心碰倒一整摞精装书，声音大得像塌方一样', detail: '好几个同学同时转头，我恨不得钻桌底下去' },
      { text: '想偷偷放个无声屁结果椅子吱呀响得特别清脆', detail: '对面女生强忍着没笑，飞快低头继续写笔记' },
    ],
    extraBots: [
      { text: '手机闹钟没关静音，铃声在四楼自习室响彻云霄', detail: '周围一圈人齐刷刷抬头行注目礼' },
      { text: '刚想喝口可乐，拧开瓶盖那声呲气响得像轮胎漏气', detail: '斜对面哥们冲我竖了个大拇指，挺解压的' },
      { text: '肚子饿得咕噜叫了整整五秒，还带着回音', detail: '旁边女生默默递过来两颗水果糖给我' },
      { text: '脚麻了起身差点把整张椅子带翻，扶住时又磕了一下', detail: '管理员走过来温和地冲我比了个嘘的手势' },
    ],
  },
  q14: {
    clumsyPairs: [
      { text: '眼皮闭太紧一直微微抽动，生怕一睁开就对上视线', detail: '没忍住咽了口口水，我妈直接喊我起来关灯' },
      { text: '被窝里藏着发烫的游戏机，又不敢动弹生怕出声', detail: '手柄不小心碰到床栏响了一声，当场被没收' },
    ],
    extraBots: [
      { text: '鼻子突然巨痒，手就在被子里却死活不敢抬起来挠', detail: '实在憋不住打了个大喷嚏，全场破功' },
      { text: '刚关掉小说屏幕余光还亮着，假装呼吸均匀结果喘太大声', detail: '我爸摸了一下我的手机说，怎么还热乎着' },
      { text: '听见我妈在客厅拆零食袋，馋得口水都要流枕头上了', detail: '忍不住翻了个大身，她立刻问我是不是没睡' },
      { text: '假装打呼噜结果学得太夸张，把自己先逗乐了', detail: '肩膀一抖一抖憋笑，被我妈一巴掌拍醒' },
    ],
  },
  q15: {
    clumsyPairs: [
      { text: '油锅刚热把带水的菜倒进去，油点子劈里啪啦像放鞭炮', detail: '最后炒糊了一半，我自己硬着头皮全吃了' },
      { text: '看教程写放盐少许，我愣是没搞懂少许到底是几勺', detail: '齁咸无比，兑了一大锅水煮成了奇怪的汤' },
    ],
    extraBots: [
      { text: '煎蛋粘在锅底死活铲不起来，最后铲成了蛋碎渣', detail: '盖在热米饭上拌了酱油，我自己吃光了' },
      { text: '想做可乐鸡翅，结果把老抽当生抽倒了半瓶黑得发亮', detail: '拍完黑暗料理照片，最后含泪倒进了厨余桶' },
      { text: '切土豆丝切着切着变成了土豆块，干脆改炖土豆', detail: '对象很给面子吃了两碗，说挺下饭的' },
      { text: '煮面水还没开我就把面放进去了，煮成了一锅面糊', detail: '实在咽不下去，转头点了一份黄焖鸡外卖' },
    ],
  },
  q16: {
    clumsyPairs: [
      { text: '怎么越坐人越少，报站名听起来一个比一个陌生', detail: '赶紧冲下车站在站台愣神，重新查换乘路线' },
      { text: '窗外突然从高楼大厦变成了大片农田我才警觉', detail: '下车第一件事是看对面站台还有没有末班车' },
    ],
    extraBots: [
      { text: '明明要去市中心，抬头看线路图离终点站只剩两站了', detail: '顺着楼梯狂奔到对面站台，差点没赶上返程' },
      { text: '耳机摘下来才听清报站，每一站都在离目的地更远', detail: '在陌生站台买了瓶水压压惊，顺便发条吐槽' },
      { text: '看窗外夕阳怎么跑到反方向去了，才发现坐反了四站', detail: '果断出站打车，不然肯定彻底迟到' },
      { text: '正奇怪今天车怎么开得这么快，结果是反方向快车', detail: '下车先骂了自己两句，然后默默排回对面的队' },
    ],
  },
});

/**
 * 12 Contemporary Viral / Party / Work / Midnight Text Prompts (q17-q28).
 * Every question has 2 base pairs + 4 extraBots + 2 clumsyPairs = 8 unique, tightly matched replies!
 */
export const EXTRA_TEXT_QUESTIONS = Object.freeze([
  {
    id: 'q17',
    format: 'text',
    category: 'party',
    question: '请描述一种只有中国学生才懂的尴尬。',
    followUp: '那一刻你为了装作若无其事，顺手做了什么动作？',
    pairs: [
      {
        text: '早读大家突然停了，只有我把最后半句喊得震天响',
        detail: '假装清嗓子，飞快翻了两页其实根本没在看',
      },
      {
        text: '跟老师说再见，嘴瓢喊了一声妈',
        detail: '直接加速小跑出了校门，连书包拉链都没拉',
      },
    ],
    clumsyPairs: [
      {
        text: '教室里突然安静下来结果我还在小声嘀咕，真的超社死',
        detail: '当时好像赶紧低头盯着课桌左上角，脸烫得不行',
      },
      {
        text: '体育课解散时我一个人站原地发呆，全班都在看我哈哈',
        detail: '赶紧蹲下假装系鞋带，其实那天穿的是魔术贴',
      },
    ],
    extraBots: [
      { text: '走廊对面挥手我热情回挥，结果人家是在叫我身后的人', detail: '顺势把手举高挠了挠后脑勺，假装在整理刘海' },
      { text: '午休睡醒嘴角挂着口水印，站起来答题全班都在憋笑', detail: '拿语文书挡着下半张脸念完了一整段课文' },
      { text: '发卷子从高分往下念，念到最后讲台只剩我那一张', detail: '走上去拿卷子时故意走得很慢，假装挺淡定' },
      { text: '上台擦黑板够不到最上面，踮脚差点把裤脚扯响', detail: '装作上面那行不用擦，拍拍手直接走下讲台' },
    ],
  },
  {
    id: 'q18',
    format: 'text',
    category: 'party',
    question: '用一句话证明你真的坐过早八的公交车。',
    followUp: '下车那一刻你最先确认自己身上的哪样东西还在？',
    pairs: [
      {
        text: '急刹车那一下，全车人像多米诺骨牌齐刷刷往左歪',
        detail: '先摸右耳，生怕无线耳机被挤掉进车厢缝里',
      },
      {
        text: '站着不扶杆也能稳如老狗，因为四个背包把我焊死了',
        detail: '赶紧低头检查豆浆杯盖有没有被压爆',
      },
    ],
    clumsyPairs: [
      {
        text: '早上七点四十的车厢全是热包子味和没睡醒的沉默感',
        detail: '摸了下口袋里的校园卡，嗯不对好像先摸的手机',
      },
      {
        text: '司机每次关后门前都要吼一嗓子往里走一走，太真实了',
        detail: '确认帆布包还在肩上，没被后门夹在外面',
      },
    ],
    extraBots: [
      { text: '明明离下车还有三站，我就已经开始艰难往后门挪了', detail: '先摸书包侧袋里那把折叠伞还在不在' },
      { text: '脸贴着冰凉的车窗玻璃眯了十分钟，下车印出道红杠', detail: '抬手确认眼镜有没有被旁边羽绒服蹭歪' },
      { text: '前门刚挤上去，刷卡机滴了一声但我半个身子还在门外', detail: '赶紧摸兜里的门禁卡和压扁的鸡蛋灌饼' },
      { text: '前排大爷拎的韭菜盒子，一上车就把我彻底熏醒了', detail: '低头看白鞋有没有被踩出两个黑脚印' },
    ],
  },
  {
    id: 'q19',
    format: 'text',
    category: 'party',
    question: '开黑或打游戏时，最容易让人瞬间破防的一句话是什么？',
    followUp: '听完那句话，你在语音里实际回了什么？',
    pairs: [
      {
        text: '“没事这波我的”，然后下一波他还是第一个没了',
        detail: '我沉默了三秒，只回了一句下把别选这个了',
      },
      {
        text: '团战打一半他说“等会儿我外卖到了你们先顶住”',
        detail: '笑着说没事你先拿，手里键盘快敲冒烟了',
      },
    ],
    clumsyPairs: [
      {
        text: '队友喊“我以为你会跟上”，但我大招明明还在冷却啊',
        detail: '我就发了个问号，结果手滑点成了干得漂亮',
      },
      {
        text: '他说“你这走位怎么像人机”，气得我差点把鼠标拍桌子上',
        detail: '嘴硬回了一句我刚才网卡了，其实延迟只有二十',
      },
    ],
    extraBots: [
      { text: '残血极限反杀成功，结果屏幕正中弹出重新连接中', detail: '在麦里连喊了三声快帮我挡一下' },
      { text: '刚夸完自己这局稳如泰山，草丛直接蹦出四个大汉', detail: '干笑两声说兄弟们我把对面大招全骗完了' },
      { text: '苦战三十分钟翻盘后他问，这把不是人机匹配吗', detail: '直接关麦喝了口水，假装刚才耳机断线了' },
      { text: '他大喊快救我快救我，我闪现过去他自己跑得比谁都快', detail: '憋了半天只憋出一句，你可真是我好兄弟' },
    ],
  },
  {
    id: 'q20',
    format: 'text',
    category: 'party',
    question: '你点过最离谱的一次外卖备注是什么？',
    followUp: '收到餐后，商家最后是怎么回应你的？',
    pairs: [
      {
        text: '写着“微微微辣，辣到会哭的那种千万别放”',
        detail: '餐盒盖上用油性笔回了四个字：纯白汤放心',
      },
      {
        text: '求老板多给两根香菜，结果打开像买了一大把菜',
        detail: '小票底下画了个笑脸，还白送了包榨菜',
      },
    ],
    clumsyPairs: [
      {
        text: '写了“麻烦把葱挑得一根不剩，谢谢善良老板”哈哈',
        detail: '没写字条回复，但打开看还真挑得干干净净',
      },
      {
        text: '让骑手别敲门放门口就行，多打了三个感叹号显得好凶',
        detail: '骑手发消息说已轻放门口，祝您用餐愉快',
      },
    ],
    extraBots: [
      { text: '备注写失恋了求多给两块肉，其实只是单纯嘴馋', detail: '老板多塞了个卤蛋，还写着下一个更乖' },
      { text: '写不要冰只要一点点冰，我自己写完都看不懂', detail: '店家单独用小杯装了几块冰让我自己倒' },
      { text: '备注千万别放折耳根，结果点了家本来就不放的店', detail: '小票上贴了张便利贴写着：本店真没这玩意' },
      { text: '写“麻烦画只小猫在袋子上”，纯粹想试试店家理不理', detail: '袋子上真画了个歪歪扭扭的猫头，笑了一晚上' },
    ],
  },
  {
    id: 'q21',
    format: 'text',
    category: 'party',
    question: '摸鱼时老板或老师突然走到背后，你切屏最慌的一次？',
    followUp: '对方停在你背后看了几秒，最后说了句什么？',
    pairs: [
      {
        text: '手一抖把工作表格最小化了，留了满屏购物网站在上面',
        detail: '他瞄了一眼说，这双鞋我上周也看过挺舒服',
      },
      {
        text: '狂按切屏切成了空白桌面，我只好对着壁纸假装沉思',
        detail: '他拍拍我肩膀说，累了就歇会儿别盯屏幕发呆',
      },
    ],
    clumsyPairs: [
      {
        text: '本来在看搞笑视频，急着切屏结果把音量不小心拉满了',
        detail: '他好像憋笑憋得厉害，咳了两声说声音小点',
      },
      {
        text: '假装疯狂敲代码，其实光标停在微信搜索框里乱打拼音',
        detail: '他说你这个方案进展不错，搞得我更心虚了',
      },
    ],
    extraBots: [
      { text: '切屏太快切回了上午刚被他打回来的旧版本 PPT', detail: '他皱着眉说，怎么改了一下午又改回去了' },
      { text: '手忙脚乱点关闭，结果弹窗问我是否保存未完成表单', detail: '他淡淡说了句，先别关，刚好帮我看个数据' },
      { text: '我顺手把浏览器窗口拖窄，假装自己在对照查资料', detail: '他看了一眼问我，查资料怎么还带弹幕的' },
      { text: '干脆一动不动假装在看长图，其实页面早卡死了', detail: '他站了五秒转身走了，我后背汗都透了' },
    ],
  },
  {
    id: 'q22',
    format: 'text',
    category: 'party',
    question: '哪一件不起眼的小事，突然让你觉得「真累了/真长大了」？',
    followUp: '那天晚上你是怎么把自己哄好的？',
    pairs: [
      {
        text: '下班提着外卖塑料袋断了，汤洒了一鞋面站在电梯口发呆',
        detail: '回家洗了个超烫的热水澡，又重新点了一份',
      },
      {
        text: '逛超市第一反应不再是买零食，而是盯着打折纸巾算单价',
        detail: '顺手给自己多拿了根最贵的雪糕当补偿',
      },
    ],
    clumsyPairs: [
      {
        text: '大概是连续加班三天，回家发现快递拆都懒得拆的时候吧',
        detail: '躺沙发上放空了半小时，点了个炸鸡立刻满血',
      },
      {
        text: '生病自己挂号取药还顺路买了菜，突然感觉挺独立的',
        detail: '喝了碗热粥早早钻被窝，睡到第二天中午',
      },
    ],
    extraBots: [
      { text: '周末难得没人找，手机一上午只有两条垃圾短信', detail: '自己去看了场冷门电影，出来心情反而挺松快' },
      { text: '以前熬夜到三点照样蹦迪，现在十一点眼皮就打架', detail: '乖乖泡了个脚，关灯听着播客秒睡了' },
      { text: '朋友问我最近怎么样，打了一大段字最后删成挺好的', detail: '下楼买了杯冰奶茶，慢悠悠散了半小时步' },
      { text: '开始认真研究哪种枕头不落枕，还有哪款保温杯轻便', detail: '把购物车里心仪很久的小摆件果断结账了' },
    ],
  },
  {
    id: 'q23',
    format: 'text',
    category: 'party',
    question: '你发过一条最「装」、或发完五分钟就想设为仅自己可见的动态？',
    followUp: '最后你是立刻删了，还是硬撑着留到了天亮？',
    pairs: [
      {
        text: '半夜听完悲伤情歌发了句英文歌词，天亮看脚趾抠地',
        detail: '早起第一眼刷到，零点五秒内光速删掉',
      },
      {
        text: '为了拍杯咖啡摆拍了二十分钟，配文却写着随手一拍',
        detail: '已经有人点赞了不好意思删，三天后改成私密',
      },
    ],
    clumsyPairs: [
      {
        text: '写了一大段很文艺的晚安感言，发完发现有个错别字',
        detail: '纠结了半天还是删了重发，假装没人看见过',
      },
      {
        text: '晒了张健身房自拍配文自律，其实刚办卡第一天哈哈',
        detail: '硬撑着留着了，免得被朋友发现我三天就弃坑',
      },
    ],
    extraBots: [
      { text: '发了条暗戳戳吐槽的话，忘了屏蔽当事人本人', detail: '三分钟后发现冷汗直冒，连夜删动态装死' },
      { text: '旅游回来发九宫格精修图，结果忘了裁掉脚边垃圾桶', detail: '评论区有人指出来之后，嘴硬回那是行为艺术' },
      { text: '凌晨三点发了一条“人间不值得”，其实只是饿了', detail: '吃完夜宵冷静下来，自己赶紧设成了仅自己可见' },
      { text: '拍窗外夜景配了句深沉的诗，被我妈问是不是失恋了', detail: '解释完立刻秒删，再也不敢半夜发矫情文案' },
    ],
  },
  {
    id: 'q24',
    format: 'text',
    category: 'party',
    question: '你网购过最离谱、拆开快递只想问自己当时在想啥的东西？',
    followUp: '那个玩意儿现在在家里的什么角落吃灰？',
    pairs: [
      {
        text: '买了个号称自动剥瓜子机，结果塞进去吐出来的全是渣',
        detail: '被我塞在电视柜最底层，过年都不好意思拿出来',
      },
      {
        text: '半夜刷直播买了套迷你锅具，到手发现只够煎半个鹌鹑蛋',
        detail: '现在摆在书架上，当成抽象摆件供着了',
      },
    ],
    clumsyPairs: [
      {
        text: '买过一个懒人躺着看手机眼镜，戴上五分钟差点看吐了',
        detail: '好像丢在床头柜第二个抽屉里，再也没摸过',
      },
      {
        text: '跟风买了根超长搓澡刷，拆开才发现我家淋浴间转不开身',
        detail: '挂在卫生间门后，偶尔拿来够高处的东西',
      },
    ],
    extraBots: [
      { text: '买了件模特穿着超仙的披风，我披上像去取经的唐僧', detail: '压在衣柜最角落，冬天冷了偶尔拿来盖腿' },
      { text: '冲动下单了一台家用棉花糖机，用一次洗机器洗到哭', detail: '洗干净装回原包装箱，打算哪天挂二手出掉' },
      { text: '买了个声控发光水杯，半夜打个喷嚏床头开始蹦迪', detail: '把底部电池抠出来以后，勉强当普通杯子用' },
      { text: '凑满减买了十双荧光绿袜子，至今没勇气穿出门', detail: '全在阳台上晾过一次，现在只在冬天在家穿' },
    ],
  },
  {
    id: 'q25',
    format: 'text',
    category: 'party',
    question: '跟不熟的人电梯或拼车冷场了，你憋出过最尬的一句破冰话？',
    followUp: '对方接完你的话，空气是不是更安静了？',
    pairs: [
      {
        text: '看着外面大太阳，我嘴瓢问人家今天是不是快下雨了',
        detail: '对方抬头看了一眼天，礼貌地回了个应该不会吧',
      },
      {
        text: '夸人家今天穿的鞋子挺白，说完才发现对方穿的黑靴子',
        detail: '空气凝固了足足十秒，我俩同时低头看手机',
      },
    ],
    clumsyPairs: [
      {
        text: '我憋了半天问人家吃饭了吗，当时其实才早上八点半',
        detail: '他说刚吃完早饭，然后我俩就彻底没词了',
      },
      {
        text: '硬聊了一句这电梯上升得挺稳哈，我自己听完都想笑',
        detail: '人家嗯了一声笑了下，我就再也不敢开口了',
      },
    ],
    extraBots: [
      { text: '问新同事老家哪的，人家说完我接了句那儿的特产挺好吃吧', detail: '他说其实我也不知道，然后一路安静到下车' },
      { text: '想夸对方发型好看，脱口而出你头发剪得真短啊', detail: '人家摸摸头说昨天刚剪失败了，我恨不得跳车' },
      { text: '指着车窗外说堵车真烦，结果前方的车正好开始通畅了', detail: '司机大哥笑了一声，后面五分钟没人再说话' },
      { text: '随口问你平时周末喜欢干嘛，人家答睡觉，我也答我也一样', detail: '说完双双陷入沉默，只剩空调风呼呼响' },
    ],
  },
  {
    id: 'q26',
    format: 'text',
    category: 'party',
    question: '凌晨两点睡不着，你脑子里突然冒出过最离谱的念头或计划？',
    followUp: '第二天睡醒之后，你真的去执行了吗？',
    pairs: [
      {
        text: '突然决定从明天开始五点起床学日语，顺便练出马甲线',
        detail: '一觉睡到十点半，只记得把闹钟给关了',
      },
      {
        text: '认真算了一下如果现在辞职去海边摆摊卖烤肠多久回本',
        detail: '醒来老老实实打卡上班，烤肠摊只活在梦里',
      },
    ],
    clumsyPairs: [
      {
        text: '半夜特别想把整个房间家具全部重新挪一遍换个风水',
        detail: '第二天一看衣柜那么沉，直接放弃了这个念头',
      },
      {
        text: '搜了半小时怎么自己在家种草莓，连花盆都加购物车了',
        detail: '早上起来清空了购物车，想起我连绿萝都养不活',
      },
    ],
    extraBots: [
      { text: '打开记事本打算写一本爆款小说，连主角名字都起了十个', detail: '第二天打开只写了三行简介，至今停在第一章' },
      { text: '突然特别想知道如果恐龙没灭绝现在地铁怎么设计', detail: '搜了俩科普视频就睡着了，醒来完全忘了结论' },
      { text: '制定了一份精确到每十分钟的自律作息表还设了八个闹钟', detail: '第一个闹钟响的时候我就把后面七个全删了' },
      { text: '半夜狂看美食教程，发誓明天一早亲自做一顿大餐', detail: '中午醒来直接打开了外卖软件点了个猪脚饭' },
    ],
  },
  {
    id: 'q27',
    format: 'text',
    category: 'party',
    question: '出门旅游踩雷，哪一秒让你差点想当场改签回家？',
    followUp: '最后那趟旅行有没有什么意外挽回好感的瞬间？',
    pairs: [
      {
        text: '花两小时排队进网红古镇，发现里面卖的烤肠跟我家楼下一样',
        detail: '绕到后面没人的小巷喝了碗冰粉，倒是挺舒服',
      },
      {
        text: '特意看天气预报是晴天，一下高铁瓢泼大雨连鞋都灌满了',
        detail: '在便利店躲雨认识了个本地老板，请我们喝了热茶',
      },
    ],
    clumsyPairs: [
      {
        text: '订的海景房推开窗只看到一小块蓝，其他全是对面楼墙',
        detail: '晚上去海边吹风吃大排档，味道意外挺不错的',
      },
      {
        text: '跟着攻略走了三公里找老店，到了门口挂着今日休息',
        detail: '随便进了隔壁一家无名小馆，居然成了全场最佳',
      },
    ],
    extraBots: [
      { text: '景区大巴绕山路晃了一小时，下车发现雾大得十米外啥也没有', detail: '下山路上突然云散了，看见半个山谷的彩虹' },
      { text: '拉着大箱子爬青石板台阶找民宿，轮子半路直接崩飞一个', detail: '民宿老板骑小电驴下山接我，还免了一晚房费' },
      { text: '冲着美食街去的，吃了一圈全是全国统一的臭豆腐大鱿鱼', detail: '打车听司机推荐去了菜市场后门，吃到撑' },
      { text: '凌晨四点爬起来看日出，冻成冰棍结果阴天啥也没露头', detail: '回程顺路喝到一碗滚烫的羊汤，瞬间原谅一切' },
    ],
  },
  {
    id: 'q28',
    format: 'text',
    category: 'party',
    question: '明明心里超在意或超尴尬，但你嘴上硬装无所谓的一次经历？',
    followUp: '回到家没人看见的时候，你实际是什么状态？',
    pairs: [
      {
        text: '平地摔了个大马趴，爬起来笑着拍灰说这地砖真结实',
        detail: '回家掀开裤腿一看膝盖青了一大块，嘶嘶抽凉气',
      },
      {
        text: '本来准备了好久的小礼物被对方随手放桌上，笑着说小玩意',
        detail: '躺床上复盘了半小时，下次再也不挑那么久了',
      },
    ],
    clumsyPairs: [
      {
        text: '喝热汤烫得眼泪都快出来了，嘴上还说刚好不烫挺好喝的',
        detail: '回家照镜子发现舌尖起泡了，连着喝了三天凉水',
      },
      {
        text: '抽盲盒抽到最不想要的隐藏雷款，还强颜欢笑说挺可爱的',
        detail: '到家立刻随手塞抽屉深处，眼不见心不烦',
      },
    ],
    extraBots: [
      { text: 'KTV 唱歌破了个惊天大音，故作镇定说我这是摇滚唱腔', detail: '回家窝在被子里捂着脸尴尬了整整一晚上' },
      { text: '约好见面被临时放鸽子，秒回没事儿我正好想在家躺着', detail: '看着提前化好的妆叹了口气，顺手给自己点了顿大餐' },
      { text: '打球投了个离谱三不沾，耸耸肩说刚才风太大了', detail: '回家连刷了五个投篮教学视频暗暗较劲' },
      { text: '吃变态辣辣到灵魂出窍，硬撑着擦汗说还行也就微辣吧', detail: '冲回家一口气炫了半盒牛奶才缓过劲来' },
    ],
  },
]);

/**
 * 12 Dedicated Couple / Two-Human Bonding Prompts (c01-c12) — `category: 'couple'`.
 * Designed for 2 real humans finding EACH OTHER among 2–6 AI impostors!
 * Every prompt has 2 base pairs + 4 extraBots + 2 clumsyPairs = 8 warm, witty, non-cringe replies.
 */
export const COUPLE_TEXT_QUESTIONS = Object.freeze([
  {
    id: 'c01',
    format: 'text',
    category: 'couple',
    question: '用一句只有熟悉你的人才能秒懂的小习惯或暗号，让对面在 AI 里认出你（别报名字！）',
    followUp: '如果对面这局居然把 AI 认成了你，你准备怎么「惩罚」TA？',
    pairs: [
      {
        text: '每次出门前我都得原地找三遍手机，其实就攥在自己手里',
        detail: '罚 TA 承包下一次见面的饮料，不准讨价还价',
      },
      {
        text: '口头上天天喊着早睡早起，结果半夜最精神的就是我',
        detail: '罚 TA 现场一本正经夸我三句还不许笑场',
      },
    ],
    clumsyPairs: [
      {
        text: '就是那个平时爱嘴硬、但你稍微顺两句毛就立刻笑场的人',
        detail: '认错的话就罚 TA 今晚乖乖听我安排去吃啥',
      },
      {
        text: '每次点外卖纠结半小时，最后还是点了老三样的那个家伙',
        detail: '要是认错了，我就先冷哼五秒钟等 TA 道歉',
      },
    ],
    extraBots: [
      { text: '一到选吃什么就说随便，但你报完名我又全都不想吃', detail: '罚 TA 下次出门当专属拍照工具人，拍到满意' },
      { text: '看电影总是嘴硬说不困，结果演到一半先靠着打盹了', detail: '罚 TA 下次聚会全权规划路线，不能问我怎么办' },
      { text: '发消息喜欢一口气发五六条短的，从来不合并成一段', detail: '罚 TA 给我剥一整碗虾或者橘子，不许偷吃' },
      { text: '手机电量常年低于 15%，但永远淡定说肯定撑得到家', detail: '认错就罚 TA 给刚才那个 AI 写一封感谢信哈哈' },
    ],
  },
  {
    id: 'c02',
    format: 'text',
    category: 'couple',
    question: '如果现在立刻放假 48 小时不用回任何人消息，你最想拉着 TA 去干嘛？',
    followUp: '出发前你一定会偷偷塞进包里的一样东西是什么？',
    pairs: [
      {
        text: '找个靠海或者有山的小民宿，啥攻略不做就窝着看电影吃零食',
        detail: '一包你最爱吃但平时嫌贵舍不得买的小零嘴',
      },
      {
        text: '直接买张最近的车票去陌生城市瞎逛，走到哪算哪吃到撑',
        detail: '满电的充电宝和两根线，免得你手机又只剩 5%',
      },
    ],
    clumsyPairs: [
      {
        text: '先一起睡个昏天黑地的懒觉，醒了就去吃顿超满足的大餐',
        detail: '肯定塞件薄外套，怕晚上吹风你会偷偷喊冷',
      },
      {
        text: '租辆车顺着环海公路慢慢开，停下来看一场完整的日落',
        detail: '偷偷带个拍立得或者相机，把你发呆的样子拍下来',
      },
    ],
    extraBots: [
      { text: '去游乐场把不敢坐的项目全坐一遍，晚上去夜市扫街', detail: '创可贴和晕车药，总要有一个人当靠谱的后勤' },
      { text: '哪也不去就在家拉上窗帘打两天游戏，渴了就点外卖', detail: '偷偷囤两桶冰阔落和一大堆鸭脖鸡爪' },
      { text: '去泡个私汤温泉，晚上边数星星边把积攒的八卦聊完', detail: '蓝牙小音箱，放歌的时候气氛会好十倍' },
      { text: '逛一天宜家或者书店，假装已经在布置以后一起住的小屋', detail: '带把折叠伞，每次跟你出门感觉都很容易赶上下雨' },
    ],
  },
  {
    id: 'c03',
    format: 'text',
    category: 'couple',
    question: '说一个你平时没怎么提过、但其实偷偷记了很久的小瞬间。',
    followUp: '如果此刻对面就坐在你眼前，你最想补上一句什么话？',
    pairs: [
      {
        text: '有次我状态特别差没说出口，你顺手递了杯热的还帮我解围',
        detail: '其实你比自己以为的要细心多了，谢谢你呀',
      },
      {
        text: '有回我随口吐槽过的倒霉事，隔了好久你居然还记得问后续',
        detail: '下次我也会记得多照应你的，不光让你操心',
      },
    ],
    clumsyPairs: [
      {
        text: '就是某次聊完天突然觉得，能这么毫无顾忌扯淡真挺难得的',
        detail: '虽然平时爱互相损，但跟你玩是真的挺开心',
      },
      {
        text: '半夜我随便提了一句想吃的东西，隔天居然真出现在桌上',
        detail: '以后别光顾着顺着我，你想要什么也直接说',
      },
    ],
    extraBots: [
      { text: '我随口说过讨厌的配菜，后来每次一起点单你都会提前避开', detail: '你能记住这些细节，其实我当时偷偷记心里了' },
      { text: '有回淋雨狼狈得不行，你边吐槽我笨边飞快递来干纸巾', detail: '以后你再吐槽我我也听着，尽量不顶嘴了' },
      { text: '有次意见不合僵住了，你先发了个搞笑表情包给台阶下', detail: '谢谢你每次愿意先破冰，下次换我先发图' },
      { text: '有次在人群里回头找人，发现你早就举着东西在原地等我', detail: '那一刻真的觉得有个靠谱搭子太省心了' },
    ],
  },
  {
    id: 'c04',
    format: 'text',
    category: 'couple',
    question: '如果我俩一起流落荒岛，第一天最可能因为什么屁大点事吵起来？',
    followUp: '按我俩的性格，最后一般是谁先服软、怎么哄好的？',
    pairs: [
      {
        text: '为了先搭棚子还是先找椰子喝，两个人都觉得自己最有道理',
        detail: '一般是我先憋不住笑场，递个果子过去就算和好了',
      },
      {
        text: '绝对是因为方向感争执，明明谁也不知道海滩另一头有啥',
        detail: '最后大概率互相给个台阶，然后抱团吐槽这破岛',
      },
    ],
    clumsyPairs: [
      {
        text: '肯定是你嫌我带的东西太没用，我嫌你干活太磨蹭哈哈',
        detail: '吵完五分钟我就心软了，凑过去戳戳你胳膊求和',
      },
      {
        text: '为了晚上火堆生不起来互相甩锅，结果两个人都不会钻木',
        detail: '谁先喊饿谁就先服软，一起烤个鱼瞬间忘光了',
      },
    ],
    extraBots: [
      { text: '争论行李里最后半包饼干到底是今晚吃还是留到明天', detail: '最后肯定一人掰一半，嘴上还嫌弃对方分得不均' },
      { text: '我坚持要捡个漂亮贝壳，你觉得当务之急是找淡水', detail: '你嘴上叹气，最后还是偷偷帮我挑了个最好看的' },
      { text: '谁来值夜班守火堆，结果半小时不到两个人都困得点头', detail: '算了不吵了，直接背靠背一起睡着拉倒' },
      { text: '为了谁先提议坐这趟倒霉船出海的，开始翻起旧账来', detail: '装个可怜撒个娇，基本三秒钟就能把警报解除' },
    ],
  },
  {
    id: 'c05',
    format: 'text',
    category: 'couple',
    question: '坦白一个你平时在外人面前藏得挺好、但在熟人面前藏不住的小怪癖或软肋。',
    followUp: '这个小习惯被对面戳穿的时候，你的第一反应通常是啥？',
    pairs: [
      {
        text: '在外面装得特高冷成熟，一跟熟人待一块就开始疯狂玩烂梗',
        detail: '死不承认，反咬一口说是被你带偏的',
      },
      {
        text: '平时嘴硬说啥都无所谓，其实心里早默默记了个小本本',
        detail: '赶紧转移话题，假装刚才只是随口开玩笑',
      },
    ],
    clumsyPairs: [
      {
        text: '一紧张或者兴奋就会话特别密，平时跟外人根本不这样',
        detail: '直接挥手打断，不许你再继续往下拆台了',
      },
      {
        text: '嘴上说随便其实心里早就有答案了，就等你刚好猜中那个',
        detail: '被戳穿就嘿嘿笑，顺势夸一句还是你懂我',
      },
    ],
    extraBots: [
      { text: '其实胜负欲特别强，只是嘴硬偏偏要装出一副佛系样子', detail: '强撑三秒就破功，小声嘀咕再来一局不算' },
      { text: '饿极了脾气会突然变暴躁，喂一口好吃的立刻恢复正常', detail: '理直气壮说这是低血糖机制，不能怪我本人' },
      { text: '看电影碰到戳心桥段会偷偷吸鼻子，生怕被旁边人笑话', detail: '硬说是电影院空调太冷，顺手拿纸巾擦一下' },
      { text: '每次出门前必须把门锁拉三遍确认，不然路上一直难受', detail: '嘴硬说这叫严谨，其实自己也觉得挺好笑' },
    ],
  },
  {
    id: 'c06',
    format: 'text',
    category: 'couple',
    question: '你觉得对面偷偷得意、或者有点嫌弃无语时，最藏不住的一个小动作是什么？',
    followUp: '看到这个信号时，你一般会怎么接茬或者把 TA 逗笑？',
    pairs: [
      {
        text: '得意的时候嘴角压都压不住，还要故意清嗓子假装淡定',
        detail: '故意慢两秒再使劲捧两句，看对方瞬间破功',
      },
      {
        text: '无语的时候说话突然变简短，每个字后面都像带着句号',
        detail: '立刻甩个离谱表情包或者递杯喝的赶紧破冰',
      },
    ],
    clumsyPairs: [
      {
        text: '有点烦躁的时候不爱抬头看人，低头疯狂刷手机屏幕',
        detail: '讲个巨冷的笑话转移注意力，一般十秒就笑',
      },
      {
        text: '一开心语速就会变快，还会突然冒出奇奇怪怪的冷笑话',
        detail: '顺着对方的梗继续往下编，越扯越离谱',
      },
    ],
    extraBots: [
      { text: '嘴上说着没事没事，但回消息的速度瞬间从秒回变轮回', detail: '直接发个搞笑动图外加一句认错，立刻化解' },
      { text: '偷偷炫耀的时候会斜眼偷瞄我，等我赶紧开口夸两句', detail: '装傻假装没看懂逗两句，再夸一句厉害厉害' },
      { text: '想买东西或者嘴馋的时候，眼神会往那个方向疯狂飘', detail: '直接拆穿说别瞄了，走吧一起去看看' },
      { text: '嫌弃的时候眉头会微微一挑，憋着半天不吐槽难受', detail: '干脆自己先自黑一句，把对方想说的话抢完' },
    ],
  },
  {
    id: 'c07',
    format: 'text',
    category: 'couple',
    question: '如果 TA 突然变成一只小动物，你觉得最像什么？用一句话形容。',
    followUp: '它不听话或者调皮的时候，你会怎么拿捏它？',
    pairs: [
      {
        text: '表面傲娇不让碰、其实一挠下巴就呼噜呼噜的橘猫',
        detail: '掏出最爱吃的小零食晃两下，立刻乖乖跑过来',
      },
      {
        text: '精力旺盛爱黏人、一出门就乐开花的大金毛或者小柴犬',
        detail: '假装转过身不理它，不出五秒自己就蹭过来了',
      },
    ],
    clumsyPairs: [
      {
        text: '像一只气鼓鼓的河豚，看着凶巴巴其实戳一下就泄气了',
        detail: '赶紧顺毛夸它最可爱，顺手塞块小蛋糕安抚',
      },
      {
        text: '绝对是只爱囤零食、平时傻乐呵的小仓鼠或者卡皮巴拉',
        detail: '轻轻捏捏软乎乎的脸蛋，看它拿我毫无办法',
      },
    ],
    extraBots: [
      { text: '白天懒洋洋爱睡觉、一到半夜开始跑酷的布偶猫', detail: '直接抱进怀里强制撸两分钟，挣扎无效' },
      { text: '好奇心爆棚啥都想闻一闻、但又有点胆小的小狐狸', detail: '故意拿逗猫棒或者新奇小玩意吸引它注意力' },
      { text: '看起来稳重其实超护食、认准人就不撒手的小浣熊', detail: '趁它不注意把爪子里的零食先藏起来逗它急' },
      { text: '爱顶嘴但一被夸就翘尾巴的玄凤鹦鹉', detail: '捂住耳朵不听它碎碎念，再亲一口直接关机' },
    ],
  },
  {
    id: 'c08',
    format: 'text',
    category: 'couple',
    question: '深夜两点睡不着，想拉 TA 干一件有点幼稚的事，你会提议什么？',
    followUp: '你猜 TA 听完是会直接答应，还是先吐槽你一句什么？',
    pairs: [
      {
        text: '裹上大外套偷偷溜下楼，去 24 小时便利店吃碗关东煮',
        detail: '嘴上吐槽大半夜不怕胖啊，转头已经开始穿鞋了',
      },
      {
        text: '把灯全关掉，两个人蒙在被窝里用手机手电筒讲鬼故事',
        detail: '肯定先笑我幼稚鬼，但还是会钻进来配合我',
      },
    ],
    clumsyPairs: [
      {
        text: '干脆别睡了，直接打车去山顶或者江边等一场日出吧',
        detail: '大概率先说你疯了吧，犹豫三秒问我穿多厚',
      },
      {
        text: '来一局输的人要真心话大冒险的剪刀石头布，五局三胜',
        detail: '会眯着眼说我看你就是想套我话，然后果断接招',
      },
    ],
    extraBots: [
      { text: '偷偷把冰箱里存的食材全掏出来，比赛做一碗终极黑暗泡面', detail: '先吐槽谁洗碗啊，然后立刻抢着去拿鸡蛋' },
      { text: '打开相册从最早的照片一张张翻，顺便互相揭短', detail: '一定会喊不许看那几张丑照，然后笑得比谁都欢' },
      { text: '去空无一人的操场或江边散步，大声喊一个秘密', detail: '吐槽我偶像剧看多了，但牵着手走得挺起劲' },
      { text: '两个人一起拼一套超难的乐高或者拼图，拼不完不睡', detail: '先叹气说明天还要早起，结果自己拼得最上头' },
    ],
  },
  {
    id: 'c09',
    format: 'text',
    category: 'couple',
    question: '如果给你们俩的相处写一条「防伪使用说明」，你会写哪一条？',
    followUp: '这一条如果违背了，后果通常会怎么样？',
    pairs: [
      {
        text: '生气绝不过夜，再大的事也要当晚把话说开或者先抱一下',
        detail: '违背的话两个人都会失眠，第二天顶着黑眼圈和好',
      },
      {
        text: '不管外面多累，回到对方身边都可以放心当个不用懂事的小孩',
        detail: '要是不小心太客气了，反而会觉得怪别扭的',
      },
    ],
    clumsyPairs: [
      {
        text: '每天至少分享一件今日份废话，不准因为觉得无聊就不说',
        detail: '少说一天就会觉得怪想的，睡前肯定追着补作业',
      },
      {
        text: '点菜遇到分歧时，两个都要或者石头剪刀布绝不内耗',
        detail: '违背了就会饿着肚子互相谦让半小时，最后吃泡面',
      },
    ],
    extraBots: [
      { text: '嘴硬的时候请自动翻译成反话，千万别傻乎乎当真了', detail: '一旦当真就会触发长达半小时的冷空气警报' },
      { text: '夸奖要大声说出来，吐槽要带着笑意，禁止阴阳怪气', detail: '要是忘了夸，那我就得自己明示讨夸了' },
      { text: '去哪里都可以，只要拍照时记得把我拍瘦拍好看就行', detail: '拍丑了就罚你原地重拍二十张，直到过审' },
      { text: '电量不足时支持随时贴贴充电，无需提前预约', detail: '不给充电的话，本机将在十分钟内进入委屈模式' },
    ],
  },
  {
    id: 'c10',
    format: 'text',
    category: 'couple',
    question: '回忆一次和熟悉的人在一起，让你笑到飙泪或者突然觉得很松弛的画面。',
    followUp: '那个瞬间周围有什么声音、食物或天气你还记得吗？',
    pairs: [
      {
        text: '一起压马路突然有人讲了个巨冷的笑话，结果自己笑到岔气',
        detail: '那天傍晚风吹着特别舒服，路边还有烤红薯香味',
      },
      {
        text: '俩人凑一桌吃夜宵扯淡到半夜，把平时不敢说的槽全吐光了',
        detail: '冰阔落冒着气，隔壁桌还在大声划拳特别热闹',
      },
    ],
    clumsyPairs: [
      {
        text: '有次一起躲雨挤在屋檐底下，淋湿了半边肩还在那傻乐',
        detail: '雨点砸在地上噼里啪啦的，空气里有潮湿青草味',
      },
      {
        text: '吃火锅被辣得疯狂喝水还硬说不辣，表情管理彻底崩盘',
        detail: '满屋子牛油锅底的香味，背景放着一首老歌',
      },
    ],
    extraBots: [
      { text: '在夜市摊一人啃一串烤串，嘴角沾了孜然还一本正经讲道理', detail: '摊主吆喝声混着烧烤烟火气，热闹得特别安心' },
      { text: '一起坐晚班车回家，困得迷迷糊糊差点一头磕在车窗上', detail: '窗外路灯一盏盏闪过去，车厢暖气烘得人发呆' },
      { text: '抓娃娃连抓十次全空，最后一次掉出来俩直接原地欢呼', detail: '商场背景音乐特别吵，但欢呼声比音乐还响' },
      { text: '忙完一团糟的项目后一起瘫在沙发上放空，谁也不想动', detail: '午后太阳晒进来暖洋洋的，风里有点外卖香味' },
    ],
  },
  {
    id: 'c11',
    format: 'text',
    category: 'couple',
    question: '如果要给 TA 颁一个只属于你们俩的搞笑奖项，奖杯上会刻什么名字？',
    followUp: '顺便替 TA 写一句不超过 20 字的获奖感言。',
    pairs: [
      {
        text: '「年度最会嘴硬但心最软终身成就奖」',
        detail: '谢谢评委，其实我刚才根本没感动只是风沙大',
      },
      {
        text: '「全球顶级干饭积极分子兼点单犹豫冠军」',
        detail: '我真的随便，不过今晚能不能先吃那家烤肉',
      },
    ],
    clumsyPairs: [
      {
        text: '「十级冷笑话制造机与精准踩我笑点大师奖」',
        detail: '感谢大家，下一个更冷的笑话已经在路上了',
      },
      {
        text: '「最佳情绪稳定充电宝与哄人速效救心丸奖」',
        detail: '不客气，这份工作我打算续约一辈子',
      },
    ],
    extraBots: [
      { text: '「人类高质量熬夜冠军暨明天一定早睡奖」', detail: '今晚一定十一点睡，说完这句再刷最后五分钟' },
      { text: '「反方向路痴依然自信带路探索奖」', detail: '别慌，多走两步就当顺便饭后消食散步了' },
      { text: '「手机常年低于 10% 电量依然淡定奖」', detail: '没事还有 3% 呢，撑到回家绝对绰绰有余' },
      { text: '「嘴上嫌弃我幼稚却陪我疯到底最佳拍档奖」', detail: '没办法，谁让你笑起来的时候确实挺好看的' },
    ],
  },
  {
    id: 'c12',
    format: 'text',
    category: 'couple',
    question: '最近有没有哪件很小的事，让你突然觉得「有个懂自己的人在身边真好」？',
    followUp: '当时你直接表现出来了，还是藏在心里没说？',
    pairs: [
      {
        text: '忙完一团糟的一天，打开手机看到发来的一堆日常搞笑碎碎念',
        detail: '没好意思矫情，只回了个表情包但笑了好久',
      },
      {
        text: '累到不想动弹的时候，对方直接把吃的和水都顺手买回来了',
        detail: '当场竖了个大拇指，真心说了句太靠谱了',
      },
    ],
    clumsyPairs: [
      {
        text: '什么也不用聊，各自干各自的事但在同一个空间里就很踏实',
        detail: '没说出口，心里觉得这种不尴尬的沉默挺难得',
      },
      {
        text: '我不开心的时候没讲大道理，只是陪我一起吐槽那个倒霉事',
        detail: '当时立刻满血复活了，顺手请对方喝了杯冰的',
      },
    ],
    extraBots: [
      { text: '出门忘带伞，结果在门口一眼看到有人多带了一把在等我', detail: '一路上嘴角都没放下来，觉得今天运气不错' },
      { text: '生病没胃口，结果收到一碗卖相一般但热乎乎的外卖或白粥', detail: '一口气全喝光了，还认真发了条长消息致谢' },
      { text: '看到离谱新闻或晚霞，第一个想分享的人居然秒回接住了梗', detail: '悄悄记在了心里，觉得被稳稳接住的感觉真棒' },
      { text: '遇到纠结的选择举棋不定，对方两句话直接帮我理清思路', detail: '当场拍板搞定，顺便夸了对方三句军师牛逼' },
    ],
  },
]);

/**
 * Curated post-reveal offline conversation / mini-challenge Spark Cards for 2-Player Duo Mode!
 * Works naturally for friends, roommates, coworkers, siblings, AND couples alike.
 */
export const COUPLE_SPARK_CARDS = Object.freeze({
  mutual: [
    '🎯 默契互动：双向认出通关！各自指着屏幕说一句——刚才哪一个细节让你一眼锁死对面？',
    '🎯 默契互动：AI 根本骗不了你们！现在同时报出对方最常点的一款饮料或食物，测测真实默契！',
    '🎯 默契互动：灵魂防伪认证！各自给对方的伪装/暗号打个分，再顺便夸一句对方没注意到的优点。',
    '🎯 默契互动：满分通关！约定一件这周内你们可以一起去吃或一起去干的小事吧！',
  ],
  one_sided: [
    '🎯 现场互动：有人居然把 AI 认成了熟人！认错的那一位，请现场解释为什么觉得那个 AI 比真同伴更像你！',
    '🎯 现场互动：认出对方的那位获得「读心术大师」特权，可以向认错的那位提一个真心话小问题！',
    '🎯 现场互动：AI 差点抢走你的位置！错选 AI 的那位请用带感情的语气，把刚才选的 AI 口供大声念一遍！',
    '🎯 现场互动：单向默契小惩罚——认错的那位欠对面一杯饮料或一顿小零食，不准赖账！',
  ],
  both_fooled: [
    '🎯 翻车互动：两位人类双双认错、把 AI 当成彼此！放下手机复盘一分钟：为什么 AI 演得比你们还像自己？',
    '🎯 翻车互动：AI 冒充大获全胜！作为共同翻车惩罚，现在同时说出对方最近的一个口头禅或小习惯！',
    '🎯 翻车互动：快看看各自投错的 AI 发言——两人轮流用嘴模仿一下自己选的那个 AI 刚刚说的话！',
    '🎯 翻车互动：默契值告急！赶紧击个掌或者碰个杯，立刻再来一局把场子找回来！',
  ],
});

/**
 * Smart context-aware offline replies for brand-new Host Custom Prompts when no live LLM is configured.
 * Avoids repetitive "embarrassment" clichés and adapts naturally to question intent.
 */
function buildSmartCustomFallbacks(question, neededCount, botStyle, randomFn) {
  const qText = `${question?.question || ''} ${question?.followUp || ''}`;
  const isCouple = question?.category === 'couple' || /对象|情侣|心动|恋爱|吵架|哄|TA|喜欢|约会|暧昧/.test(qText);
  const isFood = /吃|喝|外卖|做饭|奶茶|夜宵|烧烤|火锅/.test(qText);
  const isWork = /老板|代码|加班|摸鱼|上班|黑客松|开会|实习|工资|论文/.test(qText);

  const pool = isCouple
    ? [
        { text: '其实我平时嘴挺硬的，但在你面前根本装不下去', detail: '也就敢在这种游戏里偷偷说出来吧' },
        { text: '第一个冒出来的念头居然特别日常，但想到就挺想笑的', detail: '等你猜中了再当面给你补完整版' },
        { text: '感觉熟悉我的人一眼就能看穿，不熟的肯定以为我瞎编的', detail: '反正这句要是都能认错，今晚肯定要算账' },
        { text: '本来想写个酷一点的答案，想了想还是说真话算了', detail: '顺手还想起上次跟你聊过类似的事' },
        { text: '脑子里闪过好几个画面，挑了个最不容易暴露但最真实的', detail: '你要是仔细想想上次周末，肯定能秒懂' },
        { text: '说出来可能有点幼稚，但当时我心里还真就这么想的', detail: '不许笑话我，换你来估计也差不多' },
      ]
    : isWork
      ? [
          { text: '凌晨改完最后一版结果忘了保存，盯着屏幕发了十秒呆', detail: '手边只剩半杯凉透的冰美式和发烫的充电头' },
          { text: '明明本地跑得好好的，一到现场演示直接冒红字', detail: '深吸一口气假装淡定，顺手刷新了三次页面' },
          { text: '脑子里思路特别清晰，一落到键盘上全变成了卡壳', detail: '摘下眼镜揉了揉眉心，决定先去接杯水冷静' },
          { text: '刚觉得这把稳了，突然冒出一个完全没想到的边界情况', detail: '嘴上说小问题马上好，心里已经开始慌了' },
          { text: '本来打算早点收工，结果越改越上头一抬头天都亮了', detail: '桌角还堆着刚才顺手拆完没扔的零食袋' },
          { text: '大家都在安静干活，只有我电脑风扇突然起飞像直升机', detail: '赶紧关了十几个后台标签页假装无事发生' },
        ]
      : isFood
        ? [
            { text: '本来只想随便垫一口，结果越吃越香直接干完一整份', detail: '最后连汤汁都没浪费，摸着肚子开始后悔' },
            { text: '闻着香味根本顶不住，刚放下的减肥计划当场作废', detail: '嘴硬说吃饱了才有力气明天开始自律' },
            { text: '纠结半天选了个没试过的口味，第一口直接惊艳到', detail: '立刻记进收藏夹，决定下周继续点这家' },
            { text: '满心期待拆开包装，结果味道跟想象中完全是两码事', detail: '本着不浪费的原则，硬是配着饮料吃完了' },
            { text: '越是半夜越容易刷到这个，意志力直接跌到负数', detail: '下单那一秒特爽，等送到的时候又有点罪恶感' },
            { text: '本来想分一半明天吃，结果刷着剧不知不觉见底了', detail: '看着空盒子愣了两秒，顺手又喝了口冰水' },
          ]
        : [
            { text: '那一刻我脑子直接宕机三秒，完全没按套路出牌', detail: '最后硬着头皮顺着当时的节奏圆过去了' },
            { text: '说起来我自己都不太信，但当时还真就这么发生了', detail: '事后回想起来其实挺好笑，当场是真慌' },
            { text: '第一反应是装作一切尽在掌握，其实心里已经乱套了', detail: '赶紧找了个借口溜走，生怕多待一秒露馅' },
            { text: '本来觉得是件小事，结果越想补救动静闹得越大', detail: '干脆摆烂摊手，反而把旁边人给逗乐了' },
            { text: '脑子里闪过三个方案，嘴比脑子快脱口而出最离谱那个', detail: '说完我自己都愣了一下，还好对方没深究' },
            { text: '要不是当时身边还有人看着，我可能直接原地笑出声', detail: '强忍着表情管理走完流程，转头就发消息吐槽' },
          ];

  const clumsy = [
    { text: '嗯怎么说呢，这题我第一反应太真实了反而不知道怎么写短', detail: '大概就是手忙脚乱糊弄过去那种，记不太清原话了' },
    { text: '哈哈我发誓这绝对是真人亲身经历，绝不是临时现编的', detail: '当时好像还跟旁边人对视了一眼，挺社死的' },
  ];

  const combined = botStyle === 'clumsy'
    ? [...clumsy, ...pool]
    : botStyle === 'mixed'
      ? [pool[0], clumsy[0], pool[1], clumsy[1], ...pool.slice(2)]
      : pool;

  const shuffled = shuffleArray(combined, randomFn);
  const out = [];
  for (let i = 0; i < neededCount; i += 1) {
    const item = shuffled[i % shuffled.length];
    out.push({ text: item.text, detail: item.detail });
  }
  return out;
}

function shuffleArray(items, randomFn = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const r = typeof randomFn === 'function' ? randomFn() : Math.random();
    const clamped = Number.isFinite(r) ? Math.max(0, Math.min(0.999999, r)) : 0;
    const j = Math.floor(clamped * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeKey(str) {
  return String(str || '').normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '');
}

export function getClumsyPairsForQuestion(question) {
  if (Array.isArray(question?.clumsyPairs) && question.clumsyPairs.length >= 2) {
    return question.clumsyPairs.slice(0, 2).map((p) => ({ text: p.text, detail: p.detail }));
  }
  const sup = BASE_SUPPLEMENTS[question?.id];
  if (sup?.clumsyPairs?.length >= 2) {
    return sup.clumsyPairs.map((p) => ({ text: p.text, detail: p.detail }));
  }
  return buildSmartCustomFallbacks(question, 2, 'clumsy', Math.random);
}

/**
 * Sample `neededCount` distinct, tightly on-topic preset replies for ANY question (0..6 bots),
 * with shuffled selection and anti-repetition filtering (`excludeTexts`).
 */
export function getExtraBotPairs(
  question,
  neededCount,
  botStyle = 'standard',
  { random = Math.random, excludeTexts = null } = {},
) {
  if (neededCount <= 0) return [];

  const isDraw = question?.format === 'draw';
  const sup = BASE_SUPPLEMENTS[question?.id] || null;
  const standardBase = (question?.pairs || []).map((p) => ({
    text: p.text,
    detail: p.detail,
    ...(p.drawing ? { drawing: p.drawing } : {}),
  }));
  const extraList = (question?.extraBots || sup?.extraBots || []).map((p) => ({
    text: p.text,
    detail: p.detail,
    ...(p.drawing ? { drawing: p.drawing } : {}),
  }));
  const clumsyList = isDraw
    ? []
    : (question?.clumsyPairs || sup?.clumsyPairs || []).map((p) => ({
        text: p.text,
        detail: p.detail,
      }));

  // Brand-new custom text prompt without built-in pairs
  if (!isDraw && standardBase.length === 0 && extraList.length === 0) {
    return buildSmartCustomFallbacks(question, neededCount, botStyle, random);
  }

  const allStandard = shuffleArray([...standardBase, ...extraList], random);
  const allClumsy = shuffleArray([...clumsyList], random);

  let ordered;
  if (isDraw) {
    ordered = allStandard;
  } else if (botStyle === 'clumsy') {
    ordered = [...allClumsy, ...allStandard];
  } else if (botStyle === 'mixed') {
    ordered = [];
    const maxLen = Math.max(allStandard.length, allClumsy.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (allStandard[i]) ordered.push(allStandard[i]);
      if (allClumsy[i]) ordered.push(allClumsy[i]);
    }
  } else {
    ordered = [...allStandard, ...allClumsy];
  }

  const excluded = excludeTexts instanceof Set ? excludeTexts : null;
  const seenText = new Set();
  const result = [];

  const tryPush = (item, respectExclude) => {
    if (!item || result.length >= neededCount) return;
    const key = isDraw ? JSON.stringify(item.drawing?.strokes?.[0] || '') + '|' + item.detail : normalizeKey(item.text);
    if (seenText.has(key)) return;
    if (respectExclude && excluded && excluded.has(key)) return;
    seenText.add(key);
    result.push(structuredClone(item));
  };

  // Pass 1: strictly avoid recently used replies
  for (const item of ordered) tryPush(item, true);
  // Pass 2: if pool exhausted due to many replays, allow previously seen from THIS question's dedicated bank
  for (const item of ordered) tryPush(item, false);

  // Pass 3: for draw puzzles that need more than available distinct sketches, apply subtle stroke jitter + unique caption
  let idx = 0;
  while (result.length < neededCount) {
    if (isDraw) {
      const fallbackSrc = standardBase.length > 0 ? standardBase : DRAW_QUESTIONS[0].pairs;
      const src = fallbackSrc[idx % fallbackSrc.length];
      const dx = ((idx % 3) - 1) * 0.036;
      const dy = (Math.floor(idx / 3) - 0.5) * 0.03;
      const jittered = {
        strokes: src.drawing.strokes.map((st) =>
          st.map(([x, y]) => [
            Math.max(0.04, Math.min(0.96, Math.round((x + dx) * 1000) / 1000)),
            Math.max(0.04, Math.min(0.96, Math.round((y + dy) * 1000) / 1000)),
          ]),
        ),
      };
      result.push({ text: src.text, detail: src.detail, drawing: jittered });
    } else {
      const smart = buildSmartCustomFallbacks(question, neededCount - result.length, botStyle, random);
      for (const s of smart) {
        if (result.length < neededCount) result.push(s);
      }
      break;
    }
    idx += 1;
  }
  return result;
}

/**
 * 6 Party Drawing CAPTCHA Puzzles (d01-d06) + 2 Couple Drawing CAPTCHA Puzzles (cd01-cd02)
 * All coordinates are strictly normalized [0..1] polylines.
 */
export const DRAW_QUESTIONS = Object.freeze([
  {
    id: 'd01',
    format: 'draw',
    category: 'party',
    question: '请画一只你印象中的蚊子。',
    followUp: '用一句话描述：它刚才在你耳边发出了什么动静，或叮了你哪儿？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '关灯三秒就贴着右耳嗡嗡巡航，一开灯瞬间隐身',
        drawing: {
          strokes: [
            [[0.14, 0.52], [0.27, 0.50]],
            [[0.27, 0.50], [0.32, 0.45], [0.37, 0.49], [0.32, 0.55], [0.27, 0.50]],
            [[0.37, 0.49], [0.49, 0.46], [0.64, 0.51], [0.79, 0.58], [0.76, 0.64], [0.58, 0.58], [0.37, 0.53]],
            [[0.44, 0.46], [0.50, 0.24], [0.64, 0.22], [0.68, 0.34], [0.49, 0.46]],
            [[0.48, 0.46], [0.60, 0.27], [0.75, 0.28], [0.74, 0.38], [0.54, 0.48]],
            [[0.39, 0.54], [0.33, 0.70], [0.24, 0.78]],
            [[0.46, 0.55], [0.46, 0.75], [0.40, 0.86]],
            [[0.55, 0.57], [0.65, 0.75], [0.76, 0.84]],
            [[0.78, 0.20], [0.84, 0.24], [0.79, 0.29], [0.86, 0.33]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '专挑脚踝骨头缝下嘴，半夜痒醒拍了自己两巴掌',
        drawing: {
          strokes: [
            [[0.48, 0.24], [0.52, 0.24], [0.54, 0.30], [0.46, 0.30], [0.48, 0.24]],
            [[0.50, 0.24], [0.50, 0.11]],
            [[0.46, 0.32], [0.54, 0.32], [0.56, 0.52], [0.51, 0.76], [0.45, 0.52], [0.46, 0.32]],
            [[0.45, 0.37], [0.22, 0.33], [0.16, 0.44], [0.26, 0.51], [0.45, 0.43]],
            [[0.55, 0.37], [0.78, 0.33], [0.84, 0.44], [0.74, 0.51], [0.55, 0.43]],
            [[0.46, 0.42], [0.30, 0.58], [0.24, 0.73]],
            [[0.54, 0.42], [0.70, 0.58], [0.76, 0.73]],
            [[0.47, 0.52], [0.36, 0.74], [0.34, 0.87]],
            [[0.53, 0.52], [0.64, 0.74], [0.66, 0.87]],
          ],
        },
      },
    ],
    extraBots: [
      {
        text: '（矢量灵魂手绘）',
        detail: '吸饱了血肚子圆滚滚的，飞得比平时慢了一倍',
        drawing: {
          strokes: [
            [[0.18, 0.48], [0.32, 0.48]],
            [[0.32, 0.44], [0.40, 0.44], [0.40, 0.52], [0.32, 0.52], [0.32, 0.44]],
            [[0.40, 0.46], [0.56, 0.40], [0.74, 0.47], [0.75, 0.62], [0.58, 0.66], [0.40, 0.52]],
            [[0.46, 0.42], [0.56, 0.22], [0.68, 0.28], [0.52, 0.42]],
            [[0.42, 0.55], [0.35, 0.76]],
            [[0.54, 0.62], [0.52, 0.82]],
            [[0.66, 0.62], [0.78, 0.78]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '打在白墙上留了个小红点，像一幅抽象画',
        drawing: {
          strokes: [
            [[0.22, 0.30], [0.78, 0.70]],
            [[0.78, 0.30], [0.22, 0.70]],
            [[0.44, 0.42], [0.56, 0.42], [0.58, 0.58], [0.42, 0.58], [0.44, 0.42]],
            [[0.50, 0.42], [0.50, 0.16]],
            [[0.34, 0.50], [0.16, 0.52], [0.20, 0.66]],
            [[0.66, 0.50], [0.84, 0.52], [0.80, 0.66]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '我对着空气空挥了五分钟电蚊拍，它停在屏幕正中央',
        drawing: {
          strokes: [
            [[0.20, 0.58], [0.34, 0.52]],
            [[0.34, 0.52], [0.48, 0.46], [0.68, 0.44], [0.80, 0.50]],
            [[0.44, 0.48], [0.36, 0.26], [0.50, 0.22], [0.54, 0.45]],
            [[0.54, 0.45], [0.64, 0.24], [0.76, 0.28], [0.64, 0.44]],
            [[0.42, 0.50], [0.36, 0.76], [0.26, 0.84]],
            [[0.56, 0.48], [0.60, 0.76], [0.70, 0.84]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '精准叮在右手无名指关节上，敲键盘都在痒',
        drawing: {
          strokes: [
            [[0.82, 0.46], [0.68, 0.48]],
            [[0.68, 0.44], [0.60, 0.46], [0.62, 0.53], [0.68, 0.52]],
            [[0.60, 0.48], [0.44, 0.49], [0.26, 0.55], [0.28, 0.60], [0.46, 0.54], [0.60, 0.52]],
            [[0.54, 0.46], [0.48, 0.24], [0.34, 0.26], [0.46, 0.46]],
            [[0.52, 0.54], [0.58, 0.76], [0.66, 0.84]],
            [[0.40, 0.56], [0.34, 0.78], [0.24, 0.85]],
          ],
        },
      },
    ],
  },
  {
    id: 'd02',
    format: 'draw',
    category: 'party',
    question: '请画一个响了五次你还没关掉的早八闹钟。',
    followUp: '你最后是因为什么才彻底清醒跳下床的？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '室友突然推门问我点名表是不是已经传到第三排了',
        drawing: {
          strokes: [
            [[0.50, 0.26], [0.66, 0.31], [0.74, 0.46], [0.72, 0.64], [0.58, 0.76], [0.42, 0.76], [0.28, 0.64], [0.26, 0.46], [0.34, 0.31], [0.50, 0.26]],
            [[0.26, 0.34], [0.24, 0.22], [0.38, 0.22], [0.38, 0.30]],
            [[0.74, 0.34], [0.76, 0.22], [0.62, 0.22], [0.62, 0.30]],
            [[0.50, 0.52], [0.40, 0.62]],
            [[0.50, 0.52], [0.44, 0.34]],
            [[0.36, 0.75], [0.30, 0.86]],
            [[0.64, 0.75], [0.70, 0.86]],
            [[0.15, 0.24], [0.19, 0.32]],
            [[0.85, 0.24], [0.81, 0.32]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '摸黑点贪睡，结果把手机直接拍到了床缝最里头',
        drawing: {
          strokes: [
            [[0.32, 0.16], [0.68, 0.16], [0.68, 0.84], [0.32, 0.84], [0.32, 0.16]],
            [[0.38, 0.34], [0.46, 0.34], [0.41, 0.48]],
            [[0.50, 0.38], [0.50, 0.40]],
            [[0.50, 0.45], [0.50, 0.47]],
            [[0.54, 0.34], [0.62, 0.34], [0.54, 0.41], [0.62, 0.41], [0.62, 0.48], [0.54, 0.48]],
            [[0.38, 0.66], [0.62, 0.66], [0.62, 0.74], [0.38, 0.74], [0.38, 0.66]],
            [[0.22, 0.32], [0.18, 0.42], [0.22, 0.52]],
            [[0.78, 0.32], [0.82, 0.42], [0.78, 0.52]],
          ],
        },
      },
    ],
    extraBots: [
      {
        text: '（矢量灵魂手绘）',
        detail: '睁眼眯了一下时间发现已经 7:57，肾上腺素瞬间拉满',
        drawing: {
          strokes: [
            [[0.20, 0.32], [0.80, 0.32], [0.80, 0.70], [0.20, 0.70], [0.20, 0.32]],
            [[0.32, 0.24], [0.68, 0.24]],
            [[0.30, 0.46], [0.42, 0.46], [0.35, 0.60]],
            [[0.56, 0.46], [0.68, 0.46], [0.60, 0.60]],
            [[0.12, 0.40], [0.16, 0.50], [0.12, 0.60]],
            [[0.88, 0.40], [0.84, 0.50], [0.88, 0.60]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '第六个闹钟居然设成了凤凰传奇，全宿舍都醒了',
        drawing: {
          strokes: [
            [[0.50, 0.22], [0.72, 0.36], [0.72, 0.66], [0.50, 0.80], [0.28, 0.66], [0.28, 0.36], [0.50, 0.22]],
            [[0.50, 0.50], [0.50, 0.32]],
            [[0.50, 0.50], [0.64, 0.54]],
            [[0.22, 0.18], [0.30, 0.26]],
            [[0.78, 0.18], [0.70, 0.26]],
          ],
        },
      },
    ],
  },
  {
    id: 'd03',
    format: 'draw',
    category: 'party',
    question: '请画一只趁你去倒水，刚刚踩过你键盘的猫。',
    followUp: '它帮你打出了什么离谱内容，或者按了哪个键？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '精准踩中了发送键，把一串乱码发进了导师群',
        drawing: {
          strokes: [
            [[0.30, 0.44], [0.34, 0.22], [0.44, 0.34], [0.56, 0.34], [0.66, 0.22], [0.70, 0.44], [0.66, 0.60], [0.50, 0.64], [0.34, 0.60], [0.30, 0.44]],
            [[0.40, 0.45], [0.45, 0.47]],
            [[0.55, 0.47], [0.60, 0.45]],
            [[0.48, 0.52], [0.52, 0.52], [0.50, 0.55]],
            [[0.20, 0.48], [0.32, 0.50]],
            [[0.20, 0.55], [0.32, 0.54]],
            [[0.68, 0.50], [0.80, 0.48]],
            [[0.68, 0.54], [0.80, 0.55]],
            [[0.18, 0.74], [0.82, 0.74], [0.84, 0.86], [0.16, 0.86], [0.18, 0.74]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '不知道按了什么快捷键，整个屏幕直接倒过来了',
        drawing: {
          strokes: [
            [[0.36, 0.34], [0.38, 0.20], [0.45, 0.28], [0.53, 0.28], [0.58, 0.20], [0.60, 0.34]],
            [[0.36, 0.34], [0.32, 0.58], [0.34, 0.78], [0.64, 0.78], [0.66, 0.54], [0.60, 0.34]],
            [[0.64, 0.74], [0.78, 0.68], [0.82, 0.50], [0.74, 0.44]],
            [[0.43, 0.34], [0.45, 0.36]],
            [[0.52, 0.34], [0.54, 0.36]],
            [[0.22, 0.78], [0.26, 0.78]],
            [[0.74, 0.82], [0.80, 0.82]],
          ],
        },
      },
    ],
    extraBots: [
      {
        text: '（矢量灵魂手绘）',
        detail: '一屁股坐断了飞行模式，顺便删掉了我刚写的三行字',
        drawing: {
          strokes: [
            [[0.24, 0.54], [0.30, 0.32], [0.40, 0.42], [0.52, 0.42], [0.60, 0.32], [0.66, 0.54], [0.78, 0.58], [0.76, 0.76], [0.22, 0.76], [0.24, 0.54]],
            [[0.38, 0.54], [0.42, 0.54]],
            [[0.52, 0.54], [0.56, 0.54]],
            [[0.78, 0.68], [0.88, 0.54], [0.84, 0.40]],
          ],
        },
      },
    ],
  },
  {
    id: 'd04',
    format: 'draw',
    category: 'party',
    question: '请画一碗半夜两点最让你破戒的泡面。',
    followUp: '你往里面加了哪样最灵魂的配料？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '必须窝一个半熟溏心蛋，再压一本专业书盖三分钟',
        drawing: {
          strokes: [
            [[0.20, 0.52], [0.80, 0.52], [0.72, 0.78], [0.56, 0.84], [0.44, 0.84], [0.28, 0.78], [0.20, 0.52]],
            [[0.36, 0.20], [0.82, 0.26]],
            [[0.36, 0.27], [0.82, 0.33]],
            [[0.44, 0.26], [0.41, 0.36], [0.45, 0.44], [0.42, 0.52]],
            [[0.52, 0.28], [0.55, 0.38], [0.51, 0.46], [0.54, 0.52]],
            [[0.60, 0.30], [0.58, 0.40], [0.62, 0.48], [0.59, 0.52]],
            [[0.28, 0.44], [0.25, 0.34], [0.30, 0.24]],
            [[0.74, 0.44], [0.77, 0.36], [0.73, 0.28]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '掰了两根淀粉肠丢进去，连汤底最后都喝干了',
        drawing: {
          strokes: [
            [[0.30, 0.42], [0.70, 0.42], [0.64, 0.84], [0.36, 0.84], [0.30, 0.42]],
            [[0.30, 0.42], [0.22, 0.30], [0.54, 0.28], [0.70, 0.42]],
            [[0.58, 0.16], [0.52, 0.44]],
            [[0.34, 0.58], [0.66, 0.58]],
            [[0.42, 0.24], [0.45, 0.14]],
            [[0.66, 0.26], [0.70, 0.16]],
          ],
        },
      },
    ],
  },
  {
    id: 'd05',
    format: 'draw',
    category: 'party',
    question: '请画一个你现在手机电量只剩 1% 时的表情。',
    followUp: '当时你正在干什么，离最近的插座有多远？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '正准备刷乘车码出地铁站，充电宝线忘带了',
        drawing: {
          strokes: [
            [[0.50, 0.18], [0.70, 0.26], [0.78, 0.48], [0.70, 0.72], [0.50, 0.82], [0.30, 0.72], [0.22, 0.48], [0.30, 0.26], [0.50, 0.18]],
            [[0.36, 0.40], [0.44, 0.48]],
            [[0.44, 0.40], [0.36, 0.48]],
            [[0.56, 0.40], [0.64, 0.48]],
            [[0.64, 0.40], [0.56, 0.48]],
            [[0.38, 0.64], [0.44, 0.58], [0.50, 0.64], [0.56, 0.58], [0.62, 0.64]],
            [[0.78, 0.22], [0.84, 0.34], [0.78, 0.38], [0.74, 0.32], [0.78, 0.22]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '外卖小哥刚打电话说快到了，我一路狂奔回工位',
        drawing: {
          strokes: [
            [[0.22, 0.30], [0.74, 0.30], [0.74, 0.70], [0.22, 0.70], [0.22, 0.30]],
            [[0.74, 0.42], [0.82, 0.42], [0.82, 0.58], [0.74, 0.58]],
            [[0.27, 0.36], [0.27, 0.64]],
            [[0.42, 0.44], [0.46, 0.46]],
            [[0.58, 0.46], [0.62, 0.44]],
            [[0.44, 0.60], [0.52, 0.54], [0.60, 0.60]],
          ],
        },
      },
    ],
  },
  {
    id: 'd06',
    format: 'draw',
    category: 'party',
    question: '请画一样你打包行李时每次都会忘带的东西。',
    followUp: '你一般是到了哪里才突然想起来的？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '到了酒店洗完澡才发现充电头留在家里插座上',
        drawing: {
          strokes: [
            [[0.34, 0.36], [0.62, 0.36], [0.62, 0.62], [0.34, 0.62], [0.34, 0.36]],
            [[0.42, 0.22], [0.42, 0.36]],
            [[0.54, 0.22], [0.54, 0.36]],
            [[0.48, 0.62], [0.48, 0.74], [0.66, 0.76], [0.76, 0.68], [0.82, 0.80]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '出了高铁站门外瓢泼大雨，才发现伞挂在门把手上',
        drawing: {
          strokes: [
            [[0.20, 0.46], [0.32, 0.26], [0.50, 0.20], [0.68, 0.26], [0.80, 0.46]],
            [[0.20, 0.46], [0.35, 0.42], [0.50, 0.46], [0.65, 0.42], [0.80, 0.46]],
            [[0.50, 0.20], [0.50, 0.78], [0.56, 0.84], [0.62, 0.78]],
            [[0.26, 0.62], [0.24, 0.72]],
            [[0.74, 0.58], [0.72, 0.68]],
          ],
        },
      },
    ],
  },
  {
    id: 'cd01',
    format: 'draw',
    category: 'couple',
    question: '画一个只有 TA 一眼就能认出来的专属暗号、小物件或表情！',
    followUp: '给这幅画补一句只有懂你的人才能笑出来的解说。',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '每次看你嘴馋的时候，我画个简笔画你都秒懂',
        drawing: {
          strokes: [
            [[0.50, 0.34], [0.36, 0.22], [0.22, 0.34], [0.26, 0.52], [0.50, 0.76], [0.74, 0.52], [0.78, 0.34], [0.64, 0.22], [0.50, 0.34]],
            [[0.40, 0.44], [0.44, 0.44]],
            [[0.56, 0.44], [0.60, 0.44]],
            [[0.45, 0.54], [0.50, 0.58], [0.55, 0.54]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '全天下最喜欢一起干饭的那杯续命快乐水',
        drawing: {
          strokes: [
            [[0.34, 0.34], [0.66, 0.34], [0.60, 0.82], [0.40, 0.82], [0.34, 0.34]],
            [[0.50, 0.14], [0.48, 0.34]],
            [[0.32, 0.30], [0.68, 0.30]],
            [[0.44, 0.70], [0.47, 0.70]],
            [[0.54, 0.72], [0.57, 0.72]],
            [[0.49, 0.64], [0.52, 0.64]],
          ],
        },
      },
    ],
    extraBots: [
      {
        text: '（矢量灵魂手绘）',
        detail: '画功虽然一如既往地抽象，但你肯定一眼认得出来吧',
        drawing: {
          strokes: [
            [[0.50, 0.18], [0.58, 0.40], [0.80, 0.42], [0.62, 0.56], [0.68, 0.78], [0.50, 0.64], [0.32, 0.78], [0.38, 0.56], [0.20, 0.42], [0.42, 0.40], [0.50, 0.18]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '上次说好一起攒着去实现的那个小小约定',
        drawing: {
          strokes: [
            [[0.26, 0.56], [0.34, 0.36], [0.50, 0.28], [0.66, 0.36], [0.74, 0.56], [0.26, 0.56]],
            [[0.20, 0.68], [0.36, 0.62], [0.52, 0.68], [0.68, 0.62], [0.82, 0.68]],
            [[0.68, 0.20], [0.74, 0.26], [0.68, 0.32]],
          ],
        },
      },
    ],
  },
  {
    id: 'cd02',
    format: 'draw',
    category: 'couple',
    question: '画一下你眼里 TA 开心得像小孩、或者生闷气时的经典表情！',
    followUp: '你平时看到这个表情时，第一句通常会说什么？',
    pairs: [
      {
        text: '（矢量灵魂手绘）',
        detail: '每次你一抿嘴鼓腮帮子，我就知道该赶紧掏零食了',
        drawing: {
          strokes: [
            [[0.50, 0.20], [0.72, 0.30], [0.78, 0.54], [0.68, 0.76], [0.50, 0.82], [0.32, 0.76], [0.22, 0.54], [0.28, 0.30], [0.50, 0.20]],
            [[0.36, 0.42], [0.44, 0.46]],
            [[0.64, 0.42], [0.56, 0.46]],
            [[0.44, 0.64], [0.50, 0.60], [0.56, 0.64]],
            [[0.26, 0.58], [0.32, 0.56]],
            [[0.74, 0.58], [0.68, 0.56]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '眼睛弯成月牙笑得超灿烂，我一般直接顺手拍张照',
        drawing: {
          strokes: [
            [[0.50, 0.20], [0.72, 0.32], [0.76, 0.56], [0.64, 0.78], [0.36, 0.78], [0.24, 0.56], [0.28, 0.32], [0.50, 0.20]],
            [[0.34, 0.46], [0.40, 0.40], [0.46, 0.46]],
            [[0.54, 0.46], [0.60, 0.40], [0.66, 0.46]],
            [[0.38, 0.60], [0.50, 0.70], [0.62, 0.60]],
          ],
        },
      },
    ],
    extraBots: [
      {
        text: '（矢量灵魂手绘）',
        detail: '一边装高冷一边偷瞄我，我直接说别装了快笑吧',
        drawing: {
          strokes: [
            [[0.50, 0.22], [0.70, 0.34], [0.72, 0.62], [0.50, 0.78], [0.28, 0.62], [0.30, 0.34], [0.50, 0.22]],
            [[0.36, 0.46], [0.44, 0.46]],
            [[0.56, 0.46], [0.64, 0.46]],
            [[0.44, 0.62], [0.56, 0.60]],
          ],
        },
      },
      {
        text: '（矢量灵魂手绘）',
        detail: '吃到好吃的一秒眯眼，我就会问再来一份不',
        drawing: {
          strokes: [
            [[0.50, 0.20], [0.74, 0.36], [0.74, 0.64], [0.50, 0.80], [0.26, 0.64], [0.26, 0.36], [0.50, 0.20]],
            [[0.35, 0.44], [0.43, 0.48], [0.35, 0.52]],
            [[0.65, 0.44], [0.57, 0.48], [0.65, 0.52]],
            [[0.42, 0.62], [0.50, 0.68], [0.58, 0.62]],
          ],
        },
      },
    ],
  },
]);
