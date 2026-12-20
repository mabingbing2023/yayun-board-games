/**
 * 雅韵五子棋 - 九品至一品段位晋升体系 & 20 关经典连珠残局题库
 */
(function (global) {
  'use strict';

  /**
   * 国风九品至一品段位体系
   */
  const RANKS = [
    { level: 1, title: '九品', subtitle: '初窥门径', minXp: 0, seal: '初学乍练' },
    { level: 2, title: '八品', subtitle: '略知一二', minXp: 30, seal: '落子有声' },
    { level: 3, title: '七品', subtitle: '渐入佳境', minXp: 80, seal: '心领神会' },
    { level: 4, title: '六品', subtitle: '登堂入室', minXp: 150, seal: '棋风初成', unlockStone: 'galaxy_crystal', unlockName: '星河紫曜晶' },
    { level: 5, title: '五品', subtitle: '游刃有余', minXp: 240, seal: '攻守兼备' },
    { level: 6, title: '四品', subtitle: '炉火纯青', minXp: 360, seal: '妙手生花' },
    { level: 7, title: '三品', subtitle: '出神入化', minXp: 500, seal: '算无遗策', unlockStone: 'imperial_jade', unlockName: '帝王翡翠晶' },
    { level: 8, title: '二品', subtitle: '登峰造极', minXp: 680, seal: '独步棋林' },
    { level: 9, title: '一品', subtitle: '国手无双', minXp: 900, seal: '天下国手' }
  ];

  const PVE_WIN_XP = {
    easy: 15,
    medium: 30,
    hard: 55,
    master: 90
  };

  const PUZZLE_FIRST_CLEAR_XP = 25;

  function getRankByXp(xp) {
    const val = Math.max(0, Number(xp) || 0);
    let current = RANKS[0];
    let next = null;
    for (let i = 0; i < RANKS.length; i++) {
      if (val >= RANKS[i].minXp) {
        current = RANKS[i];
        next = RANKS[i + 1] || null;
      }
    }
    const progress = next
      ? Math.min(100, Math.round(((val - current.minXp) / (next.minXp - current.minXp)) * 100))
      : 100;
    return { current, next, xp: val, progress };
  }

  /**
   * 20 关精选实战残局闯关（玩家均执先手 BLACK 进攻，在限定手数内连珠取胜）
   * black: [[r, c], ...], white: [[r, c], ...], maxMoves: 玩家最多允许落子手数
   */
  const PUZZLES = [
    // ==================== 初阶 · 慧眼识珠 (1-5) ====================
    {
      id: 'pz_01',
      index: 1,
      tier: '初阶',
      title: '一锤定音',
      goal: '识破嵌五要津，1 手连五制胜',
      maxMoves: 2,
      hintCoord: [7, 7],
      black: [[7, 5], [7, 6], [7, 8], [7, 9]],
      white: [[6, 6], [6, 7], [8, 7], [8, 8]]
    },
    {
      id: 'pz_02',
      index: 2,
      tier: '初阶',
      title: '首尾兼顾',
      goal: '一子成形活四，令敌首尾难顾（2 手内胜）',
      maxMoves: 3,
      hintCoord: [7, 8],
      black: [[7, 5], [7, 6], [7, 7]],
      white: [[6, 6], [8, 6], [8, 7]]
    },
    {
      id: 'pz_03',
      index: 3,
      tier: '初阶',
      title: '双剑合璧',
      goal: '抢占纵横交汇要津，一子双活三（3 手内胜）',
      maxMoves: 4,
      hintCoord: [7, 7],
      black: [[7, 5], [7, 6], [5, 7], [6, 7]],
      white: [[8, 5], [8, 6], [6, 9], [9, 8]]
    },
    {
      id: 'pz_04',
      index: 4,
      tier: '初阶',
      title: '隔山打牛',
      goal: '巧用跳活三，于斜十字交点成双三胜势',
      maxMoves: 4,
      hintCoord: [7, 7],
      black: [[5, 5], [6, 6], [7, 5], [7, 8]],
      white: [[8, 6], [9, 5], [5, 9], [9, 10]]
    },
    {
      id: 'pz_05',
      index: 5,
      tier: '初阶',
      title: '四三初现',
      goal: '一子同铸冲四与活三，两翼齐飞破敌',
      maxMoves: 4,
      hintCoord: [7, 7],
      black: [[7, 4], [7, 5], [7, 6], [5, 7], [6, 7]],
      white: [[7, 3], [8, 5], [8, 6], [6, 8], [9, 6]]
    },

    // ==================== 中阶 · 运筹帷幄 (6-12) ====================
    {
      id: 'pz_06',
      index: 6,
      tier: '中阶',
      title: '顺水推舟',
      goal: '先以冲四逼白应手，顺势于中轴连成活四绝杀',
      maxMoves: 4,
      hintCoord: [7, 7],
      black: [[7, 4], [7, 5], [7, 6], [5, 7], [8, 7]],
      white: [[7, 3], [8, 5], [8, 6], [6, 5], [9, 9]]
    },
    {
      id: 'pz_07',
      index: 7,
      tier: '中阶',
      title: '声东击西',
      goal: '横向冲四引敌就范，再于中腹落成四三杀局',
      maxMoves: 4,
      hintCoord: [6, 7],
      black: [[6, 4], [6, 5], [6, 6], [7, 8], [8, 8], [8, 6]],
      white: [[6, 3], [5, 5], [7, 5], [9, 5], [5, 8], [9, 9]]
    },
    {
      id: 'pz_08',
      index: 8,
      tier: '中阶',
      title: '步步紧逼',
      goal: '斜线冲四借子搭桥，连续催杀成活四',
      maxMoves: 4,
      hintCoord: [6, 6],
      black: [[9, 9], [8, 8], [7, 7], [6, 8], [6, 9]],
      white: [[10, 10], [8, 6], [8, 7], [5, 9], [7, 10]]
    },
    {
      id: 'pz_09',
      index: 9,
      tier: '中阶',
      title: '左右逢源',
      goal: '先冲四夺取先机，继而一子双活三锁定胜局',
      maxMoves: 5,
      hintCoord: [7, 7],
      black: [[7, 4], [7, 5], [7, 6], [8, 8], [6, 5], [6, 7]],
      white: [[7, 3], [9, 6], [9, 7], [4, 6], [10, 8], [5, 9]]
    },
    {
      id: 'pz_10',
      index: 10,
      tier: '中阶',
      title: '暗度陈仓',
      goal: '跳冲四兼构活三，令敌顾此失彼',
      maxMoves: 4,
      hintCoord: [7, 6],
      black: [[7, 4], [7, 5], [7, 8], [6, 6], [8, 6]],
      white: [[7, 9], [4, 5], [6, 5], [8, 5], [9, 8]]
    },
    {
      id: 'pz_11',
      index: 11,
      tier: '中阶',
      title: '双龙出海',
      goal: '纵向冲四搭桥后，一子引爆纵横双冲四绝杀',
      maxMoves: 4,
      hintCoord: [6, 7],
      black: [[9, 7], [8, 7], [7, 7], [6, 5], [6, 8], [4, 6], [5, 6], [8, 6]],
      white: [[10, 7], [6, 9], [3, 6], [8, 5], [9, 5], [8, 9], [9, 6], [4, 8]]
    },
    {
      id: 'pz_12',
      index: 12,
      tier: '中阶',
      title: '回马金枪',
      goal: '斜冲四逼敌回防，反手回刺形成四三必胜',
      maxMoves: 4,
      hintCoord: [8, 6],
      black: [[5, 9], [6, 8], [7, 7], [9, 7], [9, 8], [7, 5]],
      white: [[4, 10], [6, 6], [8, 8], [9, 10], [10, 6], [5, 6]]
    },

    // ==================== 高阶 · 国手算杀 (13-20) ====================
    {
      id: 'pz_13',
      index: 13,
      tier: '高阶',
      title: '梅花三弄',
      goal: '三步连冲 VCF，环环相扣直取中宫',
      maxMoves: 5,
      hintCoord: [6, 7],
      black: [[9, 7], [8, 7], [7, 7], [5, 5], [5, 6], [6, 9], [7, 9]],
      white: [[10, 7], [5, 4], [7, 5], [8, 6], [8, 8], [4, 9], [9, 9]]
    },
    {
      id: 'pz_14',
      index: 14,
      tier: '高阶',
      title: '十面埋伏',
      goal: '白棋亦有反击隐患，以两度冲四抢先贯通活四',
      maxMoves: 5,
      hintCoord: [7, 6],
      black: [[7, 7], [7, 8], [7, 9], [4, 6], [5, 6], [6, 5], [6, 8]],
      white: [[7, 10], [3, 6], [9, 5], [9, 7], [9, 8], [5, 10], [8, 9]]
    },
    {
      id: 'pz_15',
      index: 15,
      tier: '高阶',
      title: '穿云裂石',
      goal: '沿副对角线跳冲推进，于腹地引爆双四绝杀',
      maxMoves: 5,
      hintCoord: [6, 8],
      black: [[9, 5], [8, 6], [7, 7], [5, 7], [5, 8], [5, 10], [7, 9]],
      white: [[10, 4], [6, 6], [7, 6], [8, 8], [8, 9], [4, 7], [9, 8]]
    },
    {
      id: 'pz_16',
      index: 16,
      tier: '高阶',
      title: '星罗棋布',
      goal: '四方散子皆伏暗线，借冲四串联成四三杀阵',
      maxMoves: 5,
      hintCoord: [8, 8],
      black: [[5, 5], [6, 6], [7, 7], [9, 6], [9, 7], [7, 9], [6, 9]],
      white: [[4, 4], [8, 6], [6, 8], [9, 5], [10, 8], [5, 9], [10, 10]]
    },
    {
      id: 'pz_17',
      index: 17,
      tier: '高阶',
      title: '移花接木',
      goal: '纵向冲四逼挡后，斜线反穿衔接四三必胜',
      maxMoves: 5,
      hintCoord: [5, 7],
      black: [[8, 7], [7, 7], [6, 7], [5, 5], [6, 6], [4, 9], [6, 8]],
      white: [[9, 7], [7, 5], [7, 6], [8, 5], [8, 8], [3, 10], [5, 9]]
    },
    {
      id: 'pz_18',
      index: 18,
      tier: '高阶',
      title: '四面楚歌',
      goal: '敌方三子成势欲反扑，以连环冲四接四三先发制人',
      maxMoves: 5,
      hintCoord: [7, 5],
      black: [[7, 8], [7, 7], [7, 6], [5, 5], [6, 5], [8, 4], [8, 6]],
      white: [[7, 9], [4, 5], [10, 5], [10, 6], [10, 7], [5, 8], [9, 9]]
    },
    {
      id: 'pz_19',
      index: 19,
      tier: '高阶',
      title: '凤舞九天',
      goal: '连环折线三冲四转四三绝杀，五步以内一气呵成',
      maxMoves: 6,
      hintCoord: [8, 7],
      black: [[5, 7], [6, 7], [7, 7], [8, 8], [8, 9], [5, 6], [6, 6], [7, 8]],
      white: [[4, 7], [8, 10], [4, 6], [10, 5], [10, 6], [10, 8], [5, 9], [6, 9]]
    },
    {
      id: 'pz_20',
      index: 20,
      tier: '高阶',
      title: '国手定乾坤',
      goal: '终极大考：识破层层迷雾，连冲带杀成就国手',
      maxMoves: 6,
      hintCoord: [6, 6],
      black: [[9, 9], [8, 8], [7, 7], [5, 6], [5, 7], [7, 5], [8, 5], [6, 8]],
      white: [[10, 10], [8, 7], [7, 8], [5, 4], [9, 5], [4, 8], [9, 7], [6, 4]]
    }
  ];

  global.GomokuPuzzles = {
    RANKS,
    PVE_WIN_XP,
    PUZZLE_FIRST_CLEAR_XP,
    PUZZLES,
    getRankByXp
  };
})(typeof self !== 'undefined' ? self : window);
