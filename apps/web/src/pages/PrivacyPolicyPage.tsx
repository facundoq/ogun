import { ShieldCheck } from 'lucide-react';
import { AppFooter, GlobalAppBar, OptionGroup } from '../components/ui';
import { GITHUB_REPO_URL } from '../components/ui/ToolShell';
import { usePageSeo } from '../platform/seo';

export const PRIVACY_POLICY_UPDATED = 'December 17, 2026';
export const PRIVACY_CONTACT_EMAIL = 'contact@ogun.download';
export const ANDROID_PACKAGE_ID = 'com.facundoq.ogun';

export default function PrivacyPolicyPage() {
  usePageSeo({
    title: 'Privacy Policy — ogun',
    description:
      'Privacy Policy for ogun (com.facundoq.ogun). All file processing runs 100% locally on your device with zero uploads, zero tracking, and zero third-party data sharing.',
    path: '/privacy',
    keywords: ['ogun', 'privacy policy', 'offline', 'local-first', 'no tracking', ANDROID_PACKAGE_ID],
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
              Applies to <strong className="font-semibold text-text-primary">ogun</strong> (web app
              at{' '}
              <a
                href="https://ogun.download"
                className="font-medium text-accent hover:underline"
              >
                ogun.download
              </a>
              , Android app <code className="font-mono text-xs">{ANDROID_PACKAGE_ID}</code>, iOS,
              desktop, and CLI). Last updated: {PRIVACY_POLICY_UPDATED}.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4 text-sm leading-relaxed text-text-muted">
          <OptionGroup title="1. Summary — Zero Data Collection">
            <p>
              <strong className="font-semibold text-text-primary">ogun</strong> is an open-source,
              100% local, offline-first utility suite. We do{' '}
              <strong className="font-semibold text-text-primary">not</strong> collect, transmit,
              store on remote servers, sell, or share any personal or sensitive user data.
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                All file conversions, PDF operations, image/GIF/video/audio edits, OCR, AI
                background removal, encryption, hashing, and calculations execute locally on your
                device.
              </li>
              <li>
                Your files, text inputs, images, and encryption passphrases never leave your device.
              </li>
              <li>
                ogun has no user accounts, no login, no analytics, no crash-reporting trackers, and
                no advertising SDKs.
              </li>
            </ul>
          </OptionGroup>

          <OptionGroup title="2. Data Collection, Use, and Sharing">
            <p>
              <strong className="font-semibold text-text-primary">Personal &amp; Sensitive Data:</strong>{' '}
              ogun does not collect, access, or process personal information (such as your name,
              email address, phone number, precise location, contacts, or device identifiers).
            </p>
            <p>
              <strong className="font-semibold text-text-primary">Third-Party Sharing:</strong>{' '}
              Because ogun collects no user data, we do not share, sell, rent, or disclose user data
              to any third parties, advertisers, data brokers, or analytics providers.
            </p>
          </OptionGroup>

          <OptionGroup title="3. Device Permissions & Local Storage">
            <p>
              Certain optional tools request standard device capabilities solely to perform the
              action you initiate, entirely on-device:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="font-semibold text-text-primary">Files &amp; Share Intents:</strong>{' '}
                When you pick, drop, paste, or share files into ogun, they are read into local
                memory for processing and saved only when and where you choose.
              </li>
              <li>
                <strong className="font-semibold text-text-primary">Camera (QR &amp; Barcode Scanner):</strong>{' '}
                Camera access is requested only when you explicitly start the barcode scanner. Video
                frames are decoded locally in real time and are never recorded, stored, or
                transmitted.
              </li>
              <li>
                <strong className="font-semibold text-text-primary">Local Preferences &amp; Offline Cache:</strong>{' '}
                App settings (theme, favorite tools, recently used tools, and UI preferences) are
                stored locally on your device using browser storage (<code className="font-mono text-xs">localStorage</code>).
                WebAssembly tool plugins and offline AI/media assets may be cached locally via
                Cache Storage / IndexedDB so tools work offline. You can clear all local data at any
                time from your device/browser settings or the Tool Plugins page.
              </li>
            </ul>
          </OptionGroup>

          <OptionGroup title="4. Optional Network Requests">
            <p>
              The installed Android, iOS, and desktop apps bundle core tool engines for offline use.
              On the web version (or when downloading optional on-demand AI/media assets such as
              extra OCR language packs or background-removal models), your device may fetch static
              public asset files over HTTPS (for example from{' '}
              <code className="font-mono text-xs">ogun.download</code> or public model CDNs such as{' '}
              <code className="font-mono text-xs">staticimgly.com</code>). No user files, inputs, or
              personal data are included in these requests.
            </p>
          </OptionGroup>

          <OptionGroup title="5. Children&apos;s Privacy">
            <p>
              ogun does not knowingly collect personal information from anyone, including children
              under the age of 13 (or the applicable age of digital consent in your jurisdiction).
            </p>
          </OptionGroup>

          <OptionGroup title="6. Open-Source Transparency &amp; Changes">
            <p>
              ogun is open source. You can inspect the complete source code at{' '}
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
              If you have any questions about this Privacy Policy or ogun&apos;s privacy practices,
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
