/**
 * 雅韵博弈馆 (Yayun Game Pavilion) - 多游戏统一轻量零依赖服务端
 * 支持：
 * 1. 多子目录静态资源服务（主页 /、五子棋 /gomoku/、中国象棋 /xiangqi/ 及未来任意新游戏子目录）
 * 2. NAS 家庭成员统一档案、跨游戏总积分段位与各游戏独立战绩/棋谱持久化 (/api/family/*)
 * 3. 多游戏通用局域网跨设备实时房间联机与旁观引擎 (/api/rooms/*, 支持 gameType 区分)
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const LudoRules = require('./ludo/js/rules.js');
const CheckersRules = require('./checkers/js/rules.js');

const PORT = Number(process.env.PORT) || 80;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'family-data.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg']);

// ===================== 1. 家庭成员跨游戏战绩与棋谱持久化 =====================
function normalizeProfile(p) {
  return Object.assign({
    id: 'p_host',
    name: '雅弈主人',
    stone: 'green_crystal',
    xp: 0,
    pveWins: 0,
    pveLosses: 0,
    pvpWins: 0,
    pvpLosses: 0,
    puzzlesSolved: [],
    xqPveWins: 0,
    xqPveLosses: 0,
    xqPvpWins: 0,
    xqPvpLosses: 0,
    xqPuzzlesSolved: [],
    ludoWins: 0,
    ludoGames: 0,
    checkersWins: 0,
    checkersGames: 0
  }, p);
}

function createDefaultFamilyData() {
  return {
    profiles: [
      normalizeProfile({ id: 'p_host', name: '雅弈主人', stone: 'green_crystal' }),
      normalizeProfile({ id: 'p_family', name: '家人棋友', stone: 'purple_crystal' })
    ],
    replays: [] // 最近 40 局棋谱（带 gameType: 'gomoku' | 'xiangqi' | ...）
  };
}

let familyData = createDefaultFamilyData();

function loadFamilyData() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.profiles)) {
        familyData = {
          profiles: parsed.profiles.map(normalizeProfile),
          replays: Array.isArray(parsed.replays) ? parsed.replays.slice(0, 40) : []
        };
      }
    } else {
      saveFamilyData();
    }
  } catch (err) {
    console.warn('Family data load fallback:', err.message);
  }
}

function saveFamilyData() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(familyData, null, 2), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.warn('Family data persist skipped:', err.message);
  }
}

loadFamilyData();

// ===================== 2. 多游戏通用局域网联机房间管理 =====================
const rooms = new Map();

function generateRoomCode() {
  for (let tries = 0; tries < 50; tries++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.clients.size === 0 && now - room.updatedAt > 15 * 60 * 1000) {
      rooms.delete(code);
    } else if (now - room.updatedAt > 3 * 60 * 60 * 1000) {
      rooms.delete(code);
    }
  }
}, 60 * 1000).unref();

function serializeRoom(room, viewerToken) {
  if (room.gameType === 'checkers') {
    let yourSeat = -1;
    if (viewerToken) {
      yourSeat = room.ckSeats.findIndex((s) => s.type === 'human' && s.token === viewerToken);
    }
    const onlineSeated = room.ckSeats.filter((s) => s.type === 'human' && s.online).length;
    return {
      code: room.code,
      gameType: 'checkers',
      hostName: room.hostName,
      isHost: Boolean(viewerToken && room.hostToken === viewerToken),
      preset: room.preset,
      slotCount: room.slotCount,
      longJump: room.longJump,
      started: room.started,
      board: Object.assign({}, room.board),
      seats: room.ckSeats.map((s) => ({
        id: s.id,
        type: s.type,
        name: s.name,
        profileId: s.profileId,
        marbleStyle: s.marbleStyle,
        online: s.online,
        finishedRank: s.finishedRank
      })),
      activeOrder: room.activeOrder.slice(),
      currentPlayer: room.currentPlayer,
      turnCount: room.turnCount,
      winner: room.winner,
      gameOver: room.gameOver,
      lastMove: room.lastMove,
      seq: room.seq,
      lastAction: room.lastAction,
      spectatorCount: Math.max(0, room.clients.size - onlineSeated),
      yourSeat,
      yourRole: yourSeat >= 0 ? `seat_${yourSeat}` : 'spectator'
    };
  }

  if (room.gameType === 'ludo') {
    let yourSeat = -1;
    if (viewerToken) {
      yourSeat = room.ludoSeats.findIndex((s) => s.type === 'human' && s.token === viewerToken);
    }
    const onlineSeated = room.ludoSeats.filter((s) => s.type === 'human' && s.online).length;
    return {
      code: room.code,
      gameType: 'ludo',
      hostName: room.hostName,
      isHost: Boolean(viewerToken && room.hostToken === viewerToken),
      easyTakeoff: room.easyTakeoff,
      started: room.started,
      phase: room.phase,
      seats: room.ludoSeats.map((s) => ({
        id: s.id,
        type: s.type,
        name: s.name,
        profileId: s.profileId,
        pieceStyle: s.pieceStyle,
        online: s.online,
        planes: s.planes.slice(),
        finishedRank: s.finishedRank
      })),
      activeOrder: room.activeOrder.slice(),
      currentPlayer: room.currentPlayer,
      diceValue: room.diceValue,
      consecutiveSixes: room.consecutiveSixes,
      turnCount: room.turnCount,
      winner: room.winner,
      rankings: room.rankings.slice(),
      lastMovedPlane: room.lastMovedPlane,
      lastRoll: room.lastRoll,
      lastMove: room.lastMove,
      seq: room.seq,
      lastAction: room.lastAction,
      spectatorCount: Math.max(0, room.clients.size - onlineSeated),
      yourSeat,
      yourRole: yourSeat >= 0 ? `seat_${yourSeat}` : 'spectator'
    };
  }

  let role = 'spectator';
  if (viewerToken && room.seats.first && room.seats.first.token === viewerToken) role = 'black';
  else if (viewerToken && room.seats.second && room.seats.second.token === viewerToken) role = 'white';

  return {
    code: room.code,
    gameType: room.gameType,
    hostName: room.hostName,
    forbiddenRules: room.forbiddenRules,
    boardTheme: room.boardTheme,
    pieceTheme: room.pieceTheme,
    seats: {
      black: room.seats.first ? {
        name: room.seats.first.name,
        stoneStyle: room.seats.first.stoneStyle,
        profileId: room.seats.first.profileId,
        online: room.seats.first.online
      } : null,
      white: room.seats.second ? {
        name: room.seats.second.name,
        stoneStyle: room.seats.second.stoneStyle,
        profileId: room.seats.second.profileId,
        online: room.seats.second.online
      } : null
    },
    spectatorCount: Math.max(
      0,
      room.clients.size -
        (room.seats.first && room.seats.first.online ? 1 : 0) -
        (room.seats.second && room.seats.second.online ? 1 : 0)
    ),
    moves: room.moves,
    currentTurn: room.currentTurn,
    gameOver: room.gameOver,
    winner: room.winner,
    winReason: room.winReason,
    lastAction: room.lastAction,
    yourRole: role
  };
}

function broadcastRoom(room) {
  room.updatedAt = Date.now();
  for (const [res, meta] of room.clients.entries()) {
    try {
      res.write(`data: ${JSON.stringify(serializeRoom(room, meta.token))}\n\n`);
    } catch (_) {
      room.clients.delete(res);
    }
  }
}

setInterval(() => {
  for (const room of rooms.values()) {
    for (const res of room.clients.keys()) {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        room.clients.delete(res);
      }
    }
  }
}, 20000).unref();

// ===================== HTTP 工具函数 =====================
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

// ===================== API 路由处理 =====================
async function handleApi(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;

  if (pathname === '/api/family' && req.method === 'GET') {
    return sendJson(res, 200, familyData);
  }

  if (pathname === '/api/family/profile' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim().slice(0, 14);
    if (!name) return sendJson(res, 400, { error: '请输入昵称' });

    if (body.id) {
      const existing = familyData.profiles.find((p) => p.id === body.id);
      if (existing) {
        existing.name = name;
        if (body.stone) existing.stone = String(body.stone);
        saveFamilyData();
        return sendJson(res, 200, { ok: true, profile: existing, profiles: familyData.profiles });
      }
    }

    const profile = normalizeProfile({
      id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      name,
      stone: String(body.stone || 'green_crystal')
    });
    familyData.profiles.push(profile);
    saveFamilyData();
    return sendJson(res, 200, { ok: true, profile, profiles: familyData.profiles });
  }

  if (pathname === '/api/family/record' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const gameType = String(body.gameType || (body.replay && body.replay.gameType) || 'gomoku');

    if (Array.isArray(body.profileUpdates)) {
      for (const upd of body.profileUpdates) {
        const p = familyData.profiles.find((item) => item.id === upd.id);
        if (!p) continue;
        if (typeof upd.xpDelta === 'number' && upd.xpDelta > 0) p.xp = (p.xp || 0) + upd.xpDelta;
        if (upd.stone) p.stone = String(upd.stone);

        if (gameType === 'checkers') {
          if (upd.checkersWin) p.checkersWins = (p.checkersWins || 0) + 1;
          if (upd.checkersGame) p.checkersGames = (p.checkersGames || 0) + 1;
        } else if (gameType === 'ludo') {
          if (upd.ludoWin) p.ludoWins = (p.ludoWins || 0) + 1;
          if (upd.ludoGame) p.ludoGames = (p.ludoGames || 0) + 1;
        } else if (gameType === 'xiangqi') {
          if (upd.pveWin) p.xqPveWins = (p.xqPveWins || 0) + 1;
          if (upd.pveLoss) p.xqPveLosses = (p.xqPveLosses || 0) + 1;
          if (upd.pvpWin) p.xqPvpWins = (p.xqPvpWins || 0) + 1;
          if (upd.pvpLoss) p.xqPvpLosses = (p.xqPvpLosses || 0) + 1;
          if (upd.puzzleId) {
            if (!Array.isArray(p.xqPuzzlesSolved)) p.xqPuzzlesSolved = [];
            if (!p.xqPuzzlesSolved.includes(upd.puzzleId)) p.xqPuzzlesSolved.push(upd.puzzleId);
          }
        } else {
          if (upd.pveWin) p.pveWins = (p.pveWins || 0) + 1;
          if (upd.pveLoss) p.pveLosses = (p.pveLosses || 0) + 1;
          if (upd.pvpWin) p.pvpWins = (p.pvpWins || 0) + 1;
          if (upd.pvpLoss) p.pvpLosses = (p.pvpLosses || 0) + 1;
          if (upd.puzzleId) {
            if (!Array.isArray(p.puzzlesSolved)) p.puzzlesSolved = [];
            if (!p.puzzlesSolved.includes(upd.puzzleId)) p.puzzlesSolved.push(upd.puzzleId);
          }
        }
      }
    }

    if (body.replay && Array.isArray(body.replay.moves) && body.replay.moves.length >= 2) {
      const entry = {
        id: 'rep_' + Date.now().toString(36),
        ts: Date.now(),
        gameType,
        modeLabel: String(body.replay.modeLabel || '对局'),
        blackName: String(body.replay.blackName || '先手'),
        whiteName: String(body.replay.whiteName || '后手'),
        blackStyle: String(body.replay.blackStyle || 'green_crystal'),
        whiteStyle: String(body.replay.whiteStyle || 'white_crystal'),
        boardTheme: String(body.replay.boardTheme || 'kaya_wood'),
        pieceTheme: String(body.replay.pieceTheme || 'jade_crystal'),
        winner: Number(body.replay.winner || 0),
        winText: String(body.replay.winText || ''),
        moves: body.replay.moves.slice(0, 400)
      };
      familyData.replays.unshift(entry);
      if (familyData.replays.length > 40) {
        familyData.replays.length = 40;
      }
    }

    saveFamilyData();
    return sendJson(res, 200, { ok: true, familyData });
  }

  // --- 多游戏局域网联机房间 API ---
  if (pathname === '/api/rooms' && req.method === 'GET') {
    const filterGame = parsedUrl.searchParams.get('game');
    const list = [];
    for (const room of rooms.values()) {
      if (filterGame && room.gameType !== filterGame) continue;
      if (room.gameType === 'checkers') {
        const humanCount = room.ckSeats.filter((s) => s.type === 'human').length;
        list.push({
          code: room.code,
          gameType: 'checkers',
          hostName: room.hostName,
          status: !room.started ? 'waiting' : (room.gameOver ? 'finished' : 'playing'),
          playerCount: humanCount,
          maxPlayers: room.slotCount,
          moveCount: room.turnCount,
          longJump: room.longJump
        });
        continue;
      }
      if (room.gameType === 'ludo') {
        const humanCount = room.ludoSeats.filter((s) => s.type === 'human').length;
        list.push({
          code: room.code,
          gameType: 'ludo',
          hostName: room.hostName,
          status: !room.started ? 'waiting' : (room.phase === 'GAMEOVER' ? 'finished' : 'playing'),
          playerCount: humanCount,
          maxPlayers: 4,
          moveCount: room.turnCount,
          easyTakeoff: room.easyTakeoff
        });
        continue;
      }
      const hasFirst = Boolean(room.seats.first);
      const hasSecond = Boolean(room.seats.second);
      list.push({
        code: room.code,
        gameType: room.gameType,
        hostName: room.hostName,
        status: (!hasFirst || !hasSecond) ? 'waiting' : (room.gameOver ? 'finished' : 'playing'),
        playerCount: (hasFirst ? 1 : 0) + (hasSecond ? 1 : 0),
        maxPlayers: 2,
        moveCount: room.moves.length,
        forbiddenRules: room.forbiddenRules
      });
    }
    return sendJson(res, 200, { rooms: list });
  }

  if (pathname === '/api/rooms/create' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const code = generateRoomCode();
    const gameType = String(body.gameType || 'gomoku');
    const token = String(body.token || ('tk_' + Date.now() + Math.random()));
    const name = String(body.name || '房主').slice(0, 14);

    if (gameType === 'checkers') {
      const preset = ['2p', '3p', '4p', '6p'].includes(body.preset) ? body.preset : '2p';
      const slotIds = CheckersRules.getPresetActiveSeats(preset);
      const slotSet = new Set(slotIds);
      const marbleStyle = String(body.marbleStyle || 'cat_eye');
      const hostSeatId = slotIds[0];
      const ckSeats = CheckersRules.PLAYERS.map((pl, idx) => ({
        id: idx,
        type: idx === hostSeatId ? 'human' : (slotSet.has(idx) ? 'empty' : 'off'),
        token: idx === hostSeatId ? token : null,
        name: idx === hostSeatId ? `${name}(${pl.short})` : (slotSet.has(idx) ? `等待加入(${pl.short})` : pl.name),
        profileId: idx === hostSeatId ? (body.profileId || null) : null,
        marbleStyle: idx === hostSeatId ? marbleStyle : 'cat_eye',
        online: idx === hostSeatId,
        finishedRank: 0
      }));
      const board = {};
      CheckersRules.CORNER_CELLS[hostSeatId].forEach((k) => { board[k] = hostSeatId; });
      const room = {
        code,
        gameType: 'checkers',
        hostToken: token,
        hostName: name,
        preset,
        slotCount: slotIds.length,
        longJump: Boolean(body.longJump),
        started: false,
        board,
        ckSeats,
        activeOrder: [hostSeatId],
        currentPlayer: hostSeatId,
        turnCount: 0,
        winner: -1,
        gameOver: false,
        lastMove: null,
        seq: 1,
        lastAction: `${name} 创建了跳棋房间，等待家人入席`,
        clients: new Map(),
        updatedAt: Date.now()
      };
      rooms.set(code, room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    if (gameType === 'ludo') {
      const pieceStyle = String(body.pieceStyle || 'glaze_plane');
      const ludoSeats = LudoRules.PLAYERS.map((pl, idx) => ({
        id: idx,
        type: idx === 0 ? 'human' : 'empty',
        token: idx === 0 ? token : null,
        name: idx === 0 ? `${name}(${pl.short})` : `等待加入(${pl.short})`,
        profileId: idx === 0 ? (body.profileId || null) : null,
        pieceStyle: idx === 0 ? pieceStyle : 'glaze_plane',
        online: idx === 0,
        planes: [-1, -1, -1, -1],
        finishedRank: 0
      }));
      const room = {
        code,
        gameType: 'ludo',
        hostToken: token,
        hostName: name,
        easyTakeoff: body.easyTakeoff !== false,
        started: false,
        phase: 'WAITING',
        ludoSeats,
        activeOrder: [0],
        currentPlayer: 0,
        diceValue: 0,
        consecutiveSixes: 0,
        turnCount: 0,
        winner: -1,
        rankings: [],
        lastMovedPlane: null,
        lastRoll: null,
        lastMove: null,
        seq: 1,
        lastAction: `${name} 创建了飞行棋房间，等待家人入席`,
        clients: new Map(),
        updatedAt: Date.now()
      };
      rooms.set(code, room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    const stoneStyle = String(body.stoneStyle || 'green_crystal');
    const room = {
      code,
      gameType,
      hostName: name,
      forbiddenRules: Boolean(body.forbiddenRules),
      boardTheme: String(body.boardTheme || 'kaya_wood'),
      pieceTheme: String(body.pieceTheme || 'jade_crystal'),
      seats: {
        first: { token, name, stoneStyle, profileId: body.profileId || null, online: true },
        second: null
      },
      moves: [],
      currentTurn: 1,
      gameOver: false,
      winner: 0,
      winReason: '',
      lastAction: `${name} 创建了棋局`,
      clients: new Map(),
      updatedAt: Date.now()
    };
    rooms.set(code, room);
    return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
  }

  if (pathname === '/api/rooms/join' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const code = String(body.code || '').trim();
    const room = rooms.get(code);
    if (!room) return sendJson(res, 404, { error: '房间号不存在或已关闭' });
    if (body.gameType && room.gameType !== body.gameType) {
      const label = room.gameType === 'xiangqi' ? '中国象棋' : (room.gameType === 'ludo' ? '飞行棋' : (room.gameType === 'checkers' ? '中国跳棋' : '五子棋'));
      return sendJson(res, 400, { error: `该房间为${label}房间`, gameType: room.gameType });
    }

    const token = String(body.token || ('tk_' + Date.now() + Math.random()));
    const name = String(body.name || '棋友').slice(0, 14);

    if (room.gameType === 'checkers') {
      const marbleStyle = String(body.marbleStyle || 'cat_eye');
      const existing = room.ckSeats.find((s) => s.type === 'human' && s.token === token);
      if (existing) {
        existing.online = true;
        existing.name = `${name}(${CheckersRules.PLAYERS[existing.id].short})`;
        if (body.marbleStyle) existing.marbleStyle = marbleStyle;
      } else if (!room.started) {
        const emptySeat = room.ckSeats.find((s) => s.type === 'empty');
        if (emptySeat) {
          const pl = CheckersRules.PLAYERS[emptySeat.id];
          emptySeat.type = 'human';
          emptySeat.token = token;
          emptySeat.name = `${name}(${pl.short})`;
          emptySeat.profileId = body.profileId || null;
          emptySeat.marbleStyle = marbleStyle;
          emptySeat.online = true;
          CheckersRules.CORNER_CELLS[emptySeat.id].forEach((k) => { room.board[k] = emptySeat.id; });
          room.lastAction = `${name} 入席${pl.name}`;
          room.seq++;
        } else {
          room.lastAction = `${name} 加入旁观`;
        }
      } else {
        room.lastAction = `${name} 加入旁观`;
      }
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    if (room.gameType === 'ludo') {
      const pieceStyle = String(body.pieceStyle || 'glaze_plane');
      const existing = room.ludoSeats.find((s) => s.type === 'human' && s.token === token);
      if (existing) {
        existing.online = true;
        existing.name = `${name}(${LudoRules.PLAYERS[existing.id].short})`;
        if (body.pieceStyle) existing.pieceStyle = pieceStyle;
      } else if (!room.started) {
        const emptySeat = room.ludoSeats.find((s) => s.type === 'empty');
        if (emptySeat) {
          const pl = LudoRules.PLAYERS[emptySeat.id];
          emptySeat.type = 'human';
          emptySeat.token = token;
          emptySeat.name = `${name}(${pl.short})`;
          emptySeat.profileId = body.profileId || null;
          emptySeat.pieceStyle = pieceStyle;
          emptySeat.online = true;
          room.lastAction = `${name} 入席${pl.name}`;
          room.seq++;
        } else {
          room.lastAction = `${name} 加入旁观`;
        }
      } else {
        room.lastAction = `${name} 加入旁观`;
      }
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    let stoneStyle = String(body.stoneStyle || 'white_crystal');

    if (room.seats.first && room.seats.first.token === token) {
      room.seats.first.online = true;
      room.seats.first.name = name;
    } else if (room.seats.second && room.seats.second.token === token) {
      room.seats.second.online = true;
      room.seats.second.name = name;
    } else if (!room.seats.first) {
      if (room.seats.second && room.seats.second.stoneStyle === stoneStyle) {
        stoneStyle = stoneStyle === 'green_crystal' ? 'purple_crystal' : 'green_crystal';
      }
      room.seats.first = { token, name, stoneStyle, profileId: body.profileId || null, online: true };
      room.lastAction = `${name} 入席执先`;
    } else if (!room.seats.second) {
      if (room.seats.first.stoneStyle === stoneStyle) {
        stoneStyle = stoneStyle === 'white_crystal' ? 'purple_crystal' : 'white_crystal';
      }
      room.seats.second = { token, name, stoneStyle, profileId: body.profileId || null, online: true };
      room.lastAction = `${name} 入席应战`;
    } else {
      room.lastAction = `${name} 加入旁观`;
    }

    broadcastRoom(room);
    return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
  }

  if (pathname === '/api/rooms/stream' && req.method === 'GET') {
    const code = String(parsedUrl.searchParams.get('code') || '').trim();
    const token = String(parsedUrl.searchParams.get('token') || '').trim();
    const room = rooms.get(code);
    if (!room) {
      res.writeHead(404);
      res.end('Room not found');
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });

    if (room.gameType === 'checkers') {
      const seat = room.ckSeats.find((s) => s.type === 'human' && s.token === token);
      if (seat) seat.online = true;
    } else if (room.gameType === 'ludo') {
      const seat = room.ludoSeats.find((s) => s.type === 'human' && s.token === token);
      if (seat) seat.online = true;
    } else {
      if (room.seats.first && room.seats.first.token === token) room.seats.first.online = true;
      if (room.seats.second && room.seats.second.token === token) room.seats.second.online = true;
    }

    room.clients.set(res, { token });
    res.write(`data: ${JSON.stringify(serializeRoom(room, token))}\n\n`);
    broadcastRoom(room);

    req.on('close', () => {
      room.clients.delete(res);
      if (room.gameType === 'checkers') {
        const seat = room.ckSeats.find((s) => s.type === 'human' && s.token === token);
        if (seat) seat.online = false;
      } else if (room.gameType === 'ludo') {
        const seat = room.ludoSeats.find((s) => s.type === 'human' && s.token === token);
        if (seat) seat.online = false;
      } else {
        if (room.seats.first && room.seats.first.token === token) room.seats.first.online = false;
        if (room.seats.second && room.seats.second.token === token) room.seats.second.online = false;
      }
      broadcastRoom(room);
    });
    return;
  }

  if (pathname === '/api/rooms/action' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const code = String(body.code || '').trim();
    const token = String(body.token || '');
    const action = String(body.action || '');
    const room = rooms.get(code);
    if (!room) return sendJson(res, 404, { error: '房间不存在' });

    if (room.gameType === 'checkers') {
      const mySeatIdx = room.ckSeats.findIndex((s) => s.type === 'human' && s.token === token);
      const isHost = room.hostToken === token;
      if (mySeatIdx < 0 && !isHost) return sendJson(res, 403, { error: '旁观模式不可操作' });

      const rebuildBoard = () => {
        const board = {};
        room.ckSeats.forEach((s) => {
          if (s.type === 'human' || s.type === 'ai') {
            CheckersRules.CORNER_CELLS[s.id].forEach((k) => { board[k] = s.id; });
          }
        });
        return board;
      };

      if (action === 'start') {
        if (!isHost) return sendJson(res, 403, { error: '仅房主可开启对局' });
        if (room.started) return sendJson(res, 400, { error: '对局已经开始' });
        const fillAi = Boolean(body.fillAi);
        const humanCount = room.ckSeats.filter((s) => s.type === 'human').length;
        if (!fillAi && humanCount < 2) {
          return sendJson(res, 400, { error: '至少需要 2 位真人入席，或选择「补位 AI 开局」' });
        }
        room.ckSeats.forEach((s, i) => {
          const pl = CheckersRules.PLAYERS[i];
          if (s.type === 'empty') {
            if (fillAi) {
              s.type = 'ai';
              s.name = `${pl.name}·AI`;
            } else {
              s.type = 'off';
              s.name = pl.name;
            }
          }
          s.finishedRank = 0;
        });
        room.activeOrder = room.ckSeats.filter((s) => s.type === 'human' || s.type === 'ai').map((s) => s.id);
        room.currentPlayer = room.activeOrder[0];
        room.board = rebuildBoard();
        room.started = true;
        room.turnCount = 0;
        room.winner = -1;
        room.gameOver = false;
        room.lastMove = null;
        room.seq++;
        room.lastAction = `${room.hostName} 开启了跳棋对局！`;
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'move') {
        if (!room.started || room.gameOver) return sendJson(res, 400, { error: '当前不可行棋' });
        const pid = room.currentPlayer;
        const curSeat = room.ckSeats[pid];
        const allowed = (curSeat.type === 'human' && curSeat.token === token) || (curSeat.type === 'ai' && isHost);
        if (!allowed) return sendJson(res, 403, { error: '当前未轮到您行棋' });

        const fromKey = String(body.from || '');
        const toKey = String(body.to || '');
        if (room.board[fromKey] !== pid) return sendJson(res, 400, { error: '起点无己方弹珠' });
        const valid = CheckersRules.getValidMoves(room.board, fromKey, room.longJump);
        const path = valid[toKey];
        if (!path) return sendJson(res, 400, { error: '该落点不符合跳棋规则' });

        const st = {
          board: room.board,
          seats: room.ckSeats,
          activeOrder: room.activeOrder,
          currentPlayer: room.currentPlayer,
          turnCount: room.turnCount,
          winner: room.winner,
          gameOver: room.gameOver,
          lastMove: room.lastMove
        };
        const outcome = CheckersRules.applyMove(st, fromKey, toKey, path);
        room.currentPlayer = st.currentPlayer;
        room.turnCount = st.turnCount;
        room.winner = st.winner;
        room.gameOver = st.gameOver;
        room.seq++;
        room.lastMove = Object.assign({ seq: room.seq }, st.lastMove);
        if (outcome && outcome.gameOver) {
          room.lastAction = `${curSeat.name} 十珠归巢，夺得魁首！`;
        } else if (path.length >= 4) {
          room.lastAction = `${curSeat.name} 精彩 ${path.length - 1} 连跳！`;
        } else {
          room.lastAction = `${curSeat.name} 走了一步`;
        }
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'style') {
        if (mySeatIdx >= 0 && body.marbleStyle) {
          room.ckSeats[mySeatIdx].marbleStyle = String(body.marbleStyle);
          room.seq++;
          room.lastAction = `${room.ckSeats[mySeatIdx].name} 更换了弹珠样式`;
          broadcastRoom(room);
        }
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'rematch') {
        room.board = rebuildBoard();
        room.currentPlayer = room.activeOrder[0] || 0;
        room.turnCount = 0;
        room.winner = -1;
        room.gameOver = false;
        room.lastMove = null;
        room.seq++;
        room.lastAction = '已开启新一局中国跳棋！';
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      return sendJson(res, 400, { error: '未知操作' });
    }

    if (room.gameType === 'ludo') {
      const mySeatIdx = room.ludoSeats.findIndex((s) => s.type === 'human' && s.token === token);
      const isHost = room.hostToken === token;
      if (mySeatIdx < 0 && !isHost) {
        return sendJson(res, 403, { error: '旁观模式不可操作' });
      }

      const buildLudoState = () => ({
        seats: room.ludoSeats,
        activeOrder: room.activeOrder,
        currentPlayer: room.currentPlayer,
        diceValue: room.diceValue,
        consecutiveSixes: room.consecutiveSixes,
        phase: room.phase,
        winner: room.winner,
        rankings: room.rankings,
        turnCount: room.turnCount,
        lastMovedPlane: room.lastMovedPlane
      });

      if (action === 'start') {
        if (!isHost) return sendJson(res, 403, { error: '仅房主可开启对局' });
        if (room.started) return sendJson(res, 400, { error: '对局已经开始' });
        const fillAi = Boolean(body.fillAi);
        const humanCount = room.ludoSeats.filter((s) => s.type === 'human').length;
        if (!fillAi && humanCount < 2) {
          return sendJson(res, 400, { error: '至少需要 2 位真人入席，或选择「补位 AI 开局」' });
        }
        room.ludoSeats.forEach((s, i) => {
          const pl = LudoRules.PLAYERS[i];
          if (s.type === 'empty') {
            if (fillAi) {
              s.type = 'ai';
              s.name = `${pl.name}·AI`;
            } else {
              s.type = 'off';
              s.name = pl.name;
            }
          }
          s.planes = [-1, -1, -1, -1];
          s.finishedRank = 0;
        });
        room.activeOrder = room.ludoSeats.filter((s) => s.type !== 'off').map((s) => s.id);
        room.currentPlayer = room.activeOrder[0];
        room.started = true;
        room.phase = 'ROLL';
        room.diceValue = 0;
        room.consecutiveSixes = 0;
        room.turnCount = 0;
        room.winner = -1;
        room.rankings = [];
        room.lastMovedPlane = null;
        room.lastRoll = null;
        room.lastMove = null;
        room.seq++;
        room.lastAction = `${room.hostName} 开启了竞渡！`;
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'roll') {
        if (!room.started || room.phase !== 'ROLL') {
          return sendJson(res, 400, { error: '当前不可掷骰' });
        }
        const curSeat = room.ludoSeats[room.currentPlayer];
        const allowed = (curSeat.type === 'human' && curSeat.token === token) || (curSeat.type === 'ai' && isHost);
        if (!allowed) return sendJson(res, 403, { error: '当前未轮到您掷骰' });

        const val = 1 + Math.floor(Math.random() * 6);
        room.diceValue = val;
        room.turnCount++;
        if (val === 6) room.consecutiveSixes++;
        else room.consecutiveSixes = 0;
        room.lastMove = null;
        room.seq++;

        const st = buildLudoState();
        if (room.consecutiveSixes >= 3) {
          const pid = room.currentPlayer;
          room.lastRoll = { seq: room.seq, playerId: pid, value: val, skipped: true, reason: '三连 6 点轮空' };
          room.currentPlayer = LudoRules.getNextActivePlayer(st, pid);
          room.consecutiveSixes = 0;
          room.phase = 'ROLL';
          room.lastAction = `${curSeat.name} 连掷三次 6 点，本回合轮空`;
          broadcastRoom(room);
          return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
        }

        const movable = LudoRules.getMovablePlanes(st, room.currentPlayer, val, room.easyTakeoff);
        if (movable.length === 0) {
          const pid = room.currentPlayer;
          room.lastRoll = { seq: room.seq, playerId: pid, value: val, skipped: true, reason: '无可移动战机' };
          room.currentPlayer = LudoRules.getNextActivePlayer(st, pid);
          room.consecutiveSixes = 0;
          room.phase = 'ROLL';
          room.lastAction = `${curSeat.name} 掷出 ${val} 点，无可移动战机`;
          broadcastRoom(room);
          return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
        }

        room.phase = 'MOVE';
        room.lastRoll = { seq: room.seq, playerId: room.currentPlayer, value: val, skipped: false, reason: '' };
        room.lastAction = `${curSeat.name} 掷出 ${val} 点`;
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'move') {
        if (!room.started || room.phase !== 'MOVE') {
          return sendJson(res, 400, { error: '当前不可移动战机' });
        }
        const pid = room.currentPlayer;
        const curSeat = room.ludoSeats[pid];
        const allowed = (curSeat.type === 'human' && curSeat.token === token) || (curSeat.type === 'ai' && isHost);
        if (!allowed) return sendJson(res, 403, { error: '当前未轮到您行棋' });

        const planeIdx = Number(body.planeIdx);
        if (!Number.isInteger(planeIdx) || planeIdx < 0 || planeIdx > 3) {
          return sendJson(res, 400, { error: '战机编号无效' });
        }
        const st = buildLudoState();
        const sim = LudoRules.simulateMove(st, pid, planeIdx, room.diceValue, room.easyTakeoff);
        if (!sim) return sendJson(res, 400, { error: '该战机当前不可移动' });

        const outcome = LudoRules.applyMove(st, sim);
        room.lastMovedPlane = st.lastMovedPlane;
        room.winner = st.winner;
        room.rankings = st.rankings;
        room.seq++;
        room.lastMove = Object.assign({ seq: room.seq, diceValue: room.diceValue }, sim);

        if (outcome.gameOver) {
          room.phase = 'GAMEOVER';
          room.lastAction = `${curSeat.name} 四机凯旋，夺得魁首！`;
        } else {
          if (!sim.bonusTurn) {
            room.currentPlayer = LudoRules.getNextActivePlayer(st, pid);
            room.consecutiveSixes = 0;
          }
          room.phase = 'ROLL';
          if (sim.captures.length > 0) {
            room.lastAction = `${curSeat.name} 击落 ${sim.captures.length} 架敌机！`;
          } else if (sim.finished) {
            room.lastAction = `${curSeat.name} 一架战机凯旋归航！`;
          } else if (sim.bonusTurn) {
            room.lastAction = `${curSeat.name} 掷出 6 点，再掷一次！`;
          } else if (sim.events.length > 0) {
            room.lastAction = `${curSeat.name} · ${sim.events.join(' + ')}`;
          } else {
            room.lastAction = `${curSeat.name} 移动了战机`;
          }
        }
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'style') {
        if (mySeatIdx >= 0 && body.pieceStyle) {
          room.ludoSeats[mySeatIdx].pieceStyle = String(body.pieceStyle);
          room.seq++;
          room.lastAction = `${room.ludoSeats[mySeatIdx].name} 更换了棋子样式`;
          broadcastRoom(room);
        }
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      if (action === 'rematch') {
        room.ludoSeats.forEach((s) => {
          s.planes = [-1, -1, -1, -1];
          s.finishedRank = 0;
        });
        room.currentPlayer = room.activeOrder[0] || 0;
        room.phase = room.started ? 'ROLL' : 'WAITING';
        room.diceValue = 0;
        room.consecutiveSixes = 0;
        room.turnCount = 0;
        room.winner = -1;
        room.rankings = [];
        room.lastMovedPlane = null;
        room.lastRoll = null;
        room.lastMove = null;
        room.seq++;
        room.lastAction = '已开启新一局飞行棋竞渡！';
        broadcastRoom(room);
        return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
      }

      return sendJson(res, 400, { error: '未知操作' });
    }

    const isFirst = Boolean(room.seats.first && room.seats.first.token === token);
    const isSecond = Boolean(room.seats.second && room.seats.second.token === token);
    if (!isFirst && !isSecond) {
      return sendJson(res, 403, { error: '旁观模式不可操作棋盘' });
    }
    const playerColor = isFirst ? 1 : 2;
    const playerName = isFirst ? room.seats.first.name : room.seats.second.name;

    if (action === 'move') {
      if (room.gameOver) return sendJson(res, 400, { error: '对局已结束' });
      if (!room.seats.first || !room.seats.second) {
        return sendJson(res, 400, { error: '请等待对家入席后再行棋' });
      }
      if (room.currentTurn !== playerColor) {
        return sendJson(res, 400, { error: '当前未轮到您行棋' });
      }

      if (room.gameType === 'xiangqi') {
        const mv = body.move;
        if (!mv || !Number.isInteger(mv.fromR) || !Number.isInteger(mv.fromC) || !Number.isInteger(mv.toR) || !Number.isInteger(mv.toC)) {
          return sendJson(res, 400, { error: '走法坐标无效' });
        }
        room.moves.push({
          fromR: mv.fromR,
          fromC: mv.fromC,
          toR: mv.toR,
          toC: mv.toC,
          color: playerColor,
          captured: mv.captured || 0,
          check: Boolean(mv.check)
        });
      } else {
        const r = Number(body.r);
        const c = Number(body.c);
        if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= 15 || c < 0 || c >= 15) {
          return sendJson(res, 400, { error: '坐标无效' });
        }
        if (room.moves.some((m) => m.r === r && m.c === c)) {
          return sendJson(res, 400, { error: '此处已有棋子' });
        }
        room.moves.push({ r, c, color: playerColor });
      }

      if (body.isDraw) {
        room.gameOver = true;
        room.winner = 0;
        room.winReason = String(body.winReason || '和棋');
        room.lastAction = '双方议和收官';
      } else if (body.winner) {
        room.gameOver = true;
        room.winner = Number(body.winner);
        room.winReason = String(body.winReason || '');
        room.lastAction = `${playerName} 获胜`;
      } else if (room.gameType === 'gomoku' && room.moves.length >= 225) {
        room.gameOver = true;
        room.winner = 0;
        room.lastAction = '满盘和局';
      } else {
        room.currentTurn = playerColor === 1 ? 2 : 1;
        room.lastAction = `${playerName} 行棋`;
      }
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    if (action === 'undo') {
      if (room.gameOver || room.moves.length === 0) {
        return sendJson(res, 400, { error: '当前无法悔棋' });
      }
      const last = room.moves.pop();
      room.currentTurn = last.color;
      room.lastAction = `${playerName} 悔了一步棋`;
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    if (action === 'rematch') {
      const oldFirst = room.seats.first;
      const oldSecond = room.seats.second;
      if (oldFirst && oldSecond) {
        room.seats.first = oldSecond;
        room.seats.second = oldFirst;
      }
      room.moves = [];
      room.currentTurn = 1;
      room.gameOver = false;
      room.winner = 0;
      room.winReason = '';
      room.lastAction = `${playerName} 开启了新一局（已互换先后手）`;
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    if (action === 'style') {
      if (body.stoneStyle) {
        const newStyle = String(body.stoneStyle);
        const otherSeat = isFirst ? room.seats.second : room.seats.first;
        if (room.gameType === 'gomoku' && otherSeat && otherSeat.stoneStyle === newStyle) {
          return sendJson(res, 400, { error: '对家已选用该材质，请换一款晶石' });
        }
        if (isFirst) room.seats.first.stoneStyle = newStyle;
        else room.seats.second.stoneStyle = newStyle;
      }
      if (body.boardTheme) room.boardTheme = String(body.boardTheme);
      if (body.pieceTheme) room.pieceTheme = String(body.pieceTheme);
      room.lastAction = `${playerName} 更换了棋具样式`;
      broadcastRoom(room);
      return sendJson(res, 200, { ok: true, room: serializeRoom(room, token) });
    }

    return sendJson(res, 400, { error: '未知操作' });
  }

  return sendJson(res, 404, { error: 'API Not Found' });
}

// ===================== 静态资源与子目录自动路由 =====================
const server = http.createServer((req, res) => {
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', 'http://localhost');
  } catch (_) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const reqPath = decodeURIComponent(parsedUrl.pathname);

  if (reqPath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  if (reqPath.startsWith('/api/')) {
    handleApi(req, res, parsedUrl).catch((err) => {
      sendJson(res, 500, { error: err.message || 'Internal Error' });
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let targetRel = reqPath;
  if (targetRel.endsWith('/')) {
    targetRel += 'index.html';
  }

  const safeRel = path.normalize(targetRel).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  const blocked = new Set(['server.js', 'Dockerfile', 'docker-compose.yml', 'nginx.conf', '.dockerignore']);
  if (blocked.has(safeRel) || safeRel.startsWith('data/') || safeRel.startsWith('data\\') || safeRel === 'data') {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const absPath = path.join(ROOT, safeRel);
  if (!absPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(absPath, (err, stat) => {
    // 若访问 /gomoku 或 /xiangqi 未带末尾斜杠，自动重定向至 /gomoku/ 以保持相对路径正确
    if (!err && stat.isDirectory()) {
      res.writeHead(302, { Location: reqPath + '/' + (parsedUrl.search || '') });
      res.end();
      return;
    }

    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(absPath).toLowerCase();
    const contentType = (safeRel.endsWith('manifest.json'))
      ? 'application/manifest+json; charset=utf-8'
      : (MIME_TYPES[ext] || 'application/octet-stream');

    const cacheControl = absPath.includes(`${path.sep}assets${path.sep}`)
      ? 'public, max-age=2592000'
      : 'no-cache';

    const headers = {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding'
    };

    const acceptEncoding = req.headers['accept-encoding'] || '';
    const useGzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(acceptEncoding);

    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
    } else {
      headers['Content-Length'] = stat.size;
    }

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const rawStream = fs.createReadStream(absPath);
    rawStream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });

    if (useGzip) {
      rawStream.pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      rawStream.pipe(res);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Yayun Game Pavilion server listening on 0.0.0.0:${PORT}`);
});
