# Deploying Book Tracker

This guide covers taking Book Tracker from local development to a live HTTPS
production deployment.

---

## 1. Pre-deployment checklist

Create a production `.env` file (never commit it to Git) based on `.env.example`:

1. **Generate a strong JWT signing key** (at least 32 characters; enforced when `APP_ENV=production`):
   ```bash
   openssl rand -hex 32
   ```
2. **Set a strong database password** (`DB_PASSWORD`, never `change-me` or `password`).
3. **Set production flags**:
   ```env
   APP_ENV=production
   ENABLE_DOCS=false
   DB_ECHO=false
   TRUST_PROXY_HEADERS=true
   RATE_LIMIT_ENABLED=true
   FRONTEND_BASE_URL=https://your-domain.com
   CORS_ORIGINS=["https://your-domain.com"]
   ```
4. **Password reset emails (SMTP)**: Configure SMTP so `POST /auth/forgot-password` sends real reset links (e.g., Resend SMTP, Postmark, Brevo, or Mailgun):
   ```env
   SMTP_HOST=smtp.example.com
   SMTP_PORT=587
   SMTP_USER=your-smtp-user
   SMTP_PASSWORD=your-smtp-password
   SMTP_FROM_EMAIL=no-reply@your-domain.com
   SMTP_USE_TLS=true
   ```
5. **Optional — Google Books API key**: Add `GOOGLE_BOOKS_API_KEY` from Google Cloud Console if you want higher fallback metadata quotas alongside Open Library and Wikipedia.

---

## 2. Option A — Single VPS with Docker Compose + Caddy (Automatic HTTPS)

Best for full control and lowest monthly cost (e.g., Hetzner, DigitalOcean, Linode, or AWS Lightsail).

### Prepare the server
1. Provision an Ubuntu/Debian VPS and point your domain's DNS `A` record (`your-domain.com`) to the server's public IP.
2. Install Docker Engine + Docker Compose plugin and Caddy (or run Caddy in Docker).
3. Clone the repository and create `.env` with your production values:
   ```bash
   git clone https://github.com/DiegoR2411/book-tracker.git
   cd book-tracker
   cp .env.example .env
   nano .env
   ```
4. Set `APP_PORT=127.0.0.1:8080` (or keep `8080` behind firewall) and start the production stack:
   ```bash
   docker compose -f compose.prod.yaml up --build -d
   ```
   Compose starts PostgreSQL (not exposed publicly), runs `alembic upgrade head` in `migrate`, starts FastAPI (`target: prod`, non-root) after migrations succeed, and starts unprivileged NGINX (`target: prod`) once `GET /health` is healthy.

### Add automatic HTTPS with Caddy
In `/etc/caddy/Caddyfile`:

```caddyfile
your-domain.com {
    reverse_proxy 127.0.0.1:8080
}
```

Reload Caddy (`sudo systemctl reload caddy`). Caddy automatically provisions and renews Let's Encrypt TLS certificates.

---

## 3. Option B — Managed PaaS (Render / Railway / Fly.io)

Best for zero server maintenance.

1. **PostgreSQL**: Provision a managed PostgreSQL 16/17 database (Neon, Supabase, Render Postgres, or Railway Postgres).
2. **Backend API service**:
   - Build context: `./backend`, Dockerfile target: `prod`
   - Pre-deploy / release command: `alembic upgrade head`
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers`
   - Healthcheck path: `/health`
   - Environment variables: `APP_ENV=production`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `SECRET_KEY`, `TRUST_PROXY_HEADERS=true`, `CORS_ORIGINS=["https://your-frontend-domain.com"]`.
3. **Frontend service**:
   - Build context: `./frontend`, Dockerfile target: `prod` (or deploy `frontend/dist` to Cloudflare Pages / Vercel with `VITE_API_BASE_URL=https://api.your-domain.com`).
   - If using `frontend/Dockerfile` (`prod` NGINX), make sure `api:8000` resolves on your private service network or point `VITE_API_BASE_URL` at your public API URL.

---

## 4. Operations: Backups & Updates

### Database backup (Docker Compose)
```bash
docker compose -f compose.prod.yaml exec -T db \
  pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "backup-$(date +%F).sql.gz"
```

### Deploying updates
```bash
git pull
docker compose -f compose.prod.yaml up --build -d
```

The `migrate` service automatically applies any new Alembic migrations before the updated API container starts.
