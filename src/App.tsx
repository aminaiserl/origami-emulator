import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { GestureSample } from './hand/gesture';
import { createHandLandmarker } from './hand/landmarker';
import { useHandTracking, type CameraStatus } from './hand/useHandTracking';
import type { FeedbackKind } from './interaction/engine';
import { getModel } from './origami/catalog';
import type { ViewInsets } from './render/OrigamiRenderer';
import { appReducer, initialAppState } from './state/appState';
import { CameraPanel } from './ui/CameraPanel';
import { FeedbackLine, feedbackText, type Feedback } from './ui/Feedback';
import { ModelIcon } from './ui/ModelIcon';
import { paperDescription, SelectionPanel } from './ui/SelectionPanel';
import { StepPanel } from './ui/StepPanel';
import { Workspace, type WorkspaceHandle } from './ui/Workspace';

const isMobileDevice = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

/** Statuses in which the camera video is live and shown full-size behind the sheet. */
const CAMERA_VIEW_STATUSES: CameraStatus[] = ['loading', 'no-hand', 'hand'];

/** How much of the stage the floating panel covers, on the right (wide) or at the bottom (narrow). */
function measureInsets(stage: HTMLElement, panel: HTMLElement): ViewInsets {
  const s = stage.getBoundingClientRect();
  const p = panel.getBoundingClientRect();
  if (s.width === 0 || s.height === 0 || p.width === 0) return { right: 0, bottom: 0 };
  if (p.left > s.left + s.width / 2) return { right: Math.max(0, Math.round(s.right - p.left)), bottom: 0 };
  return { right: 0, bottom: Math.max(0, Math.round(s.bottom - p.top)) };
}

interface AppProps {
  /** Injection point for tests. */
  createLandmarker?: () => Promise<HandLandmarker>;
}

export default function App({ createLandmarker = createHandLandmarker }: AppProps) {
  const [state, dispatch] = useReducer(appReducer, initialAppState);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const workspaceRef = useRef<WorkspaceHandle>(null);
  const feedbackId = useRef(0);
  const model = useMemo(() => getModel(state.modelId), [state.modelId]);

  const say = useCallback((text: string, tone: Feedback['tone']) => {
    setFeedback({ id: ++feedbackId.current, text, tone });
  }, []);

  const onSample = useCallback((s: GestureSample) => workspaceRef.current?.handSample(s), []);
  const hand = useHandTracking(onSample, createLandmarker);
  const cameraView = CAMERA_VIEW_STATUSES.includes(hand.status);

  const stageRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [insets, setInsets] = useState<ViewInsets>({ right: 0, bottom: 0 });
  useEffect(() => {
    const stage = stageRef.current;
    const panel = panelRef.current;
    if (!cameraView || !stage || !panel) {
      setInsets((prev) => (prev.right === 0 && prev.bottom === 0 ? prev : { right: 0, bottom: 0 }));
      return;
    }
    const update = () => {
      const next = measureInsets(stage, panel);
      setInsets((prev) => (prev.right === next.right && prev.bottom === next.bottom ? prev : next));
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(stage);
    ro?.observe(panel);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [cameraView]);

  const onFeedback = useCallback(
    (kind: FeedbackKind | 'grab') => {
      const phase = state.phase === 'placing' ? 'placing' : 'folding';
      const f = feedbackText(kind, phase);
      say(f.text, f.tone);
    },
    [state.phase, say],
  );

  // Clear stale feedback when the context changes.
  useEffect(() => {
    if (state.phase === 'select') setFeedback(null);
  }, [state.phase]);

  const onPlaced = useCallback(() => {
    dispatch({ type: 'sheetPlaced' });
    say('Лист на столе. Начинаем складывать!', 'success');
  }, [say]);

  const onStepComplete = useCallback(
    (stepIndex: number) => {
      dispatch({ type: 'stepCompleted', stepIndex });
      say(`Отлично! Шаг ${stepIndex + 1} выполнен.`, 'success');
    },
    [say],
  );

  const retry = () => {
    workspaceRef.current?.cancelDrag();
    dispatch({ type: 'retryStep' });
    say('Шаг начат заново.', 'info');
  };

  return (
    <div className={`app ${cameraView ? 'is-camera-view' : ''}`} data-testid="app">
      <header className="app-header">
        <div className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true" className="brand-mark">
            <path d="M2 22 16 4l14 18-14-4z" fill="#d62839" />
            <path d="M16 4v14l14 4z" fill="#a51d2c" />
          </svg>
          <div>
            <h1>Оригами руками</h1>
            <p className="tagline">Складывайте бумажные фигурки жестами перед камерой — или мышью и касанием</p>
          </div>
        </div>
      </header>

      <main className="layout">
        <section ref={stageRef} className={`stage phase-${state.phase}`} aria-label="Стол для складывания">
          <Workspace
            ref={workspaceRef}
            state={state}
            model={model}
            onPlaced={onPlaced}
            onStepComplete={onStepComplete}
            onFeedback={onFeedback}
            presentation={cameraView ? 'camera' : 'table'}
            insets={insets}
          >
            <video
              ref={hand.videoRef}
              className={`camera-preview ${hand.status === 'off' ? 'is-off' : ''}`}
              muted
              playsInline
              aria-label="Изображение с камеры (зеркально)"
            />
          </Workspace>
        </section>

        <aside ref={panelRef} className="panel" aria-label="Панель управления">
          {state.phase === 'select' && (
            <SelectionPanel
              state={state}
              onModel={(modelId) => dispatch({ type: 'selectModel', modelId })}
              onSize={(size) => dispatch({ type: 'selectSize', size })}
              onColor={(color) => dispatch({ type: 'selectColor', color })}
              onStart={() => dispatch({ type: 'startPlacing' })}
            />
          )}

          {state.phase === 'placing' && (
            <div className="panel-section">
              <h2>Положите лист на стол</h2>
              <p className="summary">
                Складываем <strong>{model.nameAcc}</strong>. Лист: {paperDescription(state)}.
              </p>
              <p className="step-instruction">
                Возьмите верхний лист из стопки — щипком пальцев перед камерой, мышью или касанием — и перенесите его {cameraView ? 'в отмеченный круг в центре' : 'на коврик в центре стола'}. С клавиатуры: фокус на столе, Пробел — взять, стрелки — нести, Пробел — положить.
              </p>
              <FeedbackLine feedback={feedback} />
              <div className="btn-row">
                <button type="button" className="btn ghost" onClick={() => dispatch({ type: 'backToSelection' })}>
                  Назад к выбору
                </button>
              </div>
            </div>
          )}

          {state.phase === 'folding' && (
            <>
              <p className="summary compact">
                <ModelIcon id={model.id} /> {model.name} · {paperDescription(state)}
              </p>
              <StepPanel
                state={state}
                model={model}
                feedback={feedback}
                onRetry={retry}
                onRestart={() => {
                  workspaceRef.current?.cancelDrag();
                  dispatch({ type: 'restartModel' });
                  say('Начинаем модель заново с ровного листа.', 'info');
                }}
                onBack={() => dispatch({ type: 'backToSelection' })}
              />
            </>
          )}

          {state.phase === 'done' && (
            <div className="panel-section done-panel">
              <h2>Готово! {model.name} сложен.</h2>
              <p>
                Все {model.steps.length} шагов выполнены. Лист: {paperDescription(state)}. Фигурка медленно вращается{cameraView ? '' : ' на столе'} — полюбуйтесь результатом.
              </p>
              <div className="btn-row">
                <button type="button" className="btn primary" onClick={() => dispatch({ type: 'restartModel' })}>
                  Сложить ещё раз
                </button>
                <button type="button" className="btn" onClick={() => dispatch({ type: 'backToSelection' })}>
                  Выбрать другую модель
                </button>
              </div>
            </div>
          )}

          <CameraPanel status={hand.status} pinching={hand.pinching} onStart={hand.start} onStop={hand.stop} isMobile={isMobileDevice()} />
        </aside>
      </main>
    </div>
  );
}
