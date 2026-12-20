/**
 * 雅韵中国象棋 - 正统棋规与着法生成/将死困毙判定引擎
 * 盘面：10 行 (0..9) x 9 列 (0..8)，Int8Array(90)
 * 编码：红方(先手 RED=1) 为 +1..+7，黑方(后手 BLACK=2) 为 -1..-7
 *   1: 帥/將 (KING)
 *   2: 仕/士 (ADVISOR)
 *   3: 相/象 (ELEPHANT)
 *   4: 馬/馬 (HORSE)
 *   5: 車/車 (ROOK)
 *   6: 炮/砲 (CANNON)
 *   7: 兵/卒 (PAWN)
 */
(function (global) {
  'use strict';

  const ROWS = 10;
  const COLS = 9;
  const CELLS = 90;

  const EMPTY = 0;
  const RED = 1;
  const BLACK = 2;

  const KING = 1;
  const ADVISOR = 2;
  const ELEPHANT = 3;
  const HORSE = 4;
  const ROOK = 5;
  const CANNON = 6;
  const PAWN = 7;

  const RED_LABELS = ['', '帥', '仕', '相', '馬', '車', '炮', '兵'];
  const BLACK_LABELS = ['', '將', '士', '象', '馬', '車', '砲', '卒'];

  const ORTH_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const DIAG_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const HORSE_STEPS = [
    [-2, -1, -1, 0], [-2, 1, -1, 0],
    [2, -1, 1, 0],   [2, 1, 1, 0],
    [-1, -2, 0, -1], [1, -2, 0, -1],
    [-1, 2, 0, 1],   [1, 2, 0, 1]
  ];

  function idx(r, c) {
    return r * COLS + c;
  }

  function inBounds(r, c) {
    return r >= 0 && r < ROWS && c >= 0 && c < COLS;
  }

  function sideOf(piece) {
    if (piece > 0) return RED;
    if (piece < 0) return BLACK;
    return EMPTY;
  }

  function typeOf(piece) {
    return piece < 0 ? -piece : piece;
  }

  function getPieceLabel(piece) {
    if (piece > 0) return RED_LABELS[piece] || '';
    if (piece < 0) return BLACK_LABELS[-piece] || '';
    return '';
  }

  function inPalace(r, c, side) {
    if (c < 3 || c > 5) return false;
    return side === RED ? (r >= 7 && r <= 9) : (r >= 0 && r <= 2);
  }

  function inOwnHalf(r, side) {
    return side === RED ? r >= 5 : r <= 4;
  }

  function createInitialBoard() {
    const b = new Int8Array(CELLS);
    const backRank = [ROOK, HORSE, ELEPHANT, ADVISOR, KING, ADVISOR, ELEPHANT, HORSE, ROOK];
    for (let c = 0; c < 9; c++) {
      b[idx(0, c)] = -backRank[c];
      b[idx(9, c)] = backRank[c];
    }
    b[idx(2, 1)] = -CANNON;
    b[idx(2, 7)] = -CANNON;
    b[idx(7, 1)] = CANNON;
    b[idx(7, 7)] = CANNON;

    for (let c = 0; c < 9; c += 2) {
      b[idx(3, c)] = -PAWN;
      b[idx(6, c)] = PAWN;
    }
    return b;
  }

  /**
   * 查找指定方将/帅位置索引（未找到返回 -1）
   */
  function findKingPos(board, side) {
    const target = side === RED ? KING : -KING;
    if (side === RED) {
      for (let r = 7; r <= 9; r++) {
        for (let c = 3; c <= 5; c++) {
          if (board[r * 9 + c] === target) return r * 9 + c;
        }
      }
    } else {
      for (let r = 0; r <= 2; r++) {
        for (let c = 3; c <= 5; c++) {
          if (board[r * 9 + c] === target) return r * 9 + c;
        }
      }
    }
    // 兼容非标准残局测试位置
    for (let i = 0; i < CELLS; i++) {
      if (board[i] === target) return i;
    }
    return -1;
  }

  /**
   * 检测 side 方当前是否正被将军（含白脸将对面判定）
   */
  function isInCheck(board, side) {
    const kPos = findKingPos(board, side);
    if (kPos === -1) return true;
    const kr = (kPos / 9) | 0;
    const kc = kPos % 9;
    const sign = side === RED ? 1 : -1;
    const enemySign = -sign;

    // 1. 检查横向与纵向：白脸将（飞将）、敌车、敌炮
    for (let d = 0; d < 4; d++) {
      const [dr, dc] = ORTH_DIRS[d];
      let nr = kr + dr;
      let nc = kc + dc;
      let jumped = 0;

      while (nr >= 0 && nr < 10 && nc >= 0 && nc < 9) {
        const p = board[nr * 9 + nc];
        if (p !== EMPTY) {
          if (jumped === 0) {
            if (p === enemySign * ROOK || p === enemySign * KING) {
              return true;
            }
            jumped = 1;
          } else {
            if (p === enemySign * CANNON) {
              return true;
            }
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }

    // 2. 检查敌马攻击（反推马腿：从帅位向斜格走马步，马腿在敌马与帅相邻的正交位！）
    // 注意：若敌马在 (mr, mc)，则敌马的马腿在 (mr + legR, mc + legC)：
    // 当 mr = kr - 2, mc = kc - 1 时，敌马向 (+2, +1) 跳到 (kr, kc)，马腿是 (mr + 1, mc) = (kr - 1, kc - 1)！
    const enemyHorse = enemySign * HORSE;
    const horseChecks = [
      [-2, -1, -1, -1], [-2, 1, -1, 1],
      [2, -1, 1, -1],   [2, 1, 1, 1],
      [-1, -2, -1, -1], [1, -2, 1, -1],
      [-1, 2, -1, 1],   [1, 2, 1, 1]
    ];
    for (let i = 0; i < 8; i++) {
      const [mrOff, mcOff, legROff, legCOff] = horseChecks[i];
      const mr = kr + mrOff;
      const mc = kc + mcOff;
      if (mr >= 0 && mr < 10 && mc >= 0 && mc < 9 && board[mr * 9 + mc] === enemyHorse) {
        if (board[(kr + legROff) * 9 + (kc + legCOff)] === EMPTY) {
          return true;
        }
      }
    }

    // 3. 检查敌兵/卒近身攻击（敌兵能前进一步或过河横走一步吃帅）
    const enemyPawn = enemySign * PAWN;
    // 红帅被黑卒攻击：黑卒从上方 (kr - 1, kc) 向下走，或在九宫横侧 (kr, kc ± 1)
    // 黑将被红兵攻击：红兵从下方 (kr + 1, kc) 向上走，或在九宫横侧 (kr, kc ± 1)
    const pawnForwardFrom = side === RED ? kr - 1 : kr + 1;
    if (pawnForwardFrom >= 0 && pawnForwardFrom < 10 && board[pawnForwardFrom * 9 + kc] === enemyPawn) {
      return true;
    }
    if (kc > 0 && board[kr * 9 + (kc - 1)] === enemyPawn) return true;
    if (kc < 8 && board[kr * 9 + (kc + 1)] === enemyPawn) return true;

    return false;
  }

  /**
   * 生成单颗棋子的伪合法走法（未过滤送将）
   */
  function generatePseudoMovesForPiece(board, r, c, outList) {
    const piece = board[r * 9 + c];
    if (piece === EMPTY) return;
    const side = piece > 0 ? RED : BLACK;
    const type = piece > 0 ? piece : -piece;

    const pushIfNotOwn = (tr, tc) => {
      const target = board[tr * 9 + tc];
      if (target === EMPTY || (piece > 0 ? target < 0 : target > 0)) {
        outList.push({ fromR: r, fromC: c, toR: tr, toC: tc, piece, captured: target });
      }
    };

    if (type === KING) {
      for (let d = 0; d < 4; d++) {
        const tr = r + ORTH_DIRS[d][0];
        const tc = c + ORTH_DIRS[d][1];
        if (inPalace(tr, tc, side)) pushIfNotOwn(tr, tc);
      }
    } else if (type === ADVISOR) {
      for (let d = 0; d < 4; d++) {
        const tr = r + DIAG_DIRS[d][0];
        const tc = c + DIAG_DIRS[d][1];
        if (inPalace(tr, tc, side)) pushIfNotOwn(tr, tc);
      }
    } else if (type === ELEPHANT) {
      for (let d = 0; d < 4; d++) {
        const dr = DIAG_DIRS[d][0];
        const dc = DIAG_DIRS[d][1];
        const tr = r + dr * 2;
        const tc = c + dc * 2;
        if (inBounds(tr, tc) && inOwnHalf(tr, side)) {
          // 塞象眼检测
          if (board[(r + dr) * 9 + (c + dc)] === EMPTY) {
            pushIfNotOwn(tr, tc);
          }
        }
      }
    } else if (type === HORSE) {
      for (let i = 0; i < 8; i++) {
        const [dr, dc, lr, lc] = HORSE_STEPS[i];
        const tr = r + dr;
        const tc = c + dc;
        if (inBounds(tr, tc) && board[(r + lr) * 9 + (c + lc)] === EMPTY) {
          pushIfNotOwn(tr, tc);
        }
      }
    } else if (type === ROOK) {
      for (let d = 0; d < 4; d++) {
        const [dr, dc] = ORTH_DIRS[d];
        let tr = r + dr;
        let tc = c + dc;
        while (inBounds(tr, tc)) {
          const target = board[tr * 9 + tc];
          if (target === EMPTY) {
            outList.push({ fromR: r, fromC: c, toR: tr, toC: tc, piece, captured: 0 });
          } else {
            if (piece > 0 ? target < 0 : target > 0) {
              outList.push({ fromR: r, fromC: c, toR: tr, toC: tc, piece, captured: target });
            }
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
    } else if (type === CANNON) {
      for (let d = 0; d < 4; d++) {
        const [dr, dc] = ORTH_DIRS[d];
        let tr = r + dr;
        let tc = c + dc;
        let screenFound = false;
        while (inBounds(tr, tc)) {
          const target = board[tr * 9 + tc];
          if (!screenFound) {
            if (target === EMPTY) {
              outList.push({ fromR: r, fromC: c, toR: tr, toC: tc, piece, captured: 0 });
            } else {
              screenFound = true;
            }
          } else if (target !== EMPTY) {
            if (piece > 0 ? target < 0 : target > 0) {
              outList.push({ fromR: r, fromC: c, toR: tr, toC: tc, piece, captured: target });
            }
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
    } else if (type === PAWN) {
      const forward = side === RED ? -1 : 1;
      const tr = r + forward;
      if (inBounds(tr, c)) pushIfNotOwn(tr, c);
      // 过河后允许左右横走
      if (!inOwnHalf(r, side)) {
        if (c > 0) pushIfNotOwn(r, c - 1);
        if (c < 8) pushIfNotOwn(r, c + 1);
      }
    }
  }

  /**
   * 生成 side 方的全部严格合法着法（自动过滤送将与白脸将违例）
   */
  function generateLegalMoves(board, side) {
    const pseudo = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r * 9 + c];
        if (p !== EMPTY && sideOf(p) === side) {
          generatePseudoMovesForPiece(board, r, c, pseudo);
        }
      }
    }

    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const mv = pseudo[i];
      const fIdx = mv.fromR * 9 + mv.fromC;
      const tIdx = mv.toR * 9 + mv.toC;
      const savedFrom = board[fIdx];
      const savedTo = board[tIdx];

      board[tIdx] = savedFrom;
      board[fIdx] = EMPTY;

      const selfChecked = isInCheck(board, side);

      board[fIdx] = savedFrom;
      board[tIdx] = savedTo;

      if (!selfChecked) {
        legal.push(mv);
      }
    }
    return legal;
  }

  function generateLegalMovesFrom(board, r, c) {
    const p = board[r * 9 + c];
    if (p === EMPTY) return [];
    const side = sideOf(p);
    const pseudo = [];
    generatePseudoMovesForPiece(board, r, c, pseudo);

    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      const mv = pseudo[i];
      const fIdx = mv.fromR * 9 + mv.fromC;
      const tIdx = mv.toR * 9 + mv.toC;
      board[tIdx] = mv.piece;
      board[fIdx] = EMPTY;
      const bad = isInCheck(board, side);
      board[fIdx] = mv.piece;
      board[tIdx] = mv.captured;
      if (!bad) legal.push(mv);
    }
    return legal;
  }

  /**
   * 检测双方是否已无任何进攻子力（车、马、炮、兵卒全灭，仅剩将帅士象 -> 自然死局和棋）
   */
  function isInsufficientMaterial(board) {
    for (let i = 0; i < CELLS; i++) {
      const t = typeOf(board[i]);
      if (t === ROOK || t === HORSE || t === CANNON || t === PAWN) {
        return false;
      }
    }
    return true;
  }

  /**
   * 评估走完一步棋后轮到 nextSide 行动时的盘面终局与将军状态
   * 中国象棋正统规则：无论被将死（绝杀）还是无子可走（困毙），无合法着法的一方均判负！
   */
  function evaluateGameState(board, nextSide, quietHalfMoves) {
    const checked = isInCheck(board, nextSide);
    const legalMoves = generateLegalMoves(board, nextSide);

    if (legalMoves.length === 0) {
      const winner = nextSide === RED ? BLACK : RED;
      return {
        gameOver: true,
        winner,
        isDraw: false,
        inCheck: checked,
        reason: checked ? '绝杀无解' : '困毙欠行'
      };
    }

    if (isInsufficientMaterial(board)) {
      return {
        gameOver: true,
        winner: EMPTY,
        isDraw: true,
        inCheck: false,
        reason: '双方无进攻子力议和'
      };
    }

    if ((quietHalfMoves || 0) >= 120) {
      return {
        gameOver: true,
        winner: EMPTY,
        isDraw: true,
        inCheck: false,
        reason: '六十回合未吃子自然限着和棋'
      };
    }

    return {
      gameOver: false,
      winner: EMPTY,
      isDraw: false,
      inCheck: checked,
      reason: ''
    };
  }

  /**
   * 生成简明中文传统象棋记谱（如：炮二平五、馬八進七）
   */
  function formatChineseMove(mv) {
    const side = sideOf(mv.piece);
    const label = getPieceLabel(mv.piece);
    const redNums = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
    const blkNums = ['１', '２', '３', '４', '５', '６', '７', '８', '９'];
    const nums = side === RED ? redNums : blkNums;

    const fromFile = nums[mv.fromC];
    let action;
    let dest;

    if (mv.toR === mv.fromR) {
      action = '平';
      dest = nums[mv.toC];
    } else {
      const isForward = side === RED ? (mv.toR < mv.fromR) : (mv.toR > mv.fromR);
      action = isForward ? '进' : '退';
      const type = typeOf(mv.piece);
      if (type === HORSE || type === ELEPHANT || type === ADVISOR) {
        dest = nums[mv.toC];
      } else {
        const steps = Math.abs(mv.toR - mv.fromR);
        const stepCharsRed = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
        const stepCharsBlk = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９'];
        dest = side === RED ? stepCharsRed[steps] : stepCharsBlk[steps];
      }
    }
    return `${label}${fromFile}${action}${dest}`;
  }

  global.XiangqiRules = {
    ROWS,
    COLS,
    CELLS,
    EMPTY,
    RED,
    BLACK,
    KING,
    ADVISOR,
    ELEPHANT,
    HORSE,
    ROOK,
    CANNON,
    PAWN,
    RED_LABELS,
    BLACK_LABELS,
    idx,
    inBounds,
    sideOf,
    typeOf,
    getPieceLabel,
    inPalace,
    inOwnHalf,
    createInitialBoard,
    findKingPos,
    isInCheck,
    generateLegalMoves,
    generateLegalMovesFrom,
    evaluateGameState,
    formatChineseMove
  };
})(typeof self !== 'undefined' ? self : window);
