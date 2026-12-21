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

## 3. Option B — Free-Tier Managed Stack ($0/month, no credit card)

Best for launching quickly at zero cost (Vercel or Cloudflare Pages + Render + Neon + Resend).

### 1. Database — Neon PostgreSQL (Free)
1. Create a free project on [Neon](https://neon.tech) (0.5 GB Postgres 17, never expires).
2. Copy the **pooled or direct connection string** (`postgresql://...?sslmode=require`). The backend automatically converts `postgresql://` to `postgresql+psycopg://` and preserves `sslmode=require`.

### 2. Backend API — Render Web Service (Free)
1. In [Render](https://render.com), click **New → Web Service** and connect this GitHub repo.
2. Configure:
   - **Root Directory**: `backend`
   - **Runtime**: `Docker`
   - **Dockerfile Path**: `./Dockerfile` (uses the final `prod` stage)
   - **Health Check Path**: `/health`
   - **Instance Type**: `Free`
3. Add environment variables:
   ```env
   APP_ENV=production
   ENABLE_DOCS=false
   DATABASE_URL=postgresql://...your-neon-url...?sslmode=require
   SECRET_KEY=<output of: openssl rand -hex 32>
   RUN_MIGRATIONS_ON_STARTUP=true
   TRUST_PROXY_HEADERS=true
   RATE_LIMIT_ENABLED=true
   FRONTEND_BASE_URL=https://your-app.vercel.app
   CORS_ORIGINS=["https://your-app.vercel.app"]
   ```
   Optional (for password reset emails over HTTPS):
   ```env
   RESEND_API_KEY=re_xxxxxxxxx
   SMTP_FROM_EMAIL=BookTracker <onboarding@resend.dev>
   ```
   Note: `backend/entrypoint.sh` automatically binds to Render's `$PORT` and runs `alembic upgrade head` when `RUN_MIGRATIONS_ON_STARTUP=true`.

### 3. Frontend — Vercel or Cloudflare Pages (Free)
1. Import this GitHub repo in [Vercel](https://vercel.com) or [Cloudflare Pages](https://pages.cloudflare.com).
2. Configure:
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Environment Variable**: `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
3. After your first frontend deploy, copy the live frontend URL back into Render's `FRONTEND_BASE_URL` and `CORS_ORIGINS` (e.g. `["https://your-app.vercel.app"]`) and redeploy the backend.

> Note: Render's free web service sleeps after 15 minutes of inactivity (~30–50s cold start on the first visit). The frontend automatically retries `/health` while waking the server. When you grow, upgrading just the backend service (or moving to Option A) removes cold starts with zero code changes.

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
