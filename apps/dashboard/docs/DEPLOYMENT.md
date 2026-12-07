# Dashboard Deployment

Shared Docker targets, Dokploy fields, and build-time vs runtime variable policy live in the root guide: [`docs/deployment.md`](../../../docs/deployment.md).

## Convex functions (Dokploy)

Convex is **self-hosted**. Functions and schema live in `apps/dashboard/convex/` and are deployed by the `dashboard` container on startup before the Node server listens.

Set these in your Dokploy Compose environment (or dashboard application **Environment Variables**, not build arguments):

| Variable | Value |
| --- | --- |
| `CONVEX_SELF_HOSTED_ADMIN_KEY` | Admin key from the self-hosted Convex instance (secret). When set alongside a Convex URL, Convex deploys automatically on container start. |
| `CONVEX_SELF_HOSTED_URL` | Convex HTTP URL (falls back to `VITE_CONVEX_URL` if unset) |
| `DEPLOY_CONVEX` | Optional: leave unset for auto-deploy when credentials are present, `0` to skip locally, or `1` to fail if credentials are missing |

CI docker jobs only build the image and do not start it, so they never push. For local Docker Compose runs with production credentials in `.env`, set `DEPLOY_CONVEX=0` so the start wrapper skips pushing. A failed `convex deploy` exits before the server listens so Dokploy marks the deployment unhealthy.

## Quick Start

```bash
# Using docker-compose (recommended)
docker-compose up dashboard

# Docker build and run
docker build -t dashboard . --target dashboard
docker run -p 4323:4323 --env-file .env dashboard
```

## Prerequisites

- Docker & Docker Compose
- Node.js 24 and pnpm 11.21.0 (for local development)
- Node.js 20+ (for the production Node server)

## Port Configuration

The dashboard runs on port **4323** in production.

## Environment Variables

### Required Environment Variables

Set these in your `.env` file or pass as build args/runtime env vars:

- `CONVEX_SELF_HOSTED_URL`
- `CONVEX_SELF_HOSTED_ADMIN_KEY`
- `VITE_LOGTO_ENDPOINT`
- `LOGTO_APP_ID` (required by Convex self-hosted auth config)
- `VITE_LOGTO_APP_ID`
- `VITE_LOGTO_REDIRECT_URI`
- `VITE_LOGTO_SCOPES`
- `VITE_LOGTO_DIRECT_SIGN_IN_TARGET` (optional; defaults to `google`, set to `off` to disable direct social sign-in)
- `REPLY_TO_EMAIL`
- `RESEND_API_KEY`
- `FROM_EMAIL`
- `MXROUTE_EMAIL_DOMAIN`
- `MXROUTE_EMAIL_OUTBOUND_LIMIT`
- `MXROUTE_EMAIL_QUOTA`
- `MXROUTE_LOGIN_KEY`
- `MXROUTE_SERVER_LOGIN`
- `MXROUTE_SERVER_URL`
- `OPENROUTER_API_KEY`
- `ANTHROPIC_AUTH_TOKEN` (recommended, falls back to `OPENROUTER_API_KEY` when unset)
- `ANTHROPIC_BASE_URL` (optional, defaults to `https://openrouter.ai/api/anthropic`)
- `ANTHROPIC_API_KEY` (optional, SDK-required placeholder if not set)
- `VITE_CONVEX_URL`
- `VITE_CONVEX_SITE_URL`

### Self-Hosted Convex Auth

The repo includes `convex/auth.config.ts` for native Convex authentication against self-hosted Logto.
Self-hosted Convex supports this OIDC JWT path; you do not need Convex Cloud.

- Set `LOGTO_ENDPOINT` to your Logto **base** URL (e.g. `https://auth.example.com`). `auth.config.ts` normalizes it to the OIDC issuer (`…/oidc`) so it matches ID token `iss`.
- Set `LOGTO_APP_ID` to the Logto application ID used by the dashboard.
- Set `CONVEX_SESSION_SECRET` on both the app and the Convex deployment. The dashboard mints HMAC bridge tokens; Convex verifies them in `permissions.ts`.
- For self-hosted Convex manual setup, apply environment variables directly in the Convex deployment since the CLI flow is limited.

## Docker Deployment

### Build (Local)

```bash
docker build -t dashboard . --target dashboard
```

### Build with Build Args

```bash
docker build -t dashboard . --target dashboard \
  --build-arg VITE_CONVEX_URL=${VITE_CONVEX_URL} \
  --build-arg VITE_LOGTO_ENDPOINT=${VITE_LOGTO_ENDPOINT} \
  # ... additional build args
```

When `CONVEX_SELF_HOSTED_ADMIN_KEY` and a Convex URL (`CONVEX_SELF_HOSTED_URL` or `VITE_CONVEX_URL`) are set at runtime, the container deploys Convex functions automatically before starting the server. Set `DEPLOY_CONVEX=0` locally to skip the push.

### Run

```bash
docker run -d \
  -p 4323:4323 \
  --env-file .env \
  --restart always \
  dashboard
```

### Using Docker Compose

```bash
# Start dashboard only
docker-compose up dashboard

# Start in detached mode
docker-compose up -d dashboard

# View logs
docker-compose logs -f dashboard

# Stop
docker-compose stop dashboard

# Rebuild and restart
docker-compose up -d --build dashboard
```

## Local Development

```bash
# Install dependencies
pnpm install

# Start development server (port 3000)
pnpm dev

# Build for production
pnpm build

# Start production server locally
pnpm start
```

## Production Build

The application builds to `.output/server/index.mjs` and runs with Node.js:

1. **Build**: `pnpm build` (Vite build)
2. **Output**: `.output/` directory
3. **Start**: `node .output/server/index.mjs`

## Docker Configuration Details

### Dockerfile Target

```dockerfile
# Multi-stage build
FROM base as dashboard_builder
WORKDIR /app/apps/dashboard
RUN pnpm build

FROM base as dashboard
COPY --from=dashboard_builder /app/apps/dashboard/.output /app/apps/dashboard/.output
WORKDIR /app/apps/dashboard
EXPOSE 4323
CMD ["node", ".output/server/index.mjs"]
```

### Docker Compose Service

```yaml
dashboard:
  build:
    context: .
    dockerfile: Dockerfile
    target: dashboard
  ports:
    - "4323:4323"
  restart: always
  environment:
    - PORT=4323
    - HOST=0.0.0.0
    # Convex, Logto, Calendar, Email, AI, MXRoute env vars...
```

## Health Check

```bash
curl http://localhost:4323/
```

## Troubleshooting

### Port Already in Use

```bash
# Check what's using port 4323
lsof -i :4323

# Kill the process
kill -9 <PID>
```

### Environment Variables Not Loading

Ensure all required env vars are set in `.env` or passed to Docker. The build args must match the runtime env vars.

### Convex Connection Issues

Verify `CONVEX_SELF_HOSTED_URL` and `VITE_CONVEX_URL` are correctly set and the Convex deployment is accessible.
