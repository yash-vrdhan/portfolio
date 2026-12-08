/**
 * "Chalkboard beats": a tiny lo-fi generator, made in the browser with Web Audio.
 * A four-chord loop, a soft kick and snare, swung hats, a wobbly electric piano and vinyl crackle.
 * Everything is scheduled a fraction of a second ahead, so the loop never stutters.
 */
import { rng } from '../sketch/chalk';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [[50, 53, 57, 60, 64], [55, 59, 62, 65, 69], [48, 52, 55, 59, 62], [57, 60, 64, 67, 71]]; // Dm9 G9 Cmaj9 Am9
const BASS = [38, 43, 36, 33];
const SCALE = [62, 64, 65, 67, 69, 72, 74, 76];
const BPM = 74;

export class Synth {
  ctx!: AudioContext;
  analyser!: AnalyserNode;
  private master!: GainNode;
  private lfo!: GainNode;
  private noise!: AudioBuffer;
  private timer = 0;
  private step = 0;
  private next = 0;
  private r = rng(7);
  private running = false;
  private vol = 0.8;

  private init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new Ctx();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const comp = c.createDynamicsCompressor();
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 128; this.analyser.smoothingTimeConstant = 0.78;
    this.master.connect(lp); lp.connect(comp); comp.connect(this.analyser); this.analyser.connect(c.destination);
    // tape wobble
    const lfo = c.createOscillator(); lfo.frequency.value = 0.45;
    this.lfo = c.createGain(); this.lfo.gain.value = 9; lfo.connect(this.lfo); lfo.start();
    // noise bank, also used for crackle
    const len = c.sampleRate * 2; this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const crack = c.createBufferSource(); crack.buffer = this.noise; crack.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3800;
    const cg = c.createGain(); cg.gain.value = 0.012;
    crack.connect(hp); hp.connect(cg); cg.connect(this.master); crack.start();
  }

  async start() {
    this.init();
    await this.ctx.resume();
    if (this.running) return;
    this.running = true;
    this.next = this.ctx.currentTime + 0.08;
    this.timer = window.setInterval(() => this.pump(), 30);
  }
  async pause() { this.running = false; clearInterval(this.timer); await this.ctx?.suspend(); }
  async stop() { await this.pause(); this.step = 0; }
  setVolume(v: number) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  levels(n: number): number[] {
    const out = new Array(n).fill(0);
    if (!this.analyser || !this.running) return out;
    const b = new Uint8Array(this.analyser.frequencyBinCount); this.analyser.getByteFrequencyData(b);
    for (let i = 0; i < n; i++) out[i] = b[Math.min(b.length - 1, 1 + Math.floor((i / n) * b.length * 0.7))] / 255;
    return out;
  }

  private pump() {
    const sixteenth = 60 / BPM / 4;
    while (this.next < this.ctx.currentTime + 0.14) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 4;
      const swing = s % 2 ? sixteenth * 0.28 : 0;
      this.play(s, bar, this.next + swing, sixteenth);
      this.next += sixteenth; this.step++;
    }
  }

  private play(s: number, bar: number, t: number, q: number) {
    if (s === 0 || s === 6 || s === 10) this.chord(CHORDS[bar], t, s === 0 ? 0.075 : 0.045, s === 0 ? q * 10 : q * 4);
    if (s === 0 || s === 7 || s === 10) this.bass(mtof(BASS[bar]), t, q * (s === 0 ? 5 : 3));
    if (s === 0 || s === 10 || (s === 14 && this.r() > 0.6)) this.kick(t);
    if (s === 4 || s === 12) this.snare(t);
    if (s % 2 === 0) this.hat(t, 0.03 + this.r() * 0.025);
    if ([2, 8, 13].includes(s) && this.r() > 0.55) this.pluck(mtof(SCALE[Math.floor(this.r() * SCALE.length)]), t, 0.05);
  }

  private env(g: GainNode, t: number, peak: number, dur: number, atk = 0.01) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private chord(notes: number[], t: number, peak: number, dur: number) {
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.6;
    f.connect(this.master);
    notes.forEach((m, i) => {
      const g = this.ctx.createGain(); this.env(g, t + i * 0.012, peak / 2.2, dur, 0.015); g.connect(f);
      [['triangle', 0], ['sine', 6]].forEach(([type, det]) => {
        const o = this.ctx.createOscillator(); o.type = type as OscillatorType; o.frequency.value = mtof(m); o.detune.value = det as number;
        this.lfo.connect(o.detune); o.connect(g); o.start(t); o.stop(t + dur + 0.1);
      });
    });
  }
  private bass(freq: number, t: number, dur: number) {
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const g = this.ctx.createGain(); this.env(g, t, 0.34, dur, 0.012); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  private pluck(freq: number, t: number, peak: number) {
    const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const g = this.ctx.createGain(); this.env(g, t, peak, 0.9, 0.005); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1);
  }
  private kick(t: number) {
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = this.ctx.createGain(); this.env(g, t, 0.75, 0.3, 0.004); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.35);
  }
  private snare(t: number) {
    const n = this.ctx.createBufferSource(); n.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    const g = this.ctx.createGain(); this.env(g, t, 0.22, 0.2, 0.003); n.connect(f); f.connect(g); g.connect(this.master); n.start(t, this.r() * 1.5, 0.25);
  }
  private hat(t: number, peak: number) {
    const n = this.ctx.createBufferSource(); n.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = this.ctx.createGain(); this.env(g, t, peak, 0.05, 0.002); n.connect(f); f.connect(g); g.connect(this.master); n.start(t, this.r() * 1.5, 0.08);
  }
}
