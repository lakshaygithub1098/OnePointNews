# Deployment setup

The frontend calls the API under `/api` on its own origin. `client/vercel.json` proxies these requests to the existing Render backend at `https://onepointnews-server-ie7h.onrender.com`. Keep the Vercel project root set to `client`. The server defaults to the production frontend origin `https://onepointnews.vercel.app` when running on Render. `CLIENT_ORIGIN` can override it for custom domains. The local Vite proxy is for development only.

Keep `MONGO_URI` configured and add `GUARDIAN_API_KEY`, `NEWSAPI_KEY`, `GNEWS_API_KEY`, and `XAI_API_KEY` for the integrations you want. The existing `NEWS_API_KEY` is accepted as an alias for the Guardian key. Secure cookies and one proxy hop are configured automatically on Render. Never put API keys in frontend environment variables.

Use Node.js 22.12 or newer. Install with `npm ci` in each package directory. Run `npm run build` in `client` and publish `client/dist`. Start the backend with `npm start` in `server`. Do not install from the committed legacy `server/node_modules` directory. The lockfile is the dependency source of truth.

Verify signup and login from the public frontend, follow a second account, post an update, follow a publisher, and check a story with Grok. Confirm logout invalidates the session. Provider or Grok availability depends on the keys and plans configured on the server.

The original carousel, theme toggle, and local like/view controls are superseded by the social feed in this branch. Email verification and password recovery remain unimplemented. Review these product changes before release.
