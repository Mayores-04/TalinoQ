# TalinoQ

AI study app built with Expo (React Native). It turns notes, PDFs, Word files and photos into
reviewers, quizzes and flashcards.

## Setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the values. Never commit `.env`.
3. Start the app: `npm start`

Restart Expo with `npx expo start -c` after changing `.env`.

### Accounts you need

| Service    | What to set up                                                           |
| ---------- | ------------------------------------------------------------------------ |
| Firebase   | Email/password and Google sign-in, plus Firestore with `firestore.rules` |
| Cloudinary | An **unsigned** upload preset                                            |
| Groq       | An API key, stored as a secret on the AI proxy and never in the app      |
| Cloudflare | A Worker for `cloudflare/ai-proxy`                                       |

### Development build

Reading text from photos (ML Kit) and Google sign-in use native code, which Expo Go does not
include. Use a development build: `npx expo run:android`.

### Release APK

Release builds are signed with your own key when the `TALINOQ_` settings in `.env` are filled in.
Without them, the public debug key is used, which is only for testing. After changing the signing
plugin, run `npx expo prebuild --platform android --clean`.

Keep a backup of the key and its password outside this computer. Without them, installed copies of
the app can no longer be updated.

Google sign-in works only when the SHA-1 of the signing key is added to the Android app in
Firebase console > Project settings, and Google is enabled under Authentication > Sign-in method.

## AI proxy

The app calls the Worker in `cloudflare/ai-proxy`, which checks the user's Firebase sign-in and then
calls Groq. It also extracts text from PDFs.

```sh
cd cloudflare/ai-proxy
npm install
npx wrangler secret put GROQ_API_KEY
npm run deploy
```

Put the printed URL in `EXPO_PUBLIC_AI_PROXY_URL`. Redeploy the Worker whenever its code changes.
`functions/` holds a Firebase Function that can be used instead by setting
`EXPO_PUBLIC_USE_FIREBASE_AI=true`.

## Local Firebase emulators

To test without touching live data, run the Auth (port 9099) and Firestore (port 8080) emulators and
set `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1`. Use `10.0.2.2` from an Android emulator.

## Checks

| Command             | Purpose                 |
| ------------------- | ----------------------- |
| `npm run typecheck` | TypeScript              |
| `npm run lint`      | ESLint and Prettier     |
| `npm run format`    | Fix lint and formatting |
| `npm test`          | Unit tests              |
