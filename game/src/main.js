import { createPropAudio } from './audio/propAudio.js';
import { applyFieldPatch, getDamageDragMult } from './engine/collisionDamage.js';
import { buildShotState, createSessionState, getActiveTarget, setPayloadTier, setTacticalMode, stepSession } from './engine/sortieState.js';
import { createPilotInput } from './input/pilotInput.js';
import { renderChartOverlay } from './render/chartDebriefView.js';
import { renderCompassTape, renderInstrumentPanel } from './render/instrumentPanel.js';
import { renderWorldFrame } from './render/worldRenderer.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), worldCanvas = $('worldCanvas'), panelCanvas = $('panelCanvas'), compassCanvas = $('compassTape');
const chartOverlay = $('chartOverlay'), hudSquall = $('hudSquall');
const params = new URLSearchParams(location.search), shotParam = params.get('shot'), sortieParam = params.get('sortie');

let session = shotParam ? buildShotState(Number(shotParam)) : createSessionState(sortieParam ? Number(sortieParam) - 1 : 13, 'keelwing-mk1');
let shotFrozen = Boolean(shotParam), chartDirty = true, lastViewMode = null;
const audio = createPropAudio(), pilotInput = createPilotInput(window, worldCanvas);

const fitStage = () => { const s = Math.min(innerWidth / 1280, innerHeight / 720); stage.style.transform = Math.abs(s - 1) > 0.002 ? `scale(${s.toFixed(4)})` : 'none'; };
const loadSortie = (idx, afId, viewMode) => { shotFrozen = false; session = createSessionState(idx, afId, session.completedSorties, session.payloadId); session.viewMode = viewMode; chartDirty = true; renderFrame(); };
const setView = (mode) => { shotFrozen = false; session.viewMode = mode; chartDirty = true; renderFrame(); };
const flipView = () => setView(session.viewMode === 'chart' ? 'flight' : 'chart');
const toggleAudio = () => { audio.unlock(); audio.toggleMute(); syncHudAndChart(); };
const on = (el, ev, fn) => el.addEventListener(ev, fn);

const chartHandlers = {
  onSelectAirframe: (afId) => loadSortie(session.sortie.index, afId, 'chart'),
  onSelectPayload: (pid) => { setPayloadTier(session, pid); chartDirty = true; renderFrame(); },
  onSelectSortie: (idx) => loadSortie(idx, session.airframe.id, 'chart'),
  onFlySortie: () => { audio.unlock(); session.debriefActive ? loadSortie((session.sortie.index + 1) % 36, session.airframe.id, 'flight') : setView('flight'); },
  onReflySortie: () => { audio.unlock(); loadSortie(session.sortie.index, session.airframe.id, 'flight'); },
  onToggleChart: flipView,
};

function syncHudAndChart() {
  const ac = session.aircraft, sq = session.squall, wp = getActiveTarget(session);
  const wpBrg = wp ? ((Math.atan2(wp.x - ac.x, wp.z - ac.z) * 180) / Math.PI + 360) % 360 : null;
  $('sortieBadge').textContent = `SORTIE ${session.sortie.number}/36 · ${session.biome.name.toUpperCase()} × ${session.rule.name.toUpperCase()}`;
  $('hudSpeed').textContent = `SPD ${Math.round(ac.airspeedKt)} KT`;
  $('hudAlt').textContent = `ALT ${Math.round(ac.altitudeFt)} FT`;
  hudSquall.textContent = !sq.active ? session.rule.badge : sq.etaSec <= 0 ? 'SQUALL CORE'
    : `SQUALL ${String(Math.floor(sq.etaSec / 60)).padStart(2, '0')}:${String(sq.etaSec % 60).padStart(2, '0')}`;
  hudSquall.classList.toggle('is-danger', Boolean(sq.active && sq.etaSec <= 15));
  $('btnMute').textContent = audio.isMuted() ? '[M] MUTED' : '[M] SFX';
  renderCompassTape(compassCanvas, ac.headingDeg, wpBrg);
  const showChart = session.viewMode === 'chart';
  chartOverlay.classList.toggle('is-hidden', !showChart);
  if (showChart && (chartDirty || lastViewMode !== 'chart')) { chartDirty = false; renderChartOverlay(chartOverlay, session, chartHandlers); }
  lastViewMode = session.viewMode;
}

function renderFrame() {
  if (session.viewMode === 'flight') { renderWorldFrame(worldCanvas, session); renderInstrumentPanel(panelCanvas, session); }
  syncHudAndChart(); window.__KEELWING_STATE = session;
}

const xy = (el, e, w, h) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h]; };
on(window, 'resize', fitStage);
on(window, 'keydown', (e) => {
  if (shotFrozen && /^(Key[WSADCFBG]|Digit[12]|Space|Arrow)/.test(e.code)) shotFrozen = false;
  if (e.repeat) return;
  if (e.code === 'KeyP') flipView();
  else if (e.code === 'Digit1' || e.code === 'Digit2') { setTacticalMode(session, e.code === 'Digit2' ? 'divert' : 'press'); renderFrame(); }
});
on(worldCanvas, 'click', (e) => {
  const [x, y] = xy(worldCanvas, e, 1280, 518), hit = session.forkHitBoxes?.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (hit) { shotFrozen = false; setTacticalMode(session, hit.mode); renderFrame(); }
});
on(panelCanvas, 'click', (e) => {
  const [x, y] = xy(panelCanvas, e, 1280, 138), bent = getDamageDragMult(session.damage) > 1.01;
  if (y < 76 || y > 120) return;
  if (x >= 634 && x <= 778) { shotFrozen = false; bent ? applyFieldPatch(session.aircraft, session.damage, session.airframe) : setTacticalMode(session, 'press'); renderFrame(); }
  else if (x >= 786 && x <= 930 && !bent) { shotFrozen = false; setTacticalMode(session, 'divert'); renderFrame(); }
});
on($('btnChart'), 'click', () => { audio.unlock(); flipView(); });
on($('btnMute'), 'click', toggleAudio);

let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000)); lastTs = ts;
  if (!shotFrozen) {
    const input = pilotInput.sample();
    if (input.toggleMute) toggleAudio();
    if (input.resetSortie) loadSortie(session.sortie.index, session.airframe.id, 'flight');
    else {
      if (input.roll || input.pitch || input.throttleDelta || input.dropOrHoist) audio.unlock();
      const prevMode = session.viewMode;
      stepSession(session, input, dt);
      if (session.viewMode !== prevMode || session.debriefActive) chartDirty = true;
      audio.update(session, dt); renderFrame();
    }
  }
  requestAnimationFrame(loop);
}
fitStage(); renderFrame(); window.__KEELWING_READY = true; requestAnimationFrame(loop);
