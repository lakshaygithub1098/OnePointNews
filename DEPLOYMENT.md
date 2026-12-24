# Deployment setup

The current frontend calls the API under `/api` on its own origin. Before releasing this branch, configure the frontend host to proxy `/api/*` to `https://onepointnews-server-ie7h.onrender.com/api/*`, preserving cookies and the browser Origin header. Alternatively serve both client and server under one origin. The local Vite proxy is for development only.

Set `CLIENT_ORIGIN` on the Render server to the exact public frontend origin. Set `NODE_ENV=production` to enable secure cookies. Keep `MONGO_URI` configured and add `GUARDIAN_API_KEY`, `NEWSAPI_KEY`, `GNEWS_API_KEY`, and `XAI_API_KEY` for the integrations you want. The previous `NEWS_API_KEY` setting referred to Guardian. Rename it to `GUARDIAN_API_KEY` when deploying this version. Never put API keys in frontend environment variables.

Use Node.js 22.12 or newer. Install with `npm ci` in each package directory. Run `npm run build` in `client` and publish `client/dist`. Start the backend with `npm start` in `server`. Do not install from the committed legacy `server/node_modules` directory. The lockfile is the dependency source of truth.

Verify signup and login from the public frontend, follow a second account, post an update, follow a publisher, and check a story with Grok. Confirm logout invalidates the session. Provider or Grok availability depends on the keys and plans configured on the server.

The original carousel, theme toggle, and local like/view controls are superseded by the social feed in this branch. Email verification and password recovery remain unimplemented. Review these product changes before release.
