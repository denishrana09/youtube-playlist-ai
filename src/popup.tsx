import React from 'react';
import ReactDOM from 'react-dom/client';
import Popup from './components/Popup';
import './chrome-extension/global.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <Popup />
  </React.StrictMode>,
); 