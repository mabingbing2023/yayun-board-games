/**
 * 雅韵飞行棋 - 正统中式飞行棋规则与智能 AI 引擎
 * 支持：15×15 四向对称 52 格环道、起飞点、6点(或5/6点)起飞、连续投6奖励与三连6罚回、
 *       同色跳跃(+4)、超级飞跃(+12并击落航线敌机)、叠机保护、碰撞击落、终点折返、智能 AI 决策
 */
(function (global) {
  'use strict';

  const GRID_SIZE = 15;
  const FINISH_STEP = 55;
  const HOME_ENTRY_STEP = 49;
  const SUPER_FLY_START_STEP = 17;
  const SUPER_FLY_END_STEP = 29;
  const CROSSED_HOME_STEP = 52; // 超级飞跃航线穿越的对手终点航道格

  const PLAYERS = [
    {
      id: 0,
      key: 'red',
      name: '朱砂红',
      short: '红',
      color: '#c93b2b',
      light: '#f5b0a6',
      dark: '#7d1d14',
      startRing: 0,
      launchpad: [3, 0],
      hangarSlots: [[0.85, 0.85], [2.15, 0.85], [0.85, 2.15], [2.15, 2.15]],
      homeLane: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]],
      crossedPlayer: 2 // 红机飞跃 [4,11]->[10,11] 穿越蓝方终点道 [7,11]
    },
    {
      id: 1,
      key: 'yellow',
      name: '琥珀黄',
      short: '黄',
      color: '#d99824',
      light: '#fae0a2',
      dark: '#85580c',
      startRing: 13,
      launchpad: [0, 11],
      hangarSlots: [[0.85, 11.85], [2.15, 11.85], [0.85, 13.15], [2.15, 13.15]],
      homeLane: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
      crossedPlayer: 3 // 黄机飞跃 [11,10]->[11,4] 穿越绿方终点道 [11,7]
    },
    {
      id: 2,
      key: 'blue',
      name: '琉璃蓝',
      short: '蓝',
      color: '#2e7bb8',
      light: '#a8d4f5',
      dark: '#16456e',
      startRing: 26,
      launchpad: [11, 14],
      hangarSlots: [[11.85, 11.85], [13.15, 11.85], [11.85, 13.15], [13.15, 13.15]],
      homeLane: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]],
      crossedPlayer: 0 // 蓝机飞跃 [10,3]->[4,3] 穿越红方终点道 [7,3]
    },
    {
      id: 3,
      key: 'green',
      name: '碧玉绿',
      short: '绿',
      color: '#2f8c5c',
      light: '#a8e3c3',
      dark: '#165233',
      startRing: 39,
      launchpad: [14, 3],
      hangarSlots: [[11.85, 0.85], [13.15, 0.85], [11.85, 2.15], [13.15, 2.15]],
      homeLane: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [8, 7]],
      crossedPlayer: 1 // 绿机飞跃 [3,4]->[3,10] 穿越黄方终点道 [3,7]
    }
  ];

  // 生成 52 格四向旋转对称外环坐标
  const Q0 = [
    [4, 1], [4, 2], [4, 3],
    [3, 4], [2, 4], [1, 4], [0, 4],
    [0, 5], [0, 6], [0, 7], [0, 8], [0, 9], [0, 10]
  ];

  function rot90(r, c) {
    return [c, 14 - r];
  }

  const OUTER_PATH = [];
  for (let q = 0; q < 4; q++) {
    for (let i = 0; i < Q0.length; i++) {
      let [r, c] = Q0[i];
      for (let t = 0; t < q; t++) [r, c] = rot90(r, c);
      OUTER_PATH.push([r, c]);
    }
  }

  function getRingIndex(playerId, step) {
    if (step < 1 || step > HOME_ENTRY_STEP) return -1;
    return (PLAYERS[playerId].startRing + step - 1) % 52;
  }

  function getTileColor(ringIdx) {
    return ((ringIdx % 4) + 4) % 4;
  }

  function getCoordForStep(playerId, planeIdx, step) {
    const p = PLAYERS[playerId];
    if (step === -1) return p.hangarSlots[planeIdx];
    if (step === 0) return p.launchpad;
    if (step >= 1 && step <= HOME_ENTRY_STEP) {
      return OUTER_PATH[getRingIndex(playerId, step)];
    }
    if (step > HOME_ENTRY_STEP && step <= FINISH_STEP) {
      return p.homeLane[step - HOME_ENTRY_STEP - 1];
    }
    return p.homeLane[p.homeLane.length - 1];
  }

  function createInitialState(seatConfigs) {
    // seatConfigs: Array of 4 { type: 'human'|'ai'|'off', name, profileId }
    const seats = PLAYERS.map((p, i) => {
      const cfg = (seatConfigs && seatConfigs[i]) || { type: i === 0 ? 'human' : 'ai', name: p.name };
      return {
        id: i,
        type: cfg.type || 'off',
        name: cfg.name || p.name,
        profileId: cfg.profileId || null,
        planes: [-1, -1, -1, -1], // -1=机库, 0=起飞点, 1..49=外环, 50..54=终点道, 55=已到达
        finishedRank: 0
      };
    });

    const activeOrder = seats.filter((s) => s.type !== 'off').map((s) => s.id);
    return {
      seats,
      activeOrder,
      currentPlayer: activeOrder[0] || 0,
      diceValue: 0,
      consecutiveSixes: 0,
      phase: 'ROLL', // 'ROLL' | 'MOVE' | 'GAMEOVER'
      winner: -1,
      rankings: [],
      turnCount: 0,
      lastMovedPlane: null
    };
  }

  function canTakeoff(dice, easyTakeoff) {
    return dice === 6 || (easyTakeoff && dice === 5);
  }

  function getMovablePlanes(state, playerId, dice, easyTakeoff) {
    const seat = state.seats[playerId];
    if (!seat || seat.type === 'off') return [];
    const list = [];
    for (let i = 0; i < 4; i++) {
      const step = seat.planes[i];
      if (step >= FINISH_STEP) continue;
      if (step === -1) {
        if (canTakeoff(dice, easyTakeoff)) list.push(i);
      } else {
        list.push(i);
      }
    }
    return list;
  }

  function findEnemiesAtRing(state, playerId, ringIdx) {
    const hits = [];
    if (ringIdx < 0) return hits;
    for (let pid = 0; pid < 4; pid++) {
      if (pid === playerId) continue;
      const seat = state.seats[pid];
      if (seat.type === 'off') continue;
      for (let i = 0; i < 4; i++) {
        const st = seat.planes[i];
        if (st >= 1 && st <= HOME_ENTRY_STEP && getRingIndex(pid, st) === ringIdx) {
          hits.push({ playerId: pid, planeIdx: i, step: st });
        }
      }
    }
    return hits;
  }

  /**
   * 模拟移动一架飞机，返回完整路径动画序列、击落列表、特殊事件标签
   */
  function simulateMove(state, playerId, planeIdx, dice, easyTakeoff) {
    const seat = state.seats[playerId];
    const startStep = seat.planes[planeIdx];
    const events = [];
    const pathSteps = []; // 每一步的 { step, mode: 'hop'|'jump'|'fly'|'bounce' }
    const captures = []; // { playerId, planeIdx, reason }

    if (startStep === -1) {
      if (!canTakeoff(dice, easyTakeoff)) return null;
      pathSteps.push({ step: 0, mode: 'takeoff' });
      events.push('起飞出库');
      return {
        playerId,
        planeIdx,
        fromStep: -1,
        toStep: 0,
        pathSteps,
        captures,
        events,
        finished: false,
        bonusTurn: dice === 6
      };
    }

    // 逐格前进（含终点折返）
    let cur = startStep;
    let dir = 1;
    for (let d = 0; d < dice; d++) {
      if (cur === FINISH_STEP) dir = -1;
      cur += dir;
      pathSteps.push({ step: cur, mode: dir === 1 ? 'hop' : 'bounce' });
    }
    if (dir === -1) events.push('终点折返');

    // 检查外环落点碰撞与同色跳/超级飞跃
    const checkRingCapture = (stepVal, reason) => {
      const rIdx = getRingIndex(playerId, stepVal);
      if (rIdx < 0) return;
      const enemies = findEnemiesAtRing(state, playerId, rIdx);
      enemies.forEach((e) => {
        if (!captures.some((c) => c.playerId === e.playerId && c.planeIdx === e.planeIdx)) {
          captures.push({ playerId: e.playerId, planeIdx: e.planeIdx, reason });
        }
      });
    };

    const checkSuperFlyCrossCapture = () => {
      const targetPid = PLAYERS[playerId].crossedPlayer;
      const targetSeat = state.seats[targetPid];
      if (!targetSeat || targetSeat.type === 'off') return;
      for (let i = 0; i < 4; i++) {
        if (targetSeat.planes[i] === CROSSED_HOME_STEP) {
          captures.push({ playerId: targetPid, planeIdx: i, reason: '航线击落' });
        }
      }
    };

    checkRingCapture(cur, '撞机击落');

    // 外环且未到终点入口时，判断同色跳跃与超级飞跃
    if (cur >= 1 && cur < HOME_ENTRY_STEP) {
      const ringIdx = getRingIndex(playerId, cur);
      if (getTileColor(ringIdx) === playerId) {
        if (cur === SUPER_FLY_START_STEP) {
          // 先超级飞跃 (+12) -> 29，再同色跳 (+4) -> 33
          cur = SUPER_FLY_END_STEP;
          pathSteps.push({ step: cur, mode: 'fly' });
          events.push('超级飞跃');
          checkSuperFlyCrossCapture();
          checkRingCapture(cur, '飞跃撞机');

          cur += 4;
          pathSteps.push({ step: cur, mode: 'jump' });
          events.push('连跳四格');
          checkRingCapture(cur, '跳跃撞机');
        } else {
          // 同色跳跃 (+4)
          const nextJump = cur + 4;
          if (nextJump <= HOME_ENTRY_STEP) {
            cur = nextJump;
            pathSteps.push({ step: cur, mode: 'jump' });
            events.push('同色跳跃');
            checkRingCapture(cur, '跳跃撞机');

            // 跳到 17 格则触发先跳再飞
            if (cur === SUPER_FLY_START_STEP) {
              cur = SUPER_FLY_END_STEP;
              pathSteps.push({ step: cur, mode: 'fly' });
              events.push('超级飞跃');
              checkSuperFlyCrossCapture();
              checkRingCapture(cur, '飞跃撞机');
            }
          }
        }
      }
    }

    const finished = cur === FINISH_STEP;
    if (finished) events.push('凯旋归航');

    return {
      playerId,
      planeIdx,
      fromStep: startStep,
      toStep: cur,
      pathSteps,
      captures,
      events,
      finished,
      bonusTurn: dice === 6
    };
  }

  function applyMove(state, sim) {
    const seat = state.seats[sim.playerId];
    seat.planes[sim.planeIdx] = sim.toStep;
    state.lastMovedPlane = { playerId: sim.playerId, planeIdx: sim.planeIdx };

    sim.captures.forEach((cap) => {
      state.seats[cap.playerId].planes[cap.planeIdx] = -1;
    });

    const allDone = seat.planes.every((st) => st >= FINISH_STEP);
    if (allDone && seat.finishedRank === 0) {
      state.rankings.push(sim.playerId);
      seat.finishedRank = state.rankings.length;
      if (state.winner === -1) {
        state.winner = sim.playerId;
        state.phase = 'GAMEOVER';
        return { gameOver: true, winner: sim.playerId };
      }
    }

    return { gameOver: false, winner: -1 };
  }

  function getNextActivePlayer(state, currentId) {
    const order = state.activeOrder;
    const idx = order.indexOf(currentId);
    for (let offset = 1; offset <= order.length; offset++) {
      const nextId = order[(idx + offset) % order.length];
      if (state.seats[nextId].finishedRank === 0) return nextId;
    }
    return currentId;
  }

  /**
   * 智能 AI 选机评估
   */
  function chooseBestAIMove(state, playerId, dice, easyTakeoff) {
    const candidates = getMovablePlanes(state, playerId, dice, easyTakeoff);
    if (!candidates.length) return -1;
    if (candidates.length === 1) return candidates[0];

    let bestIdx = candidates[0];
    let bestScore = -1e9;

    for (const pIdx of candidates) {
      const sim = simulateMove(state, playerId, pIdx, dice, easyTakeoff);
      if (!sim) continue;
      let score = 0;

      if (sim.finished) score += 1200;
      if (sim.captures.length > 0) score += 520 * sim.captures.length;
      if (sim.events.includes('超级飞跃')) score += 460;
      if (sim.events.includes('同色跳跃') || sim.events.includes('连跳四格')) score += 190;
      if (sim.fromStep === -1) score += 260; // 优先出库增加选择面
      if (sim.fromStep === 0) score += 140; // 离开起飞点
      if (sim.toStep > HOME_ENTRY_STEP && sim.fromStep <= HOME_ENTRY_STEP) score += 320; // 安全进入终点航道
      if (sim.events.includes('终点折返')) score -= 120;

      // 叠机加分（安全）
      if (sim.toStep >= 1 && sim.toStep <= HOME_ENTRY_STEP) {
        const sameOwn = state.seats[playerId].planes.filter((st, idx) => idx !== pIdx && st === sim.toStep).length;
        if (sameOwn > 0) score += 75;

        // 评估后方 1~6 格内敌机威胁
        const targetRing = getRingIndex(playerId, sim.toStep);
        let danger = 0;
        for (let back = 1; back <= 6; back++) {
          const checkRing = (targetRing - back + 52) % 52;
          const threats = findEnemiesAtRing(state, playerId, checkRing);
          if (threats.length > 0) danger += (7 - back) * 14;
        }
        score -= danger;
      }

      // 推进进度权重
      score += (sim.toStep - sim.fromStep) * 6 + sim.toStep * 1.8;
      score += Math.random() * 6;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = pIdx;
      }
    }

    return bestIdx;
  }

  global.LudoRules = {
    GRID_SIZE,
    FINISH_STEP,
    HOME_ENTRY_STEP,
    SUPER_FLY_START_STEP,
    SUPER_FLY_END_STEP,
    CROSSED_HOME_STEP,
    PLAYERS,
    OUTER_PATH,
    getRingIndex,
    getTileColor,
    getCoordForStep,
    createInitialState,
    canTakeoff,
    getMovablePlanes,
    simulateMove,
    applyMove,
    getNextActivePlayer,
    chooseBestAIMove
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.LudoRules;
  }
})(typeof window !== 'undefined' ? window : globalThis);
