# Changelog

## v16 (31 December 2026)

The safety net. Includes v15.1.

- **Access test:** every route is called as a visitor and as every role, on a throw-away database. A new route fails the build until someone states who may use it. Another workplace's records must look exactly like records that do not exist.
- **Everyday jobs tested through the real API:** sign-up, sign-in, scanner clock-in, corrections, export, student import and codes.
- **Browser check:** every page is opened in a real browser with the live security policy on, then a test fingerprint is added and used at the kiosk.
- **Web security policy:** the site now runs only its own scripts, cannot be shown inside another site, and can only reach the API and a scanner bridge on the same PC.
- **Server logs** are now one JSON line per request with a request ID and no personal details. A malformed record ID now gives "Not found" instead of an error.
- **Clearer messages:** when something is not set up (for example email), people now see that message instead of "Something went wrong".
- **Packages:** updated to clear every known problem in the web, API and bridge, and the high and critical ones in the mobile app. Main changes: react-router 7, simplewebauthn 14, zod 4, vite 7. React stays on 18. **Node 22.12 or newer is needed.**
- **GitHub checks:** lint, exact package versions (`npm ci`), stricter dependency check, gitleaks over the whole history, and CodeQL.

## v15.1 (31 December 2026)

- **Failing GitHub web build:** it came from Dependabot's pull request that updated `react` without `react-dom`, not from the main code. React and its helpers are now updated together in one pull request, and so are the two passkey packages.
- The step that writes the public pages now always uses a single copy of React.

## v15 (31 December 2026)

Seven urgent fixes from the check against the build brief.

- **Large classes:** class marking no longer counts towards the general request limit, so a class can share one Wi-Fi address. Signed-in people are now limited one by one.
- **Owner protection:** an admin can no longer reset the fingerprints of the owner or another admin.
- **Security log:** role changes, disabled or enabled accounts, changed details, fingerprints, phones, scanners, settings, student imports and codes, and exports are now recorded, without personal details in the new entries.
- **Sign-in secret:** the API refuses to start in production with an example or very simple `JWT_SECRET`.
- **Account pause:** 10 wrong passwords in 15 minutes pause an account, whatever address they come from.
- **Mobile clock-in:** the phone must be set up once, and then signs every clock-in and break with a key its fingerprint or face check unlocks. **Older mobile app versions cannot clock in** unless `ALLOW_UNVERIFIED_MOBILE_CLOCK=true` is set for the change-over.
- **Who exists:** the kiosk, sign-in and email forms give the same answer for real and made-up people.
- **Tests:** new tests call the real API with a throw-away database. CI runs them on every push.
