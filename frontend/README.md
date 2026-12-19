# Book Tracker frontend

React, TypeScript, and Vite frontend for the FastAPI Book Tracker API.

## Run with Docker Compose

From the repository root, start the API, PostgreSQL, and frontend:

```bash
sudo docker compose up --build
```

Open `http://localhost:5173`. Vite proxies browser requests to the API at
`http://localhost:8000`; FastAPI allows only the local Vite development origins.

## Run Vite directly

With Node.js 24 LTS (or newer) and npm installed:

```bash
npm ci
npm run dev
```

The API must be available at `http://localhost:8000`. Set
`VITE_API_BASE_URL` to override the API URL for a different local setup.

## Validate

```bash
npm run build
npm run lint
```
