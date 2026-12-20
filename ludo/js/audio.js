/**
 * 雅韵飞行棋 - 纯 Web Audio 合成音效与雅乐引擎（零外部音频文件）
 */
(function (global) {
  'use strict';

  class LudoSoundEngine {
    constructor() {
      this.ctx = null;
      this.sfxEnabled = true;
      this.bgmEnabled = false;
      this.bgmTimer = null;
      this.bgmStep = 0;
    }

    _ensureCtx() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setSfxEnabled(v) { this.sfxEnabled = Boolean(v); }

    setBgmEnabled(v) {
      this.bgmEnabled = Boolean(v);
      if (this.bgmEnabled) this._startBgm();
      else this._stopBgm();
    }

    _tone(freq, dur, type = 'sine', gainVal = 0.14, delay = 0) {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    playUiTap() { this._tone(620, 0.06, 'triangle', 0.09); }

    playDiceRoll() {
      if (!this.sfxEnabled) return;
      for (let i = 0; i < 6; i++) {
        this._tone(240 + Math.random() * 260, 0.045, 'square', 0.055, i * 0.065);
      }
    }

    playDiceLand(val) {
      if (val === 6) {
        this._tone(587.3, 0.12, 'triangle', 0.16, 0);
        this._tone(880, 0.22, 'sine', 0.18, 0.08);
      } else {
        this._tone(440, 0.09, 'triangle', 0.12, 0);
      }
    }

    playHop() { this._tone(520, 0.07, 'sine', 0.11); }

    playTakeoff() {
      this._tone(392, 0.11, 'triangle', 0.14, 0);
      this._tone(523.25, 0.12, 'triangle', 0.15, 0.08);
      this._tone(659.25, 0.2, 'sine', 0.16, 0.16);
    }

    playJump() {
      this._tone(523.25, 0.1, 'sine', 0.13, 0);
      this._tone(784, 0.18, 'sine', 0.15, 0.07);
    }

    playSuperFly() {
      if (!this.sfxEnabled) return;
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.32);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    playCapture() {
      this._tone(240, 0.14, 'sawtooth', 0.14, 0);
      this._tone(160, 0.22, 'triangle', 0.16, 0.08);
    }

    playFinish() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this._tone(f, 0.22, 'sine', 0.16, i * 0.09);
      });
    }

    playVictory() {
      [523.25, 659.25, 783.99, 659.25, 1046.5].forEach((f, i) => {
        this._tone(f, 0.3, 'triangle', 0.18, i * 0.12);
      });
    }

    _startBgm() {
      if (this.bgmTimer) return;
      const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63];
      this.bgmTimer = setInterval(() => {
        if (!this.bgmEnabled) return;
        const ctx = this._ensureCtx();
        if (!ctx) return;
        const f = scale[this.bgmStep % scale.length];
        this.bgmStep++;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.032, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.4);
      }, 1450);
    }

    _stopBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  }

  global.LudoSoundEngine = LudoSoundEngine;
})(window);
