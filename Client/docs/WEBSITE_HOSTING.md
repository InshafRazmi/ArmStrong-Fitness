# Website build for Vercel

The current `build:web` uses real Supabase email/password sign-in and the gym
API. It includes no demo login or browser-local sample ledger. Deployment is
still pending: the new website API and migration 13 are not active in production,
and full browser acceptance has not finished. An uploaded build alone cannot
connect to the existing desktop-only API.

Both approved accounts can sign in from a fresh browser: `armstrong@gmail.com`
keeps Administrator access and `armstaff@gmail.com` keeps Standard access. No
Administrator sign-in is required before a Standard user. The website needs
internet. Core web screens are Dashboard, Members, Attendance and Payments;
reader setup, backups and other native administration stay in the desktop app.

## Prepare and build

From the repository root:

```bash
cd Client
npm ci
npm run build:web
npm run preview:web -- --host 127.0.0.1 --port 4175
```

The build produces `Client/dist-web/`, separate from native output in `dist/`.
The report-font license is included. Public defaults come from the existing
`desktop-auth.production.json`. Override them in Vercel build environment settings
when necessary:

| Build variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Canonical HTTPS Supabase project origin |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key or legacy anon key |
| `VITE_ARMSTRONG_API_ORIGIN` | Canonical HTTPS gym API origin |

These three values are public client configuration. Never set a service-role
key, database URL/password or native device proof as a `VITE_` variable.

## API and database activation

Use the controlled migration-owner connection to apply the repository's
checksummed migrations. Migration 13 adds private server-owned web journal and
replay tables; migration 14 changes fresh-desktop enrollment and is already
applied in production. The runner also supports applying the pending migration
13 after 14. Do not change existing migration checksums.

Deploy the updated `server/` source to the gym API with its existing restricted
runtime connection. Set `WEB_ALLOWED_ORIGINS` to the final Vercel HTTPS origin,
for example `https://your-project.vercel.app`. Multiple approved exact origins
may be comma-separated. Wildcards and unrelated preview deployments are not
accepted. Preserve `AUTOMATIC_DEVICE_ENROLLMENT=true` for desktop sign-in.
API startup checks the website schema and private grants when web access is
enabled. Its `/v2/health` then advertises `webApiVersion: 1`.

Finish the isolated database/browser acceptance checks before activating the
website. Verify both accounts directly on fresh profiles, Standard privacy,
registration/editing, payment receipts/retries, renewals, attendance, account
revocation and desktop receipt of website transactions. Do not use real member
payments as test fixtures.

## Vercel settings

Use project/root directory **Client**, build command **npm run build:web**, and
output directory **dist-web**. `Client/vercel.json` provides these build settings
and static security/cache headers. Set the exact public site origin on the API
before testing the deployed login/data flow. A Vercel account/project and final
site URL have not yet been supplied through this workspace.

For manual static upload, deploy the contents of `Client/dist-web/`, including
`index.html`, `assets/` and `licenses/`. Recreate `dist-web.zip` only after final
acceptance; the existing older ZIP contains the demo build and is obsolete.
No Git push is needed for local building, and none has been performed for this
website work.
