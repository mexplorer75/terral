import { Component, type ReactNode } from "react";

/** Último recurso: un fallo inesperado se explica en vez de dejar la página en blanco. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="shell">
        <section className="panel" role="alert">
          <h2>Algo ha fallado</h2>
          <p>Las parcelas guardadas siguen en el servidor.</p>
          <button type="button" className="primary" onClick={() => location.reload()}>
            Recargar la página
          </button>
        </section>
      </main>
    );
  }
}
