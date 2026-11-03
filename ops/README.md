# Internal operations

This directory is intentionally outside the public export allowlist. It contains
deployment code and host-specific configuration for the official Pling site and
demo services, not the reusable self-hosting templates published in `deploy/`.

| Path | Purpose |
| --- | --- |
| `deploy/cloudflare` | Production Cloudflare Worker and Wrangler configuration |
| `deploy/nginx` | Existing VPS certificate and reverse-proxy installer |
| `deploy/start-host.sh` | Direct Docker launcher for the existing VPS |
| `deploy/build-image.sh` | Maintainer image build and archive workflow |

Do not add this directory to `scripts/export-public.mjs`. Keep production
hostnames, account-specific routes, credentials, release paths, and operational
fallbacks here.

