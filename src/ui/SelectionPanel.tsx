import { COLORS, COLOR_IDS, FORMAT_LABEL, getModels, MODEL_IDS, SIZES, SIZE_IDS } from '../origami/catalog';
import type { ColorId, ModelId, SizeId } from '../origami/types';
import type { AppState } from '../state/appState';
import { ModelIcon } from './ModelIcon';

interface Props {
  state: AppState;
  onModel: (id: ModelId) => void;
  onSize: (id: SizeId) => void;
  onColor: (id: ColorId) => void;
  onStart: () => void;
}

export function paperDescription(state: AppState): string {
  const model = getModels()[state.modelId];
  return `${COLORS[state.color].label.toLowerCase()}, ${FORMAT_LABEL[model.format]}, ${SIZES[state.size].dimensions[model.format]} (${SIZES[state.size].label.toLowerCase()})`;
}

export function SelectionPanel({ state, onModel, onSize, onColor, onStart }: Props) {
  const models = getModels();
  const model = models[state.modelId];
  return (
    <div className="panel-section">
      <h2>Что складываем?</h2>
      <fieldset className="choice-group">
        <legend>Модель</legend>
        <div className="model-grid">
          {MODEL_IDS.map((id) => (
            <label key={id} className={`model-card ${state.modelId === id ? 'checked' : ''}`}>
              <input type="radio" name="model" value={id} checked={state.modelId === id} onChange={() => onModel(id)} />
              <ModelIcon id={id} />
              <span className="model-name">{models[id].name}</span>
              <span className="model-desc">{models[id].description}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="choice-group">
        <legend>Размер листа</legend>
        <div className="size-row">
          {SIZE_IDS.map((id) => (
            <label key={id} className={`size-chip ${state.size === id ? 'checked' : ''}`}>
              <input type="radio" name="size" value={id} checked={state.size === id} onChange={() => onSize(id)} />
              <span className={`size-swatch size-${id}`} aria-hidden="true" />
              <span>
                {SIZES[id].label}
                <small>{SIZES[id].dimensions[model.format]}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="choice-group">
        <legend>Цвет бумаги</legend>
        <div className="color-row">
          {COLOR_IDS.map((id) => (
            <label key={id} className={`color-chip ${state.color === id ? 'checked' : ''}`}>
              <input type="radio" name="color" value={id} checked={state.color === id} onChange={() => onColor(id)} />
              <span className="color-swatch" style={{ background: COLORS[id].hex }} aria-hidden="true" />
              <span>{COLORS[id].label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <p className="summary" data-testid="selection-summary">
        Вы будете складывать <strong>{model.nameAcc}</strong>. Лист: {paperDescription(state)}. Шагов: {model.steps.length}.
      </p>
      <button type="button" className="btn primary" onClick={onStart}>
        Взять лист из стопки
      </button>
    </div>
  );
}
