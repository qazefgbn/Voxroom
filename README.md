# Voxroom — Mobile Karaoke Studio

Voxroom is a mobile-first karaoke studio with YouTube and YouTube Music import, multi-source synced lyrics (`LRCLIB → NetEase → Kugou → Lyrics.ovh`), dual-buffer Original / Instrumental switching, real-time pitch shift and vocal reduction for local audio, studio microphone effects, live monitoring, and shareable lyric card recording replay.

---

## Option 1: Install Right Now on Android or iPhone (PWA — No APK Needed)

You do not need a computer or an APK file to install Voxroom as a full-screen mobile app.

1. Open the hosted Voxroom URL on your phone:
   - `https://ais-pre-ucf362xsasstuayml4laog-153651740793.asia-east1.run.app`
2. **Android (Chrome):** Tap the **Install** button in the top bar (or open the browser menu `⋮` → **Install app** / **Add to Home screen**).
3. **iPhone / iPad (Safari):** Tap the **Install** button (or the **Share** icon `↑` → **Add to Home Screen** → **Add**).
4. Launch **Voxroom** from your home screen. It runs full-screen without browser bars and remembers your library, queue, and settings.

---

## Option 2: Build & Download the Android `.apk` via GitHub Actions

This repository includes a **Capacitor** configuration (`capacitor.config.ts`) and an automated GitHub Actions workflow (`.github/workflows/build-android-apk.yml`) that compiles an installable **`Voxroom-debug.apk`** in the cloud — no local Android Studio required.

### 1. Push this project to GitHub
Push the repository to GitHub (using the **GitHub** button in AI Studio or `git push`).

### 2. Run the APK build
- **Manual build:** Open your repository on GitHub → **Actions** tab → select **Build Android APK** → click **Run workflow**.
- **Versioned release:** Push a version tag such as `v1.0.0`:
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
  The workflow will build the APK and attach `Voxroom-debug.apk` directly to the **Releases** page.

### 3. Download `Voxroom-debug.apk`
- From **Actions**: open the completed workflow run → scroll to **Artifacts** → download **Voxroom-debug-apk** (it downloads as a `.zip`; extract it to get `Voxroom-debug.apk`).
- From **Releases** (when triggered by a `v*` tag): download `Voxroom-debug.apk` directly.

### 4. Special Steps to Install the APK on an Android Phone
Because `Voxroom-debug.apk` is signed with a debug key and not distributed through the Google Play Store, Android requires a couple of one-time approvals:

1. Transfer or download `Voxroom-debug.apk` onto your Android phone.
2. Tap the `.apk` file in your **Files** app or browser **Downloads**.
3. **Allow unknown apps:** If Android prompts *"For your security, your phone currently isn't allowed to install unknown apps from this source"*, tap **Settings** → toggle on **Allow from this source** → return and tap **Install**.
4. **Google Play Protect notice:** Because it is a debug/sideloaded APK, Play Protect may show *"Unrecognized app"* or *"Unsafe app blocked"*. Tap **More details** → **Install anyway** (only do this for APKs built from your own GitHub repo).
5. **Grant Microphone permission:** The first time you tap **Record** or **Monitor**, tap **Allow** when Android asks for microphone access. For best results with live monitoring, plug in wired headphones or low-latency earbuds to prevent speaker feedback.

### Enable In-Place Updates (No Reinstall / Keep All Saved Songs & Takes)
By default, each GitHub Actions run generates a temporary debug key, which forces Android to uninstall the old app before installing a newer APK. To let Android show **Update** and keep all your saved songs, queue, settings, and recordings:

1. Generate a personal keystore once on your computer (requires Java `keytool`):
   ```bash
   keytool -genkeypair -v -keystore voxroom.keystore -alias voxroom -keyalg RSA -keysize 2048 -validity 10000
   ```
   *(Keep `voxroom.keystore` safe and never commit it to GitHub.)*
2. Base64-encode the keystore file:
   - **macOS / Linux:** `base64 -w 0 voxroom.keystore` (or `base64 -i voxroom.keystore | tr -d '\n'`)
   - **Windows PowerShell:** `[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path "voxroom.keystore").Path))`
   - **Windows CMD:** `powershell -NoProfile -Command "[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path 'voxroom.keystore').Path))"` (or copy it straight to clipboard with `| clip`)
3. In your GitHub repo go to **Settings → Secrets and variables → Actions → New repository secret** and add these 4 secrets:
   - `ANDROID_KEYSTORE_BASE64`: the base64 text from step 2
   - `ANDROID_KEYSTORE_PASSWORD`: your keystore password
   - `ANDROID_KEY_ALIAS`: `voxroom`
   - `ANDROID_KEY_PASSWORD`: your key password (usually the same as keystore password)
4. Re-run **Build Android APK** — the workflow automatically increments `versionCode` on every run and signs every future APK with the same key. (Uninstall the old temporary-key APK **one last time**, install the newly signed one, and every future build will **Update** in place!)

### Optional: Custom Hosted Backend URL (`APP_URL`)
By default, `Voxroom-debug.apk` bundles the web app directly inside the APK so it opens immediately on your phone without relying on an external preview URL (YouTube import, LRCLIB/Lyrics.ovh lyrics search, local audio, recording, and mic effects all work directly).

If you host Voxroom on your own public domain/server and want the APK to load that live URL (unlocking NetEase, Kugou, and regional trending charts):
1. Go to your GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **Variables** tab.
2. Add a new variable named `APP_URL` with your **live, publicly accessible** `https://...` URL (note: do not use an unpublished `ais-pre-...` preview URL, as Android WebView will show `ERR_HTTP_RESPONSE_CODE_FAILURE`).
3. Re-run the **Build Android APK** workflow.

*(Tip: Remember to also add your hosted domain to Firebase Auth → **Authorized domains** if you use Google Sign-In for YouTube Music.)*

---

## Optional: Build the APK Locally with Android Studio

If you prefer compiling on your own computer (requires Node 20+, Java 17+, and Android Studio):

```bash
npm install
npm run build
npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
APP_URL="https://ais-pre-ucf362xsasstuayml4laog-153651740793.asia-east1.run.app" npx cap sync android
npx cap open android
```

In Android Studio, make sure `android/app/src/main/AndroidManifest.xml` includes `INTERNET`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, and `WAKE_LOCK`, then choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

---

## Local Web Development

```bash
npm install
npm run dev
```

Runs the Express + Vite development server on port `3000`.
