/**
 * Human CAPTCHA · Unified Safe Vector Sketch Engine (Canvas 2D, Zero SVG Execution)
 * Used identically across /host, /play, and /solo so human and AI sketches share
 * the exact same brush weight, smoothing, and canvas grid (zero style leakage).
 */

export const DRAW_MAX_STROKES = 18;
export const DRAW_MAX_POINTS_PER_STROKE = 48;
export const DRAW_MAX_TOTAL_POINTS = 320;

function round3(v) {
  return Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
}

function prefersReducedMotion() {
  return Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
}

function drawGridBackground(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0c121d';
  ctx.fillRect(0, 0, w, h);

  // Subtle verification drafting grid
  ctx.strokeStyle = 'rgba(243, 239, 231, 0.055)';
  ctx.lineWidth = 1;
  const step = Math.max(18, Math.round(w / 8));
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();
}

function drawSmoothStroke(ctx, stroke, w, h, maxFraction = 1) {
  if (!Array.isArray(stroke) || stroke.length < 2) return;
  const totalSegs = stroke.length - 1;
  const segLimit = totalSegs * Math.max(0, Math.min(1, maxFraction));
  if (segLimit <= 0) return;

  ctx.beginPath();
  ctx.moveTo(stroke[0][0] * w, stroke[0][1] * h);

  const fullSegs = Math.floor(segLimit);
  for (let i = 1; i <= fullSegs; i += 1) {
    const prev = stroke[i - 1];
    const curr = stroke[i];
    const mx = ((prev[0] + curr[0]) / 2) * w;
    const my = ((prev[1] + curr[1]) / 2) * h;
    ctx.quadraticCurveTo(prev[0] * w, prev[1] * h, mx, my);
  }

  if (fullSegs < totalSegs) {
    const frac = segLimit - fullSegs;
    const a = stroke[fullSegs];
    const b = stroke[fullSegs + 1];
    const ex = (a[0] + (b[0] - a[0]) * frac) * w;
    const ey = (a[1] + (b[1] - a[1]) * frac) * h;
    ctx.lineTo(ex, ey);
  } else {
    const last = stroke[stroke.length - 1];
    ctx.lineTo(last[0] * w, last[1] * h);
  }

  ctx.stroke();
}

function syncCanvasResolution(canvas, fallbackW = 320, fallbackH = 220) {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(120, Math.round(rect.width || fallbackW));
  const cssH = Math.max(90, Math.round(rect.height || fallbackH));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pxW = Math.round(cssW * dpr);
  const pxH = Math.round(cssH * dpr);
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: cssW, h: cssH };
}

/**
 * Render a readonly vector drawing onto a <canvas>.
 * Supports optional progressive stroke-by-stroke playback animation.
 */
export function renderDrawing(
  canvas,
  drawing,
  {
    animate = false,
    durationMs = 1100,
    strokeColor = '#f3efe7',
    lineWidth = 3,
    emptyText = '未作画',
  } = {},
) {
  if (!canvas) return () => {};
  let rafId = null;
  let cancelled = false;

  const strokes = Array.isArray(drawing?.strokes) ? drawing.strokes : [];

  const paintAt = (progress) => {
    if (cancelled) return;
    const { ctx, w, h } = syncCanvasResolution(canvas, 320, 190);
    drawGridBackground(ctx, w, h);

    if (strokes.length === 0) {
      ctx.fillStyle = 'rgba(177, 189, 206, 0.55)';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emptyText, w / 2, h / 2);
      return;
    }

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(2, Math.min(4.2, (w / 100) * (lineWidth / 3)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const totalStrokes = strokes.length;
    const cursor = progress * totalStrokes;

    for (let i = 0; i < totalStrokes; i += 1) {
      const localProgress = Math.max(0, Math.min(1, cursor - i));
      if (localProgress <= 0) break;
      drawSmoothStroke(ctx, strokes[i], w, h, localProgress);
    }
  };

  if (!animate || strokes.length === 0 || prefersReducedMotion()) {
    requestAnimationFrame(() => paintAt(1));
  } else {
    const start = performance.now();
    const tick = (now) => {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / Math.max(250, durationMs));
      // Ease-out curve for crisp sketching cadence
      const eased = 1 - Math.pow(1 - t, 2.2);
      paintAt(eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  return () => {
    cancelled = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}

/**
 * Interactive touch/mouse drawing pad for Mobile Player WRITE phase.
 */
export function createSketchPad(canvas, { initialDrawing = null, onChange = () => {} } = {}) {
  const strokes = Array.isArray(initialDrawing?.strokes)
    ? initialDrawing.strokes.map((st) => st.map(([x, y]) => [round3(x), round3(y)]))
    : [];

  let activeStroke = null;
  let activePointerId = null;

  function totalPointsCount() {
    let n = 0;
    for (const s of strokes) n += s.length;
    if (activeStroke) n += activeStroke.length;
    return n;
  }

  function redraw() {
    const { ctx, w, h } = syncCanvasResolution(canvas, 340, 240);
    drawGridBackground(ctx, w, h);

    const all = activeStroke ? [...strokes, activeStroke] : strokes;
    if (all.length === 0) {
      ctx.fillStyle = 'rgba(177, 189, 206, 0.42)';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('在此手指或鼠标作画（统一极简线条）', w / 2, h / 2);
      return;
    }

    ctx.strokeStyle = '#f3efe7';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const st of all) {
      drawSmoothStroke(ctx, st, w, h, 1);
    }
  }

  function getNormalizedPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = round3((ev.clientX - rect.left) / Math.max(1, rect.width));
    const y = round3((ev.clientY - rect.top) / Math.max(1, rect.height));
    return [x, y];
  }

  function notify() {
    onChange({
      strokeCount: strokes.length,
      maxStrokes: DRAW_MAX_STROKES,
      totalPoints: totalPointsCount(),
      maxTotalPoints: DRAW_MAX_TOTAL_POINTS,
      hasContent: strokes.length > 0,
      drawing: strokes.length > 0 ? { strokes: strokes.map((s) => s.map(([x, y]) => [x, y])) } : null,
    });
  }

  function onPointerDown(ev) {
    if (activePointerId !== null) return;
    if (strokes.length >= DRAW_MAX_STROKES || totalPointsCount() >= DRAW_MAX_TOTAL_POINTS - 2) {
      return;
    }
    ev.preventDefault();
    activePointerId = ev.pointerId;
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore if pointer capture unsupported
    }
    const pt = getNormalizedPoint(ev);
    // Start with tiny 2-point segment so even a quick tap leaves a crisp dot
    activeStroke = [pt, [round3(pt[0] + 0.004), round3(pt[1] + 0.004)]];
    redraw();
  }

  function onPointerMove(ev) {
    if (activePointerId !== ev.pointerId || !activeStroke) return;
    ev.preventDefault();
    if (
      activeStroke.length >= DRAW_MAX_POINTS_PER_STROKE ||
      totalPointsCount() >= DRAW_MAX_TOTAL_POINTS
    ) {
      return;
    }
    const pt = getNormalizedPoint(ev);
    const prev = activeStroke[activeStroke.length - 1];
    const dist = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
    if (dist < 0.015) return;
    activeStroke.push(pt);
    redraw();
  }

  function finishStroke(ev) {
    if (activePointerId !== ev.pointerId || !activeStroke) return;
    activePointerId = null;
    try {
      canvas.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore
    }
    if (activeStroke.length >= 2) {
      strokes.push(activeStroke);
    }
    activeStroke = null;
    redraw();
    notify();
  }

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => redraw());
    resizeObserver.observe(canvas);
  }

  requestAnimationFrame(() => {
    redraw();
    notify();
  });

  return {
    undo() {
      if (strokes.length === 0) return;
      strokes.pop();
      redraw();
      notify();
    },
    clear() {
      strokes.length = 0;
      activeStroke = null;
      redraw();
      notify();
    },
    getDrawing() {
      return strokes.length > 0 ? { strokes: strokes.map((s) => s.map(([x, y]) => [x, y])) } : null;
    },
    destroy() {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', finishStroke);
      canvas.removeEventListener('pointercancel', finishStroke);
      if (resizeObserver) resizeObserver.disconnect();
    },
  };
}
