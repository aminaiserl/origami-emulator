import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import App from './App';
import { computeLayout, foldTask, placeTask } from './interaction/layout';
import { getModel } from './origami/catalog';
import type { Vec2 } from './origami/geometry';
import { KEYBOARD_STEP } from './ui/Workspace';

const fakeLandmarker = () =>
  Promise.resolve({ detectForVideo: () => ({ landmarks: [], worldLandmarks: [], handedness: [], handednesses: [] }) } as unknown as HandLandmarker);

function setMediaDevices(getUserMedia: ReturnType<typeof vi.fn> | undefined) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: getUserMedia ? { getUserMedia } : undefined,
  });
}

afterEach(() => {
  setMediaDevices(undefined);
  vi.restoreAllMocks();
});

/** Moves the keyboard handle from `from` to `to` with arrow keys (same engine as mouse/hand). */
function keyboardDrag(el: HTMLElement, from: Vec2, to: Vec2) {
  fireEvent.keyDown(el, { key: ' ' });
  const nx = Math.round((to.x - from.x) / KEYBOARD_STEP);
  const ny = Math.round((to.y - from.y) / KEYBOARD_STEP);
  for (let i = 0; i < Math.abs(nx); i++) fireEvent.keyDown(el, { key: nx > 0 ? 'ArrowRight' : 'ArrowLeft' });
  for (let i = 0; i < Math.abs(ny); i++) fireEvent.keyDown(el, { key: ny > 0 ? 'ArrowUp' : 'ArrowDown' });
  fireEvent.keyDown(el, { key: ' ' });
}

describe('App', () => {
  it('offers three models, three sizes and four colours and summarises the choice', async () => {
    const user = userEvent.setup();
    render(<App createLandmarker={fakeLandmarker} />);
    const models = within(screen.getByRole('group', { name: 'Модель' })).getAllByRole('radio');
    expect(models).toHaveLength(3);
    expect(within(screen.getByRole('group', { name: 'Размер листа' })).getAllByRole('radio')).toHaveLength(3);
    expect(within(screen.getByRole('group', { name: 'Цвет бумаги' })).getAllByRole('radio')).toHaveLength(4);

    await user.click(screen.getByRole('radio', { name: /Кораблик/ }));
    await user.click(screen.getByRole('radio', { name: /Большой/ }));
    await user.click(screen.getByRole('radio', { name: /Зелёный/ }));
    const summary = screen.getByTestId('selection-summary');
    expect(summary).toHaveTextContent('кораблик');
    expect(summary).toHaveTextContent('зелёный');
    expect(summary).toHaveTextContent('A4');
  });

  it('shows a clear message when WebGL is not available (jsdom)', () => {
    render(<App createLandmarker={fakeLandmarker} />);
    expect(screen.getByRole('alert')).toHaveTextContent('3D-графика недоступна');
  });

  it('places the sheet and makes the first fold with the keyboard, with retry and restart', async () => {
    const user = userEvent.setup();
    render(<App createLandmarker={fakeLandmarker} />);
    await user.click(screen.getByRole('button', { name: 'Взять лист из стопки' }));
    expect(screen.getByRole('heading', { name: 'Положите лист на стол' })).toBeInTheDocument();

    const model = getModel('crane');
    const layout = computeLayout(model, 'medium', 1.5);
    const ws = screen.getByTestId('workspace');
    const place = placeTask(layout);
    act(() => keyboardDrag(ws, place.grab, place.target));
    await waitFor(() => expect(screen.getByText('Шаг 1 из 15')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Сложите по диагонали' })).toBeInTheDocument();
    expect(screen.getByText(/Как понять, что готово/)).toBeInTheDocument();

    // an incomplete fold returns the sheet and keeps the step
    const t1 = foldTask(layout, model.steps[0]);
    act(() => keyboardDrag(ws, t1.grab, { x: t1.grab.x + (t1.target.x - t1.grab.x) * 0.3, y: t1.grab.y + (t1.target.y - t1.grab.y) * 0.3 }));
    await waitFor(() => expect(screen.getByTestId('feedback')).toHaveTextContent(/лист вернулся/));
    expect(screen.getByText('Шаг 1 из 15')).toBeInTheDocument();

    await new Promise((r) => setTimeout(r, 500));
    act(() => keyboardDrag(ws, t1.grab, t1.target));
    await waitFor(() => expect(screen.getByText('Шаг 2 из 15')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Повторить шаг' }));
    expect(screen.getByText('Шаг 2 из 15')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Начать заново' }));
    expect(screen.getByText('Шаг 1 из 15')).toBeInTheDocument();
  });

  it('does not touch the camera until the button is pressed; denial is explained', async () => {
    const user = userEvent.setup();
    const err = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    const getUserMedia = vi.fn().mockRejectedValue(err);
    setMediaDevices(getUserMedia);
    render(<App createLandmarker={fakeLandmarker} />);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByTestId('camera-status')).toHaveTextContent('Камера выключена');
    await user.click(screen.getByRole('button', { name: 'Включить камеру' }));
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('camera-status')).toHaveTextContent('Доступ к камере запрещён'));
    expect(screen.getByTestId('camera-status')).toHaveTextContent('мышью');
  });

  it('reports a missing camera', async () => {
    const user = userEvent.setup();
    setMediaDevices(vi.fn().mockRejectedValue(Object.assign(new Error('none'), { name: 'NotFoundError' })));
    render(<App createLandmarker={fakeLandmarker} />);
    await user.click(screen.getByRole('button', { name: 'Включить камеру' }));
    await waitFor(() => expect(screen.getByTestId('camera-status')).toHaveTextContent('Камера не найдена'));
  });

  it('starts tracking, reports "hand not found" and stops the stream on demand', async () => {
    const user = userEvent.setup();
    const stopTrack = vi.fn();
    const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    setMediaDevices(vi.fn().mockResolvedValue(stream));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    render(<App createLandmarker={fakeLandmarker} />);
    expect(screen.getByTestId('app')).not.toHaveClass('is-camera-view');
    await user.click(screen.getByRole('button', { name: 'Включить камеру' }));
    await waitFor(() => expect(screen.getByTestId('camera-status')).toHaveTextContent('Рука не найдена'));
    // The live video becomes the full-size background of the workspace.
    expect(screen.getByTestId('app')).toHaveClass('is-camera-view');
    await user.click(screen.getByRole('button', { name: 'Выключить камеру' }));
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByTestId('camera-status')).toHaveTextContent('Камера выключена');
    expect(screen.getByTestId('app')).not.toHaveClass('is-camera-view');
  });

  it('explains a model loading failure', async () => {
    const user = userEvent.setup();
    const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    setMediaDevices(vi.fn().mockResolvedValue(stream));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    render(<App createLandmarker={() => Promise.reject(new Error('wasm'))} />);
    await user.click(screen.getByRole('button', { name: 'Включить камеру' }));
    await waitFor(() => expect(screen.getByTestId('camera-status')).toHaveTextContent('Не удалось запустить распознавание'));
  });
});
