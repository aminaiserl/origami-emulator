import type { OrigamiModel } from '../origami/types';
import type { AppState } from '../state/appState';
import { FeedbackLine, type Feedback } from './Feedback';

interface Props {
  state: AppState;
  model: OrigamiModel;
  feedback: Feedback | null;
  onRetry: () => void;
  onRestart: () => void;
  onBack: () => void;
}

const KIND_LABEL: Record<string, string> = {
  valley: 'сгиб «долиной»',
  mountain: 'сгиб «горой»',
  crease: 'наметить линию',
  turn: 'переворот',
  squash: 'раскрыть и расплющить',
  petal: 'лепестковый сгиб',
  reverse: 'обратный складной сгиб',
  open: 'раскрыть',
};

export function StepPanel({ state, model, feedback, onRetry, onRestart, onBack }: Props) {
  const step = model.steps[state.stepIndex];
  const total = model.steps.length;
  return (
    <div className="panel-section">
      <div className="step-head">
        <span className="step-counter">
          Шаг {state.stepIndex + 1} из {total}
        </span>
        <span className="step-kind">{KIND_LABEL[step.def.kind]}</span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label="Прогресс складывания"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={state.stepIndex}
        aria-valuetext={`Выполнено шагов: ${state.stepIndex} из ${total}`}
      >
        {model.steps.map((s, i) => (
          <span key={i} className={`progress-dot ${i < state.stepIndex ? 'done' : i === state.stepIndex ? 'current' : ''}`} title={s.def.title} />
        ))}
      </div>
      <h2 className="step-title">{step.def.title}</h2>
      <p className="step-instruction">{step.def.instruction}</p>
      <p className="step-done">
        <strong>Как понять, что готово:</strong> {step.def.doneHint}
      </p>
      <ul className="legend" aria-label="Обозначения на листе">
        <li>
          <span className="legend-icon grab" aria-hidden="true" /> кружок — где взять (щипок или нажатие)
        </li>
        <li>
          <span className="legend-icon arrow" aria-hidden="true" /> стрелка — куда вести
        </li>
        <li>
          <span className="legend-icon line" aria-hidden="true" /> пунктир — линия сгиба
          {step.def.hinges[0].dir === 'mountain' ? ' (фиолетовый — «гора», лист уходит назад)' : ''}
        </li>
        <li>
          <span className="legend-icon target" aria-hidden="true" /> пунктирный круг — цель, отпустите внутри
        </li>
      </ul>
      <FeedbackLine feedback={feedback} />
      <div className="btn-row">
        <button type="button" className="btn" onClick={onRetry}>
          Повторить шаг
        </button>
        <button type="button" className="btn" onClick={onRestart}>
          Начать заново
        </button>
        <button type="button" className="btn ghost" onClick={onBack}>
          Другая модель
        </button>
      </div>
    </div>
  );
}
