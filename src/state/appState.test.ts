import { describe, expect, it } from 'vitest';
import { getModel } from '../origami/catalog';
import { appReducer, initialAppState, type AppState } from './appState';

const folding = (patch: Partial<AppState> = {}): AppState => ({ ...initialAppState, phase: 'folding', ...patch });

describe('appReducer', () => {
  it('selects model, size and colour only before folding', () => {
    let s = appReducer(initialAppState, { type: 'selectModel', modelId: 'boat' });
    s = appReducer(s, { type: 'selectSize', size: 'large' });
    s = appReducer(s, { type: 'selectColor', color: 'green' });
    expect(s).toMatchObject({ modelId: 'boat', size: 'large', color: 'green' });
    const f = folding();
    expect(appReducer(f, { type: 'selectModel', modelId: 'plane' })).toBe(f);
  });

  it('goes select → placing → folding', () => {
    let s = appReducer(initialAppState, { type: 'startPlacing' });
    expect(s.phase).toBe('placing');
    s = appReducer(s, { type: 'sheetPlaced' });
    expect(s).toMatchObject({ phase: 'folding', stepIndex: 0 });
  });

  it('advances steps and ignores stale completions', () => {
    let s = folding({ stepIndex: 2 });
    s = appReducer(s, { type: 'stepCompleted', stepIndex: 2 });
    expect(s.stepIndex).toBe(3);
    const again = appReducer(s, { type: 'stepCompleted', stepIndex: 2 });
    expect(again).toBe(s);
  });

  it('finishes after the last step', () => {
    const last = getModel('crane').steps.length - 1;
    const s = appReducer(folding({ stepIndex: last }), { type: 'stepCompleted', stepIndex: last });
    expect(s.phase).toBe('done');
  });

  it('retry keeps the step and bumps the attempt; restart goes to step 1', () => {
    const s = folding({ stepIndex: 4, attempt: 7 });
    const r = appReducer(s, { type: 'retryStep' });
    expect(r).toMatchObject({ stepIndex: 4, attempt: 8, phase: 'folding' });
    const z = appReducer(s, { type: 'restartModel' });
    expect(z).toMatchObject({ stepIndex: 0, phase: 'folding' });
    const fromDone = appReducer({ ...s, phase: 'done' }, { type: 'restartModel' });
    expect(fromDone).toMatchObject({ stepIndex: 0, phase: 'folding' });
  });

  it('can always go back to the selection', () => {
    expect(appReducer(folding({ stepIndex: 5 }), { type: 'backToSelection' })).toMatchObject({ phase: 'select', stepIndex: 0 });
  });
});
