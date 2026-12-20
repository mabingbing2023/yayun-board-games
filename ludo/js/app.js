/**
 * 雅韵飞行棋 - 主控引擎
 * 支持 2~4 人本地自由设席、局域网跨设备实时联机、家庭档案积分同步、骰子动画、逐格飞行与智能 AI
 */
(function () {
  'use strict';

  const {
    FINISH_STEP, PLAYERS, getCoordForStep, createInitialState,
    getMovablePlanes, simulateMove, applyMove, getNextActivePlayer, chooseBestAIMove
  } = window.LudoRules;

  const PREFS_KEY = 'yayun_ludo_prefs_v1';
  const TOKEN_KEY = 'yayun_ludo_token_v1';
  const LOCAL_FAMILY_KEY = 'yayun_gomoku_family_fallback_v2';

  class LudoApp {
    constructor() {
      this.prefs = {
        easyTakeoff: true, // true: 5或6起飞, false: 仅6起飞
        speed: 'normal',   // 'normal' | 'fast'
        sfxEnabled: true,
        bgmEnabled: false,
        onlineProfileId: '',
        pieceStyles: ['glaze_plane', 'glaze_plane', 'glaze_plane', 'glaze_plane'],
        seats: [
          { type: 'human', profileId: 'p_host' },
          { type: 'ai', profileId: '' },
          { type: 'ai', profileId: '' },
          { type: 'ai', profileId: '' }
        ]
      };
      this._loadPrefs();

      this.onlineToken = this._loadOrCreateToken();
      this.mode = 'local'; // 'local' | 'online'
      this.setupMode = 'local';
      this.onlineRoom = null;
      this.eventSource = null;
      this.onlineQueue = Promise.resolve();
      this.lastHandledRollSeq = 0;
      this.lastHandledMoveSeq = 0;
      this.lastHandledAction = '';
      this.lastRecordedVictorySeq = 0;

      this.familyData = this._loadLocalFamilyFallback();
      this.state = null;
      this.movablePlanes = [];
      this.busy = false;
      this.toastTimer = null;
      this.aiTimer = null;

      this.canvas = document.getElementById('ludoCanvas');
      this.renderer = new window.LudoBoardRenderer(this.canvas);
      this.sound = new window.LudoSoundEngine();

      this._cacheDom();
      this._bindEvents();
      this._observeResize();

      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('../sw.js').catch(() => {});
      }

      this._bootstrap();
    }

    _loadOrCreateToken() {
      try {
        let tk = localStorage.getItem(TOKEN_KEY);
        if (!tk) {
          tk = 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
          localStorage.setItem(TOKEN_KEY, tk);
        }
        return tk;
      } catch (_) {
        return 'tk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      }
    }

    _loadPrefs() {
      try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.prefs = Object.assign({}, this.prefs, parsed);
          if (!Array.isArray(this.prefs.pieceStyles) || this.prefs.pieceStyles.length !== 4) {
            this.prefs.pieceStyles = ['glaze_plane', 'glaze_plane', 'glaze_plane', 'glaze_plane'];
          }
          if (!Array.isArray(this.prefs.seats) || this.prefs.seats.length !== 4) {
            this.prefs.seats = [
              { type: 'human', profileId: 'p_host' },
              { type: 'ai', profileId: '' },
              { type: 'ai', profileId: '' },
              { type: 'ai', profileId: '' }
            ];
          }
        }
      } catch (_) {}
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
          { id: 'p_host', name: '雅弈主人', xp: 0, ludoWins: 0, ludoGames: 0 },
          { id: 'p_family', name: '家人棋友', xp: 0, ludoWins: 0, ludoGames: 0 }
        ],
        replays: []
      };
    }

    async _syncFamilyFromServer() {
      if (location.protocol === 'file:') return;
      try {
        const res = await fetch('../api/family', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.profiles) && data.profiles.length > 0) {
            this.familyData = data;
            try { localStorage.setItem(LOCAL_FAMILY_KEY, JSON.stringify(data)); } catch (_) {}
          }
        }
      } catch (_) {}
    }

    _getProfile(id) {
      return (this.familyData.profiles || []).find((p) => p.id === id) || null;
    }

    async _bootstrap() {
      await this._syncFamilyFromServer();
      this.piecePickerTarget = 'all';
      this.renderer.setPieceStyles(this.prefs.pieceStyles);
      this.sound.setSfxEnabled(this.prefs.sfxEnabled);
      this.sound.setBgmEnabled(this.prefs.bgmEnabled);
      this.dom.btnToggleSfx.classList.toggle('active', this.prefs.sfxEnabled);
      this.dom.btnToggleBgm.classList.toggle('active', this.prefs.bgmEnabled);

      const urlRoom = new URLSearchParams(location.search).get('room');
      if (urlRoom && /^\d{4}$/.test(urlRoom.trim()) && location.protocol !== 'file:') {
        const joined = await this._joinOnlineRoom(urlRoom.trim(), true);
        if (joined) return;
      }
      this.startNewGame();
    }

    _cacheDom() {
      const id = (s) => document.getElementById(s);
      this.dom = {
        boardStage: document.querySelector('.board-stage'),
        modeSummaryText: id('modeSummaryText'),
        toastBanner: id('toastBanner'),
        onlineRoomBar: id('onlineRoomBar'),
        onlineRoomBadge: id('onlineRoomBadge'),
        onlineRoleText: id('onlineRoleText'),
        btnCopyLudoCode: id('btnCopyLudoCode'),
        btnHostStartHuman: id('btnHostStartHuman'),
        btnHostStartAi: id('btnHostStartAi'),
        btnLeaveLudoRoom: id('btnLeaveLudoRoom'),
        playersHudGrid: id('playersHudGrid'),
        turnColorDot: id('turnColorDot'),
        turnPlayerLabel: id('turnPlayerLabel'),
        turnPromptText: id('turnPromptText'),
        btnRollDice: id('btnRollDice'),
        diceFace: id('diceFace'),
        diceBtnText: id('diceBtnText'),
        btnOpenSetup: id('btnOpenSetup'),
        btnQuickRestart: id('btnQuickRestart'),
        btnOpenPieces: id('btnOpenPieces'),
        btnRules: id('btnRules'),
        btnToggleSfx: id('btnToggleSfx'),
        btnToggleBgm: id('btnToggleBgm'),

        modalPieces: id('modalPieces'),
        btnClosePieces: id('btnClosePieces'),
        btnDonePieces: id('btnDonePieces'),
        ludoPresetsGrid: id('ludoPresetsGrid'),
        segPieceTarget: id('segPieceTarget'),
        ludoPieceGrid: id('ludoPieceGrid'),

        modalSetup: id('modalSetup'),
        btnCloseSetup: id('btnCloseSetup'),
        segGameMode: id('segGameMode'),
        localSetupWrap: id('localSetupWrap'),
        onlineSetupWrap: id('onlineSetupWrap'),
        selOnlineProfile: id('selOnlineProfile'),
        btnRefreshLudoRooms: id('btnRefreshLudoRooms'),
        activeLudoRoomsList: id('activeLudoRoomsList'),
        inpLudoRoomCode: id('inpLudoRoomCode'),
        btnJoinLudoRoom: id('btnJoinLudoRoom'),
        segPresetMode: id('segPresetMode'),
        seatConfigList: id('seatConfigList'),
        segTakeoffRule: id('segTakeoffRule'),
        segSpeed: id('segSpeed'),
        btnStartMatch: id('btnStartMatch'),

        modalRules: id('modalRules'),
        btnCloseRules: id('btnCloseRules'),
        btnDoneRules: id('btnDoneRules'),

        modalResult: id('modalResult'),
        resultTitle: id('resultTitle'),
        resultSubtitle: id('resultSubtitle'),
        resultXpReward: id('resultXpReward'),
        btnResultRematch: id('btnResultRematch'),
        btnResultSetup: id('btnResultSetup')
      };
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
      this.dom.btnRollDice.addEventListener('click', () => {
        if (this.busy || !this.state || this.state.phase !== 'ROLL') return;
        if (this.mode === 'online') {
          if (this.onlineRoom && this.onlineRoom.started && this.onlineRoom.yourSeat === this.state.currentPlayer) {
            this._rollDiceOnline();
          }
          return;
        }
        const curSeat = this.state.seats[this.state.currentPlayer];
        if (curSeat.type === 'human') this._rollDice();
      });

      this.dom.btnOpenSetup.addEventListener('click', () => {
        this.sound.playUiTap();
        this._openSetupModal();
      });
      this.dom.btnQuickRestart.addEventListener('click', () => {
        this.sound.playUiTap();
        if (this.mode === 'online') {
          this._requestOnlineRematch();
        } else {
          this.startNewGame();
        }
      });
      this.dom.btnOpenPieces.addEventListener('click', () => {
        this.sound.playUiTap();
        const defTarget = (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0)
          ? String(this.onlineRoom.yourSeat)
          : 'all';
        this._openPiecesModal(defTarget);
      });
      this._bindSeg(this.dom.segPieceTarget, (v) => {
        this.piecePickerTarget = v;
        this._renderPiecesModal();
      });
      const closePieces = () => this.dom.modalPieces.classList.add('hidden');
      this.dom.btnClosePieces.addEventListener('click', closePieces);
      this.dom.btnDonePieces.addEventListener('click', closePieces);
      this.dom.btnRules.addEventListener('click', () => {
        this.sound.playUiTap();
        this.dom.modalRules.classList.remove('hidden');
      });
      this.dom.btnToggleSfx.addEventListener('click', () => {
        this.prefs.sfxEnabled = !this.prefs.sfxEnabled;
        this.sound.setSfxEnabled(this.prefs.sfxEnabled);
        this.dom.btnToggleSfx.classList.toggle('active', this.prefs.sfxEnabled);
        this._savePrefs();
      });
      this.dom.btnToggleBgm.addEventListener('click', () => {
        this.prefs.bgmEnabled = !this.prefs.bgmEnabled;
        this.sound.setBgmEnabled(this.prefs.bgmEnabled);
        this.dom.btnToggleBgm.classList.toggle('active', this.prefs.bgmEnabled);
        this._savePrefs();
      });

      // 联机房间条按钮
      this.dom.btnCopyLudoCode.addEventListener('click', () => {
        if (!this.onlineRoom) return;
        const code = this.onlineRoom.code;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code)
            .then(() => this.showToast(`已复制房号 ${code}，发给家人即可入席`))
            .catch(() => this.showToast(`房间号：${code}`));
        } else {
          this.showToast(`房间号：${code}`);
        }
      });
      this.dom.btnHostStartHuman.addEventListener('click', () => {
        this.sound.playUiTap();
        this._sendOnlineAction({ action: 'start', fillAi: false });
      });
      this.dom.btnHostStartAi.addEventListener('click', () => {
        this.sound.playUiTap();
        this._sendOnlineAction({ action: 'start', fillAi: true });
      });
      this.dom.btnLeaveLudoRoom.addEventListener('click', () => {
        this.sound.playUiTap();
        this._leaveOnlineRoom(true);
        this.showToast('已退出联机房间，回到本地对局');
      });

      // 设席弹窗切换
      this._bindSeg(this.dom.segGameMode, (v) => this._switchSetupMode(v));
      this._bindSeg(this.dom.segPresetMode, (v) => this._applyPresetSeats(v));
      this._bindSeg(this.dom.segTakeoffRule);
      this._bindSeg(this.dom.segSpeed);

      this.dom.btnRefreshLudoRooms.addEventListener('click', () => {
        this.sound.playUiTap();
        this._refreshOnlineRooms();
      });
      this.dom.btnJoinLudoRoom.addEventListener('click', () => {
        this.sound.playUiTap();
        const code = (this.dom.inpLudoRoomCode.value || '').trim();
        if (!/^\d{4}$/.test(code)) return this.showToast('请输入 4 位数字房间号');
        this._joinOnlineRoom(code, false);
      });
      this.dom.inpLudoRoomCode.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.dom.btnJoinLudoRoom.click();
      });

      this.dom.btnCloseSetup.addEventListener('click', () => this.dom.modalSetup.classList.add('hidden'));
      this.dom.btnStartMatch.addEventListener('click', () => {
        this.prefs.easyTakeoff = this._getSeg(this.dom.segTakeoffRule) === '56';
        this.prefs.speed = this._getSeg(this.dom.segSpeed) || 'normal';

        if (this.setupMode === 'online') {
          this.prefs.onlineProfileId = this.dom.selOnlineProfile.value || '';
          this._savePrefs();
          this._createOnlineRoom();
          return;
        }

        const activeCount = this.draftSeats.filter((s) => s.type !== 'off').length;
        if (activeCount < 2) return this.showToast('请至少开启 2 个阵营');
        this.prefs.seats = this.draftSeats.map((s) => Object.assign({}, s));
        this._savePrefs();
        this.dom.modalSetup.classList.add('hidden');
        if (this.mode === 'online') this._leaveOnlineRoom(false);
        this.startNewGame();
      });

      const closeRules = () => this.dom.modalRules.classList.add('hidden');
      this.dom.btnCloseRules.addEventListener('click', closeRules);
      this.dom.btnDoneRules.addEventListener('click', closeRules);

      this.dom.btnResultRematch.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        if (this.mode === 'online') {
          this._requestOnlineRematch();
        } else {
          this.startNewGame();
        }
      });
      this.dom.btnResultSetup.addEventListener('click', () => {
        this.dom.modalResult.classList.add('hidden');
        this._openSetupModal();
      });

      [this.dom.modalSetup, this.dom.modalRules, this.dom.modalPieces, this.dom.modalResult].forEach((m) => {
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

    _getCurrentPieceStyles() {
      if (this.mode === 'online' && this.onlineRoom) {
        return this.onlineRoom.seats.map((s) => s.pieceStyle || 'glaze_plane');
      }
      return this.prefs.pieceStyles;
    }

    _openPiecesModal(target) {
      this.piecePickerTarget = target || 'all';
      this._setSeg(this.dom.segPieceTarget, this.piecePickerTarget);
      this._renderPiecesModal();
      this.dom.modalPieces.classList.remove('hidden');
    }

    _renderPiecesModal() {
      const R = window.LudoBoardRenderer;
      const target = this.piecePickerTarget || 'all';
      const previewPid = target === 'all' ? 0 : Number(target);
      const curStyles = this._getCurrentPieceStyles();

      this.dom.ludoPresetsGrid.innerHTML = '';
      R.PIECE_PRESETS.forEach((ps) => {
        const active = ps.styles.every((s, idx) => curStyles[idx] === s);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `preset-chip-btn${active ? ' active' : ''}`;
        btn.textContent = ps.name;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          this.prefs.pieceStyles = ps.styles.slice();
          this._savePrefs();
          if (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0) {
            const mySeat = this.onlineRoom.yourSeat;
            this._sendOnlineAction({ action: 'style', pieceStyle: ps.styles[mySeat] });
            this.showToast(`已将己方棋子换为「${ps.name}」风格`);
          } else {
            this.renderer.setPieceStyles(this.prefs.pieceStyles);
            this._renderPiecesModal();
            this._updateHud();
            this.showToast(`已切换「${ps.name}」棋子套装`);
          }
        });
        this.dom.ludoPresetsGrid.appendChild(btn);
      });

      this.dom.ludoPieceGrid.innerHTML = '';
      R.PIECE_STYLE_ORDER.forEach((id) => {
        const st = R.PIECE_STYLES[id];
        const isActive = target === 'all'
          ? curStyles.every((s) => s === id)
          : curStyles[previewPid] === id;
        const imgUrl = R.getPiecePreviewDataURL(id, previewPid, 44);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `piece-style-btn${isActive ? ' active' : ''}`;
        btn.innerHTML = `<span class="piece-style-tag">${st.tag}</span><img src="${imgUrl}" alt="${st.name}" /><span>${st.name}</span>`;
        btn.addEventListener('click', () => {
          this.sound.playUiTap();
          if (this.mode === 'online' && this.onlineRoom && this.onlineRoom.yourSeat >= 0) {
            const mySeat = this.onlineRoom.yourSeat;
            this.prefs.pieceStyles[mySeat] = id;
            this._savePrefs();
            this._sendOnlineAction({ action: 'style', pieceStyle: id });
          } else {
            if (target === 'all') {
              this.prefs.pieceStyles = [id, id, id, id];
            } else {
              this.prefs.pieceStyles[previewPid] = id;
            }
            this.renderer.setPieceStyles(this.prefs.pieceStyles);
            this._savePrefs();
            this._renderPiecesModal();
            this._updateHud();
          }
        });
        this.dom.ludoPieceGrid.appendChild(btn);
      });
    }

    _openSetupModal() {
      this.draftSeats = this.prefs.seats.map((s) => Object.assign({}, s));
      this._setSeg(this.dom.segTakeoffRule, this.prefs.easyTakeoff ? '56' : '6');
      this._setSeg(this.dom.segSpeed, this.prefs.speed);
      this._renderSeatConfigList();
      this._renderOnlineProfileSelect();

      const initialMode = this.mode === 'online' ? 'online' : 'local';
      this._setSeg(this.dom.segGameMode, initialMode);
      this._switchSetupMode(initialMode);
      this.dom.modalSetup.classList.remove('hidden');
    }

    _switchSetupMode(mode) {
      this.setupMode = mode === 'online' ? 'online' : 'local';
      const isOnline = this.setupMode === 'online';
      this.dom.localSetupWrap.classList.toggle('hidden', isOnline);
      this.dom.onlineSetupWrap.classList.toggle('hidden', !isOnline);
      this.dom.btnStartMatch.textContent = isOnline ? '创建联机房间' : '开局竞渡';
      if (isOnline) {
        this._refreshOnlineRooms();
      }
    }

    _renderOnlineProfileSelect() {
      const profiles = this.familyData.profiles || [];
      const curId = this.prefs.onlineProfileId || (profiles[0] ? profiles[0].id : '');
      this.dom.selOnlineProfile.innerHTML = profiles.map((p) =>
        `<option value="${p.id}"${p.id === curId ? ' selected' : ''}>${this._esc(p.name)}</option>`
      ).join('') || '<option value="">雅弈主人</option>';
    }

    _getOnlineIdentity() {
      const profiles = this.familyData.profiles || [];
      const selectedId = (this.dom.selOnlineProfile && this.dom.selOnlineProfile.value)
        || this.prefs.onlineProfileId
        || (profiles[0] ? profiles[0].id : '');
      const prof = this._getProfile(selectedId) || profiles[0] || null;
      return {
        profileId: prof ? prof.id : null,
        name: prof ? prof.name : '雅弈主人',
        pieceStyle: this.prefs.pieceStyles[0] || 'glaze_plane'
      };
    }

    async _refreshOnlineRooms() {
      if (location.protocol === 'file:') {
        this.dom.activeLudoRoomsList.innerHTML = '<div class="empty-hint">请通过 NAS 或局域网地址访问以使用联机功能</div>';
        return;
      }
      this.dom.activeLudoRoomsList.innerHTML = '<div class="empty-hint">正在搜索局域网飞行棋房间...</div>';
      try {
        const res = await fetch('../api/rooms?game=ludo', { cache: 'no-store' });
        if (!res.ok) throw new Error('failed');
        const data = await res.json();
        const rooms = data.rooms || [];
        if (rooms.length === 0) {
          this.dom.activeLudoRoomsList.innerHTML = '<div class="empty-hint">暂无活跃房间，点击下方「创建联机房间」开一局吧</div>';
          return;
        }
        this.dom.activeLudoRoomsList.innerHTML = '';
        rooms.forEach((rm) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'room-item-btn';
          const statusText = rm.status === 'waiting'
            ? `等待入席 (${rm.playerCount}/${rm.maxPlayers})`
            : (rm.status === 'finished' ? '已收官' : `竞渡中 · 第 ${rm.moveCount} 掷`);
          btn.innerHTML = `
            <div><strong>#${this._esc(rm.code)}</strong> · ${this._esc(rm.hostName)}</div>
            <div class="room-item-meta">${statusText}</div>
          `;
          btn.addEventListener('click', () => {
            this.sound.playUiTap();
            this._joinOnlineRoom(rm.code, false);
          });
          this.dom.activeLudoRoomsList.appendChild(btn);
        });
      } catch (_) {
        this.dom.activeLudoRoomsList.innerHTML = '<div class="empty-hint">无法连接联机服务，请确认服务已启动</div>';
      }
    }

    async _createOnlineRoom() {
      if (location.protocol === 'file:') {
        return this.showToast('本地文件模式不支持局域网联机，请访问局域网服务地址');
      }
      const ident = this._getOnlineIdentity();
      try {
        const res = await fetch('../api/rooms/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'ludo',
            token: this.onlineToken,
            name: ident.name,
            profileId: ident.profileId,
            pieceStyle: ident.pieceStyle,
            easyTakeoff: this.prefs.easyTakeoff
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) {
          return this.showToast(data.error || '创建房间失败');
        }
        this.dom.modalSetup.classList.add('hidden');
        this._enterOnlineRoom(data.room);
        this.showToast(`已创建房间 #${data.room.code}，等待家人入席`);
      } catch (_) {
        this.showToast('网络异常，无法创建房间');
      }
    }

    async _joinOnlineRoom(code, silentFail) {
      if (location.protocol === 'file:') {
        if (!silentFail) this.showToast('本地文件模式不支持局域网联机');
        return false;
      }
      const ident = this._getOnlineIdentity();
      try {
        const res = await fetch('../api/rooms/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameType: 'ludo',
            code,
            token: this.onlineToken,
            name: ident.name,
            profileId: ident.profileId,
            pieceStyle: ident.pieceStyle
          })
        });
        const data = await res.json();
        if (!res.ok || !data.room) {
          if (!silentFail) this.showToast(data.error || '加入房间失败');
          return false;
        }
        this.dom.modalSetup.classList.add('hidden');
        this._enterOnlineRoom(data.room);
        this.showToast(data.room.yourSeat >= 0
          ? `已入席房间 #${data.room.code}（${PLAYERS[data.room.yourSeat].name}）`
          : `已进入房间 #${data.room.code} 旁观`);
        return true;
      } catch (_) {
        if (!silentFail) this.showToast('网络异常，无法加入房间');
        return false;
      }
    }

    _enterOnlineRoom(room) {
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.busy = false;
      this.mode = 'online';
      this.onlineRoom = room;
      this.lastHandledRollSeq = room.lastRoll ? room.lastRoll.seq : 0;
      this.lastHandledMoveSeq = room.lastMove ? room.lastMove.seq : 0;
      this.lastHandledAction = room.lastAction || '';
      this.lastRecordedVictorySeq = room.phase === 'GAMEOVER' ? room.seq : 0;
      this.onlineQueue = Promise.resolve();

      try {
        const u = new URL(location.href);
        u.searchParams.set('room', room.code);
        history.replaceState(null, '', u.toString());
      } catch (_) {}

      this._applyOnlineSnapshot(room);

      const streamUrl = `../api/rooms/stream?code=${encodeURIComponent(room.code)}&token=${encodeURIComponent(this.onlineToken)}`;
      this.eventSource = new EventSource(streamUrl);
      this.eventSource.onmessage = (ev) => {
        try {
          const nextRoom = JSON.parse(ev.data);
          this.onlineQueue = this.onlineQueue.then(() => this._handleOnlineUpdate(nextRoom)).catch(() => {});
        } catch (_) {}
      };
      this.eventSource.onerror = () => {
        if (this.mode === 'online') {
          this.dom.onlineRoleText.textContent = '联机重连中...';
        }
      };
    }

    _leaveOnlineRoom(restartLocal) {
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.mode = 'local';
      this.onlineRoom = null;
      this.busy = false;
      this.dom.onlineRoomBar.classList.add('hidden');
      this.renderer.setPieceStyles(this.prefs.pieceStyles);

      try {
        const u = new URL(location.href);
        u.searchParams.delete('room');
        history.replaceState(null, '', u.toString());
      } catch (_) {}

      if (restartLocal) {
        this.startNewGame();
      }
    }

    async _sendOnlineAction(payload) {
      if (!this.onlineRoom) return null;
      try {
        const res = await fetch('../api/rooms/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            code: this.onlineRoom.code,
            token: this.onlineToken
          }, payload))
        });
        const data = await res.json();
        if (!res.ok) {
          this.showToast(data.error || '操作失败');
          return null;
        }
        return data;
      } catch (_) {
        this.showToast('网络波动，请稍后再试');
        return null;
      }
    }

    async _rollDiceOnline() {
      if (this.busy || !this.onlineRoom) return;
      this.busy = true;
      this.dom.btnRollDice.disabled = true;
      const res = await this._sendOnlineAction({ action: 'roll' });
      if (!res) {
        this.busy = false;
        this._updateHud();
      }
      // 成功时由 SSE 广播驱动骰子动画并解除 busy
    }

    async _executeMoveOnline(planeIdx) {
      if (this.busy || !this.onlineRoom) return;
      this.busy = true;
      this.movablePlanes = [];
      this.renderer.syncState(this.state, []);
      const res = await this._sendOnlineAction({ action: 'move', planeIdx });
      if (!res) {
        this.busy = false;
        this._applyOnlineSnapshot(this.onlineRoom);
      }
    }

    _requestOnlineRematch() {
      if (!this.onlineRoom) return;
      if (this.onlineRoom.yourSeat < 0 && !this.onlineRoom.isHost) {
        return this.showToast('旁观模式不可重开');
      }
      this._sendOnlineAction({ action: 'rematch' });
    }

    async _handleOnlineUpdate(room) {
      if (this.mode !== 'online' || !this.onlineRoom || room.code !== this.onlineRoom.code) return;
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }

      const fast = this.prefs.speed === 'fast';

      // 1. 若有新掷骰事件，先播放同步骰子动画
      if (room.lastRoll && room.lastRoll.seq > this.lastHandledRollSeq) {
        this.lastHandledRollSeq = room.lastRoll.seq;
        this.busy = true;
        this.sound.playDiceRoll();
        this.dom.diceFace.classList.add('rolling');
        this.dom.btnRollDice.disabled = true;

        const rollDuration = fast ? 260 : 380;
        const tickId = setInterval(() => {
          this.dom.diceFace.dataset.val = String(1 + Math.floor(Math.random() * 6));
        }, 60);
        await new Promise((r) => setTimeout(r, rollDuration));
        clearInterval(tickId);

        this.dom.diceFace.classList.remove('rolling');
        this.dom.diceFace.dataset.val = String(room.lastRoll.value);
        this.sound.playDiceLand(room.lastRoll.value);
        if (room.lastRoll.skipped && room.lastAction) {
          this.showToast(room.lastAction);
        }
      }

      // 2. 若有新飞行移动事件，逐段播放同步起飞/跳跃/飞跃动画
      if (room.lastMove && room.lastMove.seq > this.lastHandledMoveSeq) {
        this.lastHandledMoveSeq = room.lastMove.seq;
        const sim = room.lastMove;
        if (this.state && Array.isArray(sim.pathSteps) && sim.pathSteps.length > 0) {
          this.busy = true;
          this.movablePlanes = [];
          this.renderer.syncState(this.state, []);

          let curStep = sim.fromStep;
          const pid = sim.playerId;
          const planeIdx = sim.planeIdx;
          if (this.state.seats[pid]) {
            this.state.seats[pid].planes[planeIdx] = curStep;
          }

          for (const seg of sim.pathSteps) {
            const fromCoord = getCoordForStep(pid, planeIdx, curStep);
            const toCoord = getCoordForStep(pid, planeIdx, seg.step);
            const dur = seg.mode === 'fly'
              ? (fast ? 240 : 380)
              : (seg.mode === 'jump' ? (fast ? 160 : 250) : (fast ? 85 : 130));

            if (seg.mode === 'takeoff') this.sound.playTakeoff();
            else if (seg.mode === 'fly') this.sound.playSuperFly();
            else if (seg.mode === 'jump') this.sound.playJump();
            else this.sound.playHop();

            this.renderer.setAnim({
              playerId: pid,
              planeIdx,
              fromCoord,
              toCoord,
              mode: seg.mode,
              start: performance.now(),
              duration: dur
            });
            await new Promise((r) => setTimeout(r, dur));
            curStep = seg.step;
            if (this.state.seats[pid]) {
              this.state.seats[pid].planes[planeIdx] = curStep;
            }
          }
          this.renderer.setAnim(null);

          if (sim.captures && sim.captures.length > 0) {
            this.sound.playCapture();
          } else if (sim.finished) {
            this.sound.playFinish();
          }
          if (room.lastAction) {
            this.showToast(room.lastAction);
          }
        }
      } else if (room.lastAction && room.lastAction !== this.lastHandledAction) {
        this.showToast(room.lastAction);
      }

      this.lastHandledAction = room.lastAction || '';
      this.busy = false;
      this._applyOnlineSnapshot(room);

      if (room.phase === 'GAMEOVER' && room.winner >= 0 && this.lastRecordedVictorySeq !== room.seq) {
        this.lastRecordedVictorySeq = room.seq;
        this._handleVictory(room.winner, true);
        return;
      }

      if (room.phase !== 'GAMEOVER') {
        this.dom.modalResult.classList.add('hidden');
      }

      // 若轮到本机玩家选机且仅有唯一等价走法，自动移动提升节奏
      if (room.started && room.phase === 'MOVE' && room.yourSeat === room.currentPlayer && this.movablePlanes.length > 0) {
        const myPlanes = this.state.seats[room.currentPlayer].planes;
        const uniqueSteps = new Set(this.movablePlanes.map((idx) => myPlanes[idx]));
        if (uniqueSteps.size === 1) {
          const autoIdx = this.movablePlanes[0];
          const snapSeq = room.seq;
          setTimeout(() => {
            if (this.mode === 'online' && this.onlineRoom && this.onlineRoom.seq === snapSeq && !this.busy) {
              this._executeMoveOnline(autoIdx);
            }
          }, fast ? 180 : 280);
          return;
        }
      }

      this._scheduleOnlineHostAi();
    }

    _applyOnlineSnapshot(room) {
      this.onlineRoom = room;
      const styles = room.seats.map((s) => s.pieceStyle || 'glaze_plane');
      this.renderer.setPieceStyles(styles);

      this.state = {
        seats: room.seats.map((s) => Object.assign({}, s, { planes: s.planes.slice() })),
        activeOrder: room.activeOrder.slice(),
        currentPlayer: room.currentPlayer,
        diceValue: room.diceValue,
        consecutiveSixes: room.consecutiveSixes,
        phase: room.phase,
        winner: room.winner,
        rankings: room.rankings.slice(),
        turnCount: room.turnCount,
        lastMovedPlane: room.lastMovedPlane
      };

      if (room.diceValue >= 1 && room.diceValue <= 6) {
        this.dom.diceFace.dataset.val = String(room.diceValue);
      }

      if (room.started && room.phase === 'MOVE' && room.yourSeat === room.currentPlayer) {
        this.movablePlanes = getMovablePlanes(this.state, room.currentPlayer, room.diceValue, room.easyTakeoff);
      } else {
        this.movablePlanes = [];
      }

      this.renderer.syncState(this.state, this.movablePlanes);
      this._updateOnlineRoomBar();
      this._updateHud();
      if (!this.dom.modalPieces.classList.contains('hidden')) {
        this._renderPiecesModal();
      }
    }

    _updateOnlineRoomBar() {
      if (this.mode !== 'online' || !this.onlineRoom) {
        this.dom.onlineRoomBar.classList.add('hidden');
        return;
      }
      const rm = this.onlineRoom;
      const humanCount = rm.seats.filter((s) => s.type === 'human').length;
      this.dom.onlineRoomBar.classList.remove('hidden');
      this.dom.onlineRoomBadge.textContent = `房间 #${rm.code}`;

      let roleText = '';
      if (rm.yourSeat >= 0) {
        roleText = `你是 ${PLAYERS[rm.yourSeat].name}${rm.isHost ? ' · 房主' : ''}`;
      } else {
        roleText = '旁观模式';
      }
      if (!rm.started) {
        roleText += ` · 已入席 ${humanCount}/4`;
      }
      if (rm.spectatorCount > 0) {
        roleText += ` · ${rm.spectatorCount}人观战`;
      }
      this.dom.onlineRoleText.textContent = roleText;

      const showHostStart = rm.isHost && !rm.started;
      this.dom.btnHostStartHuman.classList.toggle('hidden', !(showHostStart && humanCount >= 2));
      this.dom.btnHostStartAi.classList.toggle('hidden', !showHostStart);
    }

    _scheduleOnlineHostAi() {
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      if (this.mode !== 'online' || !this.onlineRoom || !this.onlineRoom.started || !this.onlineRoom.isHost) return;
      if (this.onlineRoom.phase === 'GAMEOVER' || this.busy) return;
      const curSeat = this.state.seats[this.state.currentPlayer];
      if (!curSeat || curSeat.type !== 'ai') return;

      const delay = this.prefs.speed === 'fast' ? 320 : 520;
      const snapSeq = this.onlineRoom.seq;
      this.aiTimer = setTimeout(() => {
        if (this.mode !== 'online' || !this.onlineRoom || this.onlineRoom.seq !== snapSeq || this.busy) return;
        if (this.state.phase === 'ROLL') {
          this._sendOnlineAction({ action: 'roll' });
        } else if (this.state.phase === 'MOVE') {
          const best = chooseBestAIMove(this.state, this.state.currentPlayer, this.state.diceValue, this.onlineRoom.easyTakeoff);
          if (best >= 0) {
            this._sendOnlineAction({ action: 'move', planeIdx: best });
          }
        }
      }, delay);
    }

    _applyPresetSeats(preset) {
      const profiles = this.familyData.profiles || [];
      const p0 = profiles[0] ? profiles[0].id : '';
      const p1 = profiles[1] ? profiles[1].id : p0;
      if (preset === '1p3ai') {
        this.draftSeats = [
          { type: 'human', profileId: p0 },
          { type: 'ai', profileId: '' },
          { type: 'ai', profileId: '' },
          { type: 'ai', profileId: '' }
        ];
      } else if (preset === '2p2ai') {
        this.draftSeats = [
          { type: 'human', profileId: p0 },
          { type: 'ai', profileId: '' },
          { type: 'human', profileId: p1 },
          { type: 'ai', profileId: '' }
        ];
      } else {
        this.draftSeats = [
          { type: 'human', profileId: p0 },
          { type: 'human', profileId: p1 },
          { type: 'human', profileId: '' },
          { type: 'human', profileId: '' }
        ];
      }
      this._renderSeatConfigList();
    }

    _renderSeatConfigList() {
      const profiles = this.familyData.profiles || [];
      this.dom.seatConfigList.innerHTML = '';
      PLAYERS.forEach((pl, i) => {
        const cfg = this.draftSeats[i];
        const row = document.createElement('div');
        row.className = 'seat-cfg-row';

        const profileOpts = `<option value="">默认阵营名</option>` +
          profiles.map((p) => `<option value="${p.id}"${cfg.profileId === p.id ? ' selected' : ''}>${this._esc(p.name)}</option>`).join('');

        row.innerHTML = `
          <div class="seat-cfg-color"><span class="color-dot" style="background:${pl.color};"></span>${pl.name}</div>
          <select class="wood-select seat-type-sel">
            <option value="human"${cfg.type === 'human' ? ' selected' : ''}>真人</option>
            <option value="ai"${cfg.type === 'ai' ? ' selected' : ''}>电脑 AI</option>
            <option value="off"${cfg.type === 'off' ? ' selected' : ''}>关闭</option>
          </select>
          <select class="wood-select seat-prof-sel"${cfg.type !== 'human' ? ' disabled' : ''}>${profileOpts}</select>
        `;
        const typeSel = row.querySelector('.seat-type-sel');
        const profSel = row.querySelector('.seat-prof-sel');
        typeSel.addEventListener('change', () => {
          cfg.type = typeSel.value;
          profSel.disabled = cfg.type !== 'human';
        });
        profSel.addEventListener('change', () => {
          cfg.profileId = profSel.value;
        });
        this.dom.seatConfigList.appendChild(row);
      });
    }

    startNewGame() {
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      this.busy = false;
      this.movablePlanes = [];
      this.renderer.setAnim(null);
      this.renderer.setPieceStyles(this.prefs.pieceStyles);
      this.dom.modalResult.classList.add('hidden');
      this.dom.onlineRoomBar.classList.add('hidden');

      const configs = this.prefs.seats.map((s, i) => {
        const pl = PLAYERS[i];
        let name = pl.name;
        if (s.type === 'human' && s.profileId) {
          const prof = this._getProfile(s.profileId);
          if (prof) name = `${prof.name}(${pl.short})`;
        } else if (s.type === 'ai') {
          name = `${pl.name}·AI`;
        }
        return { type: s.type, name, profileId: s.type === 'human' ? s.profileId : null };
      });

      this.state = createInitialState(configs);
      this.renderer.syncState(this.state, []);
      this._updateHud();
      this._scheduleAiIfNeeded();
    }

    _scheduleAiIfNeeded() {
      if (this.mode === 'online') return;
      if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
      if (!this.state || this.state.phase === 'GAMEOVER' || this.busy) return;
      const seat = this.state.seats[this.state.currentPlayer];
      if (seat.type !== 'ai') return;

      const delay = this.prefs.speed === 'fast' ? 320 : 540;
      this.aiTimer = setTimeout(() => {
        if (!this.state || this.state.phase === 'GAMEOVER' || this.busy || this.mode === 'online') return;
        if (this.state.phase === 'ROLL') {
          this._rollDice();
        } else if (this.state.phase === 'MOVE') {
          const best = chooseBestAIMove(this.state, this.state.currentPlayer, this.state.diceValue, this.prefs.easyTakeoff);
          if (best >= 0) this._executeMove(best);
          else this._advanceTurn(false);
        }
      }, delay);
    }

    _rollDice() {
      if (this.busy || !this.state || this.state.phase !== 'ROLL') return;
      this.busy = true;
      this.sound.playDiceRoll();
      this.dom.diceFace.classList.add('rolling');
      this.dom.btnRollDice.disabled = true;

      const rollDuration = this.prefs.speed === 'fast' ? 340 : 520;
      const tickId = setInterval(() => {
        this.dom.diceFace.dataset.val = String(1 + Math.floor(Math.random() * 6));
      }, 65);

      setTimeout(() => {
        clearInterval(tickId);
        this.dom.diceFace.classList.remove('rolling');
        const val = 1 + Math.floor(Math.random() * 6);
        this.state.diceValue = val;
        this.state.turnCount++;
        this.dom.diceFace.dataset.val = String(val);
        this.sound.playDiceLand(val);

        if (val === 6) this.state.consecutiveSixes++;
        else this.state.consecutiveSixes = 0;

        const seat = this.state.seats[this.state.currentPlayer];

        if (this.state.consecutiveSixes >= 3) {
          this.showToast(`${seat.name} 连掷三次 6 点，本回合轮空！`);
          this.busy = false;
          this._advanceTurn(false);
          return;
        }

        const movable = getMovablePlanes(this.state, this.state.currentPlayer, val, this.prefs.easyTakeoff);
        this.movablePlanes = movable;

        if (movable.length === 0) {
          this.showToast(`${seat.name} 掷出 ${val} 点，无可移动战机`);
          this.busy = false;
          this._advanceTurn(false);
          return;
        }

        this.state.phase = 'MOVE';
        this.busy = false;
        this.renderer.syncState(this.state, movable);
        this._updateHud();

        const uniqueSteps = new Set(movable.map((idx) => seat.planes[idx]));
        if (seat.type === 'human' && uniqueSteps.size === 1) {
          setTimeout(() => {
            if (this.state && this.state.phase === 'MOVE' && !this.busy && this.mode === 'local') {
              this._executeMove(movable[0]);
            }
          }, this.prefs.speed === 'fast' ? 200 : 320);
        } else {
          this._scheduleAiIfNeeded();
        }
      }, rollDuration);
    }

    _onCanvasTap(e) {
      if (this.busy || !this.state || this.state.phase !== 'MOVE') return;
      if (this.mode === 'online') {
        if (!this.onlineRoom || !this.onlineRoom.started || this.onlineRoom.yourSeat !== this.state.currentPlayer) return;
        const rect = this.canvas.getBoundingClientRect();
        const hitPlane = this.renderer.hitTestMovablePlane(e.clientX - rect.left, e.clientY - rect.top);
        if (hitPlane >= 0) {
          this._executeMoveOnline(hitPlane);
        }
        return;
      }

      const seat = this.state.seats[this.state.currentPlayer];
      if (seat.type !== 'human') return;

      const rect = this.canvas.getBoundingClientRect();
      const hitPlane = this.renderer.hitTestMovablePlane(e.clientX - rect.left, e.clientY - rect.top);
      if (hitPlane >= 0) {
        this._executeMove(hitPlane);
      }
    }

    async _executeMove(planeIdx) {
      if (this.busy || !this.state || this.state.phase !== 'MOVE') return;
      const pid = this.state.currentPlayer;
      const sim = simulateMove(this.state, pid, planeIdx, this.state.diceValue, this.prefs.easyTakeoff);
      if (!sim) return;

      this.busy = true;
      this.movablePlanes = [];
      this.renderer.syncState(this.state, []);

      let curStep = sim.fromStep;
      const fast = this.prefs.speed === 'fast';
      for (const seg of sim.pathSteps) {
        const fromCoord = getCoordForStep(pid, planeIdx, curStep);
        const toCoord = getCoordForStep(pid, planeIdx, seg.step);
        const dur = seg.mode === 'fly'
          ? (fast ? 260 : 420)
          : (seg.mode === 'jump' ? (fast ? 180 : 280) : (fast ? 95 : 145));

        if (seg.mode === 'takeoff') this.sound.playTakeoff();
        else if (seg.mode === 'fly') this.sound.playSuperFly();
        else if (seg.mode === 'jump') this.sound.playJump();
        else this.sound.playHop();

        this.renderer.setAnim({
          playerId: pid,
          planeIdx,
          fromCoord,
          toCoord,
          mode: seg.mode,
          start: performance.now(),
          duration: dur
        });

        await new Promise((r) => setTimeout(r, dur));
        curStep = seg.step;
        this.state.seats[pid].planes[planeIdx] = curStep;
      }

      this.renderer.setAnim(null);
      const outcome = applyMove(this.state, sim);

      if (sim.captures.length > 0) {
        this.sound.playCapture();
        this.showToast(`${this.state.seats[pid].name} 击落 ${sim.captures.length} 架敌机！`);
      } else if (sim.finished) {
        this.sound.playFinish();
        this.showToast(`${this.state.seats[pid].name} 一架战机凯旋归航！`);
      } else if (sim.events.length > 0) {
        this.showToast(`${this.state.seats[pid].name} · ${sim.events.join(' + ')}`);
      }

      this.renderer.syncState(this.state, []);
      this.busy = false;

      if (outcome.gameOver) {
        this._handleVictory(outcome.winner, false);
        return;
      }

      this._advanceTurn(sim.bonusTurn);
    }

    _advanceTurn(bonusTurn) {
      if (!this.state || this.state.phase === 'GAMEOVER') return;
      if (!bonusTurn) {
        this.state.currentPlayer = getNextActivePlayer(this.state, this.state.currentPlayer);
        this.state.consecutiveSixes = 0;
      } else {
        this.showToast(`${this.state.seats[this.state.currentPlayer].name} 掷出 6 点，再掷一次！`);
      }
      this.state.phase = 'ROLL';
      this.movablePlanes = [];
      this.renderer.syncState(this.state, []);
      this._updateHud();
      this._scheduleAiIfNeeded();
    }

    _handleVictory(winnerId, isOnline) {
      const winSeat = this.state.seats[winnerId];
      this.sound.playVictory();
      this.dom.resultTitle.textContent = `${winSeat.name} 夺魁！`;
      this.dom.resultSubtitle.textContent = `历经 ${this.state.turnCount} 次掷骰，四机全部凯旋归航`;

      const updates = [];
      let xpText = '';

      if (isOnline && this.onlineRoom) {
        const mySeatIdx = this.onlineRoom.yourSeat;
        if (mySeatIdx >= 0) {
          const mySeat = this.state.seats[mySeatIdx];
          if (mySeat && mySeat.profileId) {
            const isWin = mySeatIdx === winnerId;
            const delta = isWin ? 35 : 10;
            updates.push({ id: mySeat.profileId, xpDelta: delta, ludoWin: isWin, ludoGame: true });
            xpText = `${mySeat.name} +${delta} 段位积分`;
          }
        }
      } else {
        this.state.seats.forEach((seat) => {
          if (seat.type === 'human' && seat.profileId) {
            const isWin = seat.id === winnerId;
            const delta = isWin ? 35 : 10;
            updates.push({ id: seat.profileId, xpDelta: delta, ludoWin: isWin, ludoGame: true });
            if (isWin) xpText = `${winSeat.name} +${delta} 段位积分`;
          }
        });
      }

      if (xpText) {
        this.dom.resultXpReward.textContent = xpText;
        this.dom.resultXpReward.classList.remove('hidden');
      } else {
        this.dom.resultXpReward.classList.add('hidden');
      }

      if (updates.length > 0 && location.protocol !== 'file:') {
        fetch('../api/family/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameType: 'ludo', profileUpdates: updates })
        }).catch(() => {});
      }

      this._updateHud();
      setTimeout(() => this.dom.modalResult.classList.remove('hidden'), 460);
    }

    _updateHud() {
      if (!this.state) return;
      const isOnline = this.mode === 'online' && Boolean(this.onlineRoom);
      const curStyles = this._getCurrentPieceStyles();

      if (isOnline) {
        const rm = this.onlineRoom;
        const ruleTxt = rm.easyTakeoff ? '5/6 点起飞' : '仅 6 点起飞';
        this.dom.modeSummaryText.textContent = `局域网联机 #${rm.code} · ${ruleTxt}`;
      } else {
        const activeCount = this.state.activeOrder.length;
        this.dom.modeSummaryText.textContent = `${activeCount} 方竞渡 · ${this.prefs.easyTakeoff ? '5/6 点起飞' : '仅 6 点起飞'}`;
      }

      this.dom.playersHudGrid.innerHTML = '';
      this.state.seats.forEach((seat, i) => {
        const pl = PLAYERS[i];
        const doneCount = seat.planes.filter((st) => st >= FINISH_STEP).length;
        const isInactive = seat.type === 'off' || seat.type === 'empty';
        const isCurrent = this.state.currentPlayer === i && this.state.phase !== 'GAMEOVER' && (!isOnline || this.onlineRoom.started);
        const card = document.createElement('div');
        card.className = `ludo-player-card${isInactive ? ' off' : ''}${isCurrent ? ' active' : ''}`;
        card.title = isOnline ? '点击更换己方棋子样式' : '点击自定义该阵营棋子样式';
        const pipsHtml = seat.planes.map((st) => `<span class="lp-pip${st >= FINISH_STEP ? ' done' : ''}"></span>`).join('');
        const iconUrl = window.LudoBoardRenderer.getPiecePreviewDataURL(curStyles[i], i, 24);

        let metaTxt = `归航 ${doneCount}/4`;
        if (seat.type === 'off') metaTxt = '未参战';
        else if (seat.type === 'empty') metaTxt = '空位待入席';
        else if (isOnline && seat.type === 'human' && !seat.online) metaTxt = '离线中';

        const selfTag = (isOnline && this.onlineRoom.yourSeat === i) ? ' · 我' : '';
        card.innerHTML = `
          <div class="lp-head">
            <img class="lp-token-preview" src="${iconUrl}" alt="${pl.name}" />
            <span class="lp-name">${this._esc(seat.name)}${selfTag}</span>
          </div>
          <div class="lp-meta">
            <span>${metaTxt}</span>
            <div class="lp-pips">${pipsHtml}</div>
          </div>
        `;
        card.addEventListener('click', () => {
          this.sound.playUiTap();
          const target = (isOnline && this.onlineRoom.yourSeat >= 0) ? String(this.onlineRoom.yourSeat) : String(i);
          this._openPiecesModal(target);
        });
        this.dom.playersHudGrid.appendChild(card);
      });

      const curSeat = this.state.seats[this.state.currentPlayer] || this.state.seats[0];
      const curPl = PLAYERS[this.state.currentPlayer] || PLAYERS[0];
      this.dom.turnColorDot.style.background = curPl.color;
      this.dom.turnPlayerLabel.textContent = curSeat.name;

      if (isOnline && !this.onlineRoom.started) {
        const humanCount = this.onlineRoom.seats.filter((s) => s.type === 'human').length;
        this.dom.turnPromptText.textContent = this.onlineRoom.isHost
          ? (humanCount >= 2 ? '可点上方「直接开局」或「补位AI开局」' : '等待家人加入，或点上方「补位AI开局」')
          : '已入席，等待房主开启竞渡...';
        this.dom.btnRollDice.disabled = true;
        this.dom.btnRollDice.classList.remove('ready');
        this.dom.diceBtnText.textContent = '待开局';
        return;
      }

      const isMyTurn = isOnline
        ? (this.onlineRoom.yourSeat === this.state.currentPlayer && this.state.phase !== 'GAMEOVER')
        : (curSeat.type === 'human' && this.state.phase !== 'GAMEOVER');

      if (this.state.phase === 'GAMEOVER') {
        this.dom.turnPromptText.textContent = '本局已收官，点击重开再来一局';
        this.dom.btnRollDice.disabled = true;
        this.dom.btnRollDice.classList.remove('ready');
      } else if (this.state.phase === 'ROLL') {
        this.dom.turnPromptText.textContent = isMyTurn
          ? '轮到你了！点击右侧骰子掷点'
          : (curSeat.type === 'ai' ? '电脑正在掷骰...' : `等待 ${curSeat.name} 掷骰...`);
        this.dom.btnRollDice.disabled = !isMyTurn || this.busy;
        this.dom.btnRollDice.classList.toggle('ready', isMyTurn && !this.busy);
        this.dom.diceBtnText.textContent = '掷骰子';
      } else {
        this.dom.turnPromptText.textContent = isMyTurn
          ? `掷出 ${this.state.diceValue} 点 · 请点击高亮战机`
          : `${curSeat.name} 掷出 ${this.state.diceValue} 点，正在选机...`;
        this.dom.btnRollDice.disabled = true;
        this.dom.btnRollDice.classList.remove('ready');
        this.dom.diceBtnText.textContent = `${this.state.diceValue} 点`;
      }
    }

    _esc(s) {
      return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    showToast(msg) {
      this.dom.toastBanner.textContent = msg;
      this.dom.toastBanner.classList.add('visible');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.dom.toastBanner.classList.remove('visible'), 2200);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.ludoApp = new LudoApp();
  });
})();
