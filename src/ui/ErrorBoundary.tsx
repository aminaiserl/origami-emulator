import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fatal" role="alert">
          <h1>Что-то пошло не так</h1>
          <p>Приложение столкнулось с ошибкой и не может продолжить. Обновите страницу, чтобы начать заново.</p>
          <pre>{this.state.error.message}</pre>
          <button type="button" className="btn primary" onClick={() => location.reload()}>
            Обновить страницу
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
