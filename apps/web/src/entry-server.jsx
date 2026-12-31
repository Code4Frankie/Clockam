// Used only at build time by scripts/prerender.js to turn the public pages into HTML.
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';

export const render = (url) =>
  renderToString(
    <StaticRouter location={url}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </StaticRouter>
  );
