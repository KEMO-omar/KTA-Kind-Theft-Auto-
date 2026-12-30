import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The app has taken over the screen: the pre-script splash in index.html has
// done its job and must not sit on top of the intro or the loading screen.
document.getElementById('boot')?.remove();
