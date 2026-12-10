# Carbon Tracker

Carbon Tracker is a multi-platform carbon-footprint tracker. Mobile users log trips, earn credits and redeem vouchers in the Flutter app; administrators manage accounts and reference data in the web admin console. Both talk to one FastAPI backend.

## Repository structure

```text
CarbonTracker/
├── CarbonTracker-Flutter/   # mobile app for users (Android/iOS)
├── CarbonTracker-Web/       # web admin console (React)
└── carbon_backend/          # FastAPI REST API and PostgreSQL integration
    └── routing/             # low-carbon routing engine (API under /routing)
```

## How the parts work together

```text
CarbonTracker-Flutter (mobile users) ─┐
                                      ├──► carbon_backend (FastAPI) ──► PostgreSQL
CarbonTracker-Web (administrators) ───┘
```

- Mobile users sign in with Firebase; the app exchanges the Firebase ID token at `POST /auth/firebase` for a backend access token and sends it as `Authorization: Bearer <token>` to `/homepage`, `/trips`, `/wallet` and `/vouchers`.
- Administrators sign in to the web console with `POST /auth/login` and manage everything through `/admin/*` (role `admin` only): user accounts (edit, disable, delete, set password, credit adjustments and each user's credit ledger), trips, emission factors, the voucher catalog (create, edit, expire, archive), voucher redemption history and platform statistics. Deleting a voucher archives it, so users keep their redemptions and spent credits. A disabled account is locked out of the mobile app immediately.
- The mobile app shows real backend data when it is available and falls back to built-in demo data, with a "Showing demo data" banner, when the backend cannot be reached or has nothing recorded yet. The signed-in web console shows only backend data; its "Explore with demo data" mode runs on an in-memory demo instead. Writes (logging a trip, redeeming a voucher, admin edits) are never faked.

## Start the backend

Copy `carbon_backend/.env.example` to `carbon_backend/.env` and set your local database URL and Firebase project. `.env` is intentionally excluded from Git. Install backend requirements in a local virtual environment, apply the database migrations, then run:

```powershell
cd carbon_backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m scripts.seed            # optional: demo users, vouchers and trips (password "123")
python -m scripts.create_admin admin@example.com "Admin Manager"   # administrator for the web console
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Trip rules enforced by the backend: trips can be logged up to 7 days late and not for future dates, at most 300 km per day (walking 60 km and cycling 200 km per trip). Private petrol cars and motorbikes earn no credits. Each user can redeem each voucher once.

The backend applies pending database migrations (`alembic upgrade head`) every time it starts, so after the first setup only the `uvicorn` command is needed. Set `AUTO_MIGRATE=false` in `.env` to run migrations by hand instead.

Run the backend tests with `pytest` (they use an in-memory SQLite database).

All user-specific endpoints (`/homepage`, `/trips`, `/wallet`, voucher redemption) identify the user from the `Authorization: Bearer <access_token>` header returned by `/auth/firebase` or `/auth/login`. Tokens expire after 7 days (`ACCESS_TOKEN_TTL_DAYS`).

The routing engine loads its road graph at start-up (about 2 seconds). Its test map is at `http://127.0.0.1:8000/routing/map`.

## Run the web admin console

```powershell
cd CarbonTracker-Web
Copy-Item .env.example .env.local   # VITE_API_BASE_URL=http://127.0.0.1:8000
npm install
npm run dev
```

Open `http://localhost:5173` and sign in with an administrator account (see `CarbonTracker-Web/README.md`). "Explore with demo data" opens the console without the backend.

## Run the Flutter mobile app

Run this app from `CarbonTracker-Flutter`, and choose an Android device or emulator:

```powershell
cd CarbonTracker-Flutter
flutter pub get
flutter devices
flutter run -d <android-device-id>
```

If no Android device appears, start an emulator in Android Studio's Device Manager or connect an Android phone with USB debugging enabled, then run `flutter devices` again. Do not select Edge or Chrome if you want the native mobile app.

Running `flutter run -d edge` (or `-d chrome`) launches the Flutter app in a browser; it is not the admin console. To run the admin console, use the `CarbonTracker-Web` steps above.

For a phone connected over Wi-Fi, pass the computer's LAN IP, for example `flutter run --dart-define=API_BASE_URL=http://192.168.1.20:8000`, and start the backend with `--host 0.0.0.0`. A phone cannot reach the computer through `127.0.0.1`; the Android emulator uses `10.0.2.2` automatically.

## Tests

```powershell
cd carbon_backend; .\.venv\Scripts\python.exe -m pytest     # API, admin and business rules
cd CarbonTracker-Web; npm run lint; npm run build
cd CarbonTracker-Flutter; flutter analyze; flutter test
```

## Security before deployment

Configure production CORS to allow only the deployed web origin (`CORS_ORIGINS`, and set `CORS_ORIGIN_REGEX=` to drop the localhost default), use HTTPS, and keep database credentials, `.env` files, and service-account private keys out of Git.
