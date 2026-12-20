/**
 * 雅韵五子棋 V2 - 物理建模声学音效与四境古风雅乐合成引擎
 * 特性：
 * - 独立「落子音效音量」与「背景雅乐音量」无级调节
 * - 四款意境雅乐：茶庭筝韵 / 幽谷琴思 / 竹林风铃 / 雨打芭蕉
 * - 水晶高频晶石泛音、榧木腔体共鸣、杀棋预警琴音与段位晋升礼乐
 */
(function (global) {
  'use strict';

  const BGM_TRACKS = [
    { id: 'guzheng_garden', name: '茶庭筝韵', desc: '清雅五声古筝与低音古琴对答' },
    { id: 'guqin_meditation', name: '幽谷琴思', desc: '沉静深远古琴散音与空灵泛音' },
    { id: 'bamboo_chimes', name: '竹林风铃', desc: '微风拂竹与玉石风铃清脆偶鸣' },
    { id: 'rain_banana', name: '雨打芭蕉', desc: '江南庭院细雨轻滴与远琴余韵' }
  ];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.reverbNode = null;
      this.noiseBuffer = null;
      this.longNoiseBuffer = null;

      this.sfxEnabled = true;
      this.bgmEnabled = false;
      this.sfxVolume = 0.90;
      this.bgmVolume = 0.50;
      this.bgmTrack = 'guzheng_garden';
      this.unlocked = false;

      this._bgmTimer = null;
      this._ambientNodes = []; // 持续风声/雨声节点
      this._lastTickTime = 0;

      this._bindUnlockListeners();
    }

    _bindUnlockListeners() {
      const unlock = () => {
        this.ensureContext();
      };
      ['pointerdown', 'touchstart', 'touchend', 'click'].forEach((evt) => {
        window.addEventListener(evt, unlock, { passive: true, capture: true });
      });

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this._stopBgmLoop();
        } else if (this.bgmEnabled && this.ctx && this.ctx.state === 'running') {
          this._startBgmLoop();
        }
      });
    }

    ensureContext() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.95;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume * 0.48;

        this.reverbNode = this._createTeaRoomReverb(1.65, 2.5);
        const reverbWet = this.ctx.createGain();
        reverbWet.gain.value = 0.24;
        this.reverbNode.connect(reverbWet);
        reverbWet.connect(this.masterGain);

        this.bgmGain.connect(this.masterGain);
        this.bgmGain.connect(this.reverbNode);

        this.noiseBuffer = this._createNoiseBuffer(0.35);
        this.longNoiseBuffer = this._createPinkNoiseBuffer(4.0);
      }

      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().then(() => {
          if (this.bgmEnabled) this._startBgmLoop();
        }).catch(() => {});
      }

      if (!this.unlocked && this.ctx) {
        try {
          const buf = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          src.connect(this.ctx.destination);
          src.start(0);
          this.unlocked = true;
          if (this.bgmEnabled && this.ctx.state === 'running') {
            this._startBgmLoop();
          }
        } catch (_) {}
      }

      return this.ctx;
    }

    _createNoiseBuffer(seconds) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const buffer = this.ctx.createBuffer(1, len, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    /**
     * 生成柔和粉红噪声缓冲（用于自然竹林微风与江南细雨环境声，无缝循环）
     */
    _createPinkNoiseBuffer(seconds) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * seconds);
      const buffer = this.ctx.createBuffer(1, len, rate);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
      // 首尾交叉淡化消除循环接缝
      const fadeLen = Math.floor(rate * 0.15);
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        data[i] = data[i] * t + data[len - fadeLen + i] * (1 - t);
      }
      return buffer;
    }

    _createTeaRoomReverb(durationSec, decayRate) {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * durationSec);
      const impulse = this.ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const channel = impulse.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1 - t, decayRate);
          channel[i] = (Math.random() * 2 - 1) * env * 0.55;
        }
      }
      const convolver = this.ctx.createConvolver();
      convolver.buffer = impulse;
      return convolver;
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = Boolean(enabled);
    }

    setSfxVolume(vol) {
      this.sfxVolume = Math.max(0, Math.min(1, Number(vol)));
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
      }
    }

    setBgmEnabled(enabled) {
      this.bgmEnabled = Boolean(enabled);
      if (this.bgmEnabled) {
        this.ensureContext();
        this._startBgmLoop();
      } else {
        this._stopBgmLoop();
      }
    }

    setBgmVolume(vol) {
      this.bgmVolume = Math.max(0, Math.min(1, Number(vol)));
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.bgmVolume * 0.48, this.ctx.currentTime, 0.05);
      }
    }

    setBgmTrack(trackId) {
      if (!BGM_TRACKS.some((t) => t.id === trackId)) return;
      const changed = this.bgmTrack !== trackId;
      this.bgmTrack = trackId;
      if (changed && this.bgmEnabled) {
        this._startBgmLoop();
      }
    }

    /**
     * 云子或天然水晶落于榧木/紫檀/青玉棋盘声
     */
    playStoneClack(color, isCrystal) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const pitchVar = 0.965 + Math.random() * 0.07;
      const toneShift = color === 1 ? 0.97 : 1.03;
      const mul = pitchVar * toneShift;

      if (this.noiseBuffer) {
        const clickSrc = ctx.createBufferSource();
        clickSrc.buffer = this.noiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime((isCrystal ? 3450 : 2950) * mul, now);
        bp.Q.value = isCrystal ? 4.2 : 3.2;

        const clickEnv = ctx.createGain();
        clickEnv.gain.setValueAtTime(0.001, now);
        clickEnv.gain.linearRampToValueAtTime(0.68, now + 0.0012);
        clickEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.014);

        clickSrc.connect(bp);
        bp.connect(clickEnv);
        clickEnv.connect(this.sfxGain);
        clickEnv.connect(this.reverbNode);

        clickSrc.start(now);
        clickSrc.stop(now + 0.02);
      }

      if (isCrystal) {
        const cryOsc = ctx.createOscillator();
        cryOsc.type = 'sine';
        cryOsc.frequency.setValueAtTime(4680 * mul, now);
        cryOsc.frequency.exponentialRampToValueAtTime(3820 * mul, now + 0.028);

        const cryGain = ctx.createGain();
        cryGain.gain.setValueAtTime(0.001, now);
        cryGain.gain.linearRampToValueAtTime(0.16, now + 0.001);
        cryGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.034);

        cryOsc.connect(cryGain);
        cryGain.connect(this.sfxGain);
        cryGain.connect(this.reverbNode);
        cryOsc.start(now);
        cryOsc.stop(now + 0.038);
      }

      const knockOsc = ctx.createOscillator();
      knockOsc.type = 'triangle';
      knockOsc.frequency.setValueAtTime(760 * mul, now);
      knockOsc.frequency.exponentialRampToValueAtTime(430 * mul, now + 0.036);

      const knockGain = ctx.createGain();
      knockGain.gain.setValueAtTime(0.001, now);
      knockGain.gain.linearRampToValueAtTime(0.46, now + 0.0015);
      knockGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      knockOsc.connect(knockGain);
      knockGain.connect(this.sfxGain);
      knockGain.connect(this.reverbNode);
      knockOsc.start(now);
      knockOsc.stop(now + 0.05);

      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'sine';
      bodyOsc.frequency.setValueAtTime(210 * mul, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(128 * mul, now + 0.062);

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.001, now);
      bodyGain.gain.linearRampToValueAtTime(0.54, now + 0.002);
      bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(this.sfxGain);
      bodyOsc.start(now);
      bodyOsc.stop(now + 0.08);
    }

    playAimTick() {
      if (!this.sfxEnabled) return;
      const perfNow = performance.now();
      if (perfNow - this._lastTickTime < 45) return;
      this._lastTickTime = perfNow;

      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1080, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.012);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.014);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.016);
    }

    playUiTap() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.032);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.042);
    }

    playCrystalChime() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      [1760, 2637.02].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.035);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, now + i * 0.035);
        g.gain.linearRampToValueAtTime(0.13 - i * 0.03, now + i * 0.035 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.035 + 0.34);

        osc.connect(g);
        g.connect(this.sfxGain);
        if (this.reverbNode) g.connect(this.reverbNode);
        osc.start(now + i * 0.035);
        osc.stop(now + i * 0.035 + 0.36);
      });
    }

    /**
     * 杀棋预警温和提醒音（低音古琴轻拨双音）
     */
    playThreatAlert() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this._pluckGuzhengNote(246.94, now + 0.06, 0.14, 0.75, this.sfxGain, true);
      this._pluckGuzhengNote(329.63, now + 0.16, 0.15, 0.90, this.sfxGain, true);
    }

    /**
     * 段位晋升金钟古筝礼乐
     */
    playRankUp() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [293.66, 369.99, 440.00, 587.33, 739.99, 880.00, 1174.66];
      notes.forEach((f, i) => {
        this._pluckGuzhengNote(f, now + i * 0.075, 0.22, 1.8, this.sfxGain, true);
      });
    }

    playUndo() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.075);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    playForbidden() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      [0, 0.09].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx === 0 ? 240 : 195, now + offset);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.075);
        osc.connect(g);
        g.connect(this.sfxGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.08);
      });
    }

    playHint() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this._pluckGuzhengNote(587.33, now, 0.24, 1.1, this.sfxGain, true);
      this._pluckGuzhengNote(880.00, now + 0.08, 0.20, 1.3, this.sfxGain, true);
    }

    playGameStart() {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [293.66, 440.00, 587.33];
      notes.forEach((freq, i) => {
        this._pluckGuzhengNote(freq, now + i * 0.085, 0.20, 1.25, this.sfxGain, true);
      });
    }

    playGameOver(celebratory) {
      if (!this.sfxEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      if (celebratory) {
        const scale = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99, 880.00];
        scale.forEach((freq, i) => {
          const t = now + i * 0.062;
          const vol = i === scale.length - 1 ? 0.30 : 0.18;
          const dur = i === scale.length - 1 ? 2.4 : 1.4;
          this._pluckGuzhengNote(freq, t, vol, dur, this.sfxGain, true);
        });
      } else {
        const notes = [440.00, 369.99, 329.63, 293.66];
        notes.forEach((freq, i) => {
          this._pluckGuzhengNote(freq, now + i * 0.18, 0.18, 1.8, this.sfxGain, true);
        });
      }
    }

    _pluckGuzhengNote(freq, startTime, volume, duration, destGain, sendReverb) {
      const ctx = this.ctx;
      if (!ctx) return;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq * 1.0018, startTime);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), startTime);
      filter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.32), startTime + duration * 0.78);
      filter.Q.value = 1.2;

      const mix1 = ctx.createGain();
      const mix2 = ctx.createGain();
      mix1.gain.value = 0.72;
      mix2.gain.value = 0.24;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0008, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc1.connect(mix1);
      osc2.connect(mix2);
      mix1.connect(filter);
      mix2.connect(filter);
      filter.connect(env);
      env.connect(destGain);
      if (sendReverb && this.reverbNode) {
        env.connect(this.reverbNode);
      }

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + 0.04);
      osc2.stop(startTime + duration + 0.04);
    }

    /**
     * 古琴空灵泛音 / 玉风铃清音
     */
    _playBellHarmonic(freq, startTime, volume, duration, destGain) {
      const ctx = this.ctx;
      if (!ctx) return;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq * 2.0, startTime);

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      g1.gain.value = 0.8;
      g2.gain.value = 0.2;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0008, startTime);
      env.gain.linearRampToValueAtTime(volume, startTime + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc1.connect(g1);
      osc2.connect(g2);
      g1.connect(env);
      g2.connect(env);
      env.connect(destGain);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + duration + 0.04);
      osc2.stop(startTime + duration + 0.04);
    }

    /**
     * 雨打芭蕉温润水滴轻响
     */
    _playRainDroplet(startTime) {
      const ctx = this.ctx;
      if (!ctx) return;
      const baseFreq = 520 + Math.random() * 880;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * 0.85, startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, startTime + 0.022);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, startTime);
      env.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.06, startTime + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0008, startTime + 0.045);

      osc.connect(env);
      env.connect(this.bgmGain);
      osc.start(startTime);
      osc.stop(startTime + 0.05);
    }

    /**
     * 启动背景古风四境雅乐
     */
    _startBgmLoop() {
      this._stopBgmLoop();
      if (!this.bgmEnabled || !this.ctx) return;

      const track = this.bgmTrack;

      // 若是「竹林风铃」或「雨打芭蕉」，铺设一层极柔和的自然微风/细雨环境底声
      if ((track === 'bamboo_chimes' || track === 'rain_banana') && this.longNoiseBuffer) {
        try {
          const noiseSrc = this.ctx.createBufferSource();
          noiseSrc.buffer = this.longNoiseBuffer;
          noiseSrc.loop = true;

          const filter = this.ctx.createBiquadFilter();
          if (track === 'bamboo_chimes') {
            filter.type = 'bandpass';
            filter.frequency.value = 380;
            filter.Q.value = 0.85;
          } else {
            filter.type = 'lowpass';
            filter.frequency.value = 1150;
          }

          const ambGain = this.ctx.createGain();
          ambGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
          ambGain.gain.linearRampToValueAtTime(track === 'rain_banana' ? 0.36 : 0.24, this.ctx.currentTime + 1.2);

          noiseSrc.connect(filter);
          filter.connect(ambGain);
          ambGain.connect(this.bgmGain);
          noiseSrc.start();
          this._ambientNodes.push(noiseSrc, ambGain);
        } catch (_) {}
      }

      if (track === 'guzheng_garden') {
        const scale = [146.83, 164.81, 185.00, 220.00, 246.94, 293.66, 329.63, 369.99, 440.00, 493.88, 587.33];
        const motifs = [
          [5, 7, 8, -1, 9, 8, 7, 5, -1, -1],
          [3, 5, 6, 7, -1, 5, 3, -1, 0, -1],
          [8, 9, 10, -1, 8, 7, 5, -1, 3, -1],
          [5, -1, 8, 7, -1, 6, 5, 3, -1, -1]
        ];
        let mIdx = 0, nIdx = 0;
        const step = () => {
          if (!this.bgmEnabled || this.bgmTrack !== track) return;
          if (this.ctx && this.ctx.state === 'running') {
            const deg = motifs[mIdx][nIdx];
            const now = this.ctx.currentTime;
            if (deg >= 0) {
              this._pluckGuzhengNote(scale[deg], now + 0.03, 0.30, 2.8, this.bgmGain, false);
              if (nIdx === 0) {
                this._pluckGuzhengNote(scale[deg >= 5 ? deg - 5 : 0], now + 0.04, 0.22, 3.6, this.bgmGain, false);
              }
            }
            nIdx++;
            if (nIdx >= motifs[mIdx].length) {
              nIdx = 0;
              mIdx = (mIdx + 1 + ((Math.random() * 2) | 0)) % motifs.length;
            }
          }
          this._bgmTimer = setTimeout(step, 820 + Math.random() * 340);
        };
        step();
      } else if (track === 'guqin_meditation') {
        // 幽谷琴思：低沉羽调五声 (A2, C3, D3, E3, G3, A3, C4, D4, E4) + 泛音
        const qinScale = [110.00, 130.81, 146.83, 164.81, 196.00, 220.00, 261.63, 293.66, 329.63];
        const phrases = [
          [0, 3, 5, -1, 4, 3, -1, -1],
          [2, 3, 6, 5, -1, 3, 0, -1],
          [5, 7, 8, -1, 5, 4, 2, -1]
        ];
        let pIdx = 0, nIdx = 0;
        const step = () => {
          if (!this.bgmEnabled || this.bgmTrack !== track) return;
          if (this.ctx && this.ctx.state === 'running') {
            const deg = phrases[pIdx][nIdx];
            const now = this.ctx.currentTime;
            if (deg >= 0) {
              this._pluckGuzhengNote(qinScale[deg], now + 0.04, 0.34, 4.2, this.bgmGain, false);
              if (Math.random() < 0.38) {
                this._playBellHarmonic(qinScale[deg] * 2, now + 0.45, 0.14, 2.8, this.bgmGain);
              }
            }
            nIdx++;
            if (nIdx >= phrases[pIdx].length) {
              nIdx = 0;
              pIdx = (pIdx + 1) % phrases.length;
            }
          }
          this._bgmTimer = setTimeout(step, 1350 + Math.random() * 550);
        };
        step();
      } else if (track === 'bamboo_chimes') {
        // 竹林风铃：高音五声玉风铃随机阵风轻响
        const chimeNotes = [880.00, 987.77, 1174.66, 1318.51, 1479.98, 1760.00];
        const step = () => {
          if (!this.bgmEnabled || this.bgmTrack !== track) return;
          if (this.ctx && this.ctx.state === 'running') {
            const now = this.ctx.currentTime;
            const count = 1 + ((Math.random() * 3) | 0);
            for (let i = 0; i < count; i++) {
              const f = chimeNotes[(Math.random() * chimeNotes.length) | 0];
              this._playBellHarmonic(f, now + i * (0.14 + Math.random() * 0.18), 0.15, 2.2, this.bgmGain);
            }
          }
          this._bgmTimer = setTimeout(step, 1400 + Math.random() * 1400);
        };
        step();
      } else if (track === 'rain_banana') {
        // 雨打芭蕉：零星芭蕉叶雨滴 + 偶发古琴远音
        const distantNotes = [196.00, 220.00, 261.63, 293.66, 329.63];
        let tick = 0;
        const step = () => {
          if (!this.bgmEnabled || this.bgmTrack !== track) return;
          if (this.ctx && this.ctx.state === 'running') {
            const now = this.ctx.currentTime;
            const drops = 1 + ((Math.random() * 3) | 0);
            for (let i = 0; i < drops; i++) {
              this._playRainDroplet(now + Math.random() * 0.45);
            }
            tick++;
            if (tick % 4 === 0) {
              const f = distantNotes[(Math.random() * distantNotes.length) | 0];
              this._pluckGuzhengNote(f, now + 0.1, 0.22, 3.6, this.bgmGain, false);
            }
          }
          this._bgmTimer = setTimeout(step, 520 + Math.random() * 380);
        };
        step();
      }
    }

    _stopBgmLoop() {
      if (this._bgmTimer) {
        clearTimeout(this._bgmTimer);
        this._bgmTimer = null;
      }
      if (this._ambientNodes.length > 0) {
        this._ambientNodes.forEach((node) => {
          try {
            if (node.stop) node.stop();
            node.disconnect();
          } catch (_) {}
        });
        this._ambientNodes = [];
      }
    }
  }

  SoundEngine.BGM_TRACKS = BGM_TRACKS;
  global.SoundEngine = SoundEngine;
})(window);
