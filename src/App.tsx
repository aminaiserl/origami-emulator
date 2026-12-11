import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { GestureSample } from './hand/gesture';
import { createHandLandmarker } from './hand/landmarker';
import { useHandTracking } from './hand/useHandTracking';
import type { FeedbackKind } from './interaction/engine';
import { getModel } from './origami/catalog';
import { appReducer, initialAppState } from './state/appState';
import { CameraPanel } from './ui/CameraPanel';
import { FeedbackLine, feedbackText, type Feedback } from './ui/Feedback';
import { ModelIcon } from './ui/ModelIcon';
import { paperDescription, SelectionPanel } from './ui/SelectionPanel';
import { StepPanel } from './ui/StepPanel';
import { Workspace, type WorkspaceHandle } from './ui/Workspace';

const isMobileDevice = () =>
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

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
    <div className="app">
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
        <section className={`stage phase-${state.phase}`} aria-label="Стол для складывания">
          <Workspace
            ref={workspaceRef}
            state={state}
            model={model}
            onPlaced={onPlaced}
            onStepComplete={onStepComplete}
            onFeedback={onFeedback}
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

        <aside className="panel" aria-label="Панель управления">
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
                Возьмите верхний лист из стопки — щипком пальцев перед камерой, мышью или касанием — и перенесите его на коврик в центре
                стола. С клавиатуры: фокус на столе, Пробел — взять, стрелки — нести, Пробел — положить.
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
                Все {model.steps.length} шагов выполнены. Лист: {paperDescription(state)}. Фигурка медленно вращается на столе — полюбуйтесь
                результатом.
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
