# Building the AutoBuffer Android APK

AutoBuffer uses **Capacitor** (`@capacitor/android`) to package the React SPA inside a native Android WebView shell while preserving cookie-based and Bearer authentication against your Render backend.

## Architecture Overview

- **App ID**: `com.autobuffer.studio`
- **App Name**: `AutoBuffer`
- **Web Directory**: `dist` (`npm run build`)
- **Configuration**: `capacitor.config.json`
- **Native Shell Setup**: `src/utils/capacitor.ts` (StatusBar overlay handling, Keyboard resize mode, SplashScreen hide)

## Automated GitHub Actions APK Build

The repository includes `.github/workflows/android-apk.yml` which builds a downloadable Debug APK automatically on `main` pushes or manual dispatch (`workflow_dispatch`):

1. Set repository variable `VITE_API_BASE_URL` to your deployed HTTPS backend origin (e.g. `https://your-autobuffer-api.onrender.com`) in **Settings → Secrets and variables → Actions → Variables** so every APK install connects automatically to the canonical backend.
2. Run **Actions → Build Android Debug APK → Run workflow**.
3. Download `autobuffer-android-debug-apk` (`app-debug.apk`) from the workflow run artifacts.

## Local Build Prerequisites

- Node.js 20+
- JDK 21 (Temurin or OpenJDK 21)
- Android Studio / Android SDK (API 34+ Build Tools & Platform Tools)

## Local Build Steps

```bash
# 1. Install npm dependencies
npm ci

# 2. Build the production web bundle
# Optionally bake your backend URL:
# VITE_API_BASE_URL=https://your-autobuffer-api.onrender.com npm run build
npm run build

# 3. Sync built assets & plugins into the native Android project
npx cap sync android

# 4. Build a Debug APK
cd android
chmod +x gradlew
./gradlew assembleDebug
```

Output location: `android/app/build/outputs/apk/debug/app-debug.apk`

## Opening in Android Studio

```bash
npx cap open android
```

## Release Signing (Play Store / Production)

1. Generate a release keystore via `keytool`.
2. Configure `signingConfigs.release` in `android/app/build.gradle`.
3. Run `./gradlew bundleRelease` or `./gradlew assembleRelease`.
