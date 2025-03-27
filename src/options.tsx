import React from 'react';
import ReactDOM from 'react-dom/client';
import Options from './chrome-extension/options/index';
import './chrome-extension/global.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Options />
  </React.StrictMode>,
); 