# AMBS Intelligence

Phase 1 and 2 implementation for a single AMBS organization. React and Vite serve a same-origin Node 24 / Express API. The app starts empty. No production connection, default account, CRM write path, tracking script or automatic provider call is included.

## Local setup

Use Node 24 and PowerShell. Embedded PostgreSQL (PGlite) stores development data in the ignored data directory. Stop the server before using another process with this directory. Leave DATABASE_URL unset for this mode.

```powershell
npm ci
npm run build
$env:INITIAL_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'New password (12 to 256 characters)' -AsSecureString)).Password
try { npm run admin -- you@example.com admin } finally { Remove-Item Env:INITIAL_PASSWORD }
npm start
```

Replace the example email. Open http://127.0.0.1:3000 and sign in. Rebuild after frontend edits. Repeat account creation with another email and role as needed. The CLI requires host access. Admin and analyst can add companies and run enabled provider queries. Viewer has read access. No self-registration. Sessions expire after eight hours. To revoke access immediately, disable sign-in at the host, remove the user's sessions and rotate their password hash before reopening access. There is no password reset UI.

## Source configuration and limits

- **Manual entry, tested locally.** Use Company Finder → Add company. Enter the legal name, Emirate and an independent authorized source URL. Use only public business data. Website, phone and category are optional. A source record and field references are stored atomically. A recorded URL alone does not verify a claim. Exact normalized name within an Emirate, shared domain or phone blocks a second insert. Review potential matches manually, including group companies sharing a switchboard. No automatic merges.
- **Google Places, mocked tests only.** Disabled without GOOGLE_PLACES_KEY. Before enabling, confirm that your use is licensed, publish applicable terms and privacy notices, and review [Google policies](https://developers.google.com/maps/documentation/places/web-service/policies). Enable Places API (New) with billing, restrict the server key by API and server IP, configure quotas and budget alerts, set the variable in a secret manager or ignored local .env, and restart. Test one authorized query and its details. [Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search) uses a city bias and Emirate text. Check the returned address. Pages and [Place Details](https://developers.google.com/maps/documentation/places/web-service/place-details) can incur separate charges, including Enterprise fields for phone and website. Check [pricing](https://developers.google.com/maps/billing-and-pricing/pricing). Results are transient. Do not export, copy or repurpose listings as CRM data.
- **Additional providers** can implement the enabled, search and details interface in places.js and be injected in server.js. Adapt attribution and data rights independently. Licensed construction feeds may require subscriptions. No credentials for these are needed now.
- **Later phases** include permitted project feeds and file imports, website and contact discovery, AI scoring, approved CRM sync, scheduling, reporting and production security review. Tables for these are scaffolding. Empty counts reflect local records only. Use an approved API with duplicate preview and human review before enabling any future CRM integration. Never point this app at an ERP database.

## API

Same-origin JSON. POST requires Content-Type application/json and X-AMBS set to 1. Send the session cookie from login. Session cookies are HttpOnly, SameSite Strict and Secure in production. Invalid data returns 400, missing session 401, denied access 403, duplicate 409, throttling 429, failed upstream 502 and disabled provider 503.

| Method and route | Input or result |
| --- | --- |
| POST /api/login | email, password |
| GET /api/me | email, role, id and provider configuration flag |
| POST /api/logout | empty object |
| GET /api/analytics/overview | counts and company distribution by Emirate |
| GET /api/companies | optional q, emirate, page starting at 1. Returns items and more, 20 per page |
| POST /api/companies/search | same fields in body |
| GET /api/companies/:id | saved company with source URL |
| POST /api/companies | name, emirate, source URL and optional category, website, phone. Returns id |
| POST /api/companies/discover | q, emirate and optional pageToken from previous nextPageToken |
| POST /api/places/:id | empty object for on-demand details |

## Verification

```powershell
npm test
npm run build
$env:CHROME_CHANNEL='chrome'
node smoke.js
```

The tests use disposable in-memory databases and no paid services. For Playwright bundled Chromium, omit CHROME_CHANNEL and run npx playwright install chromium.

## Deployment checklist

Use a dedicated PostgreSQL database for this application. The first connection runs 001.sql inside a transaction under the intelligence schema and records version 1. Start one instance for migration. Back up before upgrades. This single-organization service assumes private database access. Do not expose the schema through a public data API.

For local container validation, copy .env.example to .env and set POSTGRES_PASSWORD to a long random hexadecimal value. Run docker compose up -d --build. Set INITIAL_PASSWORD in the shell as above, then run docker compose exec -e INITIAL_PASSWORD web node admin.js you@example.com admin and clear the variable. Compose uses a dedicated PostgreSQL volume and binds the web service to loopback. The production image requires HTTPS for session cookies. Terminate TLS at a trusted reverse proxy.

Before production use, provision least-privilege database roles instead of the Compose bootstrap account, configure encrypted database transport, backups and restore tests, rotate secrets, review access and data retention, and implement correction and deletion procedures. Set NODE_ENV=production, DATABASE_URL and HOST for managed hosting. Configure proxy trust only for the actual deployment topology. In-memory rate limits are per process and IP, shared behind a proxy. Add edge limits and a shared store before scaling. Validate provider licensing, monitoring and security controls before opening access. Hosting and managed database costs depend on capacity.
