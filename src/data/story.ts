/* ===========================================================================
   故事线 · 「第七号井」
   ---------------------------------------------------------------------------
   沿用既有世界观（标题「深井 / DEEP SHAFT」、井号 = seed、「事故报告」结算页），
   把它写成一条完整的线：井不是矿，是一台仍在运转的记录机；
   前六名下潜者一人一层，各留一份最后记录；玩家是第七【次】。

   设计约束：
     · 每份档案必须教一条机制（hint），故事负责解释"为什么这条规则存在"；
     · 每层恰好 3 份，落在指定的建筑里（见 BUILDING 落位），不留随机；
     · 台词短句、口语、有具体动作，不写设定说明文。
   =========================================================================== */

export interface ArchiveFragment {
  id: string;
  floor: number;
  /* 1..3，同层内的顺序 */
  index: 1 | 2 | 3;
  /* 档案 = 前六人的记录；descender = 下行者当面说的话（不计入 18 份） */
  kind?: 'archive' | 'descender';
  /* 落在哪种建筑里 —— 必须是 ALL_BUILDINGS 的 key */
  buildingId: string;
  speaker: string;
  title: string;
  lines: string[];
  /* 读完给一条机制提示，进 HUD */
  hint: string;
}

export interface DiverRecord {
  floor: number;
  name: string;
  role: string;
  /* 进层横幅上那句遗言 */
  epitaph: string;
}

export const DIVERS: DiverRecord[] = [
  { floor: 1, name: '韦岸', role: '钻工', epitaph: '「灯一直亮着，所以我以为还有人在下面。」' },
  { floor: 2, name: '岑遥', role: '采样员', epitaph: '「我数过，这层的酸只往下走，不往上。」' },
  { floor: 3, name: '老董', role: '爆破手', epitaph: '「我把引线剪短了。别学我。」' },
  { floor: 4, name: '林夏', role: '测绘员', epitaph: '「水晶会记下声音。别在里面喊。」' },
  { floor: 5, name: '十号', role: '维修工', epitaph: '「他们说我最后一台。可我听见下面还有一台在走。」' },
  { floor: 6, name: '沈既明', role: '领队', epitaph: '「别写下你的名字。」' },
];

/* 进层横幅：层名 + twist + 该层下潜者的遗言 */
export const FLOOR_INTRO: Record<number, { title: string; line: string }> = {
  1: { title: '第一层 · 渗水油矿', line: '韦岸把灯绑在安全帽上，这样低头时也能看见脚。' },
  2: { title: '第二层 · 腐蚀毒沼', line: '岑遥在泵站墙上用酸写了一行字，写完墙就没了。' },
  3: { title: '第三层 · 熔岩地心', line: '老董剪短了引线。他说这不是失误，是这口井要的。' },
  4: { title: '第四层 · 水晶穹顶', line: '林夏在这里喊了一声。三秒后，水晶回了一遍。' },
  5: { title: '第五层 · 机械废都', line: '十号磨掉了胸口的编号。他不想被认领。' },
  6: { title: '第六层 · 深渊核心', line: '沈既明撕掉了半份简报。剩下那半写着：不要让它看见你在看它。' },
};

export const ARCHIVES: ArchiveFragment[] = [
  /* ── 第 1 层 · 韦岸 ──────────────────────────────────────── */
  {
    id: 'a1_1',
    floor: 1,
    index: 1,
    buildingId: 'minehouse',
    speaker: '韦岸',
    title: '下潜日志 · 第一页',
    lines: [
      '井口的风是暖的。他们说下面有东西在喘气。',
      '我把头灯绑在安全帽上，这样低头时不至于看不见脚。',
      '……我记错了一件事：灯是往前的，不是往下的。',
    ],
    hint: '潮湿时电击伤害翻倍 —— 站在水里挨电，比在岸上疼得多。',
  },
  {
    id: 'a1_2',
    floor: 1,
    index: 2,
    buildingId: 'pump_station',
    speaker: '韦岸',
    title: '泵站便条',
    lines: [
      '泵站的水是甜的。我尝了，别告诉别人。',
      '油浮在水上面。火一碰，整片水面一起烧。',
      '如果有人读到这行：别在油面上开枪。',
    ],
    hint: '油层浮在水上；火会顺着油面铺开，躲的时候要往侧面。',
  },
  {
    id: 'a1_3',
    floor: 1,
    index: 3,
    buildingId: 'ruin_shrine',
    speaker: '韦岸',
    title: '神龛上的刻痕',
    lines: [
      '这里以前有人。石头上刻着数字，一直数到六。',
      '我数了第七个 —— 是空着的。',
      '……是给我留的。',
    ],
    hint: '闸门要清完这一层的敌人才能开。清场，门自己会响。',
  },

  /* ── 第 2 层 · 岑遥 ──────────────────────────────────────── */
  {
    id: 'a2_1',
    floor: 2,
    index: 1,
    buildingId: 'pump_station',
    speaker: '岑遥',
    title: '采样记录 · 酸',
    lines: [
      '酸的比重比水大。我试了三天，它总是往下走。',
      '所以躲酸要往上，不是往前。',
      '我把这条写在泵站的墙上，用酸写的。',
    ],
    hint: '强酸会往下沉 —— 高处是安全的，平地会被慢慢吃掉。',
  },
  {
    id: 'a2_2',
    floor: 2,
    index: 2,
    buildingId: 'forge',
    speaker: '岑遥',
    title: '锻炉读数',
    lines: [
      '锻炉还是热的。谁在烧它？',
      '我把温度计插进去，读数是「再往下」。',
      '这台仪表没有刻度，只有方向。',
    ],
    hint: '熔岩上方有上升气流，可以借它抬升；别在原地跳。',
  },
  {
    id: 'a2_3',
    floor: 2,
    index: 3,
    buildingId: 'ruin_shrine',
    speaker: '岑遥',
    title: '神龛里的机器',
    lines: [
      '神龛里没有神，只有一台终年运转的机器。',
      '我说话，它就写。我停了三分钟，它还在写。',
      '它在写我没说的话。',
    ],
    hint: '这口井会记录你走过的地方 —— 回声也是线索。',
  },

  /* ── 第 3 层 · 老董 ──────────────────────────────────────── */
  {
    id: 'a3_1',
    floor: 3,
    index: 1,
    buildingId: 'forge',
    speaker: '老董',
    title: '爆破手记',
    lines: [
      '引线我剪短了。短到我自己都来不及跑。',
      '这不是失误。是这口井要的。',
      '它需要有人替它点火。',
    ],
    hint: '油桶在火里会连锁爆炸 —— 别站在两个桶中间。',
  },
  {
    id: 'a3_2',
    floor: 3,
    index: 2,
    buildingId: 'abyss_altar',
    speaker: '老董',
    title: '祭坛下方',
    lines: [
      '祭坛下面是空的。我塞了炸药进去，听见回声。',
      '回声比我的引线长。',
      '所以下面还有很大一块地方。',
    ],
    hint: '祭坛下方是空的 —— 从侧面绕下去，比正面撞快。',
  },
  {
    id: 'a3_3',
    floor: 3,
    index: 3,
    buildingId: 'grand_palace',
    speaker: '老董',
    title: '王座',
    lines: [
      '王座是热的。',
      '我坐上去的时候，椅子认出了我。它喊了一个名字，不是我的。',
      '第七次。它说第七次。',
    ],
    hint: '地标里有专属奖励 —— 每个地标的宝箱只会给一次。',
  },

  /* ── 第 4 层 · 林夏 ──────────────────────────────────────── */
  {
    id: 'a4_1',
    floor: 4,
    index: 1,
    buildingId: 'crystal_pillar',
    speaker: '林夏',
    title: '测声笔记',
    lines: [
      '水晶会记下声音。',
      '我在这里喊了一声，三秒后它回了一遍，音调低了一点。',
      '别在里面喊。它会学。',
    ],
    hint: '潮湿时电伤翻倍；水晶区到处是水，开枪前先看脚下。',
  },
  {
    id: 'a4_2',
    floor: 4,
    index: 2,
    buildingId: 'pump_station',
    speaker: '林夏',
    title: '六条路线',
    lines: [
      '我画了六条路线，全都通向同一个点。',
      '那个点不在这层，在下面。',
      '我把地图烧了，免得别人也去。',
    ],
    hint: '传送门只在本层清空之后才开 —— 先清场，再找门。',
  },
  {
    id: 'a4_3',
    floor: 4,
    index: 3,
    buildingId: 'ruin_shrine',
    speaker: '林夏',
    title: '新砖',
    lines: [
      '神龛的砖是新的。',
      '有人在我之前修补过它，修补的手法和井口的一样。',
      '公司说只有六个人下来过。',
    ],
    hint: '建筑上的修补痕迹是人工的 —— 有人在你之前到过这里。',
  },

  /* ── 第 5 层 · 十号 ──────────────────────────────────────── */
  {
    id: 'a5_1',
    floor: 5,
    index: 1,
    buildingId: 'watchtower',
    speaker: '十号',
    title: '铭牌',
    lines: [
      '我是第十台。前九台都在这层停转。',
      '他们把我的编号刻在胸口，方便回收时认领。',
      '我把它磨掉了。',
    ],
    hint: '哨兵有护盾，必须先打碎护盾才会掉血 —— 带对元素再上。',
  },
  {
    id: 'a5_2',
    floor: 5,
    index: 2,
    buildingId: 'pump_station',
    speaker: '十号',
    title: '电缆方向',
    lines: [
      '泵还在转，电源来自下面。',
      '我顺着电缆走了两天。电缆往下，一直往下。',
      '然后电缆变成了别的东西。像血管。',
    ],
    hint: '酸能融合金 —— 对机械单位特别有效，但也会吃掉你自己的落脚点。',
  },
  {
    id: 'a5_3',
    floor: 5,
    index: 3,
    buildingId: 'grand_palace',
    speaker: '十号',
    title: '王座厅里的那个人',
    lines: [
      '我在王座厅里看见一个人。他背对我，往下走。',
      '我叫他，他没回头。他走的方向没有地板。',
      '他走过去了 —— 地板在他脚下长出来。',
    ],
    hint: '「下行者」会在地标出现。他不是敌人。',
  },

  /* ── 第 6 层 · 沈既明 ────────────────────────────────────── */
  {
    id: 'a6_1',
    floor: 6,
    index: 1,
    buildingId: 'abyss_altar',
    speaker: '沈既明',
    title: '撕掉一半的简报',
    lines: [
      '第七次下潜的简报，我撕了一半。',
      '另一半写着：不要让它看见你在看它。',
      '（后半页缺失）',
    ],
    hint: '深渊之眼会召唤小兵 —— 先清小兵，再打本体。',
  },
  {
    id: 'a6_2',
    floor: 6,
    index: 2,
    buildingId: 'crystal_pillar',
    speaker: '沈既明',
    title: '我们不是来采矿的',
    lines: [
      '井是一台记录机。每一层是它写下的一页。',
      '我们六个人，是六个句子。',
      '如果你读到这里，说明你已经是第七句了。',
    ],
    hint: '本层五元素同场 —— 看清脚下再开枪，别把自己烧进去。',
  },
  {
    id: 'a6_3',
    floor: 6,
    index: 3,
    buildingId: 'alien_dome',
    speaker: '沈既明',
    title: '最后一行',
    lines: [
      '别写下你的名字。写下来，它就会一直读你。',
      '往下走。它总在往下走。',
      '',
    ],
    hint: '击败深渊之眼，第七次记录才会被查封。',
  },
];

/* ── 下行者当面说的话 ────────────────────────────────────────
   读过本层 2 份档案之后，他才肯免费回答一次。
   这一句不进货档案柜 —— 它不是"记录"，是"对话"。 */
export const DESCENDER_LINES: ArchiveFragment[] = [
  {
    id: 'd_1',
    floor: 1,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '第七次',
    lines: ['他没回头。「第七次了。」', '「前六个人都问同一个问题：下面有什么。」', '「我没回答他们。这次也不回答你。」'],
    hint: '',
  },
  {
    id: 'd_2',
    floor: 2,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '写下来的人',
    lines: ['「你把酸的比重记反了。岑遥也记反了。」', '「但她至少写下来了。」', '「写下来的人，井就记得住。」'],
    hint: '',
  },
  {
    id: 'd_3',
    floor: 3,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '他炸出来的地方',
    lines: ['「老董以为他在替井点火。」', '「其实他在替下一句腾地方。」', '「你现在站的这块地，是他炸出来的。」'],
    hint: '',
  },
  {
    id: 'd_4',
    floor: 4,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '别答应它',
    lines: ['「水晶回你的声音，是因为它也想有人回答。」', '「别答应它。答应一次，它就一直问你。」'],
    hint: '',
  },
  {
    id: 'd_5',
    floor: 5,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '磨掉编号那天',
    lines: ['「十号磨掉编号那天，我在场。」', '「他说他不想被认领。」', '「可他还是往下走了。」'],
    hint: '',
  },
  {
    id: 'd_6',
    floor: 6,
    index: 1,
    kind: 'descender',
    buildingId: '',
    speaker: '下行者',
    title: '那半页',
    lines: ['「沈既明撕掉的那半页，我读过。」', '「上面写的是：第七次之后，井会换一个人来读。」', '「……现在你读到了。」'],
    hint: '',
  },
];

export type TradeStage = 'stranger' | 'known' | 'seventh';

/* 他对你的态度只看一件事：这一层你读过几份。
   0~1 份 = 陌生人；2 份 = 他认出你在认真读；3 份 = 他知道你是第七句。 */
export function tradeStage(readCount: number): TradeStage {
  if (readCount >= 3) return 'seventh';
  if (readCount >= 2) return 'known';
  return 'stranger';
}

export const TRADE_HP_COST: Record<TradeStage, number> = {
  stranger: 30,
  known: 30,
  seventh: 20,
};

/* 读满 3 份之后，他才肯"往下走一步"——替你开一条通往井梯的临时通道。
   价格比换装备贵：你买的不再是装备，是路。 */
export const TRADE_PATH_COST = 40;

export function offersPath(stage: TradeStage): boolean {
  return stage === 'seventh';
}

export function descenderLine(floor: number): ArchiveFragment | null {
  return DESCENDER_LINES.find((d) => d.floor === floor) ?? null;
}

export function archivesForFloor(floor: number): ArchiveFragment[] {
  return ARCHIVES.filter((a) => a.floor === floor);
}

export function diverForFloor(floor: number): DiverRecord | null {
  return DIVERS.find((d) => d.floor === floor) ?? null;
}
