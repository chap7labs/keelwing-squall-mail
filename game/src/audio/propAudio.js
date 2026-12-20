export function createPropAudio() {
  let ctx = null, master = null, oscA = null, oscB = null, propFilter = null, propGain = null, sprayGain = null, rainGain = null;
  let stallCooldown = 0, muted = false, unlocked = false;

  const mkNoiseBand = (buf, type, freq, q) => {
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = type; flt.frequency.value = freq;
    if (q) flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(flt); flt.connect(g); g.connect(master); src.start();
    return g;
  };

  function ensureContext() {
    if (unlocked || typeof globalThis.window === 'undefined') return unlocked;
    const AudioCtx = globalThis.window.AudioContext || globalThis.window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.24; master.connect(ctx.destination);
      propFilter = ctx.createBiquadFilter(); propFilter.type = 'lowpass'; propFilter.frequency.value = 190;
      propGain = ctx.createGain(); propGain.gain.value = 0.08;
      propFilter.connect(propGain); propGain.connect(master);

      oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 54;
      oscB = ctx.createOscillator(); oscB.type = 'triangle'; oscB.frequency.value = 55.2;
      oscA.connect(propFilter); oscB.connect(propFilter); oscA.start(); oscB.start();

      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = ((i * 16807) % 2147483647) / 1073741824 - 1;
      sprayGain = mkNoiseBand(buf, 'bandpass', 920, 0.9);
      rainGain = mkNoiseBand(buf, 'lowpass', 1450);
      unlocked = true;
    } catch { unlocked = false; }
    return unlocked;
  }

  function unlock() {
    if (!ensureContext()) return false;
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.18, delay = 0) {
    if (!unlocked || !ctx || !master || muted) return;
    const now = ctx.currentTime + delay, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g); g.connect(master); osc.start(now); osc.stop(now + dur + 0.02);
  }

  function update(session, dt) {
    if (!unlocked || !ctx || !master || ctx.state === 'suspended') return;
    const now = ctx.currentTime, rpm = 44 + session.aircraft.manifold * 48;
    oscA.frequency.setTargetAtTime(rpm, now, 0.08); oscB.frequency.setTargetAtTime(rpm * 1.022, now, 0.08);
    propFilter.frequency.setTargetAtTime(140 + session.aircraft.manifold * 260, now, 0.08);
    propGain.gain.setTargetAtTime(0.07 + session.aircraft.manifold * 0.09, now, 0.08);
    sprayGain.gain.setTargetAtTime(session.viewMode === 'flight' ? session.aircraft.sprayIntensity * 0.14 : 0, now, 0.1);
    rainGain.gain.setTargetAtTime(session.viewMode === 'flight' ? session.squall.rainDensity * 0.16 : 0, now, 0.1);

    stallCooldown = Math.max(0, stallCooldown - dt);
    if (session.aircraft.stallWarning && session.viewMode === 'flight' && stallCooldown <= 0) { playTone(740, 0.12, 'square', 0.1); stallCooldown = 0.55; }
    for (const ev of session.soundEvents) {
      if (ev === 'chime') { playTone(587.33, 0.14, 'triangle', 0.18); playTone(880, 0.28, 'triangle', 0.16, 0.09); }
      else if (ev === 'impact') { playTone(95, 0.22, 'sawtooth', 0.26); playTone(145, 0.14, 'square', 0.15); }
      else if (ev === 'touchdown') { playTone(440, 0.16, 'triangle', 0.15); playTone(659.25, 0.32, 'triangle', 0.16); }
    }
  }

  return {
    unlock, update,
    toggleMute: () => { muted = !muted; if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.24, ctx.currentTime, 0.04); return muted; },
    isMuted: () => muted,
    destroy: () => { if (ctx) { ctx.close().catch(() => {}); ctx = null; unlocked = false; } },
  };
}
