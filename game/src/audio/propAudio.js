export function createPropAudio() {
  let ctx = null;
  let master = null;
  let oscA = null;
  let oscB = null;
  let propFilter = null;
  let propGain = null;
  let sprayGain = null;
  let rainGain = null;
  let stallCooldown = 0;
  let muted = false;
  let unlocked = false;

  function ensureContext() {
    if (unlocked || typeof globalThis.window === 'undefined') return unlocked;
    const AudioCtx = globalThis.window.AudioContext || globalThis.window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.24;
      master.connect(ctx.destination);

      propFilter = ctx.createBiquadFilter();
      propFilter.type = 'lowpass';
      propFilter.frequency.value = 190;
      propGain = ctx.createGain();
      propGain.gain.value = 0.08;
      propFilter.connect(propGain);
      propGain.connect(master);

      oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 54;
      oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 55.2;
      oscA.connect(propFilter);
      oscB.connect(propFilter);
      oscA.start();
      oscB.start();

      // Shared white-noise buffer for sea spray & squall rain
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = ((i * 16807) % 2147483647) / 1073741824 - 1;
      }

      const spraySrc = ctx.createBufferSource();
      spraySrc.buffer = buf;
      spraySrc.loop = true;
      const sprayFilter = ctx.createBiquadFilter();
      sprayFilter.type = 'bandpass';
      sprayFilter.frequency.value = 920;
      sprayFilter.Q.value = 0.9;
      sprayGain = ctx.createGain();
      sprayGain.gain.value = 0;
      spraySrc.connect(sprayFilter);
      sprayFilter.connect(sprayGain);
      sprayGain.connect(master);
      spraySrc.start();

      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'lowpass';
      rainFilter.frequency.value = 1450;
      rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSrc.start();

      unlocked = true;
    } catch {
      unlocked = false;
    }
    return unlocked;
  }

  function unlock() {
    if (!ensureContext()) return false;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  function playTone(freq, dur, type = 'sine', vol = 0.18) {
    if (!unlocked || !ctx || !master || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playChime() {
    playTone(587.33, 0.14, 'triangle', 0.18);
    if (!unlocked || !ctx || !master || muted) return;
    const now = ctx.currentTime + 0.09;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  function playImpact() {
    playTone(95, 0.22, 'sawtooth', 0.26);
    playTone(145, 0.14, 'square', 0.15);
  }

  function playTouchdown() {
    playTone(440, 0.16, 'triangle', 0.15);
    playTone(659.25, 0.32, 'triangle', 0.16);
  }

  function update(session, dt) {
    if (!unlocked || !ctx || !master) return;
    if (ctx.state === 'suspended') return;
    const now = ctx.currentTime;
    const rpm = 44 + session.aircraft.manifold * 48;
    oscA.frequency.setTargetAtTime(rpm, now, 0.08);
    oscB.frequency.setTargetAtTime(rpm * 1.022, now, 0.08);
    propFilter.frequency.setTargetAtTime(140 + session.aircraft.manifold * 260, now, 0.08);
    propGain.gain.setTargetAtTime(0.07 + session.aircraft.manifold * 0.09, now, 0.08);

    const spray = session.viewMode === 'flight' ? session.aircraft.sprayIntensity * 0.14 : 0;
    const rain = session.viewMode === 'flight' ? session.squall.rainDensity * 0.16 : 0;
    sprayGain.gain.setTargetAtTime(spray, now, 0.1);
    rainGain.gain.setTargetAtTime(rain, now, 0.1);

    stallCooldown = Math.max(0, stallCooldown - dt);
    if (session.aircraft.stallWarning && session.viewMode === 'flight' && stallCooldown <= 0) {
      playTone(740, 0.12, 'square', 0.1);
      stallCooldown = 0.55;
    }

    for (let i = 0; i < session.soundEvents.length; i++) {
      const ev = session.soundEvents[i];
      if (ev === 'chime') playChime();
      else if (ev === 'impact') playImpact();
      else if (ev === 'touchdown') playTouchdown();
    }
  }

  function toggleMute() {
    muted = !muted;
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.24, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function destroy() {
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
      unlocked = false;
    }
  }

  return { unlock, update, toggleMute, isMuted, destroy };
}
