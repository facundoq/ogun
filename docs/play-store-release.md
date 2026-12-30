# Google Play Store Automated Publishing (`com.facundoq.ogun`)

This guide documents how Ogun Tools publishes signed Android App Bundles (`.aab`) to the Google Play Store via GitHub Actions, what is already configured in the repository, and the one-time external setup you must complete in Google Cloud, Google Play Console, and GitHub.

---

## Overview

Two GitHub Actions workflows handle Play Store delivery using [`r0adkll/upload-google-play@v1`](https://github.com/r0adkll/upload-google-play):

1. **Automatic on release tags — [`.github/workflows/release.yml`](../.github/workflows/release.yml) (`publish-play-store` job)**
   - Runs automatically after `build-android` and `publish` succeed on any `v*` tag (e.g., `v0.4.32`).
   - Downloads the signed `ogun-android-<version>.aab` artifact from the same workflow run, verifies its SHA-256 checksum, prepares `whatsnew/whatsnew-en-US` (≤ 500 characters), and uploads it to Google Play.
   - **Non-blocking before setup:** If the `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` secret is not configured yet, the job emits a warning and skips cleanly without failing the GitHub Release.
2. **Manual upload / promotion — [`.github/workflows/play-store.yml`](../.github/workflows/play-store.yml)**
   - Triggered manually from **Actions → Publish Android AAB to Play Store → Run workflow**.
   - Lets you test your credentials against an existing release tag (e.g. `v0.4.32`) or promote a release to `internal`, `alpha`, `beta`, or `production` with selectable status (`draft`, `completed`, `inProgress`, `halted`), optional staged rollout `user_fraction`, `changes_not_sent_for_review`, and custom `release_notes`.
   - **Why it does not rebuild:** It downloads the exact already-signed `.aab` from the GitHub Release via `gh release download` and verifies both its SHA-256 checksum and `jarsigner` signature so the uploaded bundle is bit-identical to the published release artifact.

---

## What Is Already Configured in This Repository

- **Package name / application ID:** `com.facundoq.ogun` ([`apps/web/android/app/build.gradle`](../apps/web/android/app/build.gradle)).
- **Android signing secrets in GitHub Actions:** `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, and `KEY_PASSWORD` are already configured and produce signed release APKs/AABs.
- **Bundle & policy checks in CI:**
  - Targets API level 36 (`platforms;android-36`).
  - Derives a single deterministic monotonic `versionCode` from semver (`major * 1000000 + minor * 1000 + patch`, e.g., `0.4.40` → `4040`) in `build.gradle` across `release.yml`, `android.yml`, and local builds (with optional `OGUN_VERSION_CODE` override).
  - Verifies the `.aab` is signed (`jarsigner -verify` + `META-INF/*.SF` and certificate block).
  - Verifies `android.permission.INTERNET` is absent via `aapt2 dump permissions`.
- **Automatic & manual Play Store workflows:** `.github/workflows/release.yml` (`publish-play-store`) and `.github/workflows/play-store.yml`.

---

## What You Need to Configure (One-Time Setup)

### 1. Upload the first AAB manually in Google Play Console

The Google Play Android Developer API cannot create the very first release of a new app or configure initial Play Console declarations. Before automated uploads will succeed:

1. Create the app **Ogun Tools** (`com.facundoq.ogun`) in [Google Play Console](https://play.google.com/console).
2. Ensure **Play App Signing** is enabled and complete the store listing, privacy policy URL (`https://ogun.download/privacy`), Data Safety form, content rating, and target audience declarations.
3. Manually upload at least one signed `.aab` (from a GitHub Release, e.g., `ogun-android-0.4.32.aab`) to a track (Internal testing is fastest) and save/publish it.

### 2. Enable the Google Play Android Developer API in Google Cloud

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a dedicated Google Cloud project (e.g., `ogun-play-release`).
3. Go to **APIs & Services → Library**.
4. Search for **Google Play Android Developer API** and click **Enable**.

### 3. Create a Service Account and download its JSON key

1. In Google Cloud Console, go to **IAM & Admin → Service Accounts**.
2. Click **Create Service Account** (e.g., `github-play-uploader`).
   - You do **not** need to assign any Google Cloud project IAM roles or grant user access.
3. Click **Done**, then open the new service account and copy its email address (looks like `github-play-uploader@<project-id>.iam.gserviceaccount.com`).
4. Open the **Keys** tab → **Add Key → Create new key → JSON → Create**.
5. Save the downloaded `.json` key temporarily (you will delete it after uploading to GitHub Secrets).

### 4. Grant permissions in Google Play Console

1. Open **Google Play Console → Users and permissions → Invite new users**.
2. Paste the service account email address.
3. Under **App permissions**, click **Add app** and select **Ogun Tools (`com.facundoq.ogun`)**.
4. Enable these permissions:
   - **View app information and download bulk reports (read-only)**
   - **Create, edit, and delete draft apps**
   - **Release to testing tracks** (required for `internal`, `alpha`, `beta`)
   - **Manage testing tracks and edit tester lists** (optional, useful for managing testers)
   - **Release to production, exclude devices, and use Play App Signing** (required if publishing to `production`)
5. Click **Apply** and **Invite user**.

> Note: Google Play permission changes can take a few minutes to propagate (occasionally up to 24 hours for brand-new service accounts).

### 5. Add the GitHub Repository Secret

In GitHub, go to **Settings → Secrets and variables → Actions → Secrets → New repository secret**:

- **Name:** `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`
- **Value:** the entire raw contents of the downloaded service account `.json` file.

Or via the GitHub CLI:

```bash
gh secret set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON < /path/to/service-account.json
```

Immediately delete the local `.json` key file afterwards (`rm /path/to/service-account.json`) and never commit it to the repository.

### 6. (Optional) Configure GitHub Repository Variables

The automatic `publish-play-store` job in `release.yml` uses safe defaults when these variables are unset. Override them under **Settings → Secrets and variables → Actions → Variables** once you are ready:

| Variable | Default | Allowed Values | Purpose |
| :--- | :--- | :--- | :--- |
| `PLAY_STORE_TRACK` | `internal` | `internal`, `alpha`, `beta`, `production` (or comma-separated) | Destination track for automatic `v*` tag releases |
| `PLAY_STORE_STATUS` | `draft` | `draft`, `completed`, `inProgress`, `halted` | Release status; keep `draft` while the app is still in draft/initial review |
| `PLAY_STORE_CHANGES_NOT_SENT_FOR_REVIEW` | `false` | `true`, `false` | Set `true` to stage changes without auto-submitting them for Play review |

Example progression:
- **While testing / initial review:** leave defaults (`internal` + `draft`), so every release tag stages a verified draft build on Internal testing.
- **Live internal testing:** set `PLAY_STORE_TRACK=internal` and `PLAY_STORE_STATUS=completed`.
- **Automated production rollout:** set `PLAY_STORE_TRACK=production` and `PLAY_STORE_STATUS=completed` (or promote manually with `play-store.yml` and `status: inProgress` + `user_fraction`).

---

## Testing Your Setup Immediately

After completing steps 1–5, test the integration without cutting a new tag:

1. Open GitHub → **Actions → Publish Android AAB to Play Store → Run workflow**.
2. Set:
   - `tag`: `v0.4.32` (or any published release containing `ogun-android-<version>.aab`)
   - `track`: `internal`
   - `status`: `draft`
3. Confirm the workflow downloads the AAB, verifies SHA-256 and `jarsigner`, and uploads it to **Play Console → Testing → Internal testing**.

---

## Troubleshooting Common Google Play API Errors

| Error / Symptom | Cause & Fix |
| :--- | :--- |
| `Only releases with status draft may be created on draft app` | Your app has not completed its first published review in Play Console yet. Keep `PLAY_STORE_STATUS=draft` (the default) until the app is published. |
| `Version code <N> has already been used` | A previous release already uploaded that `versionCode`. Bump the semver release tag so the derived `versionCode` (`major * 1000000 + minor * 1000 + patch`) increases. |
| `403 The caller does not have permission` | Verify the service account email is invited in **Play Console → Users and permissions** with app-level access to `com.facundoq.ogun`, and wait a few minutes (or up to 24 h for newly created accounts) for propagation. |
| `404 Package not found: com.facundoq.ogun` | The initial manual AAB upload for `com.facundoq.ogun` has not been completed in Play Console yet (Step 1). |
| `Changes cannot be sent for review automatically` | Play Console requires manual review submission (e.g., pending policy declaration or draft changes). Re-run with `changes_not_sent_for_review: true` (or set repo variable `PLAY_STORE_CHANGES_NOT_SENT_FOR_REVIEW=true`). |
| Release notes rejected (> 500 chars) | Both workflows automatically truncate `whatsnew/whatsnew-en-US` to 500 characters to stay within Google Play's limit. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not valid Google Cloud service account JSON` | Ensure the secret contains the unmodified JSON file (with `client_email` and `private_key`), not base64-encoded text or a truncated copy. |
