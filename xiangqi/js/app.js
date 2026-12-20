/**
 * 雅韵中国象棋 - 主控引擎
 * 完整接入：人机四档博弈 / 同屏对坐 / 局域网 SSE 实时联机 / 12 关古谱杀法 /
 *           跨游戏家庭档案同步 / 棋谱保存与复盘 / 中文传统记谱 / 断点续玩
 */
(function () {
  'use strict';

  const {
    EMPTY, RED, BLACK, idx, sideOf, createInitialBoard,
    findKingPos, isInCheck, generateLegalMovesFrom, evaluateGameState, formatChineseMove
  } = window.XiangqiRules;

  const { PUZZLES, PVE_WIN_XP, PUZZLE_FIRST_CLEAR_XP, getRankByXp } = window.XiangqiPuzzles;

  const DIFF_NAMES = { easy: '入门', medium: '进阶', hard: '高手', master: '大师' };
  const PREFS_KEY = 'yayun_xiangqi_prefs_v1';
  const ACTIVE_MATCH_KEY = 'yayun_xiangqi_active_match_v1';
  const LOCAL_FAMILY_KEY = 'yayun_gomoku_family_fallback_v2';
  const CLIENT_TOKEN_KEY = 'yayun_gomoku_client_token_v2';

  class XiangqiApp {
    constructor() {
      this.clientToken = this._initToken();
      this.prefs = {
        mode: 'pve',
        difficulty: 'hard',
        playerSidePref: '1',
        faceToFace: false,
        flipped: false,
        sfxEnabled: true,
        bgmEnabled: false,
        showCoords: true,
        boardTheme: 'kaya_wood',
        pieceTheme: 'ivory_carved',
        blackPieceTheme: 'ivory_carved',
        activeProfileId: 'p_host',
        pvpRedProfileId: 'p_host',
        pvpBlackProfileId: 'p_family',
        currentPuzzleIdx: 0
      };
      this._loadPrefs();

      this.familyData = this._loadLocalFamilyFallback();
      this.board = createInitialBoard();
      this.moves = []; // { fromR, fromC, toR, toC, piece, captured, side, notation, check }
      this.currentTurn = RED;
      this.humanSide = RED;
      this.aiSide = BLACK;
      this.selected = null;
      this.legalMoves = [];
      this.gameOver = false;
      this.winner = EMPTY;
      this.winReason = '';
      this.quietHalfMoves = 0;
      this.aiThinking = false;
      this.hintMove = null;
      this.hintLoading = false;

      this.activePuzzle = null;
      this.puzzlePlayerMoves = 0;

      this.onlineRoom = null;
      this.onlineEventSource = null;

      this.inReplay = false;
      this.replayArchiveMoves = [];
      this.replayBasePieces = null;
      this.replayCursor = 0;

      this.clocks = { [RED]: 0, [BLACK]: 0 };
      this.toastTimer = null;

      this.canvas = document.getElementById('xiangqiCanvas');
      this.renderer = new window.XiangqiBoardRenderer(this.canvas);
      this.sound = new window.XiangqiSoundEngine();
      this.aiClient = new window.XiangqiAIClient();

      this._cacheDom();
      this._applyPrefsToUI();
      this._bindEvents();
      this._observeResize();

      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('../sw.js').catch(() => {});
      }

      this._bootstrap();
      setInterval(() => {
        if (this.gameOver || this.inReplay || this.moves.length === 0) return;
        this.clocks[this.currentTurn]++;
        this._renderClocks();
      }, 1000);
    }

    _initToken() {
      try {
        let tk = localStorage.getItem(CLIENT_TOKEN_KEY);
        if (!tk) {
          tk = 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          localStorage.setItem(CLIENT_TOKEN_KEY, tk);
        }
        return tk;
      } catch (_) {
        return 'tk_' + Math.random().toString(36).slice(2);
      }
    }

    _loadPrefs() {
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.prefs = Object.assign({}, this.prefs, parsed);
          if (!parsed.blackPieceTheme && parsed.pieceTheme) {
            this.prefs.blackPieceTheme = parsed.pieceTheme;
          }
        }
      } catch (_) {}
      this.prefs.boardTheme = window.XiangqiBoardRenderer.resolveBoardTheme(this.prefs.boardTheme);
      this.prefs.pieceTheme = window.XiangqiBoardRenderer.resolvePieceTheme(this.prefs.pieceTheme);
      this.prefs.blackPieceTheme = window.XiangqiBoardRenderer.resolvePieceTheme(this.prefs.blackPieceTheme || this.prefs.pieceTheme);
    }

    _savePrefs() {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch (_) {}
    }

    _loadLocalFamilyFallback() {
      try {
        const raw = localStorage.getItem(LOCAL_FAMILY_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) return parsed;
        }
      } catch (_) {}
      return {
        profiles: [
          { id: 'p_host', name: '雅弈主人', xp: 0, xqPveWins: 0, xqPveLosses: 0, xqPvpWins: 0, xqPvpLosses: 0, xqPuzzlesSolved: [] },
          { id: 'p_family', name: '家人棋友', xp: 0, xqPveWins: 0, xqPveLosses: 0, xqPvpWins: 0, xqPvpLosses: 0, xqPuzzlesSolved: [] }
        ],
        replays: []
      };
    }

    _saveLocalFamilyFallback() {
      try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(this.familyData)); } catch (_) {}
    }

    async _syncFamilyFromServer() {
      if (location.protocol === 'file:') return;
      try {
        const res = await fetch('../api/family', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.profiles) && data.profiles.length > 0) {
            this.familyData = data;
            this._saveLocalFamilyFallback();
            this._ensureProfileIds();
            this._refreshProfileSelectors();
            this._updateHud();
          }
        }
      } catch (_) {}
    }

    _ensureProfileIds() {
      const list = this.familyData.profiles || [];
      if (!list.length) return;
      if (!list.some((p) => p.id === this.prefs.activeProfileId)) this.prefs.activeProfileId = list[0].id;
      if (!list.some((p) => p.id === this.prefs.pvpRedProfileId)) this.prefs.pvpRedProfileId = list[0].id;
      if (!list.some((p) => p.id === this.prefs.pvpBlackProfileId)) this.prefs.pvpBlackProfileId = (list[1] || list[0]).id;
    }

    _getProfile(id) {
      return (this.familyData.profiles || []).find((p) => p.id === id) || (this.familyData.profiles || [])[0];
    }

    async _bootstrap() {
      await this._syncFamilyFromServer();

      const params = new URLSearchParams(location.search);
      const urlRoom = params.get('room');
      const urlReplay = params.get('replay');

      if (urlRoom && /^\d{4}$/.test(urlRoom.trim())) {
        try { history.replaceState(null, '', location.pathname); } catch (_) {}
        await this._joinOnlineRoom(urlRoom.trim());
        return;
      }

      if (urlReplay) {
        try { history.replaceState(null, '', location.pathname); } catch (_) {}
        const rep = (this.familyData.replays || []).find((r) => r.id === urlReplay && r.gameType === 'xiangqi');
        if (rep) {
          this.startNewGame(false);
          this._loadReplay(rep);
          return;
        }
      }

      if (this._tryRestoreMatch()) return;

      if (this.prefs.mode === 'online') this.prefs.mode = 'pve';
      this.startNewGame(false);
    }

    _saveMatchSnapshot() {
      try {
        if (this.gameOver || this.inReplay || this.prefs.mode === 'online' || this.moves.length === 0) {
          localStorage.removeItem(ACTIVE_MATCH_KEY);
          return;
        }
        localStorage.setItem(ACTIVE_MATCH_KEY, JSON.stringify({
          mode: this.prefs.mode,
          difficulty: this.prefs.difficulty,
          humanSide: this.humanSide,
          aiSide: this.aiSide,
          currentTurn: this.currentTurn,
          moves: this.moves,
          clocks: this.clocks,
          puzzleIdx: this.prefs.currentPuzzleIdx,
          puzzlePlayerMoves: this.puzzlePlayerMoves,
          quietHalfMoves: this.quietHalfMoves
        }));
      } catch (_) {}
    }

    _tryRestoreMatch() {
      try {
        const raw = localStorage.getItem(ACTIVE_MATCH_KEY);
        if (!raw) return false;
        const snap = JSON.parse(raw);
        if (!snap || !Array.isArray(snap.moves) || snap.moves.length === 0) return false;

        this.prefs.mode = snap.mode || 'pve';
        this.prefs.difficulty = snap.difficulty || this.prefs.difficulty;
        this.board = createInitialBoard();

        if (this.prefs.mode === 'puzzle') {
          this.prefs.currentPuzzleIdx = Math.max(0, Math.min(PUZZLES.length - 1, Number(snap.puzzleIdx) || 0));
          this.activePuzzle = PUZZLES[this.prefs.currentPuzzleIdx];
          this.board.fill(EMPTY);
          for (const [r, c, p] of this.activePuzzle.pieces) this.board[idx(r, c)] = p;
          this.puzzlePlayerMoves = Number(snap.puzzlePlayerMoves) || 0;
          this.humanSide = RED;
          this.aiSide = BLACK;
        } else {
          this.activePuzzle = null;
          this.humanSide = snap.humanSide || RED;
          this.aiSide = snap.aiSide || (this.prefs.mode === 'pve' ? BLACK : EMPTY);
        }

        this.moves = [];
        for (const m of snap.moves) {
          const piece = this.board[idx(m.fromR, m.fromC)];
          const captured = this.board[idx(m.toR, m.toC)];
          this.board[idx(m.toR, m.toC)] = piece;
          this.board[idx(m.fromR, m.fromC)] = EMPTY;
          this.moves.push(Object.assign({}, m, { piece, captured }));
        }

        this.currentTurn = snap.currentTurn || RED;
        this.clocks = snap.clocks || { [RED]: 0, [BLACK]: 0 };
        this.quietHalfMoves = snap.quietHalfMoves || 0;
        this.gameOver = false;
        this.renderer.setOptions({ flipped: this.prefs.flipped || (this.prefs.mode === 'pve' && this.humanSide === BLACK) });
        this._syncUIControls();
        this._syncRenderer();
        this._renderNotation();
        this._updateHud();
        this.showToast(`已恢复上次棋局（共 ${this.moves.length} 步）`);

        if ((this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') && this.currentTurn === this.aiSide) {
          this._triggerAiMove();
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    _cacheDom() {
      const id = (s) => document.getElementById(s);
      this.dom = {
        appRoot: id('appRoot'),
        boardStage: document.querySelector('.board-stage'),
        modeSummaryText: id('modeSummaryText'),
        toastBanner: id('toastBanner'),
        notationList: id('notationList'),

        btnOpenFamily: id('btnOpenFamily'),
        btnToggleSfx: id('btnToggleSfx'),
        btnToggleBgm: id('btnToggleBgm'),
        btnOpenSettings: id('btnOpenSettings'),

        cardTopPlayer: id('cardTopPlayer'),
        topPieceBadge: id('topPieceBadge'),
        topPlayerName: id('topPlayerName'),
        topScoreBadge: id('topScoreBadge'),
        topStatusText: id('topStatusText'),
        topClock: id('topClock'),
        btnPuzzlePrev: id('btnPuzzlePrev'),
        btnPuzzleNext: id('btnPuzzleNext'),
        btnCopyRoomCode: id('btnCopyRoomCode'),
        btnTopUndo: id('btnTopUndo'),

        cardBottomPlayer: id('cardBottomPlayer'),
        bottomPieceBadge: id('bottomPieceBadge'),
        bottomPlayerName: id('bottomPlayerName'),
        bottomRankBadge: id('bottomRankBadge'),
        bottomScoreBadge: id('bottomScoreBadge'),
        bottomStatusText: id('bottomStatusText'),
        bottomClock: id('bottomClock'),
        moveCountBadge: id('moveCountBadge'),

        liveControls: id('liveControls'),
        btnNewGameModal: id('btnNewGameModal'),
        btnOpenPieces: id('btnOpenPieces'),
        btnQuickRestart: id('btnQuickRestart'),
        quickRestartLabel: id('quickRestartLabel'),
        btnUndo: id('btnUndo'),
        btnHint: id('btnHint'),
        btnFlipBoard: id('btnFlipBoard'),
        btnFaceToFace: id('btnFaceToFace'),

        replayControls: id('replayControls'),
        btnReplayFirst: id('btnReplayFirst'),
        btnReplayPrev: id('btnReplayPrev'),
        replayStepLabel: id('replayStepLabel'),
        btnReplayNext: id('btnReplayNext'),
        btnReplayLast: id('btnReplayLast'),
        btnReplayExit: id('btnReplayExit'),

        modalNewGame: id('modalNewGame'),
        btnCloseNewGame: id('btnCloseNewGame'),
        segMode: id('segMode'),
        segDifficulty: id('segDifficulty'),
        segPlayerSide: id('segPlayerSide'),
        segTabletop: id('segTabletop'),
        pveOptionsWrap: id('pveOptionsWrap'),
        pvpOptionsWrap: id('pvpOptionsWrap'),
        onlineOptionsWrap: id('onlineOptionsWrap'),
        puzzleOptionsWrap: id('puzzleOptionsWrap'),
        newGameFooter: id('newGameFooter'),
        selPveProfile: id('selPveProfile'),
        selPvpRedProfile: id('selPvpRedProfile'),
        selPvpBlackProfile: id('selPvpBlackProfile'),
        selOnlineProfile: id('selOnlineProfile'),
        activeRoomsList: id('activeRoomsList'),
        inpRoomCode: id('inpRoomCode'),
        btnJoinRoomByCode: id('btnJoinRoomByCode'),
        puzzleGridContainer: id('puzzleGridContainer'),
        btnStartConfiguredGame: id('btnStartConfiguredGame'),

        modalFamily: id('modalFamily'),
        btnCloseFamily: id('btnCloseFamily'),
        btnDoneFamily: id('btnDoneFamily'),
        segFamilyTab: id('segFamilyTab'),
        familyRanksPanel: id('familyRanksPanel'),
        familyReplaysPanel: id('familyReplaysPanel'),
        familyLeaderboardList: id('familyLeaderboardList'),
        savedReplaysList: id('savedReplaysList'),

        modalSettings: id('modalSettings'),
        btnCloseSettings: id('btnCloseSettings'),
        btnDoneSettings: id('btnDoneSettings'),
        btnSettingsToPieces: id('btnSettingsToPieces'),
        chkSfx: id('chkSfx'),
        chkBgm: id('chkBgm'),
        chkCoords: id('chkCoords'),

        modalPieces: id('modalPieces'),
        btnClosePieces: id('btnClosePieces'),
        btnDonePieces: id('btnDonePieces'),
        piecePresetsGrid: id('piecePresetsGrid'),
        boardThemeGrid: id('boardThemeGrid'),
        segPieceTarget: id('segPieceTarget'),
        pieceStyleGrid: id('pieceStyleGrid'),

        modalResult: id('modalResult'),
        resultSealStamp: id('resultSealStamp'),
        resultTitle: id('resultTitle'),
        resultSubtitle: id('resultSubtitle'),
        resultXpReward: id('resultXpReward'),
        btnResultRematch: id('btnResultRematch'),
        btnResultNextPuzzle: id('btnResultNextPuzzle'),
        btnResultReplay: id('btnResultReplay'),
        btnResultChangeMode: id('btnResultChangeMode')
      };
    }

    _applyPrefsToUI() {
      this.piecePickerTarget = 'both';
      this.sound.setSfxEnabled(this.prefs.sfxEnabled);
      this.sound.setBgmEnabled(this.prefs.bgmEnabled);
      this.renderer.setTheme(this.prefs.boardTheme, this.prefs.pieceTheme, this.prefs.blackPieceTheme);
      this.renderer.setOptions({ showCoords: this.prefs.showCoords, flipped: this.prefs.flipped });
      this._ensureProfileIds();
      this._refreshProfileSelectors();
      this._syncUIControls();
    }

    _refreshProfileSelectors() {
      const profiles = this.familyData.profiles || [];
      [
        [this.dom.selPveProfile, this.prefs.activeProfileId],
        [this.dom.selPvpRedProfile, this.prefs.pvpRedProfileId],
        [this.dom.selPvpBlackProfile, this.prefs.pvpBlackProfileId],
        [this.dom.selOnlineProfile, this.prefs.activeProfileId]
      ].forEach(([sel, val]) => {
        if (!sel) return;
        sel.innerHTML = '';
        profiles.forEach((p) => {
          const rk = getRankByXp(p.xp || 0).current;
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = `${p.name}（${rk.title} · ${p.xp || 0}分）`;
          if (p.id === val) opt.selected = true;
          sel.appendChild(opt);
        });
      });
    }

    _syncUIControls() {
      const p = this.prefs;
      this.dom.btnToggleSfx.classList.toggle('active', p.sfxEnabled);
      this.dom.btnToggleBgm.classList.toggle('active', p.bgmEnabled);
      this.dom.btnFaceToFace.classList.toggle('active', p.faceToFace);
      this.dom.chkSfx.checked = p.sfxEnabled;
      this.dom.chkBgm.checked = p.bgmEnabled;
      this.dom.chkCoords.checked = p.showCoords;

      const isPvp = p.mode === 'pvp';
      const isPuzzle = p.mode === 'puzzle';
      const isOnline = p.mode === 'online';
      this.dom.appRoot.classList.toggle('face-to-face', isPvp && p.faceToFace);
      this.dom.btnFaceToFace.classList.toggle('hidden', !isPvp);
      this.dom.btnTopUndo.classList.toggle('hidden', !(isPvp && p.faceToFace));
      this.dom.btnPuzzlePrev.classList.toggle('hidden', !isPuzzle);
      this.dom.btnPuzzleNext.classList.toggle('hidden', !isPuzzle);
      this.dom.btnCopyRoomCode.classList.toggle('hidden', !isOnline);
      this.dom.quickRestartLabel.textContent = isPuzzle ? '重试' : '重开';
    }

    _observeResize() {
      const update = () => {
        const rect = this.dom.boardStage.getBoundingClientRect();
        if (rect.width > 120 && rect.height > 120) {
          this.renderer.resize(rect.width - 8, rect.height - 8);
        }
      };
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(update).observe(this.dom.boardStage);
      }
      window.addEventListener('resize', update);
      window.addEventListener('orientationchange', () => setTimeout(update, 120));
      update();
    }

    _bindEvents() {
      this.canvas.addEventListener('pointerdown', (e) => this._onCanvasTap(e));
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      this.dom.btnOpenFamily.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openFamilyModal('ranks');
      });
      this.dom.btnToggleSfx.addEventListener('click', () => {
        this.prefs.sfxEnabled = !this.prefs.sfxEnabled;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        this._syncUIControls();
        this._savePrefs();
        this.showToast(this.prefs.sfxEnabled ? '已开启音效' : '已静音音效');
      });
      this.dom.btnToggleBgm.addEventListener('click', () => {
        this.prefs.bgmEnabled = !this.prefs.bgmEnabled;
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this._syncUIControls();
        this._savePrefs();
        this.showToast(this.prefs.bgmEnabled ? '已开启古风雅乐' : '已关闭雅乐');
      });
      this.dom.btnOpenSettings.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalSettings.classList.remove('hidden');
      });

      this.dom.btnNewGameModal.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openNewGameModal();
      });
      this.dom.btnOpenPieces.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openPiecesModal('both');
      });
      this.dom.topPieceBadge.addEventListener('click', () => {
        this.sound.playUiTap();
        const topIsRed = this.prefs.mode === 'pve' && this.aiSide === RED;
        this._openPiecesModal(topIsRed ? 'red' : 'black');
      });
      this.dom.bottomPieceBadge.addEventListener('click', () => {
        this.sound.playUiTap();
        const topIsRed = this.prefs.mode === 'pve' && this.aiSide === RED;
        this._openPiecesModal(topIsRed ? 'black' : 'red');
      });
      this.dom.btnQuickRestart.addEventListener('click', () => {
        this.sound.playUiTap();
        if (this.prefs.mode === 'online') this._sendOnlineAction('rematch');
        else this.startNewGame(true);
      });
      this.dom.btnUndo.addEventListener('click', () => this.undoMove());
      this.dom.btnTopUndo.addEventListener('click', () => this.undoMove());
      this.dom.btnHint.addEventListener('click', () => this.requestHint());
      this.dom.btnFlipBoard.addEventListener('click', () => {
        this.sound.playUiTap();
        this.prefs.flipped = !this.prefs.flipped;
        this.renderer.setOptions({ flipped: this.prefs.flipped });
        this._savePrefs();
        this.showToast(this.prefs.flipped ? '棋盘已翻转（黑方在下）' : '棋盘已复位（红方在下）');
      });
      this.dom.btnFaceToFace.addEventListener('click', () => {
        this.prefs.faceToFace = !this.prefs.faceToFace;
        this._syncUIControls();
        this._savePrefs();
      });

      this.dom.btnPuzzlePrev.addEventListener('click', () => {
        if (this.prefs.currentPuzzleIdx > 0) {
          this.prefs.currentPuzzleIdx--;
          this._savePrefs();
          this.startNewGame(true);
        }
      });
      this.dom.btnPuzzleNext.addEventListener('click', () => {
        if (this.prefs.currentPuzzleIdx < PUZZLES.length - 1) {
          this.prefs.currentPuzzleIdx++;
          this._savePrefs();
          this.startNewGame(true);
        }
      });
      this.dom.btnCopyRoomCode.addEventListener('click', () => {
        if (!this.onlineRoom) return;
        const url = `${location.origin}${location.pathname}?room=${this.onlineRoom.code}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(() => this.showToast(`房间 #${this.onlineRoom.code} 链接已复制`));
        } else {
          this.showToast(`局域网房间号：${this.onlineRoom.code}`);
        }
      });

      this._bindSeg(this.dom.segMode, (v) => this._switchModePanel(v));
      this._bindSeg(this.dom.segDifficulty);
      this._bindSeg(this.dom.segPlayerSide);
      this._bindSeg(this.dom.segTabletop);

      this.dom.btnCloseNewGame.addEventListener('click', () => this.dom.modalNewGame.classList.add('hidden'));
      this.dom.btnJoinRoomByCode.addEventListener('click', () => {
        const code = this.dom.inpRoomCode.value.trim();
        if (!/^\d{4}$/.test(code)) return this.showToast('请输入 4 位数字房间号');
        this.prefs.activeProfileId = this.dom.selOnlineProfile.value || this.prefs.activeProfileId;
        this._savePrefs();
        this.dom.modalNewGame.classList.add('hidden');
        this._joinOnlineRoom(code);
      });

      this.dom.btnStartConfiguredGame.addEventListener('click', () => {
        const mode = this._getSeg(this.dom.segMode);
        this.prefs.difficulty = this._getSeg(this.dom.segDifficulty);
        this.prefs.playerSidePref = this._getSeg(this.dom.segPlayerSide);
        this.prefs.faceToFace = this._getSeg(this.dom.segTabletop) === 'face';
        if (mode === 'pve') this.prefs.activeProfileId = this.dom.selPveProfile.value || this.prefs.activeProfileId;
        else if (mode === 'pvp') {
          this.prefs.pvpRedProfileId = this.dom.selPvpRedProfile.value || this.prefs.pvpRedProfileId;
          this.prefs.pvpBlackProfileId = this.dom.selPvpBlackProfile.value || this.prefs.pvpBlackProfileId;
        } else if (mode === 'online') {
          this.prefs.activeProfileId = this.dom.selOnlineProfile.value || this.prefs.activeProfileId;
          this._savePrefs();
          this.dom.modalNewGame.classList.add('hidden');
          this._createOnlineRoom();
          return;
        }
        this._leaveOnline();
        this.prefs.mode = mode;
        this._savePrefs();
        this.dom.modalNewGame.classList.add('hidden');
        this.startNewGame(true);
      });

      this._bindSeg(this.dom.segFamilyTab, (tab) => {
        this.dom.familyRanksPanel.classList.toggle('hidden', tab !== 'ranks');
        this.dom.familyReplaysPanel.classList.toggle('hidden', tab !== 'replays');
      });
      const closeFamily = () => this.dom.modalFamily.classList.add('hidden');
      this.dom.btnCloseFamily.addEventListener('click', closeFamily);
      this.dom.btnDoneFamily.addEventListener('click', closeFamily);

      this.dom.btnSettingsToPieces.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalSettings.classList.add('hidden');
        this._openPiecesModal('both');
      });
      this._bindSeg(this.dom.segPieceTarget, (v) => {
        this.piecePickerTarget = v;
        this._renderPiecesModal();
      });
      const closePieces = () => this.dom.modalPieces.classList.add('hidden');
      this.dom.btnClosePieces.addEventListener('click', closePieces);
      this.dom.btnDonePieces.addEventListener('click', closePieces);
      this.dom.chkSfx.addEventListener('change', (e) => {
        this.prefs.sfxEnabled = e.target.checked;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        this._syncUIControls();
        this._savePrefs();
      });
      this.dom.chkBgm.addEventListener('change', (e) => {
        this.prefs.bgmEnabled = e.target.checked;
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this._syncUIControls();
        this._savePrefs();
      });
      this.dom.chkCoords.addEventListener('change', (e) => {
        this.prefs.showCoords = e.target.checked;
        this.renderer.setOptions({ showCoords: this.prefs.showCoords });
        this.renderer.setTheme(this.prefs.boardTheme, this.prefs.pieceTheme, this.prefs.blackPieceTheme);
        this._savePrefs();
      });
      const closeSettings = () => this.dom.modalSettings.classList.add('hidden');
      this.dom.btnCloseSettings.addEventListener('click', closeSettings);
      this.dom.btnDoneSettings.addEventListener('click', closeSettings);

      this.dom.btnResultRematch.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.prefs.mode === 'online') this._sendOnlineAction('rematch');
        else this.startNewGame(true);
      });
      this.dom.btnResultNextPuzzle.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.prefs.currentPuzzleIdx < PUZZLES.length - 1) {
          this.prefs.currentPuzzleIdx++;
          this._savePrefs();
        }
        this.startNewGame(true);
      });
      this.dom.btnResultReplay.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        this._enterReplay(this.moves, this.prefs.mode === 'puzzle' && this.activePuzzle ? this.activePuzzle.pieces : null);
      });
      this.dom.btnResultChangeMode.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        this._openNewGameModal();
      });

      this.dom.btnReplayFirst.addEventListener('click', () => this._stepReplay(0));
      this.dom.btnReplayPrev.addEventListener('click', () => this._stepReplay(this.replayCursor - 1));
      this.dom.btnReplayNext.addEventListener('click', () => this._stepReplay(this.replayCursor + 1, true));
      this.dom.btnReplayLast.addEventListener('click', () => this._stepReplay(this.replayArchiveMoves.length));
      this.dom.btnReplayExit.addEventListener('click', () => {
        this._exitReplay();
        if (this.prefs.mode !== 'online') this.startNewGame(true);
      });

      [this.dom.modalNewGame, this.dom.modalFamily, this.dom.modalSettings, this.dom.modalPieces, this.dom.modalResult].forEach((m) => {
        m.addEventListener('click', (e) => {
          if (e.target === m) m.classList.add('hidden');
        });
      });
    }

    _bindSeg(el, cb) {
      if (!el) return;
      el.querySelectorAll('.seg-option').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          el.querySelectorAll('.seg-option').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          if (cb) cb(btn.dataset.value);
        });
      });
    }

    _setSeg(el, val) {
      if (!el) return;
      el.querySelectorAll('.seg-option').forEach((b) => b.classList.toggle('active', b.dataset.value === String(val)));
    }

    _getSeg(el) {
      const a = el ? el.querySelector('.seg-option.active') : null;
      return a ? a.dataset.value : '';
    }

    _switchModePanel(mode) {
      this.dom.pveOptionsWrap.classList.toggle('hidden', mode !== 'pve');
      this.dom.pvpOptionsWrap.classList.toggle('hidden', mode !== 'pvp');
      this.dom.onlineOptionsWrap.classList.toggle('hidden', mode !== 'online');
      this.dom.puzzleOptionsWrap.classList.toggle('hidden', mode !== 'puzzle');
      this.dom.newGameFooter.classList.toggle('hidden', mode === 'puzzle');
      this.dom.btnStartConfiguredGame.textContent = mode === 'online' ? '创建象棋联机房' : '开局对弈';
      if (mode === 'online') this._refreshRooms();
      if (mode === 'puzzle') this._renderPuzzleGrid();
    }

    _openPiecesModal(target) {
      this.piecePickerTarget = target || 'both';
      this._setSeg(this.dom.segPieceTarget, this.piecePickerTarget);
      this._renderPiecesModal();
      this.dom.modalPieces.classList.remove('hidden');
    }

    _renderPiecesModal() {
      const R = window.XiangqiBoardRenderer;
      const target = this.piecePickerTarget || 'both';

      this.dom.piecePresetsGrid.innerHTML = '';
      R.STYLE_PRESETS.forEach((ps) => {
        const active = this.prefs.boardTheme === ps.board && this.prefs.pieceTheme === ps.red && this.prefs.blackPieceTheme === ps.black;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `preset-chip-btn${active ? ' active' : ''}`;
        btn.textContent = ps.name;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          this.prefs.boardTheme = ps.board;
          this.prefs.pieceTheme = ps.red;
          this.prefs.blackPieceTheme = ps.black;
          this.renderer.setTheme(ps.board, ps.red, ps.black);
          this._savePrefs();
          this._renderPiecesModal();
          this._updateHud();
          this.showToast(`已切换「${ps.name}」套装`);
        });
        this.dom.piecePresetsGrid.appendChild(btn);
      });

      this.dom.boardThemeGrid.innerHTML = '';
      R.BOARD_THEME_ORDER.forEach((id) => {
        const bt = R.BOARD_THEMES[id];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `board-swatch-btn${this.prefs.boardTheme === id ? ' active' : ''}`;
        btn.innerHTML = `<span class="board-swatch-chip" style="background:${bt.swatch};"></span><span>${bt.name}</span>`;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          this.prefs.boardTheme = id;
          this.renderer.setTheme(id, this.prefs.pieceTheme, this.prefs.blackPieceTheme);
          this._savePrefs();
          this._renderPiecesModal();
        });
        this.dom.boardThemeGrid.appendChild(btn);
      });

      const isRedPreview = target !== 'black';
      const curSelected = target === 'black' ? this.prefs.blackPieceTheme : this.prefs.pieceTheme;
      this.dom.pieceStyleGrid.innerHTML = '';
      R.PIECE_THEME_ORDER.forEach((id) => {
        const pt = R.PIECE_THEMES[id];
        const isActive = target === 'both'
          ? (this.prefs.pieceTheme === id && this.prefs.blackPieceTheme === id)
          : (curSelected === id);
        const imgUrl = R.getPiecePreviewDataURL(id, isRedPreview, 44);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `piece-style-btn${isActive ? ' active' : ''}`;
        btn.innerHTML = `${pt.hasStarDust ? '<span class="piece-style-tag">星尘</span>' : ''}<img src="${imgUrl}" alt="${pt.name}" /><span>${pt.name}</span>`;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          if (target === 'both') {
            this.prefs.pieceTheme = id;
            this.prefs.blackPieceTheme = id;
          } else if (target === 'red') {
            this.prefs.pieceTheme = id;
          } else {
            this.prefs.blackPieceTheme = id;
          }
          this.renderer.setTheme(this.prefs.boardTheme, this.prefs.pieceTheme, this.prefs.blackPieceTheme);
          this._savePrefs();
          this._renderPiecesModal();
          this._updateHud();
        });
        this.dom.pieceStyleGrid.appendChild(btn);
      });
    }

    _openNewGameModal() {
      this._refreshProfileSelectors();
      this._setSeg(this.dom.segMode, this.prefs.mode);
      this._setSeg(this.dom.segDifficulty, this.prefs.difficulty);
      this._setSeg(this.dom.segPlayerSide, this.prefs.playerSidePref);
      this._setSeg(this.dom.segTabletop, this.prefs.faceToFace ? 'face' : 'normal');
      this._switchModePanel(this.prefs.mode);
      this.dom.modalNewGame.classList.remove('hidden');
    }

    _renderPuzzleGrid() {
      const prof = this._getProfile(this.prefs.activeProfileId);
      const solved = new Set((prof && prof.xqPuzzlesSolved) || []);
      this.dom.puzzleGridContainer.innerHTML = '';
      PUZZLES.forEach((pz, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `puzzle-card-btn${solved.has(pz.id) ? ' solved' : ''}`;
        btn.innerHTML = `
          <div class="puzzle-card-top">
            <span>第${pz.index}关 · ${pz.tier}</span>
            <span class="puzzle-solved-mark">${solved.has(pz.id) ? '✓ 已破' : ''}</span>
          </div>
          <div class="puzzle-card-title">${pz.title}</div>
        `;
        btn.addEventListener('click', () => {
          this._leaveOnline();
          this.prefs.mode = 'puzzle';
          this.prefs.currentPuzzleIdx = i;
          this._savePrefs();
          this.dom.modalNewGame.classList.add('hidden');
          this.startNewGame(true);
        });
        this.dom.puzzleGridContainer.appendChild(btn);
      });
    }

    async _openFamilyModal(tab) {
      await this._syncFamilyFromServer();
      this._setSeg(this.dom.segFamilyTab, tab || 'ranks');
      this.dom.familyRanksPanel.classList.toggle('hidden', tab !== 'ranks');
      this.dom.familyReplaysPanel.classList.toggle('hidden', tab !== 'replays');
      this._renderFamilyList();
      this._renderReplayList();
      this.dom.modalFamily.classList.remove('hidden');
    }

    _renderFamilyList() {
      const sorted = (this.familyData.profiles || []).slice().sort((a, b) => (b.xp || 0) - (a.xp || 0));
      this.dom.familyLeaderboardList.innerHTML = '';
      sorted.forEach((p, i) => {
        const rk = getRankByXp(p.xp || 0);
        const pz = Array.isArray(p.xqPuzzlesSolved) ? p.xqPuzzlesSolved.length : 0;
        const row = document.createElement('div');
        row.className = 'leader-row';
        row.innerHTML = `
          <div>
            <div style="font-family:var(--font-serif);font-weight:700;">#${i + 1} ${this._esc(p.name)} <span class="rank-seal-tag">${rk.current.title}</span></div>
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">积分 ${rk.xp} · 象棋人机 ${p.xqPveWins || 0}胜 · 对战 ${p.xqPvpWins || 0}胜 · 杀法 ${pz}/12</div>
          </div>
          <button type="button" class="mini-seat-btn">${p.id === this.prefs.activeProfileId ? '当前' : '切换'}</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          this.prefs.activeProfileId = p.id;
          this._savePrefs();
          this._renderFamilyList();
          this._updateHud();
        });
        this.dom.familyLeaderboardList.appendChild(row);
      });
    }

    _renderReplayList() {
      const list = (this.familyData.replays || []).filter((r) => r.gameType === 'xiangqi');
      this.dom.savedReplaysList.innerHTML = '';
      if (!list.length) {
        this.dom.savedReplaysList.innerHTML = '<div class="empty-hint">暂无象棋棋谱，完成对局后将自动保存。</div>';
        return;
      }
      list.forEach((rep) => {
        const row = document.createElement('div');
        row.className = 'replay-row';
        row.innerHTML = `
          <div>
            <div style="font-size:13.5px;font-weight:600;">${this._esc(rep.blackName)} vs ${this._esc(rep.whiteName)}</div>
            <div style="font-size:11.5px;color:var(--text-muted);">${this._esc(rep.modeLabel || '')} · ${this._esc(rep.winText || '')} · ${rep.moves.length} 步</div>
          </div>
          <button type="button" class="mini-seat-btn">复盘</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          this.dom.modalFamily.classList.add('hidden');
          this._loadReplay(rep);
        });
        this.dom.savedReplaysList.appendChild(row);
      });
    }

    _loadReplay(rep) {
      this._leaveOnline();
      const reconstructed = [];
      const b = createInitialBoard();
      for (const m of rep.moves || []) {
        const piece = b[idx(m.fromR, m.fromC)];
        const captured = b[idx(m.toR, m.toC)];
        const notation = formatChineseMove({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC, piece });
        b[idx(m.toR, m.toC)] = piece;
        b[idx(m.fromR, m.fromC)] = EMPTY;
        reconstructed.push({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC, piece, captured, side: sideOf(piece), notation });
      }
      this.gameOver = true;
      this._enterReplay(reconstructed, null);
      this.showToast(`回放棋谱：${rep.blackName} vs ${rep.whiteName}`);
    }

    // ===================== 局域网 SSE 联机 =====================
    async _refreshRooms() {
      if (location.protocol === 'file:') {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">请通过 NAS 地址访问以使用联机功能</div>';
        return;
      }
      try {
        const res = await fetch('../api/rooms?game=xiangqi', { cache: 'no-store' });
        const data = await res.json();
        const list = (data && data.rooms) || [];
        if (!list.length) {
          this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">暂无活跃房间，点击下方创建房间吧！</div>';
          return;
        }
        this.dom.activeRoomsList.innerHTML = '';
        list.forEach((rm) => {
          const row = document.createElement('div');
          row.className = 'room-item-row';
          row.innerHTML = `
            <div>
              <div style="font-size:13.5px;font-weight:600;">房间 #${this._esc(rm.code)} · ${this._esc(rm.hostName)}</div>
              <div style="font-size:11.5px;color:var(--gold-soft);">${rm.status === 'waiting' ? '等待入席' : `对弈中 (${rm.moveCount}步)`}</div>
            </div>
            <button type="button" class="mini-seat-btn">${rm.status === 'waiting' ? '入席' : '观战'}</button>
          `;
          row.querySelector('button').addEventListener('click', () => {
            this.dom.modalNewGame.classList.add('hidden');
            this._joinOnlineRoom(rm.code);
          });
          this.dom.activeRoomsList.appendChild(row);
        });
      } catch (_) {
        this.dom.activeRoomsList.innerHTML = '<div class="empty-hint">无法连接联机服务</div>';
      }
    }

    async _createOnlineRoom() {
      const prof = this._getProfile(this.prefs.activeProfileId);
      try {
        const res = await fetch('../api/rooms/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'xiangqi',
            token: this.clientToken,
            name: prof ? prof.name : '房主',
            profileId: prof ? prof.id : null,
            boardTheme: this.prefs.boardTheme,
            pieceTheme: this.prefs.pieceTheme
          })
        });
        const data = await res.json();
        if (res.ok && data.room) {
          this._enterOnline(data.room);
          this.showToast(`已创建象棋房间 #${data.room.code}`);
        } else {
          this.showToast(data.error || '创建失败');
        }
      } catch (_) {
        this.showToast('创建房间失败');
      }
    }

    async _joinOnlineRoom(code) {
      const prof = this._getProfile(this.prefs.activeProfileId);
      try {
        const res = await fetch('../api/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'xiangqi',
            code,
            token: this.clientToken,
            name: prof ? prof.name : '棋友',
            profileId: prof ? prof.id : null
          })
        });
        const data = await res.json();
        if (res.ok && data.room) {
          this._enterOnline(data.room);
        } else {
          this.showToast(data.error || '房间不存在');
          this.prefs.mode = 'pve';
          this.startNewGame(false);
        }
      } catch (_) {
        this.showToast('加入房间失败');
      }
    }

    _enterOnline(rm) {
      this._leaveOnline();
      this.aiClient.cancelAll();
      if (this.inReplay) this._exitReplay();
      this.prefs.mode = 'online';
      this.dom.modalResult.classList.add('hidden');
      this._applyOnlineRoom(rm, true);
      this._syncUIControls();

      const es = new EventSource(`../api/rooms/stream?code=${encodeURIComponent(rm.code)}&token=${encodeURIComponent(this.clientToken)}`);
      es.onmessage = (e) => {
        try { this._applyOnlineRoom(JSON.parse(e.data), false); } catch (_) {}
      };
      this.onlineEventSource = es;
    }

    _leaveOnline() {
      if (this.onlineEventSource) {
        this.onlineEventSource.close();
        this.onlineEventSource = null;
      }
      this.onlineRoom = null;
    }

    _applyOnlineRoom(rm, isInit) {
      const prevLen = this.onlineRoom ? this.onlineRoom.moves.length : 0;
      const wasOver = this.onlineRoom ? this.onlineRoom.gameOver : false;
      this.onlineRoom = rm;

      this.board = createInitialBoard();
      this.moves = [];
      for (const m of rm.moves || []) {
        const piece = this.board[idx(m.fromR, m.fromC)];
        const captured = this.board[idx(m.toR, m.toC)];
        const notation = formatChineseMove({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC, piece });
        this.board[idx(m.toR, m.toC)] = piece;
        this.board[idx(m.fromR, m.fromC)] = EMPTY;
        this.moves.push({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC, piece, captured, side: sideOf(piece), notation, check: m.check });
      }
      this.currentTurn = rm.currentTurn;
      this.selected = null;
      this.legalMoves = [];
      this.hintMove = null;
      this.renderer.setOptions({ flipped: rm.yourRole === 'white' });

      if (!isInit && this.moves.length === prevLen + 1) {
        const last = this.moves[this.moves.length - 1];
        this.renderer.triggerMoveAnim(last.fromR, last.fromC, last.toR, last.toC, last.piece);
        this.sound.playMove(last.captured !== EMPTY);
        if (last.check) this.sound.playCheck();
      } else if (!isInit && this.moves.length === 0 && wasOver) {
        this.dom.modalResult.classList.add('hidden');
        this.sound.playGameStart();
      }

      if (rm.gameOver) {
        this.gameOver = true;
        this.winner = rm.winner;
        this.winReason = rm.winReason || '';
        if (!wasOver) this._showResult(rm.winner === 0, rm.winReason, null);
      } else {
        this.gameOver = false;
        this.winner = EMPTY;
      }

      this.dom.btnCopyRoomCode.textContent = `房号 #${rm.code}`;
      this._syncRenderer();
      this._renderNotation();
      this._updateHud();
    }

    async _sendOnlineAction(action, extra) {
      if (!this.onlineRoom) return;
      try {
        const res = await fetch('../api/rooms/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            code: this.onlineRoom.code,
            token: this.clientToken,
            action
          }, extra || {}))
        });
        const data = await res.json();
        if (!res.ok) this.showToast(data.error || '操作未生效');
      } catch (_) {
        this.showToast('网络请求失败');
      }
    }

    // ===================== 本地对局 =====================
    startNewGame(playAudio = true) {
      this.aiClient.cancelAll();
      if (this.inReplay) this._exitReplay();
      if (this.prefs.mode !== 'online') this._leaveOnline();

      this.board = createInitialBoard();
      this.moves = [];
      this.currentTurn = RED;
      this.selected = null;
      this.legalMoves = [];
      this.gameOver = false;
      this.winner = EMPTY;
      this.winReason = '';
      this.quietHalfMoves = 0;
      this.aiThinking = false;
      this.hintMove = null;
      this.clocks = { [RED]: 0, [BLACK]: 0 };
      this.puzzlePlayerMoves = 0;

      if (this.prefs.mode === 'puzzle') {
        const pIdx = Math.max(0, Math.min(PUZZLES.length - 1, Number(this.prefs.currentPuzzleIdx) || 0));
        this.prefs.currentPuzzleIdx = pIdx;
        this.activePuzzle = PUZZLES[pIdx];
        this.board.fill(EMPTY);
        for (const [r, c, p] of this.activePuzzle.pieces) this.board[idx(r, c)] = p;
        this.humanSide = RED;
        this.aiSide = BLACK;
        this.renderer.setOptions({ flipped: false });
      } else if (this.prefs.mode === 'pve') {
        this.activePuzzle = null;
        this.humanSide = this.prefs.playerSidePref === 'random'
          ? (Math.random() < 0.5 ? RED : BLACK)
          : (Number(this.prefs.playerSidePref) === BLACK ? BLACK : RED);
        this.aiSide = this.humanSide === RED ? BLACK : RED;
        this.renderer.setOptions({ flipped: this.humanSide === BLACK });
      } else {
        this.activePuzzle = null;
        this.humanSide = RED;
        this.aiSide = EMPTY;
        this.renderer.setOptions({ flipped: this.prefs.flipped });
      }

      localStorage.removeItem(ACTIVE_MATCH_KEY);
      this.dom.modalResult.classList.add('hidden');
      this._syncUIControls();
      this._syncRenderer();
      this._renderNotation();
      this._updateHud();

      if (playAudio) this.sound.playGameStart();
      if (this.prefs.mode === 'puzzle' && this.activePuzzle) {
        this.showToast(`第${this.activePuzzle.index}关「${this.activePuzzle.title}」：${this.activePuzzle.goal}`);
      }
      if (this.prefs.mode === 'pve' && this.aiSide === RED) {
        this._triggerAiMove();
      }
    }

    _canInteract() {
      if (this.gameOver || this.inReplay || this.aiThinking) return false;
      if (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') return this.currentTurn === this.humanSide;
      if (this.prefs.mode === 'online') {
        if (!this.onlineRoom || !this.onlineRoom.seats.black || !this.onlineRoom.seats.white) return false;
        const mySide = this.onlineRoom.yourRole === 'black' ? RED : (this.onlineRoom.yourRole === 'white' ? BLACK : EMPTY);
        return mySide !== EMPTY && this.currentTurn === mySide;
      }
      return true;
    }

    _onCanvasTap(e) {
      if (!this._canInteract()) return;
      const rect = this.canvas.getBoundingClientRect();
      const cell = this.renderer.pointToCell(e.clientX - rect.left, e.clientY - rect.top);
      if (!cell) return;

      const clickedPiece = this.board[idx(cell.r, cell.c)];
      const clickedSide = sideOf(clickedPiece);

      if (this.selected) {
        const mv = this.legalMoves.find((m) => m.toR === cell.r && m.toC === cell.c);
        if (mv) {
          this._attemptMove(mv);
          return;
        }
      }

      if (clickedSide === this.currentTurn) {
        this.selected = cell;
        this.legalMoves = generateLegalMovesFrom(this.board, cell.r, cell.c);
        this.hintMove = null;
        this.sound.playSelect();
      } else {
        this.selected = null;
        this.legalMoves = [];
      }
      this._syncRenderer();
    }

    _attemptMove(mv) {
      if (this.prefs.mode === 'online' && this.onlineRoom) {
        const temp = new Int8Array(this.board);
        temp[idx(mv.toR, mv.toC)] = temp[idx(mv.fromR, mv.fromC)];
        temp[idx(mv.fromR, mv.fromC)] = EMPTY;
        const nextSide = this.currentTurn === RED ? BLACK : RED;
        const st = evaluateGameState(temp, nextSide, this.quietHalfMoves + (mv.captured ? 0 : 1));
        this._sendOnlineAction('move', {
          move: {
            fromR: mv.fromR,
            fromC: mv.fromC,
            toR: mv.toR,
            toC: mv.toC,
            captured: mv.captured || 0,
            check: st.inCheck
          },
          winner: st.winner || 0,
          isDraw: st.isDraw,
          winReason: st.reason || ''
        });
        return;
      }

      if (this.prefs.mode === 'puzzle') this.puzzlePlayerMoves++;
      this._commitMove(mv);

      if (!this.gameOver && this.prefs.mode === 'puzzle' && this.activePuzzle && this.puzzlePlayerMoves >= this.activePuzzle.maxMoves) {
        this.gameOver = true;
        this.winner = BLACK;
        localStorage.removeItem(ACTIVE_MATCH_KEY);
        this._updateHud();
        this._showResult(false, '步数已尽，请重推杀招', null);
        return;
      }

      if (!this.gameOver && (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') && this.currentTurn === this.aiSide) {
        this._triggerAiMove();
      }
    }

    _commitMove(mv) {
      const piece = this.board[idx(mv.fromR, mv.fromC)];
      const captured = this.board[idx(mv.toR, mv.toC)];
      const side = sideOf(piece);
      const notation = formatChineseMove({ fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC, piece });

      this.board[idx(mv.toR, mv.toC)] = piece;
      this.board[idx(mv.fromR, mv.fromC)] = EMPTY;
      this.quietHalfMoves = captured !== EMPTY ? 0 : (this.quietHalfMoves + 1);

      const nextSide = side === RED ? BLACK : RED;
      const st = evaluateGameState(this.board, nextSide, this.quietHalfMoves);

      this.moves.push({ fromR: mv.fromR, fromC: mv.fromC, toR: mv.toR, toC: mv.toC, piece, captured, side, notation, check: st.inCheck });
      this.selected = null;
      this.legalMoves = [];
      this.hintMove = null;

      this.renderer.triggerMoveAnim(mv.fromR, mv.fromC, mv.toR, mv.toC, piece);
      this.sound.playMove(captured !== EMPTY);
      if (st.inCheck && !st.gameOver) {
        this.sound.playCheck();
        this.showToast('将军！');
      }

      if (st.gameOver) {
        this.gameOver = true;
        this.winner = st.winner;
        this.winReason = st.reason;
        localStorage.removeItem(ACTIVE_MATCH_KEY);
        const xpInfo = this._recordMatch(st);
        this._syncRenderer();
        this._renderNotation();
        this._updateHud();
        this._showResult(st.isDraw, st.reason, xpInfo);
        return;
      }

      this.currentTurn = nextSide;
      this._syncRenderer();
      this._renderNotation();
      this._updateHud();
      this._saveMatchSnapshot();
    }

    async _triggerAiMove() {
      if (this.gameOver) return;
      this.aiThinking = true;
      this._updateHud();
      const t0 = performance.now();
      const diff = this.prefs.mode === 'puzzle' ? 'master' : this.prefs.difficulty;
      const res = await this.aiClient.requestMove({
        board: new Int8Array(this.board),
        side: this.aiSide,
        difficulty: diff,
        moveCount: this.moves.length,
        forHint: false
      });

      if (!res || !this.aiThinking || this.gameOver) return;
      const wait = Math.max(0, 320 - (performance.now() - t0));
      setTimeout(() => {
        if (!this.aiThinking || this.gameOver) return;
        this.aiThinking = false;
        this._commitMove(res);
      }, wait);
    }

    undoMove() {
      if (this.inReplay || this.gameOver || this.moves.length === 0) return;
      if (this.prefs.mode === 'online') return this._sendOnlineAction('undo');

      const popOne = () => {
        const last = this.moves.pop();
        if (!last) return;
        this.board[idx(last.fromR, last.fromC)] = last.piece;
        this.board[idx(last.toR, last.toC)] = last.captured;
        this.currentTurn = last.side;
      };

      if (this.prefs.mode === 'pve' || this.prefs.mode === 'puzzle') {
        if (this.aiThinking) {
          this.aiClient.cancelAll();
          this.aiThinking = false;
          popOne();
          if (this.prefs.mode === 'puzzle' && this.puzzlePlayerMoves > 0) this.puzzlePlayerMoves--;
        } else {
          if (this.moves.length < 2) return;
          popOne();
          popOne();
          if (this.prefs.mode === 'puzzle' && this.puzzlePlayerMoves > 0) this.puzzlePlayerMoves--;
        }
      } else {
        popOne();
      }

      this.selected = null;
      this.legalMoves = [];
      this.hintMove = null;
      this.sound.playUndo();
      this._syncRenderer();
      this._renderNotation();
      this._updateHud();
      this._saveMatchSnapshot();
      this.showToast('已悔棋');
    }

    async requestHint() {
      if (!this._canInteract() || this.hintLoading) return;
      if (this.prefs.mode === 'puzzle' && this.activePuzzle && this.moves.length === 0 && this.activePuzzle.hintMove) {
        this.hintMove = this.activePuzzle.hintMove;
        this.sound.playHint();
        this._syncRenderer();
        this.showToast('破阵点拨：按虚线指引落子');
        return;
      }

      this.hintLoading = true;
      this.dom.btnHint.disabled = true;
      const res = await this.aiClient.requestMove({
        board: new Int8Array(this.board),
        side: this.currentTurn,
        difficulty: 'master',
        moveCount: this.moves.length,
        forHint: true
      });
      this.hintLoading = false;
      this._updateHud();

      if (!res || this.gameOver) return;
      this.hintMove = res;
      this.sound.playHint();
      this._syncRenderer();
      this.showToast(`支招建议：${res.label || '攻守要着'}`);
    }

    _recordMatch(st) {
      if (st.isDraw) return null;
      const profileUpdates = [];
      let xpText = null;
      let replayPayload = null;

      if (this.prefs.mode === 'puzzle' && this.activePuzzle) {
        const p = this._getProfile(this.prefs.activeProfileId);
        if (p && st.winner === RED) {
          if (!Array.isArray(p.xqPuzzlesSolved)) p.xqPuzzlesSolved = [];
          const first = !p.xqPuzzlesSolved.includes(this.activePuzzle.id);
          const gain = first ? PUZZLE_FIRST_CLEAR_XP : 5;
          p.xp = (p.xp || 0) + gain;
          if (first) p.xqPuzzlesSolved.push(this.activePuzzle.id);
          xpText = first ? `首破杀法 +${gain} 段位积分` : `重温杀法 +${gain} 积分`;
          profileUpdates.push({ id: p.id, xpDelta: gain, puzzleId: this.activePuzzle.id });
        }
      } else if (this.prefs.mode === 'pve') {
        const p = this._getProfile(this.prefs.activeProfileId);
        const humanWon = st.winner === this.humanSide;
        const diffLabel = DIFF_NAMES[this.prefs.difficulty] || '高手';
        if (p) {
          const gain = humanWon ? (PVE_WIN_XP[this.prefs.difficulty] || 40) : 5;
          p.xp = (p.xp || 0) + gain;
          if (humanWon) p.xqPveWins = (p.xqPveWins || 0) + 1;
          else p.xqPveLosses = (p.xqPveLosses || 0) + 1;
          xpText = humanWon ? `击败${diffLabel}电脑 +${gain} 段位积分` : `潜心切磋 +${gain} 积分`;
          profileUpdates.push({ id: p.id, xpDelta: gain, pveWin: humanWon, pveLoss: !humanWon });
        }
        const redName = this.humanSide === RED ? (p ? p.name : '红方') : `电脑(${diffLabel})`;
        const blkName = this.humanSide === BLACK ? (p ? p.name : '黑方') : `电脑(${diffLabel})`;
        replayPayload = {
          gameType: 'xiangqi',
          modeLabel: `象棋·${diffLabel}`,
          blackName: redName,
          whiteName: blkName,
          winner: st.winner,
          winText: `${st.winner === RED ? redName : blkName} 胜（${st.reason}）`,
          moves: this.moves.map((m) => ({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC }))
        };
      } else if (this.prefs.mode === 'pvp') {
        const rp = this._getProfile(this.prefs.pvpRedProfileId);
        const bp = this._getProfile(this.prefs.pvpBlackProfileId);
        if (rp && bp && rp.id !== bp.id) {
          const winP = st.winner === RED ? rp : bp;
          const loseP = st.winner === RED ? bp : rp;
          winP.xp = (winP.xp || 0) + 20;
          winP.xqPvpWins = (winP.xqPvpWins || 0) + 1;
          loseP.xqPvpLosses = (loseP.xqPvpLosses || 0) + 1;
          xpText = `${winP.name} +20 段位积分`;
          profileUpdates.push({ id: winP.id, xpDelta: 20, pvpWin: true });
          profileUpdates.push({ id: loseP.id, xpDelta: 5, pvpLoss: true });
        }
        const rName = rp ? rp.name : '红方';
        const bName = bp ? bp.name : '黑方';
        replayPayload = {
          gameType: 'xiangqi',
          modeLabel: '象棋对战',
          blackName: rName,
          whiteName: bName,
          winner: st.winner,
          winText: `${st.winner === RED ? rName : bName} 胜（${st.reason}）`,
          moves: this.moves.map((m) => ({ fromR: m.fromR, fromC: m.fromC, toR: m.toR, toC: m.toC }))
        };
      }

      if (replayPayload && replayPayload.moves.length >= 2) {
        this.familyData.replays = this.familyData.replays || [];
        this.familyData.replays.unshift(Object.assign({ id: 'xqrep_' + Date.now(), ts: Date.now() }, replayPayload));
      }
      this._saveLocalFamilyFallback();

      if (location.protocol !== 'file:' && (profileUpdates.length || replayPayload)) {
        fetch('../api/family/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameType: 'xiangqi', profileUpdates, replay: replayPayload })
        }).then((r) => r.ok ? r.json() : null).then((d) => {
          if (d && d.familyData) {
            this.familyData = d.familyData;
            this._saveLocalFamilyFallback();
          }
        }).catch(() => {});
      }

      return xpText;
    }

    _showResult(isDraw, reason, xpText) {
      const won = !isDraw && (this.prefs.mode === 'pvp' || this.prefs.mode === 'online' || this.winner === this.humanSide);
      this.dom.resultSealStamp.textContent = isDraw ? '和棋收官' : (reason || '胜负已分');
      this.dom.resultTitle.textContent = isDraw ? '握手言和' : (this.winner === RED ? '红方胜出' : '黑方胜出');
      this.dom.resultSubtitle.textContent = `共弈 ${Math.ceil(this.moves.length / 2)} 回合 · ${reason || ''}`;

      if (xpText) {
        this.dom.resultXpReward.textContent = xpText;
        this.dom.resultXpReward.classList.remove('hidden');
      } else {
        this.dom.resultXpReward.classList.add('hidden');
      }

      this.dom.btnResultNextPuzzle.classList.toggle(
        'hidden',
        !(this.prefs.mode === 'puzzle' && this.winner === RED && this.prefs.currentPuzzleIdx < PUZZLES.length - 1)
      );
      this.sound.playGameOver(won);
      setTimeout(() => {
        if (this.gameOver && !this.inReplay) this.dom.modalResult.classList.remove('hidden');
      }, 600);
    }

    _enterReplay(movesList, basePieces) {
      this.inReplay = true;
      this.replayArchiveMoves = (movesList || this.moves).slice();
      this.replayBasePieces = basePieces;
      this.replayCursor = this.replayArchiveMoves.length;
      this.dom.liveControls.classList.add('hidden');
      this.dom.replayControls.classList.remove('hidden');
      this._stepReplay(this.replayCursor, false);
    }

    _exitReplay() {
      this.inReplay = false;
      this.dom.replayControls.classList.add('hidden');
      this.dom.liveControls.classList.remove('hidden');
    }

    _stepReplay(step, playSound) {
      const max = this.replayArchiveMoves.length;
      const target = Math.max(0, Math.min(max, step));
      this.replayCursor = target;

      this.board = createInitialBoard();
      if (this.replayBasePieces) {
        this.board.fill(EMPTY);
        for (const [r, c, p] of this.replayBasePieces) this.board[idx(r, c)] = p;
      }

      const sub = this.replayArchiveMoves.slice(0, target);
      for (const m of sub) {
        this.board[idx(m.toR, m.toC)] = this.board[idx(m.fromR, m.fromC)];
        this.board[idx(m.fromR, m.fromC)] = EMPTY;
      }
      const last = sub.length ? sub[sub.length - 1] : null;
      if (playSound && last) {
        this.renderer.triggerMoveAnim(last.fromR, last.fromC, last.toR, last.toC, last.piece);
        this.sound.playMove(last.captured !== EMPTY);
      }
      this.selected = null;
      this.legalMoves = [];
      this.renderer.syncState({
        board: this.board,
        selected: null,
        legalMoves: [],
        lastMove: last,
        checkKingPos: -1,
        hintMove: null
      });
      this.dom.replayStepLabel.textContent = `${target} / ${max}`;
      this.dom.btnReplayFirst.disabled = target === 0;
      this.dom.btnReplayPrev.disabled = target === 0;
      this.dom.btnReplayNext.disabled = target === max;
      this.dom.btnReplayLast.disabled = target === max;
    }

    _syncRenderer() {
      const redChk = !this.gameOver && isInCheck(this.board, RED);
      const blkChk = !this.gameOver && isInCheck(this.board, BLACK);
      let checkKingPos = -1;
      if (redChk) checkKingPos = findKingPos(this.board, RED);
      else if (blkChk) checkKingPos = findKingPos(this.board, BLACK);

      this.renderer.syncState({
        board: this.board,
        selected: this.selected,
        legalMoves: this.legalMoves,
        lastMove: this.moves.length ? this.moves[this.moves.length - 1] : null,
        checkKingPos,
        hintMove: this.hintMove
      });
    }

    _renderNotation() {
      this.dom.notationList.innerHTML = '';
      this.moves.forEach((m, i) => {
        const div = document.createElement('div');
        div.className = 'notation-item';
        const round = Math.floor(i / 2) + 1;
        div.innerHTML = `<span class="mv-num">${i % 2 === 0 ? round + '.' : ' '}</span>${this._esc(m.notation || '')}`;
        this.dom.notationList.appendChild(div);
      });
      this.dom.notationList.scrollTop = this.dom.notationList.scrollHeight;
    }

    _updateHud() {
      const mode = this.prefs.mode;
      const prof = this._getProfile(this.prefs.activeProfileId);
      const rk = getRankByXp(prof ? prof.xp : 0).current;
      const redChk = !this.gameOver && isInCheck(this.board, RED);
      const blkChk = !this.gameOver && isInCheck(this.board, BLACK);

      const setSideBadge = (el, side) => {
        const themeId = side === RED ? this.prefs.pieceTheme : this.prefs.blackPieceTheme;
        const imgUrl = window.XiangqiBoardRenderer.getPiecePreviewDataURL(themeId, side === RED, 38);
        el.className = `piece-emblem ${side === RED ? 'red' : 'black'}`;
        el.style.background = 'none';
        el.style.border = 'none';
        el.style.boxShadow = 'none';
        el.innerHTML = `<img src="${imgUrl}" alt="${side === RED ? '帥' : '將'}" />`;
      };

      this.dom.topClock.classList.toggle('hidden', mode === 'puzzle');

      if (mode === 'puzzle' && this.activePuzzle) {
        this.dom.modeSummaryText.textContent = `杀法残局 · 第 ${this.activePuzzle.index}/12 关`;
        setSideBadge(this.dom.topPieceBadge, BLACK);
        setSideBadge(this.dom.bottomPieceBadge, RED);
        this.dom.topPlayerName.textContent = this.activePuzzle.title;
        this.dom.topScoreBadge.textContent = `限 ${this.activePuzzle.maxMoves} 手`;
        this.dom.topStatusText.textContent = this.activePuzzle.goal;
        this.dom.bottomPlayerName.textContent = prof ? prof.name : '闯关棋手';
        this.dom.bottomRankBadge.textContent = rk.title;
        this.dom.bottomScoreBadge.textContent = `已破 ${((prof && prof.xqPuzzlesSolved) || []).length}/12`;
        this.dom.bottomStatusText.textContent = this.currentTurn === RED ? `请行棋（剩 ${Math.max(0, this.activePuzzle.maxMoves - this.puzzlePlayerMoves)} 手）` : '守方应手中...';
      } else if (mode === 'online' && this.onlineRoom) {
        const rm = this.onlineRoom;
        const mySide = rm.yourRole === 'white' ? BLACK : RED;
        const oppSide = mySide === RED ? BLACK : RED;
        setSideBadge(this.dom.topPieceBadge, oppSide);
        setSideBadge(this.dom.bottomPieceBadge, mySide);
        this.dom.modeSummaryText.textContent = `局域网房间 #${rm.code}`;
        const mySeat = mySide === RED ? rm.seats.black : rm.seats.white;
        const oppSeat = oppSide === RED ? rm.seats.black : rm.seats.white;
        this.dom.topPlayerName.textContent = oppSeat ? oppSeat.name : '等待家人加入...';
        this.dom.topScoreBadge.textContent = oppSeat ? (oppSeat.online ? '在线' : '暂离') : `房号 ${rm.code}`;
        this.dom.topStatusText.textContent = !oppSeat ? '等待对家入席' : (this.currentTurn === oppSide ? '思考中...' : '静候行棋');
        this.dom.bottomPlayerName.textContent = mySeat ? mySeat.name : '旁观席';
        this.dom.bottomRankBadge.textContent = rm.yourRole === 'spectator' ? '观棋' : rk.title;
        this.dom.bottomScoreBadge.textContent = '局域网';
        this.dom.bottomStatusText.textContent = this.currentTurn === mySide ? '轮到您行棋' : '等待对方行棋';
      } else if (mode === 'pve') {
        const diffLabel = DIFF_NAMES[this.prefs.difficulty] || '高手';
        this.dom.modeSummaryText.textContent = `人机博弈 · ${diffLabel}`;
        setSideBadge(this.dom.topPieceBadge, this.aiSide);
        setSideBadge(this.dom.bottomPieceBadge, this.humanSide);
        this.dom.topPlayerName.textContent = `电脑 · ${diffLabel}`;
        this.dom.topScoreBadge.textContent = `${prof ? (prof.xqPveLosses || 0) : 0} 胜`;
        this.dom.bottomPlayerName.textContent = prof ? prof.name : '玩家';
        this.dom.bottomRankBadge.textContent = rk.title;
        this.dom.bottomScoreBadge.textContent = `${prof ? (prof.xqPveWins || 0) : 0} 胜`;
        this.dom.topStatusText.textContent = this.currentTurn === this.aiSide && !this.gameOver ? '思索中...' : '静候行棋';
        this.dom.bottomStatusText.textContent = this.currentTurn === this.humanSide && !this.gameOver ? '轮到您行棋' : '等待电脑应手';
      } else {
        const rp = this._getProfile(this.prefs.pvpRedProfileId);
        const bp = this._getProfile(this.prefs.pvpBlackProfileId);
        this.dom.modeSummaryText.textContent = this.prefs.faceToFace ? '茶案对坐' : '同屏对战';
        setSideBadge(this.dom.topPieceBadge, BLACK);
        setSideBadge(this.dom.bottomPieceBadge, RED);
        this.dom.topPlayerName.textContent = bp ? bp.name : '黑方';
        this.dom.topScoreBadge.textContent = `${bp ? (bp.xqPvpWins || 0) : 0} 胜`;
        this.dom.bottomPlayerName.textContent = rp ? rp.name : '红方';
        this.dom.bottomRankBadge.textContent = getRankByXp(rp ? rp.xp : 0).current.title;
        this.dom.bottomScoreBadge.textContent = `${rp ? (rp.xqPvpWins || 0) : 0} 胜`;
        this.dom.topStatusText.textContent = this.currentTurn === BLACK ? '轮到黑方行棋' : '静候对家';
        this.dom.bottomStatusText.textContent = this.currentTurn === RED ? '轮到红方行棋' : '静候对家';
      }

      const topIsRed = mode === 'pve' && this.aiSide === RED;
      this.dom.topStatusText.classList.toggle('in-check', topIsRed ? redChk : blkChk);
      this.dom.bottomStatusText.classList.toggle('in-check', topIsRed ? blkChk : redChk);

      this.dom.cardTopPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === (topIsRed ? RED : BLACK));
      this.dom.cardBottomPlayer.classList.toggle('active-turn', !this.gameOver && this.currentTurn === (topIsRed ? BLACK : RED));
      this.dom.moveCountBadge.textContent = `第 ${Math.ceil(this.moves.length / 2)} 回合`;
      this._renderClocks();

      const canUndo = !this.gameOver && !this.inReplay && (
        mode === 'pve' || mode === 'puzzle'
          ? (this.aiThinking ? this.moves.length >= 1 : this.moves.length >= 2)
          : (mode === 'online' ? Boolean(this.onlineRoom && this.onlineRoom.yourRole !== 'spectator' && this.moves.length >= 1) : this.moves.length >= 1)
      );
      this.dom.btnUndo.disabled = !canUndo;
      this.dom.btnTopUndo.disabled = !canUndo;
      this.dom.btnHint.disabled = !this._canInteract() || this.hintLoading || mode === 'online';
    }

    _renderClocks() {
      const topSide = this.prefs.mode === 'pve' ? this.aiSide : BLACK;
      const botSide = this.prefs.mode === 'pve' ? this.humanSide : RED;
      const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      this.dom.topClock.textContent = fmt(this.clocks[topSide] || 0);
      this.dom.bottomClock.textContent = fmt(this.clocks[botSide] || 0);
    }

    _esc(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    showToast(msg) {
      this.dom.toastBanner.textContent = msg;
      this.dom.toastBanner.classList.add('visible');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.dom.toastBanner.classList.remove('visible'), 2400);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.xiangqiApp = new XiangqiApp();
  });
})();
