# Book Tracker frontend

React, TypeScript, Vite, and Bootstrap 5 frontend for the FastAPI Book Tracker API.

Bootstrap's responsive grid controls page gutters, the sign-in form width, and
the book-card columns across mobile, tablet, and desktop breakpoints.

## Run with Docker Compose

From the repository root, start the API, PostgreSQL, and frontend:

```bash
docker compose up --build
```

Open `http://localhost:5173`. Vite proxies browser requests to the API at
`http://localhost:8000`; FastAPI allows only the local Vite development origins.
Compose syncs dependencies from `package-lock.json` into its `node_modules`
volume at startup, so new packages are available even if that volume already
existed before the dependency change.

## Run Vite directly

With Node.js 24 LTS (or newer) and npm installed:

```bash
npm ci
npm run dev
```

The API must be available at `http://localhost:8000`. Vite proxies `/api`
requests to that address by default; set `VITE_API_PROXY_TARGET` to use another
backend URL. The proxy also avoids browser CORS checks during local development.

## Validate

```bash
npm run build
npm run lint
npm test
```
