import { facet, ModelBuilder, rectFacet, turnOverLine } from '../fold';
import { add, bisectorLine, reflectPoint, scale, sub, v, type Line, type Vec2 } from '../geometry';
import type { Hinge, OrigamiModel, PaperState } from '../types';

const S = Math.SQRT1_2; // 0.7071 — half-diagonal of the preliminary base square
const Q = Math.SQRT2 - 1; // 0.4142 — width of the bird base
const TOP = 2 - 2 * S; // 0.5858 — tip of the bird base flaps
const BOTTOM = v(0, -2 * S); // open corners of the base
const HALF_PI = Math.PI / 2;

const lineThrough = (p: Vec2, angleDeg: number, length = 3): Line => {
  const a = (angleDeg * Math.PI) / 180;
  const d = v(Math.cos(a), Math.sin(a));
  return [sub(p, scale(d, length)), add(p, scale(d, length))];
};

/** Traditional crane (tsuru) from a square sheet. */
export function buildCrane(): OrigamiModel {
  const initial = { facets: [rectFacet('S', 2, 2, false)], creases: [] };
  const b = new ModelBuilder(initial);

  b.add({
    title: 'Сложите по диагонали',
    kind: 'valley',
    instruction: 'Лист лежит цветной стороной вниз. Возьмите правый верхний угол и опустите его на левый нижний.',
    doneHint: 'Углы совпали — получился большой треугольник.',
    hinges: [{ line: [v(-2, 2), v(2, -2)], side: v(1, 1), dir: 'valley' }],
    grab: v(1, 1),
  });

  b.add({
    title: 'Сложите треугольник пополам',
    kind: 'valley',
    instruction: 'Возьмите верхний угол треугольника и опустите его на правый нижний угол.',
    doneHint: 'Получился маленький треугольник с прямым углом наверху.',
    hinges: [{ line: [v(-2, -2), v(2, 2)], side: v(-1, 1), dir: 'valley', setGroup: 'F' }],
    grab: v(-1, 1),
  });

  const half: PaperState = {
    facets: [
      facet('tri', [v(-1, -1), v(0, 0), v(1, -1)], 0, 'B'),
      facet('dL', [v(0, 0), v(-S, -S), v(0, -2 * S)], 1, 'F'),
      facet('dR', [v(0, 0), v(0, -2 * S), v(S, -S)], 1, 'F'),
    ],
    creases: [],
  };
  b.add({
    title: 'Раскройте и расплющите в квадрат',
    kind: 'squash',
    instruction:
      'Поднимите правую половину верхнего слоя, раскройте «кармашек» и прижмите его: правый угол переходит вниз, на центральную линию.',
    doneHint: 'Сверху лежит квадрат-ромб, за ним выглядывают уголки треугольника.',
    hinges: [{ line: [v(0, -3), v(0, 1)], side: v(0.5, -0.8), groups: ['F'], dir: 'valley', maxAngle: HALF_PI }],
    grab: v(1, -1),
    target: BOTTOM,
    result: half,
  });

  b.add({
    title: 'Переверните',
    kind: 'turn',
    instruction: 'Возьмите форму за правый уголок и переверните её.',
    doneHint: 'Сверху снова треугольник.',
    hinges: [{ line: turnOverLine(b.state), side: 'all', dir: 'valley' }],
    grab: v(1, -1),
  });

  const prelim: PaperState = {
    facets: [
      facet('BL', [v(0, 0), v(-S, -S), v(0, -2 * S)], 0, 'BL'),
      facet('BR', [v(0, 0), v(0, -2 * S), v(S, -S)], 0, 'BR'),
      facet('FL', [v(0, 0), v(-S, -S), v(0, -2 * S)], 1, 'FL'),
      facet('FR', [v(0, 0), v(0, -2 * S), v(S, -S)], 1, 'FR'),
    ],
    creases: [],
  };
  b.add({
    title: 'Расплющите вторую сторону',
    kind: 'squash',
    instruction: 'Повторите раскрытие с этой стороны: поднимите правую половину, раскройте и прижмите угол вниз к центру.',
    doneHint: 'Получилась базовая форма «квадрат»: ромб, открытые углы внизу.',
    hinges: [{ line: [v(0, -3), v(0, 1)], side: v(0.5, -0.8), groups: ['B'], dir: 'valley', maxAngle: HALF_PI }],
    grab: v(1, -1),
    target: BOTTOM,
    result: prelim,
  });

  b.add({
    title: 'Левый нижний край к центру',
    kind: 'valley',
    instruction: 'Возьмите левый угол верхнего слоя и перенесите нижний левый край на центральную линию.',
    doneHint: 'Нижний левый край лёг вдоль центральной линии.',
    hinges: [{ line: bisectorLine(BOTTOM, v(-S, -S), v(0, 0)), side: v(-S, -S), groups: ['FL'], dir: 'valley' }],
    grab: v(-S, -S),
  });

  b.add({
    title: 'Правый нижний край к центру',
    kind: 'valley',
    instruction: 'Так же перенесите нижний правый край верхнего слоя на центральную линию.',
    doneHint: 'Сверху получился «воздушный змей».',
    hinges: [{ line: bisectorLine(BOTTOM, v(S, -S), v(0, 0)), side: v(S, -S), groups: ['FR'], dir: 'valley' }],
    grab: v(S, -S),
  });

  const halfBird: PaperState = {
    facets: [
      facet('BL', [v(0, 0), v(-S, -S), v(0, -2 * S)], 0, 'BL'),
      facet('BR', [v(0, 0), v(0, -2 * S), v(S, -S)], 0, 'BR'),
      facet('legFL', [BOTTOM, v(-Q, -Q), v(0, -Q)], 1, 'legFL'),
      facet('legFR', [BOTTOM, v(0, -Q), v(Q, -Q)], 1, 'legFR'),
      facet('WF', [v(0, TOP), v(-Q, -Q), v(Q, -Q)], 2, 'WF'),
    ],
    creases: [],
  };
  b.add({
    title: 'Лепестковый сгиб',
    kind: 'petal',
    instruction:
      'Возьмите нижний угол верхнего слоя и поднимите его вверх по горизонтальной линии — боковые клапаны раскроются и лягут к центру.',
    doneHint: 'Верхний слой вытянулся в длинный узкий ромб острием вверх.',
    hinges: [{ line: [v(-2, -Q), v(2, -Q)], side: v(0, -1.2), groups: ['FL', 'FR'], dir: 'valley' }],
    grab: BOTTOM,
    result: halfBird,
  });

  b.add({
    title: 'Переверните',
    kind: 'turn',
    instruction: 'Возьмите форму за правый угол и переверните.',
    doneHint: 'Сверху снова ромб базовой формы.',
    hinges: [{ line: turnOverLine(b.state), side: 'all', dir: 'valley' }],
    grab: v(S, -S),
  });

  const birdBase: PaperState = {
    facets: [
      facet('WB', [v(0, TOP), v(-Q, -Q), v(Q, -Q)], 0, 'WB'),
      facet('legBL', [BOTTOM, v(-Q, -Q), v(0, -Q)], 1, 'legBL'),
      facet('legBR', [BOTTOM, v(0, -Q), v(Q, -Q)], 1, 'legBR'),
      facet('legFL', [BOTTOM, v(-Q, -Q), v(0, -Q)], 2, 'legFL'),
      facet('legFR', [BOTTOM, v(0, -Q), v(Q, -Q)], 2, 'legFR'),
      facet('WF', [v(0, TOP), v(-Q, -Q), v(Q, -Q)], 3, 'WF'),
    ],
    creases: [],
  };
  b.add({
    title: 'Лепестковый сгиб с другой стороны',
    kind: 'petal',
    instruction:
      'Повторите с этой стороны: нижние края — к центру, затем поднимите нижний угол верхнего слоя вверх. Получится базовая форма «птица».',
    doneHint: 'Обе стороны вытянуты в узкий ромб — это базовая форма «птица».',
    hinges: [{ line: [v(-2, -Q), v(2, -Q)], side: v(0, -1.2), groups: ['BL', 'BR'], dir: 'valley' }],
    grab: BOTTOM,
    result: birdBase,
  });

  const narrowL = bisectorLine(BOTTOM, v(-Q, -Q), v(0, 0));
  const narrowR = bisectorLine(BOTTOM, v(Q, -Q), v(0, 0));
  b.add({
    title: 'Сузьте ножки',
    kind: 'valley',
    instruction:
      'Возьмите левый боковой уголок нижней части и перенесите край к центральной линии. Остальные края (справа и сзади) сложатся так же.',
    doneHint: 'Нижняя часть стала тонкой, как две иголочки.',
    hinges: [
      { line: narrowL, side: v(-Q, -Q), groups: ['legFL'], dir: 'valley' },
      { line: narrowR, side: v(Q, -Q), groups: ['legFR'], dir: 'valley' },
      { line: narrowL, side: v(-Q, -Q), groups: ['legBL'], dir: 'mountain' },
      { line: narrowR, side: v(Q, -Q), groups: ['legBR'], dir: 'mountain' },
    ],
    grab: v(-Q, -Q),
  });

  const neckLine = lineThrough(v(-0.1, -0.65), 15);
  b.add({
    title: 'Поднимите шею',
    kind: 'reverse',
    instruction: 'Возьмите левую ножку за кончик и отведите её вверх-влево между слоями (обратный складной сгиб).',
    doneHint: 'Левая ножка смотрит вверх-влево — это шея.',
    hinges: [{ line: neckLine, side: v(-0.01, -1.3), groups: ['legFL', 'legBL'], dir: 'valley', setGroup: 'neck' }],
    grab: BOTTOM,
  });

  const tailLine = lineThrough(v(0.1, -0.65), 165);
  b.add({
    title: 'Поднимите хвост',
    kind: 'reverse',
    instruction: 'Так же отведите правую ножку вверх-вправо — получится хвост.',
    doneHint: 'Шея и хвост подняты симметрично.',
    hinges: [{ line: tailLine, side: v(0.01, -1.3), groups: ['legFR', 'legBR'], dir: 'valley', setGroup: 'tail' }],
    grab: BOTTOM,
  });

  const neckTip = reflectPoint(BOTTOM, neckLine);
  const neckDir = v(Math.cos((120 * Math.PI) / 180), Math.sin((120 * Math.PI) / 180));
  const headLine = lineThrough(sub(neckTip, scale(neckDir, 0.25)), 160, 1);
  b.add({
    title: 'Сложите голову',
    kind: 'reverse',
    instruction: 'Возьмите кончик шеи и загните его вниз-влево — это голова журавлика.',
    doneHint: 'Кончик шеи наклонён — получилась голова с клювом.',
    hinges: [{ line: headLine, side: neckTip, groups: ['neck'], dir: 'valley' }],
    grab: neckTip,
  });

  const wings: Hinge[] = [
    { line: [v(-2, -Q), v(2, -Q)], side: v(0, 0.3), groups: ['WF'], dir: 'valley', maxAngle: HALF_PI },
    { line: [v(-2, -Q), v(2, -Q)], side: v(0, 0.3), groups: ['WB'], dir: 'mountain', maxAngle: HALF_PI },
  ];
  b.add({
    title: 'Раскройте крылья',
    kind: 'open',
    instruction: 'Возьмите верхушку крыла и потяните к телу журавлика — крылья раскроются в стороны.',
    doneHint: 'Крылья раскрыты — журавлик готов!',
    hinges: wings,
    grab: v(0, TOP),
    target: v(0, -Q),
  });

  return {
    id: 'crane',
    name: 'Журавлик',
    nameAcc: 'журавлика',
    description: 'Традиционный журавлик-цуру из квадратного листа, 15 шагов.',
    format: 'square',
    initial,
    steps: b.steps,
    displayRotZ: 0,
  };
}
