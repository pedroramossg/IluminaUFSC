import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { initNativePwaGestures } from './utils/nativePwaGestures';

if (typeof window !== 'undefined') {
  initNativePwaGestures();
}

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD
) {
  let refreshing = false;
  let hasController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hasController) {
      hasController = Boolean(navigator.serviceWorker.controller);
      return;
    }
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const dispatchSwUpdate = (
    registration: ServiceWorkerRegistration,
    candidateWorker: ServiceWorker | null
  ) => {
    if (!(registration.waiting ?? candidateWorker)) return;
    window.dispatchEvent(
      new CustomEvent('ilumina-sw-update', {
        detail: {
          applyUpdate: () => {
            (registration.waiting ?? candidateWorker)?.postMessage({
              type: 'SKIP_WAITING',
            });
          },
        },
      })
    );
  };

  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (registration.waiting) {
          dispatchSwUpdate(registration, registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;

          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              dispatchSwUpdate(registration, installing);
            }
          });
        });
      })
      .catch(() => {});
  });
}
