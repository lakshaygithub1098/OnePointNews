# ONE POINT NEWS

React and Express news community with MongoDB accounts, cookie sessions, people and publisher follows, member posts, a Following feed, and Grok news research chat.

The authentication and social features require server configuration before deployment. This branch includes no credentials. Configure MongoDB, the frontend origin, and provider keys in the hosting dashboard before promoting it to the live branch.

## Run locally

1. Install dependencies with `npm install` in both `server` and `client`.
2. Copy `server/.env.example` to `server/.env`. Set `MONGO_URI` to your MongoDB connection string. Add news provider keys and `XAI_API_KEY` for the integrations you want enabled.
3. Run `npm run dev` in `server`, then `npm run dev` in `client`.
4. Open `http://localhost:5173` and create an account. Passwords require at least 12 characters, with a maximum of 72 UTF-8 bytes.

News adapters support Guardian, NewsAPI, and GNews. Configure any combination. Requests run concurrently, results are cached for five minutes, and articles are deduplicated by canonical URL and title. Provider status appears alongside the feed. Add more adapters in `server/newsService.js`. Following publishers filters the currently fetched articles, so publishers absent from the current provider results will have no stories shown. Category coverage varies by provider.

Grok uses the Responses API with web search. The model and API base URL are configurable. Answers include source links when returned by the API. Chat context is retained for the current open chat, with the latest 11 messages sent per request. Chat is not stored in the database.

## Checks and deployment

Run `npm test` in `server` and `npm run lint` and `npm run build` in `client`. API tests cover anonymous access, origin checks, signup validation, normalization, and an account and follow lifecycle using an isolated MongoDB instance. The test dependency may download a MongoDB binary on first use. Live provider and Grok checks require credentials.

In production, use HTTPS, set `NODE_ENV=production`, and set `CLIENT_ORIGIN` to the exact frontend origin. Serve the client and `/api` under the same origin with a reverse proxy. Vite supplies the local development proxy only. MongoDB must allow index creation for unique account/follow indexes and session expiration. Sessions expire after seven days and are revoked on logout. Passwords are bcrypt hashed and session cookies are HttpOnly. Email verification and password recovery are not implemented.

Provider documentation is available at [Guardian](https://open-platform.theguardian.com/documentation/), [NewsAPI](https://newsapi.org/docs/endpoints/top-headlines), [GNews](https://docs.gnews.io/), and [Grok web search](https://docs.grok.com/developers/tools/web-search).
