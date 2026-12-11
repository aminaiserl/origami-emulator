import { facet, ModelBuilder, rectFacet, turnOverLine } from '../fold';
import { v } from '../geometry';
import type { OrigamiModel, PaperState } from '../types';

const R = Math.SQRT2;
const S = Math.SQRT1_2; // 0.7071
const HALF_PI = Math.PI / 2;

/** Classic paper boat folded from a «hat», A-format sheet. */
export function buildBoat(): OrigamiModel {
  const initial = { facets: [rectFacet('S', 2, 2 * R, false, 'B')], creases: [] };
  const b = new ModelBuilder(initial);

  b.add({
    title: 'Сложите лист пополам',
    kind: 'valley',
    instruction: 'Лист лежит цветной стороной вниз. Возьмите середину верхнего края и опустите её на нижний край.',
    doneHint: 'Верхний край совпал с нижним, сгиб находится сверху.',
    hinges: [{ line: [v(-2, 0), v(2, 0)], side: v(0, 1), dir: 'valley', setGroup: 'F' }],
    grab: v(0, R),
  });

  b.add({
    title: 'Левый угол к центру',
    kind: 'valley',
    instruction: 'Возьмите левый верхний угол (на сгибе) и опустите его к середине листа.',
    doneHint: 'Угол лёг на воображаемую вертикальную линию по центру.',
    hinges: [{ line: [v(0, 0), v(-2, -2)], side: v(-1, 0), dir: 'valley' }],
    grab: v(-1, 0),
  });

  b.add({
    title: 'Правый угол к центру',
    kind: 'valley',
    instruction: 'Так же опустите правый верхний угол к центру.',
    doneHint: 'Сверху получился треугольник, снизу осталась полоска.',
    hinges: [{ line: [v(0, 0), v(2, -2)], side: v(1, 0), dir: 'valley' }],
    grab: v(1, 0),
  });

  b.add({
    title: 'Поднимите нижнюю полоску',
    kind: 'valley',
    instruction: 'Возьмите верхний слой нижней полоски за середину и загните его вверх, поверх треугольника.',
    doneHint: 'Полоска лежит поверх треугольника ровной «лентой».',
    hinges: [{ line: [v(-2, -1), v(2, -1)], side: v(0, -R), groups: ['F'], dir: 'valley' }],
    grab: v(0, -R),
  });

  b.add({
    title: 'Переверните',
    kind: 'turn',
    instruction: 'Возьмите лист за правый нижний угол и переверните на другую сторону.',
    doneHint: 'Видна вторая, ещё не загнутая полоска.',
    hinges: [{ line: turnOverLine(b.state), side: 'all', dir: 'valley' }],
    grab: v(1, -R),
  });

  b.add({
    title: 'Поднимите вторую полоску',
    kind: 'valley',
    instruction: 'Загните вторую полоску вверх так же, как первую. Получилась «шапка».',
    doneHint: 'Обе полоски загнуты — перед вами бумажная шапка.',
    hinges: [{ line: [v(-2, -1), v(2, -1)], side: v(0, -R), groups: ['B'], dir: 'valley' }],
    grab: v(0, -R),
  });

  const square1: PaperState = {
    facets: [
      facet('top', [v(0, 0), v(-S, -S), v(S, -S)], 0, 'top'),
      facet('bL', [v(-S, -S), v(0, -S), v(0, -2 * S)], 1, 'flapB'),
      facet('bR', [v(0, -S), v(S, -S), v(0, -2 * S)], 1, 'flapB'),
      facet('fL', [v(-S, -S), v(0, -S), v(0, -2 * S)], 2, 'flapF'),
      facet('fR', [v(0, -S), v(S, -S), v(0, -2 * S)], 2, 'flapF'),
    ],
    creases: [],
  };
  b.add({
    title: 'Раскройте шапку в квадрат',
    kind: 'squash',
    instruction:
      'Раскройте шапку снизу и сведите боковые углы вместе: возьмите правый угол и перенесите его вниз, на центр. Расплющите форму в квадрат.',
    doneHint: 'Получился квадрат-ромб, боковые углы встретились внизу.',
    hinges: [{ line: [v(0, -3), v(0, 1)], side: v(0.5, -0.5), dir: 'valley', maxAngle: HALF_PI }],
    grab: v(1, -1),
    target: v(0, -2 * S),
    result: square1,
  });

  b.add({
    title: 'Нижний угол вверх',
    kind: 'valley',
    instruction: 'Возьмите нижний угол верхнего слоя и поднимите его к верхушке ромба.',
    doneHint: 'Нижний угол верхнего слоя совпал с верхним углом.',
    hinges: [{ line: [v(-2, -S), v(2, -S)], side: v(0, -2 * S), groups: ['flapF'], dir: 'valley' }],
    grab: v(0, -2 * S),
  });

  b.add({
    title: 'Переверните',
    kind: 'turn',
    instruction: 'Возьмите форму за правый угол и переверните.',
    doneHint: 'Сверху второй, ещё опущенный угол.',
    hinges: [{ line: turnOverLine(b.state), side: 'all', dir: 'valley' }],
    grab: v(S, -S),
  });

  b.add({
    title: 'Второй угол вверх',
    kind: 'valley',
    instruction: 'Поднимите второй нижний угол к верхушке. Получится треугольник.',
    doneHint: 'Форма стала треугольником.',
    hinges: [{ line: [v(-2, -S), v(2, -S)], side: v(0, -2 * S), groups: ['flapB'], dir: 'valley' }],
    grab: v(0, -2 * S),
  });

  const square2: PaperState = {
    facets: [
      facet('tB', [v(0, 0), v(-0.5, -0.5), v(0.5, -0.5)], 0, 'topB'),
      facet('lowL', [v(-0.5, -0.5), v(0, -0.5), v(0, -1)], 1, 'low'),
      facet('lowR', [v(0, -0.5), v(0.5, -0.5), v(0, -1)], 1, 'low'),
      facet('tF', [v(0, 0), v(-0.5, -0.5), v(0.5, -0.5)], 2, 'topF'),
    ],
    creases: [],
  };
  b.add({
    title: 'Снова раскройте в квадрат',
    kind: 'squash',
    instruction: 'Раскройте треугольник снизу и сведите его боковые углы: возьмите правый угол и перенесите его вниз, на центр.',
    doneHint: 'Снова получился ромб, только меньше.',
    hinges: [{ line: [v(0, -3), v(0, 1)], side: v(0.3, -0.4), dir: 'valley', maxAngle: HALF_PI }],
    grab: v(S, -S),
    target: v(0, -1),
    result: square2,
  });

  const boat: PaperState = {
    facets: [
      facet('hullB', [v(-1, -0.3), v(1, -0.3), v(0.55, -0.8), v(-0.55, -0.8)], 0, 'hullB'),
      facet('sail', [v(-0.4, -0.3), v(0.4, -0.3), v(0, 0.45)], 1, 'sail'),
      facet('hullF', [v(-1, -0.3), v(1, -0.3), v(0.55, -0.8), v(-0.55, -0.8)], 2, 'hullF'),
    ],
    creases: [],
  };
  b.add({
    title: 'Растяните в кораблик',
    kind: 'open',
    instruction: 'Возьмите верхние свободные уголки и потяните их в стороны — посередине поднимется парус.',
    doneHint: 'Появились корпус и парус посередине.',
    hinges: [{ line: [v(0, -3), v(0, 1)], side: v(0.25, -0.4), dir: 'valley', maxAngle: HALF_PI }],
    grab: v(0, 0),
    target: v(1, -0.3),
    result: boat,
  });

  b.add({
    title: 'Раскройте корпус',
    kind: 'open',
    instruction: 'Возьмите борт кораблика и потяните его вниз — борта разойдутся, и кораблик сможет стоять.',
    doneHint: 'Борта раскрыты, кораблик стоит на «воде».',
    hinges: [
      { line: [v(-2, -0.8), v(2, -0.8)], side: v(0, -0.4), groups: ['hullF'], dir: 'valley', maxAngle: Math.PI / 4 },
      { line: [v(-2, -0.8), v(2, -0.8)], side: v(0, -0.4), groups: ['hullB'], dir: 'mountain', maxAngle: Math.PI / 4 },
    ],
    grab: v(0.6, -0.4),
    target: v(0.6, -0.9),
  });

  return {
    id: 'boat',
    name: 'Кораблик',
    nameAcc: 'кораблик',
    description: 'Классический кораблик из «шапки», прямоугольный лист, 13 шагов.',
    format: 'rect',
    initial,
    steps: b.steps,
    displayRotZ: 0,
  };
}
