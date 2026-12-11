import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { GestureSample } from '../hand/gesture';
import { frameToView } from '../hand/mapping';
import { InteractionEngine, type FeedbackKind, type InputSource } from '../interaction/engine';
import { computeLayout, foldTask, placeTask, type Layout } from '../interaction/layout';
import { COLORS } from '../origami/catalog';
import type { Bounds, Vec2 } from '../origami/geometry';
import type { OrigamiModel } from '../origami/types';
import { OrigamiRenderer, type Presentation, type SceneSpec, type ViewInsets } from '../render/OrigamiRenderer';
import type { AppState } from '../state/appState';

export interface WorkspaceHandle {
  handSample: (s: GestureSample) => void;
  cancelDrag: () => void;
}

interface Props {
  state: AppState;
  model: OrigamiModel;
  onPlaced: () => void;
  onStepComplete: (stepIndex: number) => void;
  onFeedback: (kind: FeedbackKind | 'grab') => void;
  /** `camera`: the sheet is drawn over the full-size camera video. */
  presentation?: Presentation;
  /** UI drawn over the workspace in the camera view (px). */
  insets?: ViewInsets;
  children?: React.ReactNode;
}

const NO_INSETS: ViewInsets = { right: 0, bottom: 0 };

export const KEYBOARD_STEP = 0.15;

/** Linear fallback mapping when there is no WebGL camera to ray-cast with. */
function fallbackToWorld(region: Bounds, nx: number, ny: number): Vec2 {
  return {
    x: region.minX + (region.maxX - region.minX) * nx,
    y: region.maxY - (region.maxY - region.minY) * ny,
  };
}

export const Workspace = forwardRef<WorkspaceHandle, Props>(function Workspace(
  { state, model, onPlaced, onStepComplete, onFeedback, presentation = 'table', insets = NO_INSETS, children },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<OrigamiRenderer | null>(null);
  const engineRef = useRef(new InteractionEngine());
  const kbPoint = useRef<Vec2 | null>(null);
  const [glError, setGlError] = useState<string | null>(null);
  const [landscape, setLandscape] = useState(true);
  const [grabbing, setGrabbing] = useState(false);

  const layout: Layout = useMemo(() => computeLayout(model, state.size, landscape ? 1.5 : 0.7), [model, state.size, landscape]);
  const step = model.steps[state.stepIndex];

  const task = useMemo(() => {
    if (state.phase === 'placing') return placeTask(layout);
    if (state.phase === 'folding' && step) return foldTask(layout, step);
    return null;
  }, [state.phase, layout, step]);

  // Latest callbacks for the engine.
  const latest = useRef({ state, onPlaced, onStepComplete, onFeedback });
  latest.current = { state, onPlaced, onStepComplete, onFeedback };

  useEffect(() => {
    engineRef.current.setCallbacks({
      onComplete: () => {
        const { state: s, onPlaced: placed, onStepComplete: done } = latest.current;
        setGrabbing(false);
        if (s.phase === 'placing') placed();
        else if (s.phase === 'folding') done(s.stepIndex);
      },
      onFeedback: (k) => {
        setGrabbing(false);
        latest.current.onFeedback(k);
      },
      onGrab: () => {
        setGrabbing(true);
        latest.current.onFeedback('grab');
      },
    });
  }, []);

  useEffect(() => {
    engineRef.current.setTask(task);
    kbPoint.current = null;
    setGrabbing(false);
  }, [task, state.attempt]);

  // Renderer lifecycle.
  useEffect(() => {
    const canvas = canvasRef.current!;
    let renderer: OrigamiRenderer;
    try {
      renderer = new OrigamiRenderer(canvas);
    } catch (e) {
      setGlError(e instanceof Error ? e.message : String(e));
      return;
    }
    rendererRef.current = renderer;
    const el = containerRef.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      renderer.resize(r.width, r.height);
      setLandscape(r.width >= r.height);
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    renderer.resize(r.width, r.height);
    return () => {
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  const presentationRef = useRef(presentation);
  presentationRef.current = presentation;
  useEffect(() => {
    rendererRef.current?.setPresentation(presentation, insets);
  }, [presentation, insets]);

  useEffect(() => {
    const spec: SceneSpec = {
      phase: state.phase,
      model,
      colorHex: COLORS[state.color].hex,
      layout,
      stepIndex: state.stepIndex,
      attempt: state.attempt,
      task,
    };
    rendererRef.current?.setSpec(spec);
  }, [state.phase, state.color, state.stepIndex, state.attempt, model, layout, task]);

  // Animation loop: engine animations + rendering.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      engineRef.current.update(dt);
      rendererRef.current?.frame(engineRef.current.getView(), dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toWorld = useCallback(
    (nx: number, ny: number): Vec2 | null => {
      const r = rendererRef.current;
      if (r) return r.screenToWorld(nx, ny);
      return fallbackToWorld(state.phase === 'folding' ? layout.foldRegion : layout.placeRegion, nx, ny);
    },
    [layout, state.phase],
  );
  const toWorldRef = useRef(toWorld);
  toWorldRef.current = toWorld;

  // ---- hand input
  const handSample = useCallback((s: GestureSample) => {
    const cursor = cursorRef.current;
    const engine = engineRef.current;
    if (s.lost) engine.input({ source: 'hand', point: null, pressed: false, cancel: true });
    if (!s.present) {
      if (!s.lost) engine.input({ source: 'hand', point: null, pressed: false });
      if (cursor) cursor.hidden = true;
      return;
    }
    // Camera view: the video fills the workspace 1:1, so the pointer must land exactly where
    // the fingers are in the video. Table view: the central part of the frame is stretched.
    let { x, y } = s;
    const el = containerRef.current;
    if (presentationRef.current === 'camera' && s.frameX !== undefined && s.frameY !== undefined && el) {
      const r = el.getBoundingClientRect();
      ({ x, y } = frameToView(s.frameX, s.frameY, s.frameAspect ?? 0, r.width, r.height));
    }
    const point = toWorldRef.current(x, y);
    engine.input({ source: 'hand', point, pressed: s.pinching });
    if (cursor) {
      cursor.hidden = false;
      cursor.style.left = `${x * 100}%`;
      cursor.style.top = `${y * 100}%`;
      cursor.classList.toggle('pinching', s.pinching);
      cursor.classList.toggle('hover', engine.getView().hoverGrab);
    }
  }, []);

  useImperativeHandle(ref, () => ({ handSample, cancelDrag: () => engineRef.current.cancel() }), [handSample]);

  // Dev-only hook for automated browser checks (not included in production builds).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__origamiDebug = {
      task: () => engineRef.current.getTask(),
      view: () => engineRef.current.getView(),
      worldToClient: (p: Vec2) => {
        const r = rendererRef.current;
        const rect = containerRef.current!.getBoundingClientRect();
        r?.settleCamera();
        const c = r ? r.worldToCanvas(p) : { x: 0, y: 0 };
        return { x: rect.left + c.x, y: rect.top + c.y };
      },
      hand: handSample,
    };
  }, [handSample]);

  // ---- mouse / touch input
  const pointerInput = (e: React.PointerEvent, pressed: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const source: InputSource = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'mouse';
    engineRef.current.input({ source, point: toWorld(nx, ny), pressed });
  };

  // ---- keyboard input (same engine)
  const onKeyDown = (e: React.KeyboardEvent) => {
    const engine = engineRef.current;
    const t = engine.getTask();
    if (!t) return;
    const view = engine.getView();
    const kbDragging = view.mode === 'dragging' && view.activeSource === 'keyboard';
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (kbDragging) {
        engine.input({ source: 'keyboard', point: kbPoint.current, pressed: false });
      } else if (view.mode === 'idle') {
        kbPoint.current = { ...t.grab };
        engine.input({ source: 'keyboard', point: kbPoint.current, pressed: true });
      }
      return;
    }
    const dirs: Record<string, Vec2> = {
      ArrowUp: { x: 0, y: 1 },
      ArrowDown: { x: 0, y: -1 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
    };
    const d = dirs[e.key];
    if (d && kbDragging && kbPoint.current) {
      e.preventDefault();
      kbPoint.current = { x: kbPoint.current.x + d.x * KEYBOARD_STEP, y: kbPoint.current.y + d.y * KEYBOARD_STEP };
      engine.input({ source: 'keyboard', point: kbPoint.current, pressed: true });
      return;
    }
    if (e.key === 'Escape' && kbDragging) {
      e.preventDefault();
      engine.cancel();
    }
  };

  const interactive = state.phase === 'placing' || state.phase === 'folding';
  const label =
    state.phase === 'placing'
      ? 'Рабочая область. Перенесите лист из стопки в отмеченный круг. Клавиатура: Пробел — взять, стрелки — вести, Пробел — положить.'
      : state.phase === 'folding'
        ? `Рабочая область, шаг ${state.stepIndex + 1}: ${step?.def.title}. Клавиатура: Пробел — взять отмеченную точку, стрелки — вести по стрелке, Пробел — отпустить, Esc — отменить.`
        : state.phase === 'done'
          ? `Готовая фигурка: ${model.name}`
          : 'Стол со стопкой бумаги';

  return (
    <div
      ref={containerRef}
      className={`workspace ${grabbing ? 'is-grabbing' : ''}`}
      tabIndex={interactive ? 0 : -1}
      role="application"
      aria-label={label}
      data-testid="workspace"
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (!interactive) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        pointerInput(e, true);
      }}
      onPointerMove={(e) => interactive && pointerInput(e, e.buttons !== 0 || e.pointerType === 'touch')}
      onPointerUp={(e) => interactive && pointerInput(e, false)}
      onPointerCancel={() => engineRef.current.input({ source: 'touch', point: null, pressed: false, cancel: true })}
    >
      <canvas ref={canvasRef} className="workspace-canvas" aria-hidden="true" />
      <div ref={cursorRef} className="hand-cursor" hidden aria-hidden="true" />
      {state.phase === 'placing' && (
        <p className="workspace-caption">
          Возьмите верхний лист из стопки и перенесите его {presentation === 'camera' ? 'в отмеченный круг' : 'на коврик'}
        </p>
      )}
      {glError && (
        <div className="workspace-error" role="alert">
          <strong>3D-графика недоступна.</strong> Браузер не смог запустить WebGL, поэтому лист не отображается. Включите аппаратное
          ускорение или откройте приложение в свежей версии Chrome, Edge, Firefox или Safari. Шаги можно пройти с клавиатуры: фокус на
          рабочей области, Пробел — взять, стрелки — вести, Пробел — отпустить.
        </div>
      )}
      {children}
    </div>
  );
});
