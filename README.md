# Interview Practice (MERN + Electron)

Practise interview questions: speak or type a question, get a sample answer and tips.
An admin manages users, AI provider keys and models from a web panel.

```
electron-desktop-app/
├── server/   Express + MongoDB API (auth, admin, AI proxy)       :5000
├── admin/    React admin panel (users, providers, models)         :5300
└── (root)    Electron desktop app (React UI in src/)               :5199 in dev
```

## How it works

- Users log in to the desktop app with an account the admin created.
- The desktop app never holds AI keys. It sends questions to the server, and the
  server calls Gemini / Groq / OpenRouter / Cerebras with keys stored **encrypted** in MongoDB.
- Every request checks `user.isActive`, and the app re-checks every 30 seconds.
  When the admin disables a user, the app logs out with
  "Your access has been disabled by the admin."
- Providers are tried in priority order. If one runs out of quota, the next enabled one is used.
- Voice questions need a Groq or Gemini key (speech-to-text).

## Setup (first time)

1. **MongoDB**: install MongoDB locally, or create a free Atlas cluster.
2. **Server config**: `server/.env` already has random secrets and a generated admin password.
   Set `MONGO_URI` to your database. (See `server/.env.example` for every option.)
3. Install everything:
   ```
   npm install
   npm --prefix server install
   npm --prefix admin install
   ```

## Run (development)

Three terminals:

```
npm run server        # API on http://localhost:5000  (needs MONGO_URI)
npm run admin         # admin panel on http://localhost:5300
npm run dev           # desktop app (Vite + Electron)
```

No MongoDB yet? `npm run server:memory` runs the API on a temporary in-memory database.
**Everything is lost when it stops.** It's only for trying things out.

First steps:
1. Open the admin panel and log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `server/.env`.
2. **AI Providers**: paste a key, check that "Key works" appears, pick a model, click **Enabled**.
3. **Users**: add a user.
4. Log in to the desktop app with that user.

## Live backend

`https://electron-tja0.onrender.com` (Render free plan, `render.yaml`). The free plan
sleeps after 15 idle minutes, so the first request after that takes ~50 seconds.

## Build the Windows installer

```
npm run dist
```

The installer appears in `dist-electron/`. Production builds (the .exe, and
`npm --prefix admin run build`) use the live backend from `.env.production`;
`npm run dev` keeps using `http://localhost:5000`.

If the backend URL ever changes, update both `.env.production` files and the
`connect-src` list in `index.html`, then rebuild.

## Hosting notes

- Server env on Render: paste `server/.env.render` (gitignored) via Environment > Add from .env.
  Keep `ENCRYPTION_KEY` the same everywhere, or saved provider keys become unreadable.
- Database: MongoDB Atlas (Network Access must allow `0.0.0.0/0` for Render).
- Admin panel: run it locally with `npm run admin` (it talks to localhost in dev), or
  `npm --prefix admin run build` and host `admin/dist` as a static site; that build uses the live backend.
