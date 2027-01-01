# ClockAm

Biometric clock-in and attendance platform for workplaces. **Owned by Frankiecode Solutions.**

```
clockam/
├── apps/
│   ├── api/      Node.js (ES modules) + Express + MongoDB REST API
│   ├── web/      React (Vite) admin dashboard + kiosk screen
│   └── mobile/   (next) Expo app, see "Mobile app" below
```

## How fingerprints are captured

| Capture method | Where it runs | How ClockAm verifies it |
|---|---|---|
| **WebAuthn** (phone sensor, Windows Hello, FIDO2 USB fingerprint key) | Browser on kiosk PC, phone or laptop | The device verifies the finger and signs a challenge. The API stores only a public key, never a fingerprint. |
| **USB scanner** (SecuGen Hamster, DigitalPersona via a helper) | Reader plus the small `apps/bridge` program on the front-desk PC | The bridge matches the finger against templates stored on that PC and reports a scanner user ID. The kiosk sends that ID to the API with the device key. Fingerprints never reach the server. |
| **ZKTeco standalone unit** (LX15) | The unit itself, pushing to `/iclock/*` | The unit matches the finger and pushes its punches. Off by default (`ZKTECO_PUSH_ENABLED`). The unit is identified only by its serial number, so anyone who knows it could send fake punches. Not confirmed on a real LX15. |
| **Mobile app** | Phone | The phone's fingerprint or face check unlocks a key kept on the phone. The key signs a one-time value and the server checks the signature. One phone per person. |

Browsers cannot talk to a USB fingerprint reader directly, so the kiosk calls `POST {bridgeUrl}/identify` on the bridge and
gets `{ "scannerUserId": "12" }` back. See `apps/bridge/README.md` for what is built and tested (SecuGen driver, helper-program
driver, simulator) and what is not (DigitalPersona helper, real-hardware testing).

## Run locally (Windows, VS Code terminal)

Requirements: Node.js 22.12+, MongoDB (local or Atlas).

```bash
npm install                       # run in the clockam folder, installs api + web
copy apps\api\.env.example apps\api\.env   # then edit JWT_SECRET and MONGODB_URI
npm run dev:api                   # API on http://localhost:4000  (check /health)
npm run dev:web                   # Web on http://localhost:5173
```

First run:
1. Open http://localhost:5173/register and create your workplace (this makes the owner account).
2. Employees page: add staff with a Staff ID and temporary password.
3. Each employee logs in, opens **My fingerprint** and enrols on their phone or Windows Hello laptop.
4. Open the kiosk at `http://localhost:5173/kiosk/<your-workplace-id>`; staff enter their Staff ID and touch the sensor.
5. For hardware scanners: **Scanners** page, register the device, link employees to their scanner user IDs, then enter the
   device ID and key in the kiosk's "Scanner settings".

WebAuthn needs HTTPS in production (localhost is exempt). `WEBAUTHN_RP_ID` must be your web domain and
`WEBAUTHN_ORIGIN` the exact web URL.

## API summary

| Method | Path | Who |
|---|---|---|
| POST | `/api/auth/register-org`, `/api/auth/login` | public |
| GET | `/api/auth/me` | any user |
| GET/POST/PATCH | `/api/employees` | manager+ / admin+ to change |
| DELETE | `/api/employees/:id/fingerprints` | admin+ |
| GET/POST/PATCH | `/api/devices`, `/api/devices/:id/link-employee` | admin+ |
| POST | `/api/biometric/webauthn/register/{options,verify}` | logged-in employee |
| POST | `/api/biometric/webauthn/login/{options,verify}` | kiosk (public, rate limited) |
| POST | `/api/biometric/scanner/clock` | registered device (`x-device-id`, `x-device-key`) |
| POST | `/api/attendance/phone/setup`, `/api/attendance/phone/challenge` | mobile app, logged-in employee |
| POST | `/api/attendance/clock`, `/api/attendance/break` | mobile app, logged-in employee, signed by their set-up phone |
| GET | `/api/attendance`, `/api/attendance/today`, `/api/attendance/me` | manager+ / self |
| POST | `/api/attendance/manual` | admin+ |
| GET | `/api/reports/summary`, `/api/reports/export.csv` | manager+ |

Clocking toggles automatically: first scan of the day is clock-in (marked late after `workStart + graceMinutes`),
the next is clock-out. Optional geofence applies to phone/PC clock-ins.

## Deploy

- **Database:** MongoDB Atlas.
- **API:** Render/Railway, root `apps/api`, build `npm install`, start `npm start`. Set the variables from `.env.example`
  (`CORS_ORIGINS`, `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN` must match the web URL).
- **Web:** Vercel/Netlify/Render static site, root `apps/web`, build `npm run build`, output `dist`.
  Set `VITE_API_URL=https://<your-api>/api` and add an SPA rewrite of all paths to `index.html` (kiosk routes need it).

## Mobile app (next step)

Expo + React Native in `apps/mobile`: login, `expo-local-authentication` fingerprint prompt, `expo-location` for the
geofence, then `POST /api/attendance/clock`; history from `/api/attendance/me`. Build the APK with EAS Build.

## Known gaps / roadmap

- Real-hardware testing of the SecuGen driver and the ZKTeco receiver; the DigitalPersona helper program; Futronic driver.
- Refresh tokens, password reset, email/SMS notifications.
- Shifts per employee, leave management, offline queue in the mobile app.

## Vercel + Render quick reference

- `render.yaml` (repo root): Render Blueprint for the API. Fill the `sync: false` values in the dashboard.
- `apps/web/vercel.json`: SPA rewrite so kiosk and dashboard links work on refresh. It points at `app.html`, which only `npm run build` creates, so do not set the Vercel build command to plain `vite build`.
- Vercel: root directory `apps/web`, framework Vite, env `VITE_API_URL=https://<api>.onrender.com/api`.
- `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` must be the **Vercel** domain. Choose your final domain before staff enrol fingerprints.
- Render free tier sleeps when idle; use a paid instance or a keep-alive ping on `/health` for real use.

## Assistant and site auditor

### ClockAm assistant

A chat widget (bottom-right for signed-in users) backed by `POST /api/agent/chat`, which streams events over
Server-Sent Events. It needs `ANTHROPIC_API_KEY` on the API. Without it the endpoint answers 503 and everything else works as before.
`?stream=false` returns one JSON reply instead (useful for Postman and the future mobile app).

| Who | What the assistant can do |
|---|---|
| Any signed-in user | Check their own status today and their own attendance history (up to 62 days) |
| Manager and above | Find employees, today's overview, attendance for a range, report summary, late and absent list, missing clock-outs |
| Admin and above | **Propose** an attendance correction, disable or enable an employee, reset fingerprints. Each one waits for the user to press Confirm |
| Platform admin | Read the site audit report and queue SEO suggestions for approval |

Rules built into the code (most are covered by automated tests):
- It can never clock anyone in or out. Clock events need a real fingerprint or device proof.
- Every tool runs with the signed-in user's own role and workplace. The workplace always comes from the login, never from the model.
- Changes are never executed by the model. `POST /api/agent/confirm` runs them once, for the same user, before they expire
  (`AGENT_CONFIRM_TTL_SECONDS`), and re-checks permissions at that moment.
- Passwords, fingerprint data and device keys are never returned to the model. Stored names and notes are treated as data, not instructions.
- Model-supplied filters are validated: `$` operators and dotted keys are rejected.
- Every tool call is logged in `agentlogs` (validated input and status, not full results) and deleted after `AGENT_LOG_RETENTION_DAYS`.

**Privacy:** to answer questions, employee names, staff IDs, dates and clock times are sent to the Anthropic API. GPS coordinates,
notes and credentials are not. Review your obligations under Nigeria's data protection law (NDPA 2023) and tell staff.

### Site auditor

Checks the live public pages and deployment, and stores every run in `seoaudits` so regressions show up.

```bash
npm run seo:crawl -- --base https://your-app.vercel.app --api https://your-api.onrender.com
#   --dry-run  (do not save)   --no-render  (skip Playwright)   --fail-on-high  (exit 1 on any high issue)
```
Rendered checks use Playwright. Locally, run `npx playwright install chromium` once. It checks titles, descriptions,
canonical and Open Graph tags (raw HTML versus after JavaScript), that private pages send `noindex`, JSON-LD validity,
sitemap coverage, SPA deep links, API reachability, CORS, and that `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` match the site.

- **Schedule:** `.github/workflows/seo-audit.yml` runs it every Monday and from the Actions tab. Add repository secrets
  `SEO_BASE_URL`, `SEO_API_URL` and `MONGODB_URI`.
- **Report:** sign in as a platform admin and open **Site audit**, or call `GET /api/admin/seo/report`.
- **Platform admin:** set `PLATFORM_ADMIN_USER_IDS` on Render to your user id (`GET /api/auth/me`, field `user.id`). IDs are used instead of
  emails because anyone can sign up with any email.
- **Not indexed:** `apps/web/vercel.json` sends `X-Robots-Tag: noindex` for the dashboard, kiosk and admin pages. They are deliberately
  not blocked in `robots.txt`, because crawlers must fetch a page to see its noindex. `robots.txt` and `sitemap.xml` are generated at build
  time from `SITE_URL` (or Vercel's production URL, then `https://clockam.vercel.app`).
- **Public pages:** listed with their titles and descriptions in `apps/web/src/seo.js`. The build writes each one as its own HTML file, with its
  content and canonical link, so crawlers see it without JavaScript. When you add a public page, add it there and to `PUBLIC_PATHS` in
  `apps/api/src/seo/analyze.js`. A new private page needs a noindex entry in `apps/web/vercel.json`. The web tests fail if any of these is missed.

### Where each setting goes

| Setting | Render (API) | Vercel (web) | GitHub (Actions) |
|---|---|---|---|
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | yes | **never** | no |
| `AGENT_MAX_STEPS`, `AGENT_TIMEOUT_MS`, `AGENT_RATE_LIMIT_PER_MIN`, `AGENT_CONFIRM_TTL_SECONDS`, `AGENT_LOG_RETENTION_DAYS` | yes | no | no |
| `PLATFORM_ADMIN_USER_IDS` | yes | no | no |
| `SITE_URL` (optional, for sitemap) | no | optional | no |
| `SEO_BASE_URL`, `SEO_API_URL`, `MONGODB_URI` | no | no | secrets |

Postman: import `docs/ClockAm.postman_collection.json`, set `apiUrl`, `orgSlug`, `email`, `password`, then run **Auth > Login**.

### Tests

```bash
npm run test:api
```
To include the tests that call the real API, give them a throw-away database. Its name must end in `_test`, and it is **emptied** first:
`TEST_MONGODB_URI=mongodb://127.0.0.1:27017/clockam_test npm run test:api`. Without it they are skipped. CI always runs them.

Covers tool permissions by role, invalid input, operator injection, secrets never leaving a tool, confirmation gating (expired, reused,
wrong user, wrong workplace, tampered), the agent loop and step limit, auditor issue detection and report grouping. They run without a database.

With a database they also call the real API: every route as a visitor and as every role (`tests/integration/access.test.js`, which fails if a new
route is not on its list), every address that takes a record ID with another workplace's records, and the everyday jobs from sign-up to export.

```bash
npm run lint            # code check
npm run test:web        # public pages, noindex rules and the web security policy
npm run test:browser    # opens every page of the built site in Chromium, adds a test fingerprint and clocks in
```
`test:browser` needs `TEST_MONGODB_URI`, a build made with `VITE_API_URL=https://clockam.onrender.com/api`, and `npx playwright install chromium` once.
It never contacts the live API. Not covered: live model calls, real scanners and real phones.

### Known limits
- Answers appear one step at a time, not word by word.
- A confirmation is used up when pressed. If the action then fails, ask the assistant again.
- The mobile app will need a non-streaming mode (`?stream=false`) or an SSE helper, because React Native does not stream `fetch` bodies.

## Small features added later

- **Missed clock-outs** (owner/admin): sidebar page listing days with a clock-in and no clock-out, with a suggested closing-time clock-out you can edit and save.
- **Email confirmation** (needs the same email settings as password reset): a new workplace owner must open a link emailed to them (24 hours, works once) before they can sign in; the email also carries the Workplace ID. Staff added without a password get an invitation (7 days) to choose their own password, which also confirms their email; Employees shows "Invitation not accepted yet" with a Resend invite button. Staff added with a temporary password work immediately, as before. Without email settings, sign-up works as before and nothing is blocked. Accounts made before this was added are not affected.
- **Password reset**: admins can always set a temporary password from the Employees page. Emailed reset links work once `MAIL_PROVIDER=resend`, `RESEND_API_KEY`, `MAIL_FROM` and `WEB_APP_URL` are set in Render. Until then the forgot-password page tells people to ask their admin. Changing a password signs out every other session. Only the owner can change admins; nobody can change the owner from the Employees page.
- **Offline clock-in (USB scanner tab only)**: if the internet is down, the kiosk saves scans on that PC with their real time and uploads them in order when it is back (up to 200, nothing older than 48 hours is accepted). Phone and PC fingerprint clock-in cannot work offline, because the server must issue a fresh challenge for every fingerprint.
- **Privacy and terms pages** at `/privacy` and `/terms`. They are written in plain language from what the software really does, but they are **not legal advice**. Have a Nigerian lawyer review them before you charge customers.

## Edit attendance, automatic clock-out and breaks

- **Edit attendance** (owner/admin): pick a person and a day, set the clock-in and clock-out as local times, and give a reason. Late or on time is worked out from the work hours; you cannot type a status in. Every change is kept on the day with who made it, why, and the old and new times. Future days are refused. Admins can edit their own days too, and it shows in the history.
- **Automatic clock-out** (Work hours & location page): choose how many hours after closing time a day left open is closed. The clock-out is recorded at the closing time, marked `auto`, and can be corrected on Edit attendance. The sweep runs every 10 minutes while the API is awake and whenever someone opens attendance or reports (at most every 5 minutes per workplace), because a sleeping Render plan cannot run a timer reliably.
- **Breaks**: staff start and end a break from the kiosk (both tabs) or the mobile app. Breaks are unpaid and subtracted from hours worked, up to 10 per day. A break left open is ended when the day closes. Breaks need the internet (they are not saved offline). Reports and the CSV show break minutes. Phone and PC fingerprint breaks use the same biometric check as clocking in.
- Reports CSV: names that start with `=`, `+`, `-` or `@` are prefixed so spreadsheets do not run them as formulas.

## Making phone clock-in harder to fake

Scanners and ZKTeco units only work at the workplace, so they are the strongest check. For staff on their own phones or laptops:

- **Location check** (Work hours & location): refuses a clock-in or break too far from the workplace. It trusts the location the phone reports, and fake-GPS apps exist, so it stops casual cheating only. Use an allowed distance of about 100 to 200 m.
- **Allowed networks** (same page): optional list of the workplace's public IP addresses or IPv4 ranges (nothing wider than /16). Personal devices on any other network are refused, including staff on mobile data. Use "Add the network I am on now" while on the workplace Wi-Fi, and check the address matches your real public IP, because the API sits behind a hosting proxy and `trust proxy` is set to one hop. If the address shown is the same for everyone or looks like a hosting address, do not turn this rule on. If your provider changes the address, update the list.
- **To review** page (managers and up): clock-ins that were accepted but landed in the outer 20% of the allowed distance. The flag is stored on the record when the person clocks in.
- Both rules apply to clocking in and to breaks from phones and laptops. They never apply to USB scanners, ZKTeco units or manual edits by an admin.

## School mode (class attendance with face or fingerprint)

Set **This is a School** when registering, or change it in **Settings**. A school gets two extra pages: **Classes** and **Students**.

How it works
1. **Students** (admin): upload a CSV (Name, Matric number, optional Department). Each student gets a one-time set-up code, shown once. Download the codes CSV and hand them out.
2. **Phone set-up** (student, once): open `/enrol?org=<school-slug>`, type the matric number and set-up code, and approve the phone's face or fingerprint prompt. Up to 2 phones per student. A code works once, expires in 14 days and locks after 5 wrong tries.
3. **Class** (lecturer): **Classes → Start class** opens a projector screen with a QR code and 6-digit code that change every 30 seconds.
4. **Attendance** (student): scan the QR (or open `/attend/<id>` and type the code), enter the matric number, confirm with the phone's face or fingerprint check. One mark per student per class.
5. Lecturers see the headcount on screen, the present list, and can download a CSV.

Face check: ClockAm uses the phone's own unlock (WebAuthn passkeys). ClockAm never receives or stores a face image. A website cannot force "face" specifically: a phone with face unlock uses it, a phone with only a fingerprint sensor uses that. The same passkeys also give staff a face/fingerprint clock-in on their own phones.

Limits to know
- Codes are valid for 30 to 60 seconds. Someone can forward a photo of the QR inside that window, but the friend also needs their own enrolled phone and passing the school's location/network rule.
- Turn on **location check** and/or **allowed networks** in Settings (campus coordinates, campus Wi-Fi) to keep marking inside campus.
- Two students sharing one phone cannot be told apart by the phone check alone.
- The school list is by upload only; there are no per-course rosters yet, so a class shows who was present, not who was absent.
- Web only: students use their phone browser, not the Expo app.
- Run `npm install` after pulling (new `qrcode` dependency) and commit `package-lock.json`.

### Courses, selfie and installing (added after school mode)

- **Account types:** Business, School, or Government office (Ministry, Department or Agency, "MDA"). Business and Government work the same way (staff clock in and out); School adds Classes, Courses and Students. A Business is stored as `workplace` so older accounts keep working.
- **Campus rule warning:** a school with no location check and no allowed Wi-Fi gets a warning in Settings and on Classes, and a confirmation before a class starts.
- **Selfie:** on by default for schools (Settings can turn it off). The student takes a small photo when marking attendance. Lecturers can view it from the class screen; it is deleted after 30 days while the attendance record stays. No face recognition is run on it, so it deters someone else marking for a friend but does not prove identity by itself.
- **Courses:** add a course, paste or upload its matric numbers (they must already be on the Students page), start classes for it, and see who is absent. The course report shows attended, held and percent per student, with CSV download. A student who marks a class but is not on the list is flagged "not on course list". All lecturers in a school can see all courses.
- **Install on phone:** the site has a web app manifest and icons, so Chrome offers "Install app" and iPhones use Share, Add to Home Screen. This is the website on the home screen, not a store app.

## Billing (Paystack)

Prices are not in the code. A platform admin (a user ID in `PLATFORM_ADMIN_USER_IDS`) opens **Packages** in the app and makes the packages owners can subscribe to: name, short description, price per 30 days, setup fee (charged once with the first payment on that package), and the most people it allows. VAT % and free-trial days are set on the same page. Amounts are entered in naira and stored in kobo.

- **Nothing is charged or locked** until at least one plan exists. Even then, admin pages are only locked when `BILLING_ENFORCED=true` on Render. Set that after you have tested payment.
- **Counting people:** active accounts other than the owner (for a school this includes students).
- **Paying:** the owner opens **Billing**, sees the amount (plan + setup fee once + VAT) worked out on the server, and pays through Paystack. Each payment adds 30 days. After a period ends there is a 3-day grace, then admin pages (employees, reports, scanners, attendance edits, classes, courses, student import) return "subscription expired". Clock-in, scanners and student attendance are never locked.
- **Setup on Render (server only, never on Vercel):** `PAYSTACK_SECRET_KEY` (use the **test** key first). In the Paystack dashboard set the webhook URL to `https://clockam.onrender.com/api/billing/webhook/paystack`. The webhook is checked by signature and the amount is verified before a payment counts.
- **OPay is not connected yet.** The button is Paystack only. OPay needs its sandbox keys and API documents before it can be added.

### Per-lecturer courses and the assistant lock

- In a school, the owner and admins see every course and class. A lecturer (manager role) sees, starts and reports only on courses and classes they created.
- The AI assistant is now covered by the billing lock like the other admin features.
- The mobile app has Android build config (`apps/mobile/eas.json`) and a Google Play checklist (`apps/mobile/PLAY_STORE.md`).

### Platform admin: workplaces, suspension, packages

- **Workplaces page** (platform admins only): one row per workplace with created date and time, staff (and students for schools), package (free trial with days left, the plan last paid, or payment due), last activity, owner name and email, and status.
- **Suspend / Reinstate:** a platform admin can suspend a workplace with a reason. Suspended workplaces cannot sign in, clock in at the kiosk, use scanners or ZKTeco units, or mark class attendance. Data is kept. Platform admins are never locked out by a suspension, and you cannot suspend your own workplace.
- **Who controls what:** packages, VAT and trial length are set only by platform admins under **Packages**. From **Workplaces → Billing** a platform admin can see any workplace's billing view, extend its trial, assign a package or waive billing. The workplace owner and workplace admins can see the **Billing** page; only the owner chooses a package and pays. The next payment shows only the subscribed package (plus its setup fee if it has one, plus VAT). Platform admins' own workplaces, and workplaces with billing waived, are never charged or locked.

## Checks and security log

- **CI** (`.github/workflows/ci.yml`) runs on every push and pull request: lint, API, web and bridge tests, the web build, a browser check, dependency checks (`npm audit`, high or critical problems fail it) and two secret scans (`scripts/secret-scan.mjs` on the files, gitleaks on the whole history). `codeql.yml` runs GitHub's code scanner. Dependabot opens weekly update pull requests. Run the secret scan locally with `npm run check:secrets`.
- **Web security policy**: `apps/web/vercel.json` tells browsers to run scripts only from the site itself and to talk only to the API and a scanner bridge on the same PC. **If the API address changes, or a kiosk uses a bridge on another PC, add that address to `connect-src` there**, or the browser will block it.
- **Server logs**: one JSON line per request with the time, method, route pattern, status and how long it took. No names, emails, IDs, search words or addresses. Every answer carries an `X-Request-Id`, and an unexpected error shows the same value as `requestId`, so search the Render logs for it. Use `log` from `src/utils/logger.js`; lint refuses `console` in the API.
- **Access-control tests** (`apps/api/tests/accessControl.test.js`) read the route files and fail if any route can be reached without signing in unless it is on a written public list, if an admin area loses its role check, if a public route has no rate limit, or if a lookup by URL id is not limited to the caller's workplace. Adding a public route means adding it to the list in that test on purpose.
- **Sign-in is rate limited**: 15 failed attempts per 15 minutes per address (successful sign-ins do not count), and 10 new workplaces per hour per address. Each account also pauses after 10 wrong passwords in 15 minutes, from any address, for up to 15 minutes. The sign-in page never says an account is paused. A password reset ends the pause.
- **General limit**: 600 API calls per 15 minutes for each signed-in person, or for each address when nobody is signed in. Student set-up and class marking have their own limits (marking: 2,000 a minute per address and 20 a minute per student), so a whole class can share the campus Wi-Fi.
- **Public pages do not say who exists**: the kiosk and sign-in give the same answer for a real person and a made-up one. An unknown staff ID gets a made-up passkey reference, so the kiosk shows the fingerprint prompt and then refuses.
- **Example secret refused**: the API will not start in production if `JWT_SECRET` is an example value or too simple.
- **Security log**: sign-ins (including failures and blocks), workplace creation, email confirmations, invitations, password changes, people added or changed, role changes, accounts disabled or enabled, fingerprints and phones added or reset, scanners, workplace settings (names of the settings only), student imports and codes, exports, access denied, suspensions, trial and package changes, and payments. Platform admins read it under **Security log**. Entries hold the time, action, people involved and internet address, never passwords or attendance records, and are deleted after 180 days. Writing to the log never blocks the request it describes.
- The **site audit** workflow (`seo-audit.yml`) runs weekly. Its site addresses default to the live URLs; `MONGODB_URI` is optional and only needed to save reports.

## Free by default

ClockAm is **free for every workplace** until a platform admin switches payments on. The switch is **Charge for ClockAm** at the top of **Packages** and it is off by default, including for workplaces that already exist. While it is off there are no trials, charges, locks or banners, owners see "ClockAm is free to use right now" on Billing, and subscribing or paying is refused by the server. Packages, VAT and trial days can be prepared in advance. Switching it on (a confirmation is asked) brings back the normal rules: trial, package choice, payment, and locking only if `BILLING_ENFORCED=true` on Render. Each switch is written to the security log.
