# ClockAm mobile app (Expo)

Staff sign in once, then clock in and out with the phone's own fingerprint or face unlock. If the workplace has the
location check turned on, the app asks for the phone's location at clock-in.

This folder is **not** part of the root npm workspaces, so it cannot affect the Vercel or Render builds.

## Run it on your phone

```bash
cd apps/mobile
npm install
npx expo install --fix      # picks package versions that match your Expo SDK
npx expo start
```

**Expo Go** is enough to try sign-in and history: scan the QR code and sign in. To test clocking in, install a build (next section).
Point it at another API with `EXPO_PUBLIC_API_URL=http://<your-pc-ip>:4000/api npx expo start`.

## Build an installable Android app (.apk)

The config is ready (`eas.json`, Android permissions and package name in `app.json`). You need a free Expo account.

```bash
npm install -g eas-cli
eas login
cd apps/mobile
eas init                                   # links the project to your Expo account (writes the project ID into app.json)
eas build --platform android --profile preview
```

EAS builds in the cloud and gives you a link to an `.apk` you can send to staff. They may need to allow "install from unknown sources". To publish on Google Play instead, use `--profile production` (makes an `.aab`) and follow `PLAY_STORE.md`. iOS needs a paid Apple developer account.

## How it checks identity

The first time someone clocks in, the app asks for their ClockAm password and makes a key on the phone. The key sits in the
phone's secure storage and can only be read after a fingerprint or face check. The server keeps only the public half.
For every clock-in and break the server sends a one-time value, the phone signs it, and the server checks the signature.
A stolen sign-in alone can no longer clock anyone in.

- One phone per person. For a new phone, an admin presses **Reset prints** on the Employees page first.
- Adding a fingerprint or face to the phone removes the key, on purpose. The person needs **Reset prints** and set-up again.
- Limits: someone who gives a colleague their password can have the colleague's phone set up instead of their own. The server also
  cannot prove the key is inside the phone's secure chip, so a person with a modified phone could copy their own key.
  The kiosk is still the strongest check.
- Clocking in does **not** work in Expo Go, which does not support locked keys. Use an installed build (below).

Forgot password opens the website's reset page in the phone browser.

Students do not use this app. They mark attendance in the phone browser (or the home-screen version of the site), which supports the passkey check that the app cannot.

## Not built yet

Push reminders, offline clock-in, and WebAuthn passkeys inside the app. I have not run this on a phone,
because the build sandbox cannot install Expo. Treat the first run as a test.
