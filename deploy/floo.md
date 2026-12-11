# Hosting the Pling reference stack on Floo

[Floo](https://getfloo.com) is a managed hosting platform for web apps built
and run by an agent: production hosting, Postgres, sign-in, scheduled jobs,
file storage, and secrets, managed through an MCP server and API. This page
maps the self-hosting template in this directory onto Floo as a managed
alternative to the Docker and Caddy path in [README.md](README.md). The
application code does not change; only where each process runs and where its
environment variables live.

## Topology

Deploy each row of the README topology as its own Floo app:

| Floo app | Command | Replaces |
| --- | --- | --- |
| Docs and demos (static) | output of `./deploy/build.sh` (`website/`, `demo/`) | `example.com`, `demo.example.com` |
| Model gateway | `node examples/gateway.mjs` | `api.example.com` (port `5192`) |
| Surface Gateway | `node services/surface-gateway/src/index.mjs` | `surface.example.com` (port `5219`) |
| Todo BFF | `node examples/apps/todo-surface-auth/server/index.mjs` | `todo.example.com` (port `5221`) |

Floo terminates TLS and gives each app its public URL, so there is no Caddy
container, no DNS records to point at a host, and no ports to keep private.
The `PLING_*_HOST`, `PLING_HOSTS`, `PLING_CERT_NAME`, `PLING_IMAGE`, and
`ACME_EMAIL` variables from `.env.example` are not needed. Where the template
uses an example hostname, use the corresponding Floo app URL instead.

## Connect your agent

Floo is managed through its remote MCP server. Add it to your agent's MCP
configuration, with your Floo API key in the `FLOO_KEY` environment variable:

```json
{
  "mcpServers": {
    "floo": {
      "url": "https://api.getfloo.com/mcp",
      "headers": {
        "Authorization": "Bearer ${FLOO_KEY}"
      }
    }
  }
}
```

Then ask the agent to create the four apps above, set the environment
variables below on each one, and deploy. See the
[Floo MCP guide](https://getfloo.com/docs/guides/mcp) for setup details.

## Configure

Set the same variables as `deploy/.env`, split across the apps that read
them. Keep secrets in Floo's per-app environment settings, never in the repo.

Model gateway app:

- `PLING_UPSTREAM_BASE_URL`, `PLING_UPSTREAM_API_KEY`, `PLING_MODEL`: the
  OpenAI-compatible upstream used by the server-side model proxy.
- `PLING_DEMO_RATE_LIMIT`, `PLING_DEMO_RATE_WINDOW_MS`, `PLING_TIMEOUT_MS`:
  optional, same defaults as `.env.example`.
- `PLING_GATEWAY_HOST=0.0.0.0`, `PLING_TRUST_PROXY=1`.

Surface Gateway app:

- `SURFACE_ADMIN_TOKEN`: generate with `openssl rand -hex 32`.
- `SURFACE_PUBLIC_BASE_URL`: this app's public Floo URL.
- `SURFACE_HOST=0.0.0.0`.
- `SURFACE_CONFIG`: path to your copy of `surface.config.example.json`,
  shipped with the app, with each tenant's `origins` set to the Todo app's
  public Floo URL (and the docs app's URL for the public demo, if you keep
  it). It remains an Origin allowlist, not an authentication system; see
  "Surface configuration" in [README.md](README.md).

Todo BFF app:

- `NODE_ENV=production`, `TODO_BFF_HOST=0.0.0.0`.
- `TODO_ALLOWED_ORIGINS`: the Todo app's own public Floo URL.
- `SURFACE_GATEWAY_URL`: the Surface Gateway app's public Floo URL. In the
  Compose template this is the private `http://surface:5219`; on Floo the
  BFF reaches the gateway over its public URL, and `SURFACE_ADMIN_TOKEN`
  (the same value as on the gateway app) is what authorizes page-session
  creation, so keep it server-side only.
- `SURFACE_TENANT_ID` and `TODO_SURFACE_SCOPES`: same values as
  `.env.example`.

## Verify

The same health checks as the self-hosted path, against the Floo app URLs:

```bash
curl -fsS "https://<docs-app>/api/agent/health"
curl -fsS "https://<surface-app>/health"
curl -fsS "https://<todo-app>/api/health"
```

## Security and production notes

Everything in the README's security checklist still applies: provider keys
and `SURFACE_ADMIN_TOKEN` stay on the server, page sessions are created only
from a backend that verified the user, TTLs and scopes stay narrow, and
high-risk approvals stay in the business page.

The bundled Todo example still stores users and tasks in memory, so a
redeploy clears its data. Before using it for real business data, move that
state into Floo's managed Postgres and add your own session store, account
policy, backups, and audit retention, as the README's production notes
describe.
