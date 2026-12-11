import { ModelBuilder, rectFacet, turnOverLine } from '../fold';
import { bisectorLine, projectOnLine, reflectPoint, v, type Line } from '../geometry';
import type { OrigamiModel } from '../types';

const R = Math.SQRT2; // half-height of an A-format sheet whose width is 2

/** Classic paper dart («стрела») from an A-format sheet. */
export function buildPlane(): OrigamiModel {
  const initial = { facets: [rectFacet('S', 2, 2 * R, false)], creases: [] };
  const b = new ModelBuilder(initial);

  b.add({
    title: 'Наметьте центральную линию',
    kind: 'crease',
    crease: true,
    instruction:
      'Лист лежит цветной стороной вниз. Возьмите левый край и перенесите его на правый край, затем отпустите — лист раскроется, а посередине останется линия сгиба.',
    doneHint: 'Левый край лёг на правый — по центру листа появилась вертикальная линия.',
    hinges: [{ line: [v(0, -R), v(0, R)], side: v(-1, 0), dir: 'valley' }],
    grab: v(-1, 0),
  });

  b.add({
    title: 'Левый верхний угол к центру',
    kind: 'valley',
    instruction: 'Возьмите левый верхний угол и опустите его на центральную линию.',
    doneHint: 'Верхний край лёг вдоль центральной линии, сверху получился острый угол.',
    hinges: [{ line: [v(0, R), v(-1, R - 1)], side: v(-1, R), dir: 'valley' }],
    grab: v(-1, R),
  });

  b.add({
    title: 'Правый верхний угол к центру',
    kind: 'valley',
    instruction: 'Так же возьмите правый верхний угол и опустите его на центральную линию.',
    doneHint: 'Оба угла встретились на центральной линии — верх листа похож на домик.',
    hinges: [{ line: [v(0, R), v(1, R - 1)], side: v(1, R), dir: 'valley' }],
    grab: v(1, R),
  });

  b.add({
    title: 'Левый наклонный край к центру',
    kind: 'valley',
    instruction:
      'Возьмите левый угол «домика» и перенесите наклонный край на центральную линию. Нос самолётика станет острее.',
    doneHint: 'Левый наклонный край совпал с центральной линией.',
    hinges: [{ line: [v(0, R), v(-1, -1)], side: v(-1, 0), dir: 'valley' }],
    grab: v(-1, R - 1),
  });

  b.add({
    title: 'Правый наклонный край к центру',
    kind: 'valley',
    instruction: 'Повторите справа: перенесите правый наклонный край на центральную линию.',
    doneHint: 'Оба наклонных края сходятся на центральной линии — получилась длинная стрела.',
    hinges: [{ line: [v(0, R), v(1, -1)], side: v(1, 0), dir: 'valley' }],
    grab: v(1, R - 1),
  });

  b.add({
    title: 'Сложите пополам «горой»',
    kind: 'mountain',
    instruction:
      'Сложите самолётик пополам по центральной линии так, чтобы клапаны оказались снаружи: возьмите левый нижний угол и уведите его назад, под правую половину.',
    doneHint: 'Левая половина спряталась за правой — видна одна узкая половинка.',
    hinges: [{ line: [v(0, -R - 1), v(0, R + 1)], side: v(-0.5, -1.2), dir: 'mountain', setGroup: 'L' }],
    grab: v(-1, -R),
  });

  const wingLine: Line = bisectorLine(v(0, R), v(0, -R), v(1, -1), 5);
  const wingSide = v(0.95, -1.2);
  const wingGrab = v(1, -1);
  b.add({
    title: 'Опустите первое крыло',
    kind: 'valley',
    instruction:
      'Возьмите верхний слой за внешний угол и опустите его так, чтобы верхний край крыла лёг на сгиб-киль (левый край).',
    doneHint: 'Край крыла лёг вдоль киля, крыло лежит поверх корпуса.',
    hinges: [{ line: wingLine, side: wingSide, groups: ['P'], dir: 'valley', setGroup: 'W1' }],
    grab: wingGrab,
  });

  const turn = turnOverLine(b.state);
  const mirror = (p: ReturnType<typeof v>) => reflectPoint(p, turn);
  const rightmost = b.state.facets
    .flatMap((f) => f.pts)
    .reduce((best, p) => (p.x > best.x + 1e-9 ? p : best));
  b.add({
    title: 'Переверните самолётик',
    kind: 'turn',
    instruction: 'Возьмите самолётик за правый край и переверните его на другую сторону.',
    doneHint: 'Самолётик перевёрнут — сверху теперь второе, ещё не сложенное крыло.',
    hinges: [{ line: turn, side: 'all', dir: 'valley' }],
    grab: rightmost,
  });

  const wing2Line: Line = [mirror(wingLine[0]), mirror(wingLine[1])];
  const wing2Side = mirror(wingSide);
  const wing2Grab = mirror(wingGrab);
  b.add({
    title: 'Опустите второе крыло',
    kind: 'valley',
    instruction: 'Так же опустите второе крыло: его край должен лечь на киль.',
    doneHint: 'Оба крыла сложены одинаково.',
    hinges: [{ line: wing2Line, side: wing2Side, groups: ['L'], dir: 'valley', setGroup: 'W2' }],
    grab: wing2Grab,
  });

  const wing1Line: Line = [mirror(wingLine[0]), mirror(wingLine[1])];
  const wing1Side = mirror(reflectPoint(wingSide, wingLine));
  const openGrab = reflectPoint(wing2Grab, wing2Line);
  b.add({
    title: 'Раскройте крылья',
    kind: 'open',
    instruction: 'Возьмите край верхнего крыла и потяните к линии сгиба — оба крыла раскроются в стороны.',
    doneHint: 'Крылья стоят перпендикулярно корпусу — самолётик готов к полёту!',
    hinges: [
      { line: wing2Line, side: reflectPoint(wing2Side, wing2Line), groups: ['W2'], dir: 'valley', maxAngle: Math.PI / 2 },
      { line: wing1Line, side: wing1Side, groups: ['W1'], dir: 'mountain', maxAngle: Math.PI / 2 },
    ],
    grab: openGrab,
    target: projectOnLine(openGrab, wing2Line),
  });

  return {
    id: 'plane',
    name: 'Самолётик',
    nameAcc: 'самолётик',
    description: 'Классическая «стрела» из прямоугольного листа, 10 шагов.',
    format: 'rect',
    initial,
    steps: b.steps,
    displayRotZ: -Math.PI / 2,
  };
}
