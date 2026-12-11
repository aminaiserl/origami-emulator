import type { FeedbackKind } from '../interaction/engine';

export type FeedbackTone = 'info' | 'success' | 'warn';

export interface Feedback {
  id: number;
  text: string;
  tone: FeedbackTone;
}

export function feedbackText(kind: FeedbackKind | 'grab', phase: 'placing' | 'folding'): { text: string; tone: FeedbackTone } {
  switch (kind) {
    case 'grab':
      return phase === 'placing'
        ? { text: 'Лист взят. Перенесите его в отмеченный круг и отпустите.', tone: 'info' }
        : { text: 'Взяли! Ведите по стрелке к цели и отпустите внутри круга.', tone: 'info' };
    case 'miss':
      return phase === 'placing'
        ? { text: 'Мимо. Возьмите верхний лист стопки — в отмеченном кружке.', tone: 'warn' }
        : { text: 'Мимо. Возьмите лист в отмеченной точке — в кружке.', tone: 'warn' };
    case 'too-short':
      if (phase === 'placing') return { text: 'Лист вернулся в стопку. Донесите его по стрелке до отмеченного круга и отпустите.', tone: 'warn' };
      return { text: 'Сгиб не завершён — лист вернулся. Доведите угол по стрелке до цели и отпустите там.', tone: 'warn' };
    case 'off-target':
      return phase === 'placing'
        ? { text: 'Лист вернулся в стопку. Отпустите его над отмеченным кругом в центре.', tone: 'warn' }
        : { text: 'Не попали в цель — лист вернулся. Отпустите угол внутри пунктирного круга.', tone: 'warn' };
    case 'lost':
      return { text: 'Рука пропала из кадра — действие отменено, лист вернулся. Попробуйте снова.', tone: 'warn' };
    case 'cancelled':
      return { text: 'Действие отменено, лист вернулся.', tone: 'info' };
  }
}

export function FeedbackLine({ feedback }: { feedback: Feedback | null }) {
  return (
    <p className={`feedback ${feedback ? `tone-${feedback.tone}` : ''}`} role="status" aria-live="polite" data-testid="feedback">
      {feedback?.text ?? ''}
    </p>
  );
}
