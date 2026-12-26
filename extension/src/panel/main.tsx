import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/apple-matiks.css';
import './styles/v28-polish.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
