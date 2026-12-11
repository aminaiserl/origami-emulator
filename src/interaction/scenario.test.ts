import { describe, expect, it } from 'vitest';
import { getModel, MODEL_IDS, SIZE_IDS } from '../origami/catalog';
import { appReducer, initialAppState, type AppState } from '../state/appState';
import { InteractionEngine, type InputSource } from './engine';
import { computeLayout, foldTask, placeTask } from './layout';

/**
 * End-to-end logic scenario: the same engine the UI uses, driven step by step with a
 * pointer that moves from the marked point to the target, as a user would.
 */
function runModel(modelId: AppState['modelId'], size: AppState['size'], source: InputSource) {
  let state: AppState = appReducer({ ...initialAppState }, { type: 'selectModel', modelId });
  state = appReducer(state, { type: 'selectSize', size });
  state = appReducer(state, { type: 'startPlacing' });
  const model = getModel(modelId);
  const layout = computeLayout(model, size, 1.5);
  const engine = new InteractionEngine({
    onComplete: () => {
      state =
        state.phase === 'placing'
          ? appReducer(state, { type: 'sheetPlaced' })
          : appReducer(state, { type: 'stepCompleted', stepIndex: state.stepIndex });
    },
  });

  const perform = (fraction: number) => {
    const task = state.phase === 'placing' ? placeTask(layout) : foldTask(layout, model.steps[state.stepIndex]);
    engine.setTask(task);
    const { grab, target } = task;
    // slightly imprecise hand: start next to the point, end next to the target
    const jitter = 0.08;
    engine.input({ source, point: { x: grab.x + jitter, y: grab.y - jitter }, pressed: true });
    for (let i = 1; i <= 10; i++) {
      const k = (i / 10) * fraction;
      engine.input({ source, point: { x: grab.x + (target.x - grab.x) * k + jitter, y: grab.y + (target.y - grab.y) * k }, pressed: true });
    }
    engine.input({ source, point: null, pressed: false });
    for (let i = 0; i < 20; i++) engine.update(100);
  };

  perform(1);
  expect(state.phase).toBe('folding');
  let guard = 0;
  while (state.phase === 'folding' && guard++ < 50) {
    const before = state.stepIndex;
    perform(0.4); // a failed attempt first
    expect(state.stepIndex).toBe(before);
    perform(1);
  }
  return state;
}

describe('every model can be folded to the end', () => {
  for (const id of MODEL_IDS) {
    it(`${id}: all steps with mouse, failed attempts do not break the state`, () => {
      const final = runModel(id, 'medium', 'mouse');
      expect(final.phase).toBe('done');
    });
  }
  for (const size of SIZE_IDS) {
    it(`crane with a ${size} sheet using the hand source`, () => {
      expect(runModel('crane', size, 'hand').phase).toBe('done');
    });
  }
});
