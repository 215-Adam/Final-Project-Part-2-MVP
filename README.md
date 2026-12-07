# GymLog

[![CI](https://github.com/215-Adam/Final-Project-Part-2-MVP/actions/workflows/ci.yml/badge.svg)](https://github.com/215-Adam/Final-Project-Part-2-MVP/actions/workflows/ci.yml)

GymLog is a workout-tracking single-page application built with React. Gym members can browse a library of 800+ exercises, build their own workouts, and log the sets, reps, and weight they lift each session. Coaches can build workout plans and assign them to the members they train.

The final version adds **secure JWT authentication** through a small serverless API: hashed passwords, HttpOnly cookies, CSRF protection, rate limiting, and session expiry. It also adds **XSS hardening**, a **139-test suite with coverage reports**, and **CI on GitHub Actions**.

- **Live app:** https://finalprojectp2.vercel.app
- **Repository:** https://github.com/215-Adam/Final-Project-Part-2-MVP

![Home page](docs/screenshots/home.jpg)

## Table of contents

- [Why GymLog?](#why-gymlog)
- [Demo accounts](#demo-accounts)
- [Features](#features)
- [Technologies](#technologies)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Authentication](#authentication)
- [Security](#security)
- [API documentation](#api-documentation)
- [Routes](#routes)
- [Project structure](#project-structure)
- [State management](#state-management)
- [Testing and coverage](#testing-and-coverage)
- [Deployment (Vercel)](#deployment-vercel)
- [Screenshots](#screenshots)
- [How the instructor feedback was addressed](#how-the-instructor-feedback-was-addressed)
- [Known issues](#known-issues)
- [Future enhancements](#future-enhancements)

## Why GymLog?

Many people at the gym track workouts in a notes app, or not at all. They forget what weight they used last time and can't tell whether they're getting stronger. Coaches send plans through texts and screenshots that get lost. GymLog puts exercises, workouts, and coach plans in one place, so members always know what to do next and can see their progress.

## Demo accounts

| Role   | Email                | Password    |
| ------ | -------------------- | ----------- |
| Member | `member@gymlog.test` | `member123` |
| Coach  | `coach@gymlog.test`  | `coach123`  |

These two accounts are seeded on the server (stored as scrypt hashes). You can also register your own member or coach account from **Sign up**. New passwords must be 8+ characters with a letter and a number.

## Features

- **Secure accounts.** Register, log in, and log out against a JWT-based API. Sessions survive a page refresh and expire automatically after 2 hours, with a clear "session expired" message.
- **Success and error feedback.** Inline field errors, a password-strength meter, a confirm-password check, disabled buttons while requests run, and notices such as "Welcome back" and "You have been logged out".
- **Protected and role-based routes.** Guests are sent to login and returned to the page they wanted. Only coaches can open the coach dashboard, and the server enforces this too.
- **Exercise Library.** A searchable list from the wger API with category and muscle filters, client-side paging, and on-demand loading of more exercises.
- **Exercise Detail.** Muscles, equipment, instructions, and an image gallery for each exercise.
- **Add to Workout.** One tap from any card. A navbar badge counts the exercises in the workout you're building.
- **My Workouts and logging.** Save workouts, see coach-assigned plans, and log sets, reps, and weight with your previous numbers alongside.
- **Coach Dashboard.** Build a plan, assign it to a member from the server's member list, and see each member's activity.
- **Responsive UI.** Mobile-first layout with a hamburger menu on phones and automatic dark mode.
- **Loading, empty, and error states** with retry buttons for every API call.

## Technologies

| Purpose            | Tool                                                                          |
| ------------------ | ----------------------------------------------------------------------------- |
| UI                 | React 19, plain CSS (mobile-first, custom properties)                         |
| Build / dev        | Vite                                                                          |
| Routing            | React Router 7                                                                |
| State              | React Context API, `useReducer`, `useState`                                   |
| Auth API           | Vercel Serverless Function (Node.js), `jose` for JWTs, Node `crypto` (scrypt) |
| Account storage    | Upstash Redis / Vercel KV (optional), with an in-memory fallback              |
| Exercise data      | wger Workout Manager REST API                                                 |
| Workout storage    | `localStorage`, scoped per user                                               |
| Type checking      | JSDoc prop types checked by TypeScript (`checkJs`)                            |
| Testing            | Vitest, React Testing Library, user-event, jest-dom, jsdom, V8 coverage       |
| Linting / CI       | oxlint, GitHub Actions                                                        |
| Hosting            | Vercel                                                                        |

## Getting started

Requirements: Node.js 20+ and npm.

```bash
git clone https://github.com/215-Adam/Final-Project-Part-2-MVP.git
cd Final-Project-Part-2-MVP
npm install
cp .env.example .env.local   # optional locally; see below
npm run dev                  # http://localhost:5173
```

`npm run dev` serves both the React app and the `/api` auth functions; a small Vite plugin mounts the same handler Vercel uses. No separate backend process is needed.

| Script                  | What it does                                            |
| ----------------------- | ------------------------------------------------------- |
| `npm run dev`           | Start the dev server (app + `/api`)                     |
| `npm run build`         | Production build into `dist/`                           |
| `npm run preview`       | Serve the production build locally (app + `/api`)       |
| `npm test`              | Run all tests once                                      |
| `npm run test:watch`    | Run tests in watch mode                                 |
| `npm run test:coverage` | Run tests and write a coverage report to `coverage/`    |
| `npm run typecheck`     | Check JSDoc prop types with TypeScript                  |
| `npm run lint`          | Lint with oxlint                                        |

## Environment variables

All variables are documented in [`.env.example`](.env.example). Real values go in `.env.local` locally (git-ignored) or in Vercel's settings in production; secrets are never committed.

| Variable            | Where it's used    | Required                | Purpose                                                                 |
| ------------------- | ------------------ | ----------------------- | ----------------------------------------------------------------------- |
| `JWT_SECRET`        | Server only        | **Yes, in production**  | Signs the JWTs. At least 32 random characters.                          |
| `JWT_TTL_SECONDS`   | Server only        | No (default `7200`)     | Session length in seconds                                               |
| `KV_REST_API_URL`   | Server only        | No                      | Upstash Redis / Vercel KV URL for persistent accounts                   |
| `KV_REST_API_TOKEN` | Server only        | No                      | Token for the above (also accepts `UPSTASH_REDIS_REST_URL` / `_TOKEN`)  |
| `VITE_WGER_API_URL` | Browser (public)   | No                      | wger base URL (default `https://wger.de/api/v2`)                        |
| `VITE_AUTH_API_URL` | Browser (public)   | No                      | Auth API base URL (default `/api`, same origin)                         |

Only `VITE_`-prefixed variables are bundled into the browser build, so no secret uses that prefix. Locally, the server falls back to a development-only secret when `JWT_SECRET` is missing. In production, a missing or short secret makes the API refuse to issue tokens (HTTP 500 with a generic message) instead of signing with a weak key.

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Authentication

### Flow

```
Browser (React)                                   /api (Vercel function)
───────────────                                   ──────────────────────
App loads ── GET /api/auth/me ──────────────────► reads gymlog_token cookie, verifies JWT
          ◄── { user, expiresAt } or { user:null }
Login     ── GET /api/auth/csrf ────────────────► sets gymlog_csrf cookie, returns token
          ── POST /api/auth/login ──────────────► checks Origin + CSRF, rate limit, scrypt hash
             X-CSRF-Token: <token>
          ◄── Set-Cookie: gymlog_token=<JWT>; HttpOnly; Secure; SameSite=Strict
              { user, expiresAt, csrfToken }      (CSRF token rotated on login)
Logout    ── POST /api/auth/logout ─────────────► expires the cookie (Max-Age=0)
```

### Details

- **Registration** (`POST /api/auth/register`) validates name, email, password, and role on the server. It hashes the password with scrypt and a random salt, then logs the new user in. A duplicate email returns 409.
- **Login** (`POST /api/auth/login`) returns the same "Invalid email or password" message for an unknown email and a wrong password, so attackers can't discover which emails exist. Passwords are compared in constant time.
- **JWT.** Tokens are signed HS256 with `JWT_SECRET` and carry issuer `gymlog`, audience `gymlog-web`, a 2-hour expiry, and the user's email, name, and role. Every protected request verifies the signature, issuer, audience, algorithm, and expiry.
- **Token storage.** The JWT lives only in an **HttpOnly** cookie. JavaScript cannot read it, so an XSS bug can't steal it. Nothing auth-related is kept in `localStorage`.
- **Auth state in Context.** `AuthContext` holds `user`, `status` (`checking` / `ready`), `expiresAt`, and the current notice. It exposes `login`, `register`, `logout`, `showNotice`, and `dismissNotice`.
- **Expiration handling.**
  - A timer logs the user out at `expiresAt` and shows "Your session has expired. Please log in again."
  - Any API response of 401 triggers the same logout through a global listener.
  - On refresh, the session is restored from the cookie via `/api/auth/me`.
- **Logout and token cleanup.** The server expires the cookie, and the client clears the user, its in-memory CSRF token, and the expiry timer. Old MVP keys that held plaintext passwords (`gymlog.users`, `gymlog.session`) are deleted from `localStorage` on load.
- **Protected routes.** `ProtectedRoute` shows "Checking your session…" until the session check finishes. That prevents a flash of the login page on refresh. Guests are redirected to `/login` with the page they wanted, and wrong roles go to `/workouts`. The return URL passes through `safeRedirect()`, so `//evil.com`-style open redirects are blocked.

## Security

| Threat                        | Protection                                                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **XSS**                       | React escapes all output, and the app never uses `dangerouslySetInnerHTML`. Stored text (workout names) is cleaned by `sanitizeText()`, wger HTML is stripped to plain text, and image URLs must be `http(s)` (`safeUrl()`). Server-side name validation rejects `<` and `>`. |
| **XSS (defence in depth)**    | A strict Content-Security-Policy in `vercel.json` allows only `script-src 'self'`, blocks inline scripts, sets `object-src 'none'` and `frame-ancestors 'none'`, and limits connections to `'self'` and wger. |
| **Token theft**               | The JWT is in an `HttpOnly`, `Secure` (in production), `SameSite=Strict` cookie, never in `localStorage` or JS memory.                                                          |
| **CSRF**                      | Double-submit token: every POST must send an `X-CSRF-Token` header matching the `gymlog_csrf` cookie. The SPA keeps the token in memory only. The `Origin` header must match the host, `SameSite=Strict` cookies add a third layer, and the token rotates on login. |
| **Brute force**               | 5 failed logins per email and IP within 15 minutes return `429` with `Retry-After`.                                                                                              |
| **Password storage**          | scrypt with a 16-byte random salt per user; constant-time comparison.                                                                                                           |
| **User enumeration**          | Identical error for an unknown email and a wrong password.                                                                                                                      |
| **Clickjacking / sniffing**   | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, `Cross-Origin-Opener-Policy`.                                        |
| **Leaking errors**            | 5xx errors are logged on the server and return a generic message; API responses are `Cache-Control: no-store`.                                                                  |
| **Third-party requests**      | wger is called with `credentials: 'omit'`, so no cookies are sent there.                                                                                                        |
| **Oversized / bad input**     | Request bodies are capped at 10 KB and must be JSON objects; inputs have `maxLength` limits; numbers are clamped (sets ≤ 50, reps ≤ 500, weight ≤ 1000).                         |

## API documentation

### GymLog auth API (`/api`)

All endpoints return JSON. Errors have the shape `{ "error": "message", "fields": { "email": "..." } }`, where `fields` appears only for validation errors. `POST` requests need the `X-CSRF-Token` header.

| Method & path               | Auth           | Body                                       | Success                                  | Errors                                         |
| --------------------------- | -------------- | ------------------------------------------ | ---------------------------------------- | ---------------------------------------------- |
| `GET /api/auth/csrf`        | none           | none                                       | `200 { csrfToken }` + sets CSRF cookie   | none                                           |
| `POST /api/auth/register`   | CSRF           | `{ name, email, password, role }`          | `201 { user, expiresAt, csrfToken }` + session cookie | `400` validation, `403` CSRF, `409` email taken |
| `POST /api/auth/login`      | CSRF           | `{ email, password }`                      | `200 { user, expiresAt, csrfToken }` + session cookie | `400`, `401` bad credentials, `403`, `429` rate limited |
| `POST /api/auth/logout`     | CSRF           | none                                       | `200 { ok: true }` + expired cookie      | `403`                                          |
| `GET /api/auth/me`          | cookie         | none                                       | `200 { user, expiresAt }` or `200 { user: null, expiresAt: null }` for guests | none                       |
| `GET /api/users/members`    | cookie (coach) | none                                       | `200 { members: [{ name, email }] }`      | `401` not logged in / expired, `403` not a coach |

Unknown paths return `404`; a known path with the wrong method returns `405`. `user` is `{ name, email, role }`, and `expiresAt` is a millisecond timestamp.

Example:

```bash
# 1. Get a CSRF token (keeps cookies in jar.txt)
curl -c jar.txt http://localhost:5173/api/auth/csrf
# 2. Log in with it
curl -b jar.txt -c jar.txt -H "Content-Type: application/json" \
     -H "Origin: http://localhost:5173" -H "X-CSRF-Token: <csrfToken>" \
     -d '{"email":"member@gymlog.test","password":"member123"}' \
     http://localhost:5173/api/auth/login
# 3. Who am I?
curl -b jar.txt http://localhost:5173/api/auth/me
```

### wger Workout Manager API (external, read-only)

GymLog reads exercise data from [wger](https://wger.de/en/software/api) (`https://wger.de/api/v2/`). No key is needed. Exercise data is licensed CC-BY-SA by wger contributors.

| Endpoint                          | Used for                            | Function                |
| --------------------------------- | ----------------------------------- | ----------------------- |
| `GET /exerciseinfo/?limit&offset` | Exercise Library (200 per batch)    | `fetchExercises()`      |
| `GET /exerciseinfo/{id}/`         | Exercise Detail when not cached     | `fetchExercise(id)`     |
| `GET /exercisecategory/`          | Category filter                     | `fetchCategories()`     |
| `GET /muscle/`                    | Muscle filter                       | `fetchMuscles()`        |
| `GET /exerciseimage/?exercise=id` | Detail image gallery                | `fetchExerciseImages()` |

`wgerApi.js` turns network failures, HTTP errors, invalid JSON, and unexpected response shapes into readable error messages. Raw records are converted by `normalizeExercise()` into a flat, safe shape.

## Routes

| Path             | Page              | Access        | Notes                                            |
| ---------------- | ----------------- | ------------- | ------------------------------------------------ |
| `/`              | Home              | Everyone      | Intro, features, demo accounts                   |
| `/login`         | Log in            | Guests        | Returns you to the page you came from            |
| `/register`      | Sign up           | Guests        | Member or coach, with password strength meter    |
| `/exercises`     | Exercise Library  | Everyone      | Search plus category and muscle filters          |
| `/exercises/:id` | Exercise Detail   | Everyone      | Dynamic route                                    |
| `/workouts`      | My Workouts       | Logged in     | Build and save workouts, coach plans             |
| `/workouts/:id`  | Workout Detail    | Logged in     | Log sets, reps, and weight; history              |
| `/coach`         | Coach Dashboard   | Coaches only  | Members from the API; build and assign plans     |
| `*`              | 404 Not Found     | Everyone      | Any unmatched URL                                |

## Project structure

```
api/
├── index.js            Vercel serverless entry: forwards every /api request to the router
└── _lib/
    ├── router.js       Route table, CSRF check, JSON error handling
    ├── tokens.js       Create and verify JWTs (jose, HS256)
    ├── passwords.js    scrypt hash and constant-time verify
    ├── security.js     CSRF tokens, Origin check, login rate limiting
    ├── store.js        Users in Redis/KV or memory; seeded demo accounts
    ├── validation.js   Server-side input validation
    ├── http.js         Cookies, JSON body parsing, responses
    └── config.js       Env-driven settings (secret, TTL, secure cookies)
src/
├── components/         Reusable UI (Header, ProtectedRoute, FormField, NoticeBanner, …)
├── contexts/           AuthContext, ExerciseContext, WorkoutContext, AppProviders
├── pages/              One component per route
├── services/           authApi.js (GymLog API), wgerApi.js (exercise data)
├── utils/              sanitize.js, validation.js, exercise.js, storage.js
├── test/               Test setup and shared helpers
├── config.js           Reads VITE_ environment variables
└── App.jsx             Route table
vercel.json             Rewrites, security headers, CSP
.github/workflows/      CI pipeline
```

## State management

| Context           | Stores                                                                         | Used by                                         |
| ----------------- | ------------------------------------------------------------------------------ | ----------------------------------------------- |
| `AuthContext`     | Current user, session status, expiry, notices; `login`, `register`, `logout`   | Header, ProtectedRoute, auth pages, notices     |
| `ExerciseContext` | Exercises, categories, and muscles from wger, cached after the first fetch     | Exercise Library, Exercise Detail               |
| `WorkoutContext`  | Saved workouts and the draft; `addExercise`, `saveDraft`, `logSet`, `assignPlan` | Header badge, library, workouts, coach        |

`WorkoutContext` uses a pure `useReducer` reducer that never mutates state. Component props are documented with JSDoc `@typedef`s and checked by TypeScript (`npm run typecheck`), so a wrong or missing prop fails CI.

## Testing and coverage

```bash
npm test                # run once
npm run test:coverage   # with a coverage report (open coverage/index.html)
```

**139 tests in 9 files, all passing.** Every push runs them on GitHub Actions; see the CI badge at the top of this README. Each run lists the coverage table in its summary and uploads the full HTML report as an artifact.

| Metric     | Coverage            |
| ---------- | ------------------- |
| Statements | **93.2 %** (927/995) |
| Branches   | **84.8 %** (646/762) |
| Functions  | **92.9 %** (263/283) |
| Lines      | **95.9 %** (813/848) |

CI fails if coverage drops below 85 % statements, functions, and lines, or 75 % branches.

| Area                                   | File                                   | What is covered                                                                                                   |
| -------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Auth API (server)**                  | `api/_lib/router.test.js` (30)         | Register/login/logout/me, cookie flags, JWT tampering, wrong secret, `alg: none` and expiry, CSRF missing/mismatch/bad Origin, rate limiting and `Retry-After`, role checks, validation errors, duplicate email, non-object JSON bodies, 404/405, missing `JWT_SECRET` in production |
| **Auth client**                        | `src/services/authApi.test.js` (11)    | CSRF header sent, token retry after 403, 401 listener, guest session, network errors, token cleanup on logout   |
| **Auth flows and state**               | `src/contexts/AuthContext.test.jsx` (13) | Session restore, login/register/logout notices, expiry timer, global 401 logout, legacy key removal           |
| **Protected routes and UI flows**      | `src/App.test.jsx` (37)                | Guest redirects and return-to, role checks, open-redirect blocking, login/register form errors and success, logout, library, workouts (including an XSS payload rendered as text), coach dashboard loading/error/empty |
| **API response scenarios**             | `src/services/wgerApi.test.js` (9)     | 500s, network failure, invalid JSON, unexpected shapes, unsafe image URLs                                         |
| **Edge cases**                         | `sanitize.test.js` (10), `WorkoutContext.test.jsx` (10), `exercise.test.js` (6) | HTML and control characters, long input, `javascript:` URLs, number clamping, reducer immutability, duplicates |
| **Components**                         | `components.test.jsx` (13)             | Buttons, cards, accessible form fields, notices auto-dismissing, mobile menu                                     |

Network calls are mocked with `vi.spyOn` and `fetch` stubs, so tests never hit the real APIs.

## Deployment (Vercel)

Deployed at **https://finalprojectp2.vercel.app** from the `main` branch.

1. In Vercel, choose **Add New → Project** and import the GitHub repository. Vercel detects Vite (`npm run build`, output `dist`) and turns `api/index.js` into a serverless function.
2. Open **Settings → Environment Variables** and add `JWT_SECRET` (a random 48-byte value; see [Environment variables](#environment-variables)) for **Production** and **Preview**.
3. Optional: to keep registered accounts across restarts, open **Storage → Marketplace → Upstash (Redis)**, create a database, and connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
4. **Redeploy** (Deployments → ⋯ → Redeploy) so the new variables take effect. Every push to `main` redeploys automatically.

Production configuration in `vercel.json`:

- `/api/*` is rewritten to the serverless function; every other path goes to `index.html`, so deep links work on refresh.
- Security headers and the CSP are applied to every response.
- Hashed `/assets/*` files are cached for one year (`immutable`).
- Cookies are marked `Secure` automatically when `NODE_ENV` or `VERCEL_ENV` is `production`.

## Screenshots

| Sign up with validation errors | Logged in, with success notice |
| --- | --- |
| ![Register validation](docs/screenshots/register-validation.jpg) | ![Login notice](docs/screenshots/login-success-notice.jpg) |

| Exercise Library | Exercise Detail |
| --- | --- |
| ![Exercise library](docs/screenshots/exercise-library.jpg) | ![Exercise detail](docs/screenshots/exercise-detail.jpg) |

| Workout Detail (dark mode) | Coach Dashboard |
| --- | --- |
| ![Workout detail](docs/screenshots/workout-detail-dark.jpg) | ![Coach dashboard](docs/screenshots/coach-dashboard.jpg) |

| Mobile: library | Mobile: menu and 404 |
| --- | --- |
| ![Mobile library](docs/screenshots/mobile-library.jpg) | ![Mobile menu](docs/screenshots/mobile-menu-404.jpg) |

## How the instructor feedback was addressed

| Feedback                                                           | What changed                                                                                                                                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Runtime prop validation or typed props would make the architecture more complete" | Every component and context has JSDoc `@typedef` prop types (`ButtonProps`, `Workout`, `Exercise`, …). `npm run typecheck` checks them with TypeScript (`checkJs`), and CI fails on a type error. |
| "This assessment did not observe the suite being run"              | A GitHub Actions workflow runs lint, type checks, all tests with coverage, and a production build on every push. The badge, run logs, coverage summary, and downloadable HTML report are public on the repo's **Actions** tab. |
| Plaintext passwords in `localStorage` (noted as an MVP limitation) | Replaced with a server-side JWT API, scrypt hashing, and HttpOnly cookies; the old keys are deleted from browsers on load.                                                                         |

## Known issues

- **Accounts without Upstash/KV are temporary.** If no Redis/KV store is connected, registered accounts live in the serverless function's memory and disappear when Vercel restarts it. The demo accounts always work. Connecting Upstash (Deployment step 3) fixes this.
- **Workouts are stored per browser.** Workouts and coach assignments are still saved in `localStorage` (keyed by user email). A coach and a member must use the same browser to see shared plans.
- **Rate limiting is per function instance.** Failed-login counts are kept in memory, so separate serverless instances count separately.
- **Partial exercise list on first load.** wger's full list is large, so GymLog loads 200 exercises at a time. Search and filters apply to what's loaded; use "Load more exercises from wger" for more.
- Some wger exercises have no image or English description and show a placeholder.

## Future enhancements

- Move workouts, logs, and coach assignments to the server so they sync across devices.
- Refresh tokens or sliding sessions, plus "log out of all devices".
- Password reset and email verification.
- Server-side search across the full exercise list.
- Progress charts per lift and personal-record notifications.
- Coach ↔ member messaging and notifications when a plan is assigned.

## Author

Adam Elrhanjaoui
