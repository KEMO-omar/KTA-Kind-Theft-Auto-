import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

/**
 * Cairo ships inside the build (the @font-face block in index.html), and a lot
 * of this game's Arabic is painted once, into a canvas: street signs, shop
 * fronts, the police posters. A canvas that paints before its face is ready
 * keeps the fallback font for the life of the page, so the weights the game
 * draws with are decoded before the world is built. The Arabic sample text is
 * there to pull in the Arabic subset and not only the Latin one. The wait is
 * capped and a failure is swallowed: a font problem must never stop the game.
 */
const FONT_WAIT_MS = 3000;
const CAIRO_SAMPLE = 'أبجد هوز 0123';
const fontsReady = document.fonts
  ? Promise.all(
      [500, 700, 800].map((weight) =>
        document.fonts.load(`${weight} 16px Cairo`, CAIRO_SAMPLE),
      ),
    ).catch(() => undefined)
  : Promise.resolve();

Promise.race([
  fontsReady,
  new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS)),
]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

  // The app has taken over the screen: the pre-script splash in index.html has
  // done its job and must not sit on top of the intro or the loading screen.
  document.getElementById('boot')?.remove();
});
