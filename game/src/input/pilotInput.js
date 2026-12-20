export function createPilotInput(targetWindow = globalThis.window, canvas = null) {
  const keys = new Set();
  const edges = {
    toggleCam: false,
    cycleFlaps: false,
    toggleAirbrake: false,
    dropOrHoist: false,
    toggleChart: false,
    resetSortie: false,
    toggleMute: false,
    tacticalCall: 0,
  };
  let mouseYokeActive = false;
  let mouseNormX = 0;
  let mouseNormY = 0;

  function onKeyDown(e) {
    const code = e.code || e.key;
    if (!keys.has(code)) {
      if (code === 'KeyC') edges.toggleCam = true;
      else if (code === 'KeyF' || code === 'KeyB') edges.cycleFlaps = true;
      else if (code === 'KeyV') edges.toggleAirbrake = true;
      else if (code === 'Digit1') edges.tacticalCall = 1;
      else if (code === 'Digit2') edges.tacticalCall = 2;
      else if (code === 'Tab') {
        edges.toggleChart = true;
        if (typeof e.preventDefault === 'function') e.preventDefault();
      } else if (code === 'KeyR') edges.resetSortie = true;
      else if (code === 'KeyM') edges.toggleMute = true;
    }
    keys.add(code);
    if (code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code || e.key);
  }

  function onPointerMove(e) {
    if (!mouseYokeActive || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouseNormX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    mouseNormY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
  }

  function onPointerDown(e) {
    if (e.button === 2) {
      mouseYokeActive = !mouseYokeActive;
      mouseNormX = 0;
      mouseNormY = 0;
    }
  }

  function onBlur() {
    keys.clear();
  }

  if (targetWindow && typeof targetWindow.addEventListener === 'function') {
    targetWindow.addEventListener('keydown', onKeyDown);
    targetWindow.addEventListener('keyup', onKeyUp);
    targetWindow.addEventListener('blur', onBlur);
  }
  if (canvas && typeof canvas.addEventListener === 'function') {
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
  }

  function sample() {
    const rollKey = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    // W = pitch down (push stick forward), S = pitch up (pull stick back)
    const pitchKey = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0);
    const yawKey = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    const throttleDelta =
      (keys.has('ArrowUp') || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal') ? 1 : 0) -
      (keys.has('ArrowDown') || keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus') ? 1 : 0);

    const out = {
      roll: rollKey !== 0 ? rollKey : mouseYokeActive ? mouseNormX : 0,
      pitch: pitchKey !== 0 ? pitchKey : mouseYokeActive ? -mouseNormY : 0,
      yaw: yawKey,
      throttleDelta,
      toggleCam: edges.toggleCam,
      cycleFlaps: edges.cycleFlaps,
      toggleAirbrake: edges.toggleAirbrake,
      dropOrHoist: edges.dropOrHoist || keys.has('Space'),
      toggleChart: edges.toggleChart,
      resetSortie: edges.resetSortie,
      toggleMute: edges.toggleMute,
      tacticalCall: edges.tacticalCall,
    };

    edges.toggleCam = false;
    edges.cycleFlaps = false;
    edges.toggleAirbrake = false;
    edges.dropOrHoist = false;
    edges.toggleChart = false;
    edges.resetSortie = false;
    edges.toggleMute = false;
    edges.tacticalCall = 0;
    return out;
  }

  function destroy() {
    if (targetWindow && typeof targetWindow.removeEventListener === 'function') {
      targetWindow.removeEventListener('keydown', onKeyDown);
      targetWindow.removeEventListener('keyup', onKeyUp);
      targetWindow.removeEventListener('blur', onBlur);
    }
    if (canvas && typeof canvas.removeEventListener === 'function') {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
    }
  }

  return { sample, destroy };
}
