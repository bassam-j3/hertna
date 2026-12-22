---
status: accepted
---

# One Render web service serves both the web app and the API on a single origin

For the W14 defense/QA deployment, NestJS serves `frontend/dist` and `/api/*` from one Render web service (free tier, Neon for PostgreSQL). We rejected Vercel (web, with an `/api` rewrite) + Render (API): it adds a proxy hop, so `trust proxy = 1` would see Vercel's edge IPs and the per-IP login throttle would lock all QA users out together unless we trusted a forgeable `X-Forwarded-For`; and Render cold starts would sit behind Vercel's proxy timeout. A single origin keeps `HttpOnly; Secure; SameSite=Strict` cookies and the CSRF double-submit unchanged. Cloudflare is not used for hosting, proxying or DNS.

## Consequences

- Two CSPs: `/api/*` keeps `default-src 'none'`; static pages get a page-only `'self'` policy. The SPA fallback must never answer `/api/*`.
- The free tier sleeps when idle: an external monitor pings `GET /api/health`, and scheduled jobs run on boot then on a timer, relying on catch-up semantics rather than exact timing.
- Exactly one instance; the in-memory throttler and in-process scheduler assume this. Horizontal scaling needs a shared throttle store first.
