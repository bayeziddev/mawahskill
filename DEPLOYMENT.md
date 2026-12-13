# Cloudflare deployment

This repository is a Laravel 12/PHP application. Cloudflare Workers do not execute PHP, Laravel, or the application's database. The Worker in `worker/index.js` is therefore a reverse proxy: it exposes the public URL `https://mawahbd.mawahacademy.workers.dev/` while forwarding every route, form submission, redirect, cookie, and static asset to the existing PHP/Laravel origin.

## GitHub Actions secrets

Add these repository or production-environment secrets before the first deployment:

- `CLOUDFLARE_API_TOKEN`: an API token with Workers Scripts edit permission for the target account.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID containing the `mawahacademy.workers.dev` subdomain.
The workflow runs Laravel tests first. Only a successful test job can deploy the Worker. It then deploys the Worker named `mawahbd`; the account's workers.dev subdomain must be `mawahacademy.workers.dev` for the requested URL to resolve.

The current origin is configured as `https://mawahbd.com` in `wrangler.toml`, so the Worker can deploy without an `ORIGIN_URL` secret. Change that value later if the Laravel application moves to another PHP host.

## Important migration note

Changing the Worker alone cannot migrate the Laravel runtime or database. Keep the PHP hosting and database available while this proxy is in use. To eliminate the old host entirely, migrate the Laravel application to another PHP-capable host and use that host's URL as `ORIGIN_URL`; a Worker-only deployment is not sufficient for this application.
