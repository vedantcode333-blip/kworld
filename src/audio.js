// Soundscape. Uses the original game's sound samples (engine loop, horns, bells, steps,
// city bed, birds) from public/orig/snd; falls back to WebAudio synthesis until they load.
const FALLBACK = {
  horn_car: [3.97, 0.95, 'horns'], horn_two: [0, 0.78, 'horns'], horn_tempo: [17.88, 0.9, 'horns'], bell_bike: [9.13, 1.25, 'horns'],
  bell_big: [0, 7.55, 'holy'], bell_small: [33.23, 4.9, 'holy'], kick: [0, 0.66, 'bike'], gear: [0.72, 0.42, 'bike'],
  thud: [15.97, 0.74, 'bike'], camera: [0, 0.33, 'ui'], page: [0.39, 1.27, 'ui'], steps: [0, 0.33, 'folk'],
};

export class GameAudio {
  constructor() {
    this.ctx = null; this.master = null; this.muted = false; this.volume = 0.85;
    this.engine = null; this.wind = null; this.ready = false; this.ambientOn = false;
    this.samples = {}; this.pack = null; this.origEngine = null; this.origAmb = null; this._origAsked = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 5; comp.attack.value = 0.005; comp.release.value = 0.2;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      // reusable noise buffer (pink-ish filtered white noise)
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + 0.03 * w; b1 = 0.985 * b1 + 0.06 * w; b2 = 0.95 * b2 + 0.12 * w; d[i] = (b0 + b1 + b2 + w * 0.25) * 0.35; }
      this._buildEngine();
      this._buildWind();
      this._buildAmbient();
      this.ready = true;
      this._loadOrig();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { this.ctx = null; }
  }

  _noise(gainVal = 0.2, filterHz = 800, q = 0.7, type = 'lowpass') {
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterHz; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = gainVal;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    return { src, f, g };
  }

  _buildEngine() {
    const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0.0;
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 240; filt.Q.value = 1.4;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 34;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 17;
    const o3 = c.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 68;
    const g1 = c.createGain(); g1.gain.value = 0.55;
    const g2 = c.createGain(); g2.gain.value = 0.38;
    const g3 = c.createGain(); g3.gain.value = 0.18;
    o1.connect(g1); o2.connect(g2); o3.connect(g3);
    g1.connect(filt); g2.connect(filt); g3.connect(filt);
    // exhaust rasp noise gated by a slow pulse
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 190; nf.Q.value = 0.9;
    const ng = c.createGain(); ng.gain.value = 0.14;
    n.connect(nf); nf.connect(ng); ng.connect(filt); n.start();
    // pulse modulator for the classic Bullet thump
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 16;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.15;
    lfo.connect(lfoGain); lfoGain.connect(g1.gain); lfo.start();
    filt.connect(out); out.connect(this.master);
    o1.start(); o2.start(); o3.start();
    this.engine = { out, filt, o1, o2, o3, lfo, lfoGain, g1 };
  }

  _buildWind() {
    const w = this._noise(0.0, 420, 0.5, 'lowpass');
    this.wind = w;
  }

  _buildAmbient() {
    // gentle city pad: two detuned low sines and soft filtered noise
    const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0.0;
    for (const [f, g] of [[110, 0.035], [164.8, 0.02], [220.5, 0.012]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const og = c.createGain(); og.gain.value = g;
      const l = c.createOscillator(); l.type = 'sine'; l.frequency.value = 0.07 + Math.random() * 0.05;
      const lg = c.createGain(); lg.gain.value = g * 0.5; l.connect(lg); lg.connect(og.gain); l.start();
      o.connect(og); og.connect(out); o.start();
    }
    out.connect(this.master);
    this.ambient = { out };
  }

  // ---------- original sample packs ----------
  _loadOrig() {
    const c = this.ctx;
    for (const n of ['engine', 'horns', 'holy', 'ui', 'bike', 'folk', 'birds', 'bed', 'wind', 'prayer']) {
      fetch(`orig/snd/${n}.ogg`)
        .then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(n)))
        .then(b => new Promise((res, rej) => c.decodeAudioData(b, res, rej)))
        .then(buf => {
          this.samples[n] = buf;
          if (n === 'engine') this._startOrigEngine(buf);
          if (this.ambientOn) this._origAmbient(true);
        }).catch(() => {});
    }
    fetch('orig/snd/pack.json').then(r => r.json()).then(p => { this.pack = p; }).catch(() => {});
  }

  _startOrigEngine(buf) {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 1400; filt.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(filt); filt.connect(g); g.connect(this.master); src.start();
    this.origEngine = { src, filt, g };
  }

  // Play a slice [offset, duration] of a loaded sample.
  _play(name, offset = 0, dur = 0, gain = 0.5, rate = 1) {
    if (!this.ready) return false;
    const buf = this.samples && this.samples[name]; if (!buf) return false;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const off = Math.max(0, Math.min(Math.max(0, buf.duration - 0.06), offset));
    const g = c.createGain(); g.gain.value = gain; src.connect(g); g.connect(this.master);
    if (dur > 0) src.start(t, off, Math.min(dur, Math.max(0.04, buf.duration - off))); else src.start(t, off);
    return true;
  }

  // Named sound from the original pack.json (e.g. 'horn_car', 'bell_big', 'steps').
  _snd(name, gain = 0.5, rate = 1, vary = false) {
    const e = this.pack && this.pack[name];
    let f, off, dur;
    if (e && e.s && e.s.length) { const k = vary ? Math.floor(Math.random() * e.s.length) : 0; f = e.f; off = e.s[k][0]; dur = e.s[k][1]; }
    else if (FALLBACK[name]) { f = FALLBACK[name][2]; off = FALLBACK[name][0]; dur = FALLBACK[name][1]; }
    else return false;
    return this._play(f, off, dur, gain, rate);
  }

  _origAmbient(on) {
    const c = this.ctx, t = c.currentTime;
    if (!this.origAmb) {
      const mk = (buf, gain) => {
        if (!buf) return null;
        const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
        const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(this.master); src.start();
        return { src, g, gain };
      };
      const bed = mk(this.samples.bed, 0.15), birds = mk(this.samples.birds, 0.22);
      if (!bed && !birds) return;
      this.origAmb = { bed, birds };
    }
    for (const k of ['bed', 'birds']) { const a = this.origAmb[k]; if (a) a.g.gain.setTargetAtTime(on ? a.gain : 0, t, 0.8); }
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.04); }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  setAmbient(on) { if (!this.ready) return; this.ambientOn = on; this.ambient.out.gain.setTargetAtTime(on ? 0.8 : 0.0, this.ctx.currentTime, 0.6); this._origAmbient(on); }

  setEngine(speed, throttle, boosting, active, rpm = 0) {
    if (!this.ready) return;
    const e = this.engine, t = this.ctx.currentTime;
    const s = Math.abs(speed);
    if (this.origEngine) {
      // Original engine loop: pitch follows rpm, tone opens with throttle.
      const o = this.origEngine;
      const r = Math.max(0.55, Math.min(2.6, 0.6 + (rpm || (900 + s * 95)) / 5200));
      o.src.playbackRate.setTargetAtTime(r, t, 0.05);
      o.filt.frequency.setTargetAtTime(650 + (throttle ? 1900 : 420) * Math.min(1, r), t, 0.08);
      o.g.gain.setTargetAtTime(active ? 0.2 + Math.min(1, s / 20) * 0.14 + (throttle ? 0.07 : 0) + (boosting ? 0.05 : 0) : 0, t, 0.07);
      e.out.gain.setTargetAtTime(0, t, 0.05);
      if (this.wind) {
        this.wind.g.gain.setTargetAtTime(active ? Math.min(0.2, 0.01 + (s / 30) ** 2 * 0.16) : 0.006, t, 0.25);
        this.wind.f.frequency.setTargetAtTime(300 + s * 34, t, 0.3);
      }
      return;
    }
    const gearCycle = (s % 9) / 9;
    const base = 23 + gearCycle * 22 + Math.min(s, 30) * 1.15 + (boosting ? 16 : 0);
    const targetGain = active ? 0.16 + Math.min(1, s / 28) * 0.2 + (boosting ? 0.06 : 0) : 0;
    e.o1.frequency.setTargetAtTime(base, t, 0.05);
    e.o2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    e.o3.frequency.setTargetAtTime(base * 2.01, t, 0.05);
    e.lfo.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    e.filt.frequency.setTargetAtTime(150 + s * 34 + (throttle ? 170 : 0), t, 0.07);
    e.out.gain.setTargetAtTime(targetGain, t, 0.09);
    if (this.wind) {
      this.wind.g.gain.setTargetAtTime(active ? Math.min(0.26, 0.015 + (s / 30) ** 2 * 0.22) : 0.008, t, 0.25);
      this.wind.f.frequency.setTargetAtTime(300 + s * 34, t, 0.3);
    }
  }

  _env(g, t, a, peak, d, sustain = 0.0001) {
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain), t + a + d);
  }

  tone(freq, dur, { type = 'sine', gain = 0.2, attack = 0.006, when = 0, slideTo = null, detune = 0 } = {}) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain(); this._env(g, t, attack, gain, dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + attack + dur + 0.05);
  }

  noiseBurst(dur, { type = 'lowpass', freq = 900, gain = 0.3, when = 0, q = 0.6 } = {}) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + when;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf;
    src.loopStart = Math.random() * 1.2; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    const g = c.createGain(); this._env(g, t, 0.008, gain, dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + dur + 0.1);
  }

  engineStart() {
    if (!this.ready) return;
    if (this._snd('kick', 0.8)) return;
    this.noiseBurst(0.16, { freq: 480, gain: 0.22, type: 'bandpass', q: 1.2 });
    this.tone(46, 0.3, { type: 'sawtooth', gain: 0.22, slideTo: 84, when: 0.08 });
    this.tone(58, 0.35, { type: 'square', gain: 0.1, slideTo: 100, when: 0.14 });
  }

  horn() {
    if (!this.ready) return;
    if (this._snd('horn_car', 0.55, 1, true)) return;
    for (const [f, g] of [[392, 0.16], [494, 0.12], [786, 0.05]]) {
      this.tone(f, 0.42, { type: 'sawtooth', gain: g, attack: 0.01 });
      this.tone(f, 0.42, { type: 'square', gain: g * 0.35, attack: 0.01, detune: 6 });
    }
  }

  trafficHorn(distanceFactor = 0.5) {
    if (!this.ready) return;
    const g = 0.09 * Math.max(0.2, Math.min(1, distanceFactor));
    if (this._snd(Math.random() < 0.55 ? 'horn_two' : 'horn_tempo', Math.min(0.6, g * 4.5), 0.9 + Math.random() * 0.14, true)) return;
    this.tone(320, 0.32, { type: 'square', gain: g });
    this.tone(405, 0.32, { type: 'square', gain: g * 0.8 });
    this.tone(320, 0.14, { type: 'square', gain: g, when: 0.42 });
    this.tone(405, 0.14, { type: 'square', gain: g * 0.8, when: 0.42 });
  }

  bell(big = false) {
    if (!this.ready) return;
    if (this._snd(big ? 'bell_big' : 'bell_small', big ? 0.5 : 0.42, 1, true)) return;
    const base = big ? 520 : 860, g = big ? 0.3 : 0.18;
    for (const [ratio, gain, dur] of [[1, 1, 2.4], [2.01, 0.55, 1.7], [2.76, 0.38, 1.2], [4.12, 0.22, 0.8], [5.43, 0.12, 0.5]]) {
      this.tone(base * ratio, dur, { gain: g * gain, attack: 0.004 });
    }
    if (big) this.tone(base * 0.5, 3.0, { gain: g * 0.45, attack: 0.01 });
  }

  chime(big = false) {
    if (!this.ready) return;
    if (this._snd('page', big ? 0.5 : 0.36, 1)) return;
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 830.61, 987.77];
    notes.forEach((f, i) => {
      this.tone(f, big ? 1.3 : 0.75, { type: 'sine', gain: big ? 0.15 : 0.1, when: i * (big ? 0.11 : 0.085), attack: 0.01 });
      this.tone(f * 2.005, big ? 0.9 : 0.5, { type: 'triangle', gain: big ? 0.045 : 0.03, when: i * (big ? 0.11 : 0.085) });
    });
    if (big) {
      this.noiseBurst(0.22, { freq: 2600, gain: 0.04, type: 'highpass' });
      this.tone(130.8, 2.4, { type: 'sine', gain: 0.12 });
      this.tone(196, 2.0, { type: 'sine', gain: 0.07, when: 0.08 });
    }
  }

  namaste() {
    if (!this.ready) return;
    this.tone(587.33, 1.2, { gain: 0.11 }); this.tone(880, 1.0, { gain: 0.06, when: 0.12 }); this.tone(1174.66, 0.7, { gain: 0.03, when: 0.24 });
  }

  whoop() {
    if (!this.ready) return;
    this.tone(1567.98, 0.6, { gain: 0.07 }); this.tone(2093, 0.5, { gain: 0.05, when: 0.07 });
  }

  crash() {
    if (!this.ready) return;
    this.noiseBurst(0.45, { freq: 750, gain: 0.45 });
    this.noiseBurst(0.18, { freq: 240, gain: 0.5, type: 'lowpass' });
    this.tone(70, 0.4, { type: 'sine', gain: 0.3, slideTo: 34 });
    for (let i = 0; i < 4; i++) this.tone(1400 + Math.random() * 1800, 0.22, { type: 'triangle', gain: 0.04, when: 0.03 + i * 0.05 });
  }

  splash() { this.noiseBurst(0.6, { freq: 1800, gain: 0.25, type: 'bandpass', q: 0.6 }); this.tone(180, 0.4, { gain: 0.1, slideTo: 70 }); }
  thud() { if (this._snd('thud', 0.55)) return; this.noiseBurst(0.14, { freq: 280, gain: 0.3 }); this.tone(62, 0.25, { gain: 0.22, slideTo: 36 }); }
  click() { this.tone(880, 0.05, { type: 'triangle', gain: 0.07, attack: 0.002 }); }
  wheelwhir() { this.noiseBurst(0.08, { freq: 2200, gain: 0.035, type: 'bandpass', q: 2 }); this.tone(1320, 0.25, { type: 'sine', gain: 0.035 }); }
  step(run = false) { if (this._snd('steps', run ? 0.3 : 0.2, 0.94 + Math.random() * 0.14, true)) return; this.noiseBurst(0.045, { freq: run ? 420 : 300, gain: run ? 0.035 : 0.022, type: 'lowpass' }); }
}

export const audio = new GameAudio();
