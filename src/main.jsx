import ReactDOM from 'react-dom/client';
import { HelmetProvider } from "react-helmet-async";
import './index.css';
import App from './App';
import './css/themes.css';
import './css/PageHead.css';

// scripts/prerender.mjs writes SEO tags (marked data-rh="true") and the <title> into
// the static HTML for crawlers. On React 19, react-helmet-async v3 lets React hoist
// fresh tags and never removes these, so drop them before rendering. Otherwise the
// page has duplicate tags and the browser keeps showing the first, stale <title>.
document.querySelectorAll('head [data-rh], head > title').forEach((el) => el.remove());

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
    <HelmetProvider>
      <App />
    </HelmetProvider>
);
