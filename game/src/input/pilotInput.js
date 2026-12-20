export function createPilotInput(targetWindow = globalThis.window, canvas = null) {
  const keys = new Set();
  const edges = { toggleCam: false, cycleFlaps: false, toggleAirbrake: false, dropOrHoist: false, toggleChart: false, resetSortie: false, toggleMute: false, patchFloat: false, tacticalCall: 0 };
  let mouseYokeActive = false, mouseNormX = 0, mouseNormY = 0;

  function onKeyDown(e) {
    const code = e.code || e.key;
    if (!keys.has(code)) {
      if (code === 'KeyC') edges.toggleCam = true;
      else if (code === 'KeyF' || code === 'KeyB') edges.cycleFlaps = true;
      else if (code === 'KeyV') edges.toggleAirbrake = true;
      else if (code === 'KeyG') edges.patchFloat = true;
      else if (code === 'Digit1') edges.tacticalCall = 1;
      else if (code === 'Digit2') edges.tacticalCall = 2;
      else if (code === 'Tab') { edges.toggleChart = true; if (typeof e.preventDefault === 'function') e.preventDefault(); }
      else if (code === 'KeyR') edges.resetSortie = true;
      else if (code === 'KeyM') edges.toggleMute = true;
    }
    keys.add(code);
    if ((code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) && typeof e.preventDefault === 'function') e.preventDefault();
  }
  const onKeyUp = (e) => keys.delete(e.code || e.key);
  function onPointerMove(e) {
    if (!mouseYokeActive || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouseNormX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    mouseNormY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
  }
  function onPointerDown(e) { if (e.button === 2) { mouseYokeActive = !mouseYokeActive; mouseNormX = 0; mouseNormY = 0; } }
  const onBlur = () => keys.clear();

  targetWindow?.addEventListener?.('keydown', onKeyDown); targetWindow?.addEventListener?.('keyup', onKeyUp); targetWindow?.addEventListener?.('blur', onBlur);
  canvas?.addEventListener?.('pointermove', onPointerMove); canvas?.addEventListener?.('pointerdown', onPointerDown);

  function sample() {
    const rollKey = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const pitchKey = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
    const yawKey = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    const throttleDelta = (keys.has('ArrowUp') || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal') ? 1 : 0)
      - (keys.has('ArrowDown') || keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus') ? 1 : 0);
    const out = {
      roll: rollKey || (mouseYokeActive ? mouseNormX : 0), pitch: pitchKey || (mouseYokeActive ? -mouseNormY : 0), yaw: yawKey, throttleDelta,
      toggleCam: edges.toggleCam, cycleFlaps: edges.cycleFlaps, toggleAirbrake: edges.toggleAirbrake,
      dropOrHoist: edges.dropOrHoist || keys.has('Space'), toggleChart: edges.toggleChart, resetSortie: edges.resetSortie,
      toggleMute: edges.toggleMute, patchFloat: edges.patchFloat, tacticalCall: edges.tacticalCall,
    };
    edges.toggleCam = edges.cycleFlaps = edges.toggleAirbrake = edges.dropOrHoist = edges.toggleChart = edges.resetSortie = edges.toggleMute = edges.patchFloat = false;
    edges.tacticalCall = 0;
    return out;
  }
  function destroy() {
    targetWindow?.removeEventListener?.('keydown', onKeyDown); targetWindow?.removeEventListener?.('keyup', onKeyUp); targetWindow?.removeEventListener?.('blur', onBlur);
    canvas?.removeEventListener?.('pointermove', onPointerMove); canvas?.removeEventListener?.('pointerdown', onPointerDown);
  }
  return { sample, destroy };
}
