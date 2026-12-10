# Carbon Tracker Web (admin console)

React + TypeScript admin console for Carbon Tracker. Mobile users use the Flutter app in `CarbonTracker-Flutter`; administrators use this console. Both call the same FastAPI backend in `carbon_backend`:

```text
CarbonTracker-Flutter (mobile users) ─┐
                                      ├──► carbon_backend (FastAPI) ──► PostgreSQL
CarbonTracker-Web (administrators) ───┘     /auth /trips /wallet /vouchers   /admin/* (admin role only)
```

From the console an administrator can:

- list, add (optionally with a password), edit, disable/enable and delete the accounts used by the mobile app, and set a new password;
- open any account to see its credit history (running balance, who made each manual adjustment), trips and redeemed vouchers, and add or remove credits with a reason;
- manage the voucher catalog: add, edit, set an expiry date, expire, make available again, archive (delete) and restore;
- see the redemption history (who redeemed which voucher, when and for how many credits);
- see every recorded trip and add, change and reset the emission factors the backend uses to compute CO₂ and credits;
- see platform KPIs and charts (users, CO₂ saved, credits issued and spent, vouchers by category, trips by mode, API health).

Rows open a detail panel; names, categories, modes, KPI cards, chart bars and legend items link to the matching list. Tables sort by any column, filter, page and export to CSV. `Ctrl+K` focuses the search box. The current section is in the URL (`#vouchers`), so the back button works.

## Live data and demo data

After signing in, everything comes from the backend. A section that cannot be loaded shows the error and a **Try again** button; demo data is never mixed in.

"Explore with demo data" on the sign-in page opens the console on an in-memory copy of the backend (`src/demoBackend.ts`) that follows the same rules. Every screen and action works, nothing is sent to the backend, and changes are lost on reload.

## Requirements

- Node.js 22.12 or newer
- The backend running (see the main README)
- An administrator account

## Run

```powershell
cd CarbonTracker-Web
if (-not (Test-Path '.env.local')) { Copy-Item '.env.example' '.env.local' }
npm install
npm run dev
```

`.env.local` sets `VITE_API_BASE_URL` (default `http://127.0.0.1:8000`). Open the URL Vite prints (normally `http://localhost:5173`) and sign in with an administrator email and password.

## Administrator accounts

Two ways to sign in, both accepted only for accounts with role `admin`:

- **Sign in with Google**: Firebase Authentication (same Firebase project as the Flutter app, `VITE_FIREBASE_API_KEY` in `.env.local`). The Firebase ID token is exchanged at `POST /auth/firebase`. Open the console at `http://localhost:5173`; `127.0.0.1` is not an authorised Firebase domain. A Google account starts with role `user` the first time it signs in; grant it the admin role from User Management or with `create_admin` below.
- **Email and password** stored by the backend (`POST /auth/login`).

Create a password administrator from `carbon_backend`. The script asks for the password:

```powershell
cd carbon_backend
.\.venv\Scripts\python.exe -m scripts.create_admin admin@example.com "Admin Manager"
```

The same command promotes an existing account or resets its password. For local testing, `python -m scripts.seed` also creates the demo admin `duy@gmail.com` with password `123`. Do not use it outside development.

An administrator can also give the admin role to another account from the User Management tab. Administrators cannot remove their own admin role, disable themselves, or delete their own account.

## Checks

```powershell
npm run lint
npm run build
```

## Production deployment

Set `VITE_API_BASE_URL` to the public HTTPS API URL before building, and allow only that web origin in the backend `CORS_ORIGINS` setting:

```powershell
$env:VITE_API_BASE_URL = 'https://api.example.com'
npm run build
```
