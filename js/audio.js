/**
 * Original Web Audio API Arcade Synthesizer & BGM Engine
 * Zero external audio files — instant load, 100% copyright-free!
 */

window.PMB = window.PMB || {};

PMB.AudioEngine = class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmVol = 0.45;
    this.sfxVol = 0.75;
    this.bgmPlaying = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.dangerMode = false;

    // Cheerful bouncy anime-arcade pentatonic melody (MIDI notes)
    this.melody = [
      72, 76, 79, 84, 79, 76, 74, 79,
      76, 72, 69, 72, 74, 0,  76, 79,
      81, 84, 81, 79, 76, 74, 72, 74,
      76, 79, 84, 86, 84, 0,  79, 0,
      76, 79, 81, 84, 86, 84, 81, 79,
      76, 74, 72, 74, 76, 0,  79, 76,
      74, 76, 79, 81, 79, 76, 74, 72,
      74, 76, 72, 0,  72, 0,  0,  0
    ];

    this.bass = [
      48, 0, 55, 0, 52, 0, 55, 0,
      53, 0, 60, 0, 55, 0, 59, 0,
      57, 0, 64, 0, 52, 0, 59, 0,
      53, 0, 55, 0, 48, 0, 55, 0,
      53, 0, 60, 0, 55, 0, 62, 0,
      52, 0, 59, 0, 57, 0, 64, 0,
      50, 0, 57, 0, 55, 0, 62, 0,
      48, 0, 55, 0, 48, 0, 0,  0
    ];

    // Escalating chain scale (C5 pentatonic up to C7)
    this.chainScale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];
  }

  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  setVolumes(bgm, sfx) {
    this.bgmVol = Math.max(0, Math.min(1, bgm));
    this.sfxVol = Math.max(0, Math.min(1, sfx));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.stopBGM();
    return this.muted;
  }

  setDanger(flag) {
    this.dangerMode = !!flag;
  }

  startBGM() {
    this.init();
    if (this.muted || this.bgmPlaying) return;
    this.bgmPlaying = true;
    this.bgmStep = 0;
    this._scheduleBGM();
  }

  stopBGM() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _scheduleBGM() {
    if (!this.bgmPlaying || this.muted) return;
    const stepMs = this.dangerMode ? 128 : 162;

    if (this.ctx && this.bgmVol > 0.01) {
      const now = this.ctx.currentTime;
      const idx = this.bgmStep % this.melody.length;
      const melNote = this.melody[idx];
      const basNote = this.bass[idx];
      const vol = this.bgmVol * 0.14;

      if (melNote > 0) {
        this._tone(this.midiToFreq(melNote), 'triangle', now, 0.12, vol, 0.008);
        // Subtle bright harmonic sparkle
        this._tone(this.midiToFreq(melNote + 12), 'sine', now, 0.08, vol * 0.25, 0.005);
      }
      if (basNote > 0) {
        this._tone(this.midiToFreq(basNote), 'sine', now, 0.14, vol * 0.85, 0.01);
      }
      // Light rhythmic hi-hat / snare tick
      if (idx % 2 === 1) {
        this._noise(now, 0.025, vol * 0.22, 5200);
      }
      if (idx % 4 === 2) {
        this._noise(now, 0.05, vol * 0.35, 1800);
      }
    }

    this.bgmStep++;
    this.bgmTimer = setTimeout(() => this._scheduleBGM(), stepMs);
  }

  _tone(freq, type, startTime, duration, gainPeak, attack = 0.006, endFreq = null) {
    if (!this.ctx || this.muted || gainPeak <= 0.0005) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _noise(startTime, duration, gainPeak, filterFreq = 2500) {
    if (!this.ctx || this.muted || gainPeak <= 0.0005) return;
    const bufferSize = Math.max(64, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(startTime);
  }

  // --- SFX BANK ---
  playMove() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(440, 'sine', t, 0.038, this.sfxVol * 0.11, 0.003, 520);
  }

  playGrab(stackCount = 1) {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const base = 520 + Math.min(stackCount, 7) * 70;
    // Crisp metallic coin suction
    this._tone(base, 'triangle', t, 0.075, this.sfxVol * 0.24, 0.004, base * 1.45);
    this._tone(base * 2, 'sine', t + 0.015, 0.06, this.sfxVol * 0.12, 0.004, base * 2.3);
  }

  playNope() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(210, 'square', t, 0.06, this.sfxVol * 0.1, 0.003, 155);
  }

  playThrow() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(360, 'triangle', t, 0.09, this.sfxVol * 0.22, 0.004, 920);
    this._noise(t, 0.045, this.sfxVol * 0.08, 3000);
  }

  playLand() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(680, 'sine', t, 0.045, this.sfxVol * 0.14, 0.002, 540);
  }

  playPullRow() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(300, 'triangle', t, 0.07, this.sfxVol * 0.16, 0.003, 210);
  }

  playMerge(comboStep = 1, is500 = false, pitchMult = 1.0) {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const idx = Math.min(this.chainScale.length - 1, Math.max(0, comboStep - 1));
    const f = this.chainScale[idx];
    const v = this.sfxVol * 0.26;

    // Bright coin bell chime
    this._tone(f, 'triangle', t, 0.22, v, 0.005);
    this._tone(f * 1.5, 'sine', t + 0.025, 0.20, v * 0.65, 0.005);
    this._tone(f * 2, 'sine', t + 0.05, 0.18, v * 0.45, 0.005);

    if (is500 || comboStep >= 3) {
      // Sparkling golden arpeggio!
      [1, 1.25, 1.5, 2].forEach((mult, i) => {
        this._tone(f * mult, 'sine', t + i * 0.045, 0.28, v * 0.55, 0.004);
      });
      // Cute character celebratory chirp
      this.playChirp(pitchMult, comboStep >= 4 ? 'super' : 'happy');
    }
  }

  playOrb(type) {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const v = this.sfxVol * 0.28;
    if (type === 'ER') {
      // Laser sweep erase
      this._tone(1200, 'sawtooth', t, 0.30, v * 0.55, 0.008, 220);
      this._tone(880, 'sine', t + 0.05, 0.28, v * 0.7, 0.005, 1760);
    } else if (type === 'RU') {
      // Rising magic upgrade chime
      [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => {
        this._tone(f, 'triangle', t + i * 0.04, 0.24, v * 0.65, 0.004);
      });
    } else {
      // Crystalline ice freeze
      [1760, 1568, 1318, 2093].forEach((f, i) => {
        this._tone(f, 'sine', t + i * 0.045, 0.26, v * 0.5, 0.003);
      });
    }
  }

  playAttack() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(240, 'sawtooth', t, 0.16, this.sfxVol * 0.22, 0.005, 95);
    this._tone(580, 'triangle', t + 0.04, 0.12, this.sfxVol * 0.18, 0.004, 180);
  }

  playCounter() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(660, 'triangle', t, 0.1, this.sfxVol * 0.24, 0.003, 990);
    this._tone(990, 'sine', t + 0.07, 0.16, this.sfxVol * 0.22, 0.003, 1320);
  }

  playChirp(pitch = 1.0, mood = 'happy') {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const v = this.sfxVol * 0.16;
    if (mood === 'super') {
      this._tone(640 * pitch, 'sine', t, 0.08, v, 0.005, 860 * pitch);
      this._tone(860 * pitch, 'sine', t + 0.075, 0.12, v, 0.005, 1140 * pitch);
    } else {
      this._tone(580 * pitch, 'sine', t, 0.09, v, 0.005, 780 * pitch);
    }
  }

  playCountdown(go = false) {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const v = this.sfxVol * 0.26;
    if (go) {
      this._tone(784, 'triangle', t, 0.16, v, 0.004);
      this._tone(1046.5, 'triangle', t + 0.06, 0.28, v, 0.004);
    } else {
      this._tone(523.25, 'triangle', t, 0.14, v * 0.85, 0.004);
    }
  }

  playVictory() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
    const times = [0, 0.10, 0.20, 0.30, 0.44, 0.56];
    notes.forEach((f, i) => {
      this._tone(f, 'triangle', t + times[i], i === 5 ? 0.5 : 0.16, this.sfxVol * 0.28, 0.005);
      this._tone(f * 0.5, 'sine', t + times[i], i === 5 ? 0.5 : 0.16, this.sfxVol * 0.16, 0.005);
    });
  }

  playDefeat() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [493.88, 466.16, 440.0, 392.0, 329.63];
    notes.forEach((f, i) => {
      this._tone(f, 'triangle', t + i * 0.13, 0.24, this.sfxVol * 0.24, 0.006, f * 0.96);
    });
  }

  playClick() {
    this.init();
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this._tone(740, 'sine', t, 0.04, this.sfxVol * 0.15, 0.003, 880);
  }
};
