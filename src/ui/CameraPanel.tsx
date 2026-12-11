import { ACTIVE_STATUSES, type CameraStatus } from '../hand/useHandTracking';

interface Props {
  status: CameraStatus;
  pinching: boolean;
  onStart: () => void;
  onStop: () => void;
  isMobile: boolean;
}

export const STATUS_TEXT: Record<CameraStatus, string> = {
  off: 'Камера выключена. Можно складывать мышью, касанием или с клавиатуры.',
  requesting: 'Запрашиваем доступ к камере… Подтвердите разрешение в окне браузера.',
  loading: 'Камера включена. Загружаем модель распознавания руки…',
  denied:
    'Доступ к камере запрещён. Разрешите его в настройках сайта (значок камеры в адресной строке) и нажмите «Включить камеру» снова — или складывайте мышью и касанием.',
  unavailable: 'Камера не найдена. Подключите камеру или складывайте мышью и касанием.',
  busy: 'Камера занята другим приложением или не отвечает. Закройте другие программы с камерой и попробуйте снова.',
  insecure: 'Камера работает только на защищённой странице (https:// или localhost). Пока складывайте мышью и касанием.',
  unsupported: 'Этот браузер не даёт доступа к камере. Складывайте мышью и касанием.',
  'model-error':
    'Не удалось запустить распознавание руки (модель или WebAssembly не загрузились). Обновите страницу или складывайте мышью и касанием.',
  'no-hand': 'Рука не найдена. Покажите камере ладонь целиком, на расстоянии 40–70 см.',
  hand: 'Рука найдена. Сведите большой и указательный пальцы (щипок), чтобы взять лист.',
};

const TONE: Record<CameraStatus, 'neutral' | 'busy' | 'error' | 'warn' | 'ok'> = {
  off: 'neutral',
  requesting: 'busy',
  loading: 'busy',
  denied: 'error',
  unavailable: 'error',
  busy: 'error',
  insecure: 'error',
  unsupported: 'error',
  'model-error': 'error',
  'no-hand': 'warn',
  hand: 'ok',
};

export function CameraPanel({ status, pinching, onStart, onStop, isMobile }: Props) {
  const active = ACTIVE_STATUSES.includes(status);
  return (
    <section className="panel-section camera-panel" aria-labelledby="camera-heading">
      <h2 id="camera-heading">Управление рукой</h2>
      <div className="btn-row">
        {active ? (
          <button type="button" className="btn" onClick={onStop}>
            Выключить камеру
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={onStart}>
            Включить камеру
          </button>
        )}
      </div>
      <p className={`camera-status tone-${TONE[status]}`} role="status" aria-live="polite" data-testid="camera-status">
        <span className="status-dot" aria-hidden="true" />
        {STATUS_TEXT[status]}
        {status === 'hand' && pinching ? ' Щипок!' : ''}
      </p>
      {isMobile && (
        <p className="note">
          На телефоне сложно держать устройство и одновременно складывать перед фронтальной камерой, а распознавание может работать
          медленно. Удобнее складывать касанием: нажмите на кружок и ведите палец по стрелке.
        </p>
      )}
      <details className="privacy">
        <summary>Зачем камера и что с видео?</summary>
        <p>
          Камера нужна, чтобы складывать лист жестами: приложение находит на кадре кончики большого и указательного пальцев и
          превращает их движение в движение листа. Распознавание (MediaPipe Hand Landmarker) работает прямо в браузере. Видео, кадры
          и координаты руки не отправляются на сервер, не сохраняются и не записываются — после выключения камеры поток
          останавливается.
        </p>
      </details>
    </section>
  );
}
