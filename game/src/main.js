import { createPropAudio } from './audio/propAudio.js';
import { buildShotState, createSessionState, stepSession } from './engine/sortieState.js';
import { createPilotInput } from './input/pilotInput.js';
import { renderChartOverlay } from './render/chartDebriefView.js';
import { renderCompassTape, renderInstrumentPanel } from './render/instrumentPanel.js';
import { renderWorldFrame } from './render/worldRenderer.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const worldCanvas = $('worldCanvas');
const panelCanvas = $('panelCanvas');
const compassCanvas = $('compassTape');
const chartOverlay = $('chartOverlay');
const sortieBadge = $('sortieBadge');
const hudSpeed = $('hudSpeed');
const hudAlt = $('hudAlt');
const hudSquall = $('hudSquall');
const btnChart = $('btnChart');
const btnMute = $('btnMute');

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const sortieParam = params.get('sortie');

let session = shotParam
  ? buildShotState(Number(shotParam))
  : createSessionState(sortieParam ? Number(sortieParam) - 1 : 13, 'keelwing-mk1');
let shotFrozen = Boolean(shotParam);
let chartDirty = true;
let lastViewMode = null;

const audio = createPropAudio();
const pilotInput = createPilotInput(window, worldCanvas);

function fitStage() {
  const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
  stage.style.transform = Math.abs(s - 1) > 0.002 ? `scale(${s.toFixed(4)})` : 'none';
}

function fmtSquall(sq, rule) {
  if (!sq.active) return rule.badge;
  if (sq.etaSec <= 0) return 'SQUALL CORE';
  const m = String(Math.floor(sq.etaSec / 60)).padStart(2, '0');
  const s = String(sq.etaSec % 60).padStart(2, '0');
  return `SQUALL ${m}:${s}`;
}

const chartHandlers = {
  onSelectAirframe(afId) {
    loadSortie(session.sortie.index, afId, 'chart');
  },
  onSelectSortie(idx) {
    loadSortie(idx, session.airframe.id, 'chart');
  },
  onFlySortie() {
    audio.unlock();
    const nextIdx = session.debriefActive ? (session.sortie.index + 1) % 36 : session.sortie.index;
    if (session.debriefActive) loadSortie(nextIdx, session.airframe.id, 'flight');
    else setView('flight');
  },
  onReflySortie() {
    audio.unlock();
    loadSortie(session.sortie.index, session.airframe.id, 'flight');
  },
  onToggleChart() {
    setView(session.viewMode === 'chart' ? 'flight' : 'chart');
  },
};

function loadSortie(idx, afId, viewMode) {
  shotFrozen = false;
  session = createSessionState(idx, afId, session.completedSorties);
  session.viewMode = viewMode;
  chartDirty = true;
  renderFrame();
}

function setView(mode) {
  shotFrozen = false;
  session.viewMode = mode;
  chartDirty = true;
  renderFrame();
}

function syncHudAndChart() {
  const ac = session.aircraft;
  const wp = session.world.waypoints[session.activeLegIndex];
  const wpBrg = wp ? ((Math.atan2(wp.x - ac.x, wp.z - ac.z) * 180) / Math.PI + 360) % 360 : null;

  sortieBadge.textContent = `SORTIE ${session.sortie.number}/36 · ${session.biome.name.toUpperCase()} × ${session.rule.name.toUpperCase()}`;
  hudSpeed.textContent = `SPD ${Math.round(ac.airspeedKt)} KT`;
  hudAlt.textContent = `ALT ${Math.round(ac.altitudeFt)} FT`;
  hudSquall.textContent = fmtSquall(session.squall, session.rule);
  hudSquall.classList.toggle('is-danger', Boolean(session.squall.active && session.squall.etaSec <= 15));
  btnMute.textContent = audio.isMuted() ? '[M] MUTED' : '[M] SFX';

  renderCompassTape(compassCanvas, ac.headingDeg, wpBrg);

  const showChart = session.viewMode === 'chart';
  chartOverlay.classList.toggle('is-hidden', !showChart);
  if (showChart && (chartDirty || lastViewMode !== 'chart')) {
    chartDirty = false;
    renderChartOverlay(chartOverlay, session, chartHandlers);
  }
  lastViewMode = session.viewMode;
}

function renderFrame() {
  if (session.viewMode === 'flight') {
    renderWorldFrame(worldCanvas, session);
    renderInstrumentPanel(panelCanvas, session);
  }
  syncHudAndChart();
  window.__KEELWING_STATE = session;
}

window.addEventListener('resize', fitStage);
window.addEventListener('keydown', (e) => {
  if (shotFrozen && /^(Key[WSADCFB]|Space|Arrow)/.test(e.code)) shotFrozen = false;
  if (e.code === 'KeyP' && !e.repeat) setView(session.viewMode === 'chart' ? 'flight' : 'chart');
});

btnChart.addEventListener('click', () => {
  audio.unlock();
  setView(session.viewMode === 'chart' ? 'flight' : 'chart');
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  audio.toggleMute();
  syncHudAndChart();
});

let lastTs = performance.now();
function loop(ts) {
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;
  if (!shotFrozen) {
    const input = pilotInput.sample();
    if (input.toggleMute) {
      audio.unlock();
      audio.toggleMute();
    }
    if (input.resetSortie) {
      loadSortie(session.sortie.index, session.airframe.id, 'flight');
    } else {
      if (input.roll || input.pitch || input.throttleDelta || input.dropOrHoist) audio.unlock();
      const prevMode = session.viewMode;
      stepSession(session, input, dt);
      if (session.viewMode !== prevMode || session.debriefActive) chartDirty = true;
      audio.update(session, dt);
      renderFrame();
    }
  }
  requestAnimationFrame(loop);
}

fitStage();
renderFrame();
window.__KEELWING_READY = true;
requestAnimationFrame(loop);
