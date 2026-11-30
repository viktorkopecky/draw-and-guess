'use strict';

// Server přijímá nejvýše 12 bodů v dávce; klient posílá méně.
const MAX_POINTS_PER_BATCH = 8;
const EMIT_INTERVAL_MS = 30;
const MAX_LOCAL_BATCHES = 2000;

export function setupCanvas(socket) {
  const areaEl = document.getElementById('drawing-area');
  const toolbarEl = document.getElementById('drawing-toolbar');
  const canvas = document.getElementById('draw-canvas');
  const colorEl = document.getElementById('draw-color');
  const swatchesEl = document.getElementById('color-swatches');
  const widthEl = document.getElementById('draw-width');
  const widthValueEl = document.getElementById('width-value');
  const eraserBtn = document.getElementById('draw-eraser');
  const clearBtn = document.getElementById('draw-clear');
  const statusEl = document.getElementById('draw-status');
  const ctx = canvas.getContext('2d');

  let state = { active: false, canDraw: false, round: 0, drawerName: '' };
  let batches = [];
  let eraseActive = false;
  let activePointerId = null;
  let strokeId = 0;
  let pending = [];
  let lastEmitAt = 0;
  let lastStrokeId = null;
  let lastPoint = null;
  let lastUpdateKey = '';

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function redraw() {
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    lastStrokeId = null;
    lastPoint = null;
    for (const batch of batches) drawBatch(batch);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * ratio);
    const height = Math.round(rect.height * ratio);
    if (canvas.width === width && canvas.height === height) return;

    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    redraw();
  }

  function drawBatch(batch) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || !batch || !Array.isArray(batch.points) || !batch.points.length) return;

    const lineWidth = Math.max(1, batch.width * width);
    const paint = batch.erase ? '#000000' : batch.color;
    ctx.save();
    ctx.globalCompositeOperation = batch.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = paint;
    ctx.fillStyle = paint;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const first = batch.points[0];
    if (batch.strokeId === lastStrokeId && lastPoint) {
      ctx.beginPath();
      ctx.moveTo(lastPoint.x * width, lastPoint.y * height);
      for (const point of batch.points) ctx.lineTo(point.x * width, point.y * height);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(first.x * width, first.y * height, lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      if (batch.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(first.x * width, first.y * height);
        for (const point of batch.points.slice(1)) ctx.lineTo(point.x * width, point.y * height);
        ctx.stroke();
      }
    }
    ctx.restore();

    lastStrokeId = batch.strokeId;
    lastPoint = batch.points[batch.points.length - 1];
  }

  function applyBatch(batch) {
    if (!state.active) return;
    drawBatch(batch);
    batches.push(batch);
    if (batches.length > MAX_LOCAL_BATCHES) batches.splice(0, batches.length - MAX_LOCAL_BATCHES);
  }

  function clear() {
    batches = [];
    redraw();
  }

  function replay(incoming) {
    batches = incoming.slice(-MAX_LOCAL_BATCHES);
    redraw();
  }

  function reset() {
    activePointerId = null;
    pending = [];
    eraseActive = false;
    updateEraserButton();
    lastUpdateKey = '';
    clear();
  }

  function update(next) {
    const nextKey = `${next.active}|${next.canDraw}|${next.round}|${next.drawerName}`;
    if (nextKey === lastUpdateKey) return;
    lastUpdateKey = nextKey;

    if (!next.active && activePointerId !== null) {
      activePointerId = null;
      pending = [];
    }
    state = next;
    areaEl.classList.toggle('hidden', !state.active);
    toolbarEl.classList.toggle('hidden', !state.active || !state.canDraw);
    canvas.style.cursor = state.active && state.canDraw ? 'crosshair' : 'default';
    if (state.active) {
      resize();
      if (!eraseActive) {
        setStatus(state.canDraw ? 'Kreslíš. Tahy se odesílají ostatním.' : `${state.drawerName || 'Hráč'} právě kreslí.`);
      }
    }
  }

  function updateEraserButton() {
    eraserBtn.setAttribute('aria-pressed', String(eraseActive));
    eraserBtn.classList.toggle('active-tool', eraseActive);
  }

  const SWATCHES = [
    ['#1f2937', 'Tmavá'],
    ['#ef4444', 'Červená'],
    ['#f97316', 'Oranžová'],
    ['#facc15', 'Žlutá'],
    ['#22c55e', 'Zelená'],
    ['#22d3ee', 'Azurová'],
    ['#3b82f6', 'Modrá'],
    ['#a855f7', 'Fialová'],
  ];

  function activateSwatch(active) {
    for (const button of swatchesEl.children) {
      const selected = button === active;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  for (const [color, label] of SWATCHES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.style.setProperty('--swatch', color);
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      colorEl.value = color;
      eraseActive = false;
      updateEraserButton();
      activateSwatch(button);
      setStatus(state.canDraw ? 'Kreslíš. Tahy se odesílají ostatním.' : '');
    });
    swatchesEl.append(button);
  }
  activateSwatch(swatchesEl.firstElementChild);
  widthValueEl.textContent = widthEl.value;

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const clamp = (value) => Math.min(1, Math.max(0, Math.round(value * 10000) / 10000));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  }

  function flush() {
    while (pending.length) {
      const batch = {
        round: state.round,
        strokeId,
        points: pending.splice(0, MAX_POINTS_PER_BATCH),
        color: eraseActive ? '#000000' : colorEl.value,
        width: Number(widthEl.value) / 1000,
        erase: eraseActive,
      };
      lastEmitAt = Date.now();
      applyBatch(batch);
      socket.emit('draw:stroke', batch);
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!state.active || !state.canDraw || activePointerId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    activePointerId = event.pointerId;
    strokeId += 1;
    pending = [pointFromEvent(event)];
    flush();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activePointerId) return;
    event.preventDefault();
    pending.push(pointFromEvent(event));
    if (pending.length >= MAX_POINTS_PER_BATCH || Date.now() - lastEmitAt >= EMIT_INTERVAL_MS) flush();
  });

  function finishStroke(event) {
    if (event.pointerId !== activePointerId) return;
    flush();
    activePointerId = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  eraserBtn.addEventListener('click', () => {
    eraseActive = !eraseActive;
    updateEraserButton();
    setStatus(eraseActive ? 'Guma zapnutá.' : state.canDraw ? 'Kreslíš. Tahy se odesílají ostatním.' : '');
  });

  colorEl.addEventListener('input', () => {
    activateSwatch(null);
    if (!eraseActive) return;
    eraseActive = false;
    updateEraserButton();
  });

  widthEl.addEventListener('input', () => {
    widthValueEl.textContent = widthEl.value;
  });

  clearBtn.addEventListener('click', () => {
    if (!state.active || !state.canDraw) return;
    clear();
    socket.emit('draw:clear', { round: state.round });
  });

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  updateEraserButton();

  return { update, applyBatch, replay, clear, reset, setStatus };
}
