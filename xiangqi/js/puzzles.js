/**
 * 雅韵中国象棋 - 精选 12 关古谱杀法残局闯关 & 九品至一品段位体系
 * 玩家执红先行 (RED = +1..+7)，在限定回合内绝杀黑将
 * 棋子编号: 1=帥/將, 2=仕/士, 3=相/象, 4=馬, 5=車, 6=炮/砲, 7=兵/卒
 */
(function (global) {
  'use strict';

  const RANKS = [
    { level: 1, title: '九品', subtitle: '初窥门径', minXp: 0 },
    { level: 2, title: '八品', subtitle: '略知一二', minXp: 30 },
    { level: 3, title: '七品', subtitle: '渐入佳境', minXp: 80 },
    { level: 4, title: '六品', subtitle: '登堂入室', minXp: 150 },
    { level: 5, title: '五品', subtitle: '游刃有余', minXp: 240 },
    { level: 6, title: '四品', subtitle: '炉火纯青', minXp: 360 },
    { level: 7, title: '三品', subtitle: '出神入化', minXp: 500 },
    { level: 8, title: '二品', subtitle: '登峰造极', minXp: 680 },
    { level: 9, title: '一品', subtitle: '国手无双', minXp: 900 }
  ];

  const PVE_WIN_XP = { easy: 20, medium: 35, hard: 60, master: 100 };
  const PUZZLE_FIRST_CLEAR_XP = 30;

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
   * 12 关经典象棋杀法残局（含重炮、闷宫、白脸将、铁门栓、卧槽马、双车错、马后炮、挂角马、海底捞月、大胆穿心、夹车炮、高钓马）
   * pieces: [[r, c, pieceCode], ...] (正数红方，负数黑方)
   */
  const PUZZLES = [
    {
      id: 'xq_01',
      index: 1,
      tier: '初阶',
      title: '重炮绝杀',
      goal: '运炮居中重叠发力，1 手绝杀',
      maxMoves: 2,
      hintMove: { fromR: 5, fromC: 1, toR: 5, toC: 4 },
      pieces: [
        [0, 4, -1], [0, 3, -2], [0, 5, -2], [2, 2, -3], [7, 3, -5],
        [9, 4, 1],  [9, 3, 2],  [7, 4, 6],  [5, 1, 6]
      ]
    },
    {
      id: 'xq_02',
      index: 2,
      tier: '初阶',
      title: '闷宫一击',
      goal: '黑方双士自塞九宫，平炮中路一击闷宫',
      maxMoves: 2,
      hintMove: { fromR: 6, fromC: 7, toR: 6, toC: 4 },
      pieces: [
        [0, 4, -1], [0, 3, -2], [1, 4, -2], [0, 5, -3], [8, 2, -5],
        [9, 4, 1],  [9, 5, 2],  [3, 4, 7],  [6, 7, 6]
      ]
    },
    {
      id: 'xq_03',
      index: 3,
      tier: '初阶',
      title: '白脸催杀',
      goal: '巧借红帅露面控肋，沉车底线绝杀',
      maxMoves: 2,
      hintMove: { fromR: 4, fromC: 3, toR: 0, toC: 3 },
      pieces: [
        [0, 4, -1], [0, 5, -2], [1, 5, -2], [7, 1, -5],
        [9, 4, 1],  [4, 3, 5]
      ]
    },
    {
      id: 'xq_04',
      index: 4,
      tier: '初阶',
      title: '铁门栓杀',
      goal: '中炮镇锁黑士，长车直捣底宫成铁门栓',
      maxMoves: 2,
      hintMove: { fromR: 5, fromC: 3, toR: 0, toC: 3 },
      pieces: [
        [0, 4, -1], [1, 4, -2], [0, 5, -2], [8, 1, -5], [8, 7, -6],
        [9, 5, 1],  [9, 4, 2],  [6, 4, 6],  [5, 3, 5]
      ]
    },
    {
      id: 'xq_05',
      index: 5,
      tier: '中阶',
      title: '卧槽跃马',
      goal: '先跃马踏入卧槽逼将出宫，继而平车绝杀（2 手胜）',
      maxMoves: 3,
      hintMove: { fromR: 3, fromC: 4, toR: 1, toC: 3 },
      pieces: [
        [0, 4, -1], [0, 5, -2], [1, 4, -2], [8, 0, -5],
        [9, 5, 1],  [3, 4, 4],  [4, 1, 5]
      ]
    },
    {
      id: 'xq_06',
      index: 6,
      tier: '中阶',
      title: '双车错杀',
      goal: '双车交替挫将，两步破防绝杀',
      maxMoves: 3,
      hintMove: { fromR: 4, fromC: 3, toR: 0, toC: 3 },
      pieces: [
        [0, 4, -1], [1, 3, -2], [0, 5, -3], [8, 5, -5],
        [9, 3, 1],  [9, 4, 2],  [4, 3, 5],  [5, 5, 5]
      ]
    },
    {
      id: 'xq_07',
      index: 7,
      tier: '中阶',
      title: '马后藏炮',
      goal: '跃马将军锁死九宫，紧接平炮成经典马后炮',
      maxMoves: 3,
      hintMove: { fromR: 3, fromC: 4, toR: 2, toC: 6 },
      pieces: [
        [0, 5, -1], [0, 4, -2], [1, 4, -2], [1, 5, -7], [8, 2, -5],
        [9, 3, 1],  [3, 4, 4],  [5, 7, 6]
      ]
    },
    {
      id: 'xq_08',
      index: 8,
      tier: '中阶',
      title: '挂角金马',
      goal: '马跃九宫挂角迫将上移，横车拦腰绝杀',
      maxMoves: 3,
      hintMove: { fromR: 4, fromC: 4, toR: 2, toC: 3 },
      pieces: [
        [0, 4, -1], [0, 3, -2], [0, 5, -2], [8, 6, -5],
        [9, 4, 1],  [4, 4, 4],  [1, 8, 5]
      ]
    },
    {
      id: 'xq_09',
      index: 9,
      tier: '高阶',
      title: '海底捞月',
      goal: '沉炮敌底借车作架，逼将移位后抽车绝杀',
      maxMoves: 3,
      hintMove: { fromR: 3, fromC: 1, toR: 0, toC: 1 },
      pieces: [
        [0, 5, -1], [0, 3, -2], [1, 4, -2], [8, 1, -5],
        [9, 4, 1],  [0, 4, 5],  [3, 1, 6]
      ]
    },
    {
      id: 'xq_10',
      index: 10,
      tier: '高阶',
      title: '大胆穿心',
      goal: '弃车砍中士引将居中，借帅威二车绝杀',
      maxMoves: 3,
      hintMove: { fromR: 4, fromC: 4, toR: 1, toC: 4 },
      pieces: [
        [0, 4, -1], [0, 3, -2], [1, 4, -2], [0, 5, -3], [7, 2, -5],
        [9, 4, 1],  [4, 4, 5],  [3, 5, 5]
      ]
    },
    {
      id: 'xq_11',
      index: 11,
      tier: '高阶',
      title: '夹车炮杀',
      goal: '车炮连环交替将军，步步紧逼绝杀黑宫',
      maxMoves: 4,
      hintMove: { fromR: 4, fromC: 7, toR: 0, toC: 7 },
      pieces: [
        [0, 4, -1], [0, 3, -2], [1, 4, -2], [2, 2, -3], [8, 2, -5],
        [9, 5, 1],  [4, 7, 5],  [5, 6, 6],  [1, 8, 6]
      ]
    },
    {
      id: 'xq_12',
      index: 12,
      tier: '高阶',
      title: '立马车杀',
      goal: '高钓马锁控花心，配合长车横扫定乾坤',
      maxMoves: 4,
      hintMove: { fromR: 3, fromC: 7, toR: 2, toC: 5 },
      pieces: [
        [1, 3, -1], [0, 4, -2], [2, 4, -2], [7, 1, -5],
        [9, 4, 1],  [3, 7, 4],  [4, 0, 5]
      ]
    }
  ];

  global.XiangqiPuzzles = {
    RANKS,
    PVE_WIN_XP,
    PUZZLE_FIRST_CLEAR_XP,
    PUZZLES,
    getRankByXp
  };
})(typeof self !== 'undefined' ? self : window);
