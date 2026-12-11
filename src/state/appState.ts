import { getModel } from '../origami/catalog';
import type { ColorId, ModelId, SizeId } from '../origami/types';

export type Phase = 'select' | 'placing' | 'folding' | 'done';

export interface AppState {
  phase: Phase;
  modelId: ModelId;
  size: SizeId;
  color: ColorId;
  stepIndex: number;
  /** Increments on every (re)start of a step so the workspace resets its interaction. */
  attempt: number;
}

export type AppAction =
  | { type: 'selectModel'; modelId: ModelId }
  | { type: 'selectSize'; size: SizeId }
  | { type: 'selectColor'; color: ColorId }
  | { type: 'startPlacing' }
  | { type: 'sheetPlaced' }
  | { type: 'stepCompleted'; stepIndex: number }
  | { type: 'retryStep' }
  | { type: 'restartModel' }
  | { type: 'backToSelection' };

export const initialAppState: AppState = {
  phase: 'select',
  modelId: 'crane',
  size: 'medium',
  color: 'red',
  stepIndex: 0,
  attempt: 0,
};

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'selectModel':
      return state.phase === 'select' ? { ...state, modelId: action.modelId } : state;
    case 'selectSize':
      return state.phase === 'select' ? { ...state, size: action.size } : state;
    case 'selectColor':
      return state.phase === 'select' ? { ...state, color: action.color } : state;
    case 'startPlacing':
      return state.phase === 'select' ? { ...state, phase: 'placing', stepIndex: 0, attempt: state.attempt + 1 } : state;
    case 'sheetPlaced':
      return state.phase === 'placing' ? { ...state, phase: 'folding', stepIndex: 0, attempt: state.attempt + 1 } : state;
    case 'stepCompleted': {
      // Ignore stale completions (double events, completion of an already finished step).
      if (state.phase !== 'folding' || action.stepIndex !== state.stepIndex) return state;
      const total = getModel(state.modelId).steps.length;
      if (state.stepIndex + 1 >= total) return { ...state, phase: 'done', attempt: state.attempt + 1 };
      return { ...state, stepIndex: state.stepIndex + 1, attempt: state.attempt + 1 };
    }
    case 'retryStep':
      return state.phase === 'folding' || state.phase === 'placing' ? { ...state, attempt: state.attempt + 1 } : state;
    case 'restartModel':
      return state.phase === 'folding' || state.phase === 'done'
        ? { ...state, phase: 'folding', stepIndex: 0, attempt: state.attempt + 1 }
        : state;
    case 'backToSelection':
      return { ...state, phase: 'select', stepIndex: 0, attempt: state.attempt + 1 };
    default:
      return state;
  }
}
