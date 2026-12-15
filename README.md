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

## Build the Windows installer

```
npm run dist
```

The backend URL is fixed at build time. Before building for real users:
- set `VITE_API_URL=https://your-api.example.com` in a root `.env` file
- add that https address to `connect-src` in `index.html`

## Hosting later

- Server: any Node host (Render, Railway, VPS). Set `HOST=0.0.0.0`, and set the same `.env`
  values in the host's settings. Keep `ENCRYPTION_KEY` the same, or saved provider keys become unreadable.
- Database: MongoDB Atlas free tier.
- Admin panel: `npm --prefix admin run build`, then host `admin/dist` as a static site
  (set `VITE_API_URL` before building).
