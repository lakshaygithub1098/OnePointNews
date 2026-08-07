# One Point News

A news aggregator that pulls headlines from The Guardian's Content API and presents them in a single scrollable feed with a featured carousel, category filtering, and a light/dark theme.

Built as a two-part app: a React + Vite client and an Express + MongoDB server.

## Features

- **Featured carousel** — top 5 stories in an auto-advancing slider (keen-slider, 10s interval) with manual prev/next controls
- **News feed** — card-based list of the latest 10 articles with thumbnail, source, publish time, and summary
- **Category filtering** — sidebar and header navigation route to `/:category`, which re-fetches the feed for that section
- **Light/dark theme** — CSS custom properties toggled on `<html>`, persisted to `localStorage`
- **Interactions** — like and view counts, with likes persisted per-visitor in `localStorage`

## Tech stack

| Layer | Tools |
| --- | --- |
| Client | React 19, Vite 7, Tailwind CSS 4, React Router 7, keen-slider, lucide-react |
| Server | Node.js, Express 5, Mongoose 8, Axios |
| Data | MongoDB (interaction counts), The Guardian Content API (articles) |

## Project structure

```
OnePointNews/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Header.jsx          # sticky nav + theme toggle
│   │   │   ├── sidebar.jsx         # category links + search input
│   │   │   ├── newscarousel.jsx    # featured slider
│   │   │   ├── NewsFeed.jsx        # article cards
│   │   │   └── ThemeProvider.jsx   # theme context
│   │   ├── App.jsx                 # routes + layout
│   │   └── index.css               # Tailwind import + theme tokens
│   └── vite.config.js
└── server/
    ├── controllers/                # news + interaction handlers
    ├── models/Interaction.js       # { postId, likes, views }
    ├── routes/                     # /api/news, /api/interactions
    └── index.js                    # app entry
```

## Getting started

### Prerequisites

- Node.js 18+
- A MongoDB connection string (Atlas or local)
- A [Guardian Content API key](https://open-platform.theguardian.com/access/) (free for non-commercial use)

### Server

```bash
cd server
npm install
```

Create `server/.env`:

```
PORT=5000
MONGO_URI=your_mongodb_connection_string
NEWS_API_KEY=your_guardian_api_key
```

Start it:

```bash
node index.js
```

The server logs `✅ MongoDB connected` and `🚀 Server running on port 5000` when it's up.

### Client

```bash
cd client
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173`.

> **Note:** the client currently hardcodes the deployed API host (`https://onepointnews-server.onrender.com`) in [newscarousel.jsx](client/src/components/newscarousel.jsx#L50) and [NewsFeed.jsx](client/src/components/NewsFeed.jsx#L15). To develop against your local server, change those URLs to `http://localhost:5000` — or better, move the base URL into a `VITE_API_URL` env variable.

## API reference

### News

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/news` | Latest articles, unfiltered |
| `GET` | `/api/news/:category` | Articles for a section (`all`, `world`, `business`, `technology`, `environment`, `politics`) |

Both return `{ carousel: Article[], feed: Article[] }`, where an article is:

```json
{
  "_id": "guardian-article-id",
  "title": "...",
  "img": "https://...",
  "url": "https://www.theguardian.com/...",
  "time": "2025-01-01T00:00:00Z",
  "source": "The Guardian",
  "description": "...",
  "category": "world"
}
```

### Interactions

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/interactions/like/:postId` | Increment likes, returns `{ likes }` |
| `POST` | `/api/interactions/view/:postId` | Increment views, returns `{ views }` |
| `POST` | `/api/interactions/stats` | Body `{ postIds: string[] }`, returns a map of `postId → { likes, views }` |

Counts are upserted, so a post gets a record the first time it's interacted with.

## Known gaps

These are unfinished rather than broken by design — worth knowing before you build on top:

- The sidebar links to sections (`film`, `lifeandstyle`, `Sport`, `Finance`, `Trending News`) that aren't in the server's category map, so those routes fall back to unfiltered results.
- The sidebar search input is presentational; there's no search endpoint yet.
- `NewsFeed` tracks likes and views in component state only. It never calls the interaction endpoints, so counts reset on reload and aren't shared between visitors.
- `server/utils/fetchNews.js` is leftover NewsAPI code using CommonJS `module.exports` in an ESM package. Nothing imports it.
- `server/controllers/interactionController.js` imports a model file that doesn't exist (`interactionModel.js`) and is never wired into a route.
- `server/package.json` has `"dev": "index.js"`, which isn't a runnable command. Use `node index.js`, or change it to `"dev": "node index.js"`.
- `/api/interactions/stats` is registered twice in [interactions.js](server/routes/interactions.js); the second handler references an undefined `PostStats` and is unreachable.

## Security note

[newsController.js](server/controllers/newsController.js#L17) falls back to a hardcoded Guardian API key when `NEWS_API_KEY` is unset. Since that key is committed to the repo, it should be rotated and the fallback removed so the app relies on the environment variable alone.
