import { Component, lazy, type ReactNode, Suspense } from "react";
import type { Parcel } from "../parcels/api";

// Three.js pesa: solo se descarga al entrar en 3D.
const Scene = lazy(() => import("./Scene"));

/** Sin WebGL, o si la descarga falla, se dice y se puede volver al mapa. */
class Guard extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="panel" aria-label="Vista 3D">
        <p className="error" role="alert">
          No se ha podido abrir la vista 3D. Comprueba la conexión y que el navegador tenga activada la
          aceleración gráfica.
        </p>
        <button type="button" onClick={this.props.onClose}>
          Volver al mapa
        </button>
      </section>
    );
  }
}

export function SceneView(props: { parcel: Parcel; onClose: () => void }) {
  return (
    <Guard onClose={props.onClose}>
      <Suspense
        fallback={
          <p className="panel" role="status">
            Abriendo la vista 3D…
          </p>
        }
      >
        <Scene {...props} />
      </Suspense>
    </Guard>
  );
}
