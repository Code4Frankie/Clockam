# Changelog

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

Next: v16, the safety net (access test for every route and role, lint, lockfile, stricter dependency check, web security policy, structured logs).
