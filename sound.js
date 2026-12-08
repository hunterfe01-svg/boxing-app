/* Corner sound engine: gym-style cues synthesised live with Web Audio (no audio files).
   - Round start: one strike of a boxing ring bell.  Round end: three fast strikes.
   - 10-second warning: wooden clapper "clack-clack-clack".  Countdown: wood-block ticks.
   - Everything runs through a limiter so cues are loud but never distort.
   Web Audio mixes with music from other apps (Spotify keeps playing underneath) and
   follows the phone's media volume. Globals used elsewhere: beep, bell, vibrate, sound. */

const sound = (() => {
  const KEY = 'corner.sound.v1';
  let settings = { volume: 0.85 };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { }

  let ctx, master, noise;

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    // volume -> make-up gain -> limiter -> speakers
    master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14; limiter.knee.value = 4; limiter.ratio.value = 16;
    limiter.attack.value = 0.002; limiter.release.value = 0.2;
    const out = ctx.createGain(); out.gain.value = 1.12;
    master.connect(limiter).connect(out).connect(ctx.destination);
    applyVolume();
    // one second of white noise, reused for strikes and clacks
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function applyVolume() {
    if (!master) return;
    const v = Math.max(0, Math.min(1, settings.volume));
    master.gain.setValueAtTime(v * v * 2.2, ctx.currentTime); // squared = natural-feeling slider
  }
  // Android suspends the audio context after calls, notifications or the screen locking.
  function ready() {
    if (!init()) return false;
    if (ctx.state !== 'running') { try { ctx.resume(); } catch { } }
    return true;
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx) ready(); });

  function env(g, t, peak, attack, tau) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0.0001, t + attack, tau);
  }
  function osc(type, freq, t, peak, attack, tau, out, detune = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq; o.detune.value = detune;
    env(g, t, peak, attack, tau);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + attack + tau * 6);
  }
  function burst(t, dur, filters, peak, tau, out) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = noise;
    let node = s;
    filters.forEach(([type, freq, q]) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; node.connect(f); node = f; });
    env(g, t, peak, 0.001, tau);
    node.connect(g).connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur);
  }

  // Struck brass ring bell: inharmonic partials, each a slightly detuned pair so it shimmers.
  const BELL = [ // [ratio to strike note, level, ring time (s)]
    [0.5, 0.22, 0.9], [1, 1, 0.75], [1.19, 0.45, 0.55], [1.51, 0.42, 0.45], [2.0, 0.5, 0.36],
    [2.51, 0.3, 0.28], [2.66, 0.26, 0.24], [3.01, 0.22, 0.2], [4.17, 0.16, 0.14], [5.43, 0.1, 0.1], [6.8, 0.07, 0.07]];
  function strike(t, level = 1, note = 1040) {
    const out = ctx.createGain(); out.gain.value = 0.16 * level; out.connect(master);
    const vary = 1 + (Math.random() - 0.5) * 0.004;
    BELL.forEach(([r, a, ring]) => {
      const f = note * r * vary;
      osc('sine', f, t, a, 0.002, ring, out, -3);
      osc('sine', f, t, a * 0.8, 0.002, ring * 0.9, out, 4);
    });
    burst(t, 0.03, [['highpass', 2500, 0.7]], 0.5, 0.006, out); // hammer hit
  }
  // Two hardwood sticks clapped together.
  function clack(t, level = 1) {
    const out = ctx.createGain(); out.gain.value = 0.9 * level; out.connect(master);
    burst(t, 0.08, [['bandpass', 2300, 2.5]], 1, 0.012, out);
    burst(t, 0.08, [['bandpass', 950, 6]], 0.7, 0.02, out);
    osc('triangle', 1750, t, 0.35, 0.001, 0.018, out);
    osc('sine', 820, t, 0.3, 0.001, 0.03, out);
  }
  // Wood block tick for the 3-2-1 countdown.
  function tick(t, level = 1) {
    const out = ctx.createGain(); out.gain.value = 0.7 * level; out.connect(master);
    osc('sine', 1250, t, 0.8, 0.001, 0.035, out);
    osc('triangle', 2480, t, 0.3, 0.001, 0.015, out);
    burst(t, 0.03, [['bandpass', 3200, 3]], 0.5, 0.004, out);
  }

  function play(fn) {
    if (!ready()) return;
    try { fn(ctx.currentTime + 0.02); } catch { /* audio unavailable */ }
  }

  return {
    get volume() { return settings.volume; },
    setVolume(v) { settings.volume = v; applyVolume(); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { } },
    unlock() { // must be called from a tap so browsers allow sound later
      if (!ready()) return;
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start();
    },
    start: () => play(t => strike(t, 1.1)),
    end: () => play(t => { strike(t); strike(t + 0.32, 0.95); strike(t + 0.64, 1); }),
    warn: () => play(t => { clack(t); clack(t + 0.16, 0.9); clack(t + 0.32, 1); }),
    tick: () => play(t => tick(t)),
    done: () => play(t => { [0, .22, .44, .66, .88, 1.1].forEach((w, i) => strike(t + w, 0.85 + (i % 2) * 0.15)); strike(t + 1.6, 1.15); }),
    test() { play(t => { strike(t, 1.1); [1.6, 1.76, 1.92].forEach(w => clack(t + w)); [2.8, 3.12, 3.44].forEach(w => strike(t + w)); }); }
  };
})();

function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch { } }
// Kept for older callers: any call just unlocks audio from a tap.
function beep() { sound.unlock(); }
const bell = {
  start: () => { sound.start(); vibrate([350]); },
  end: () => { sound.end(); vibrate([200, 120, 200, 120, 200]); },
  warn: () => { sound.warn(); vibrate([60, 90, 60, 90, 60]); },
  tick: () => { sound.tick(); vibrate(40); },
  done: () => { sound.done(); vibrate([300, 100, 300, 100, 600]); }
};
