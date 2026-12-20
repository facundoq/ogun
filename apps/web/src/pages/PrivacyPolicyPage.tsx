import { Ban, EyeOff, HardDrive, ShieldCheck, WifiOff } from 'lucide-react';
import { AppFooter, GlobalAppBar, OptionGroup } from '../components/ui';
import { GITHUB_REPO_URL } from '../components/ui/ToolShell';
import { usePageSeo } from '../platform/seo';

export const PRIVACY_POLICY_UPDATED = 'December 20, 2026';
export const PRIVACY_CONTACT_EMAIL = 'contact@ogun.download';
export const ANDROID_PACKAGE_ID = 'com.facundoq.ogun';

export default function PrivacyPolicyPage() {
  usePageSeo({
    title: 'Privacy Policy — Ogun Tools',
    description:
      'Privacy Policy for the Ogun Tools Android (com.facundoq.ogun) and iOS apps. No trackers, no ads, user data is saved only locally in the app sandbox, and the apps contact no servers.',
    path: '/privacy',
    keywords: [
      'ogun tools',
      'ogun',
      'privacy policy',
      'android',
      'ios',
      'no trackers',
      'no ads',
      'app sandbox',
      'offline',
      'local-first',
      ANDROID_PACKAGE_ID,
    ],
  });

  return (
    <div className="min-h-dvh flex flex-col bg-surface-canvas text-text-primary">
      <GlobalAppBar showBack showLocalBadge />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8 focus:outline-none"
      >
        <div className="mb-6 flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-accent/30 bg-accent-soft text-accent">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
              Privacy Policy
            </h1>
            <p className="mt-1 text-sm text-text-muted">
              Applies to the <strong className="font-semibold text-text-primary">Ogun Tools</strong>{' '}
              Android (<code className="font-mono text-xs">{ANDROID_PACKAGE_ID}</code>) and iOS apps,
              as well as the web app at{' '}
              <a
                href="https://ogun.download"
                className="font-medium text-accent hover:underline"
              >
                ogun.download
              </a>
              , desktop app, and CLI. Last updated: {PRIVACY_POLICY_UPDATED}.
            </p>
          </div>
        </div>

        <section
          aria-label="Privacy guarantees at a glance"
          className="mb-5 grid gap-3 sm:grid-cols-2"
        >
          <div className="flex items-start gap-3 rounded-2xl border border-border-default bg-surface-card p-4">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">No Trackers</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                No analytics, telemetry, crash-reporting SDKs, behavioral tracking, or device
                fingerprinting.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-border-default bg-surface-card p-4">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Ban className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">No Ads</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                No advertising networks, ad SDKs, personalized ads, IDFA, or Android Advertising ID.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-border-default bg-surface-card p-4">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <HardDrive className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Local App Sandbox Only</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                User data, preferences, and saved workflows are stored only locally in the app
                sandbox on your device.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-border-default bg-surface-card p-4">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <WifiOff className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Contacts No Servers</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
                The Android and iOS apps run completely offline and contact no servers, cloud APIs,
                or remote backends.
              </p>
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-4 text-sm leading-relaxed text-text-muted">
          <OptionGroup title="1. Summary — Zero Data Collection">
            <p>
              <strong className="font-semibold text-text-primary">Ogun Tools</strong> is an open-source,
              100% local, offline-first utility suite. On Android and iOS, Ogun Tools has{' '}
              <strong className="font-semibold text-text-primary">no trackers</strong>,{' '}
              <strong className="font-semibold text-text-primary">no ads</strong>, saves user data{' '}
              <strong className="font-semibold text-text-primary">
                only locally in the app sandbox
              </strong>
              , and{' '}
              <strong className="font-semibold text-text-primary">contacts no servers</strong>. We
              do <strong className="font-semibold text-text-primary">not</strong> collect, transmit,
              store on remote servers, sell, or share any personal or sensitive user data.
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                All file conversions, PDF operations, image/GIF/video/audio edits, OCR, background
                removal, encryption, hashing, and calculations execute locally on your device.
              </li>
              <li>
                Your files, text inputs, images, workflows, and encryption passphrases never leave
                your device.
              </li>
              <li>
                Ogun Tools has no user accounts, no login, no trackers, no analytics, no crash-reporting
                SDKs, and no ads.
              </li>
            </ul>
          </OptionGroup>

          <OptionGroup title="2. Data Collection, Use, and Sharing">
            <p>
              <strong className="font-semibold text-text-primary">Personal &amp; Sensitive Data:</strong>{' '}
              Ogun Tools does not collect, access, or process personal information (such as your name,
              email address, phone number, precise location, contacts, or device identifiers).
            </p>
            <p>
              <strong className="font-semibold text-text-primary">Third-Party Sharing:</strong>{' '}
              Because Ogun Tools collects no user data, we do not share, sell, rent, or disclose user data
              to any third parties, advertisers, data brokers, or analytics providers.
            </p>
          </OptionGroup>

          <OptionGroup title="3. Device Permissions & Local App Sandbox Storage">
            <p>
              Certain optional tools request standard device capabilities solely to perform the
              action you initiate, entirely on-device:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="font-semibold text-text-primary">Files &amp; Share Intents:</strong>{' '}
                When you pick, drop, paste, or share files into Ogun Tools, they are read into local
                memory for processing and exported outside the app sandbox only when and where you
                explicitly choose to save or share them.
              </li>
              <li>
                <strong className="font-semibold text-text-primary">Camera (QR &amp; Barcode Scanner):</strong>{' '}
                Camera access is requested only when you explicitly start the barcode scanner. Video
                frames are decoded locally in real time and are never recorded, stored, or
                transmitted.
              </li>
              <li>
                <strong className="font-semibold text-text-primary">Local App Sandbox Only:</strong>{' '}
                All app settings (theme, favorite tools, recently used tools, UI preferences), saved
                workflows, and cached processing assets are saved strictly locally in the app
                sandbox on your device (using local storage, Cache Storage, and IndexedDB inside the
                sandbox). This data is never synchronized to any cloud or server. You can clear all
                local data at any time from your device settings or by uninstalling the app.
              </li>
            </ul>
          </OptionGroup>

          <OptionGroup title="4. Contacts No Servers — 100% Offline Operation">
            <p>
              The Ogun Tools Android and iOS apps{' '}
              <strong className="font-semibold text-text-primary">contact no servers</strong>.
              There is no developer backend, no cloud processing API, no analytics endpoint, no ad
              server, and no background network communication. All tool engines, WebAssembly
              modules, and core assets are bundled locally inside the installed apps so every tool
              operates completely offline.
            </p>
            <p>
              When you explicitly choose to share or export a file using your operating
              system&apos;s share sheet or save picker, that action is handled directly by Android
              or iOS according to the destination you select.
            </p>
          </OptionGroup>

          <OptionGroup title="5. Children&apos;s Privacy">
            <p>
              Ogun Tools does not knowingly collect personal information from anyone, including children
              under the age of 13 (or the applicable age of digital consent in your jurisdiction).
            </p>
          </OptionGroup>

          <OptionGroup title="6. Open-Source Transparency &amp; Changes">
            <p>
              Ogun Tools is open source. You can inspect the complete source code at{' '}
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent hover:underline"
              >
                {GITHUB_REPO_URL}
              </a>
              . If this Privacy Policy is updated, the revised version and updated date will be
              published on this page at{' '}
              <a
                href="https://ogun.download/privacy"
                className="font-medium text-accent hover:underline"
              >
                https://ogun.download/privacy
              </a>
              .
            </p>
          </OptionGroup>

          <OptionGroup title="7. Contact">
            <p>
              If you have any questions about this Privacy Policy or Ogun Tools&apos;s privacy practices,
              please contact the developer at{' '}
              <a
                href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
                className="font-medium text-accent hover:underline"
              >
                {PRIVACY_CONTACT_EMAIL}
              </a>{' '}
              or open an issue at{' '}
              <a
                href={`${GITHUB_REPO_URL}/issues`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent hover:underline"
              >
                {GITHUB_REPO_URL}/issues
              </a>
              .
            </p>
          </OptionGroup>
        </div>
      </main>

      <AppFooter />
    </div>
  );
}
