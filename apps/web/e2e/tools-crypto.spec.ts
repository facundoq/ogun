import { expect, test } from '@playwright/test';
import { expectCliCommand } from './helpers';

test.describe('Crypto & Security Tools', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  test('crypto-hash: computes digests for text & file and verifies checksum match/mismatch', async ({
    page,
  }) => {
    await page.goto('/hash');
    await expect(page.getByRole('heading', { level: 1, name: 'Hash & Checksum Generator' })).toBeVisible();

    const textarea = page.getByPlaceholder('Type or paste text to hash live...');
    await textarea.fill('abc');

    const sha256Abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    const md5Abc = '900150983cd24fb0d6963f7d28e17f72';
    await expect(page.getByText(sha256Abc)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(md5Abc)).toBeVisible();

    const verifyInput = page.getByPlaceholder(/Paste expected BLAKE3/i);
    await verifyInput.fill(sha256Abc);
    await expect(page.getByText(/Checksum matches SHA256/i)).toBeVisible();

    await verifyInput.fill('00000000000000000000000000000000');
    await expect(page.getByText(/No computed digest matches this checksum/i)).toBeVisible();

    // Switch to File mode and hash a synthetic file
    await page.getByRole('radio', { name: 'File', exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('abc'),
    });
    await expect(page.getByText(sha256Abc)).toBeVisible({ timeout: 15_000 });
    await expectCliCommand(page, /\$ ogun crypto hash sample\.txt --all/);
  });

  test('crypto-id: generates UUID v7, UUID v4, ULID & NanoID', async ({ page }) => {
    await page.goto('/uuid');
    await expect(
      page.getByRole('heading', { level: 1, name: 'UUID, ULID & NanoID Generator' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();
    await expect(output).toHaveValue(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/m,
      { timeout: 15_000 },
    );

    // ULID
    await page.getByRole('radio', { name: 'ULID', exact: true }).click();
    await expect(output).toHaveValue(/^[0-9A-HJKMNP-TV-Z]{26}$/im, { timeout: 10_000 });

    // NanoID
    await page.getByRole('radio', { name: 'NanoID', exact: true }).click();
    await expect(output).toHaveValue(/^.{21}$/m, { timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun crypto nanoid --length 21 --count 5/);
  });

  test('crypto-password: generates Password, Passphrase & PIN with entropy stats', async ({
    page,
  }) => {
    await page.goto('/password');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Password, Passphrase & PIN Generator' }),
    ).toBeVisible();

    const output = page.locator('textarea[readonly]').first();
    await expect(output).toHaveValue(/^.{24}$/m, { timeout: 15_000 });
    await expect(page.getByText(/bits/i)).toBeVisible();

    // Regenerate changes value
    const firstBatch = await output.inputValue();
    await page.locator('main').getByRole('button', { name: 'Regenerate', exact: true }).click();
    await expect(output).not.toHaveValue(firstBatch);

    // PIN (6 digits)
    await page.getByRole('radio', { name: 'PIN', exact: true }).click();
    await expect(output).toHaveValue(/^\d{6}$/m, { timeout: 10_000 });

    // Passphrase
    await page.getByRole('radio', { name: 'Passphrase', exact: true }).click();
    await expect(output).toHaveValue(/-/, { timeout: 10_000 });
    await expectCliCommand(page, /\$ ogun crypto passphrase --words 6 --count 5/);
  });

  test('crypto-jwt: decodes sample JWT, checks HMAC verification, and flags invalid JWT', async ({
    page,
  }) => {
    await page.goto('/jwt');
    await expect(
      page.getByRole('heading', { level: 1, name: 'JWT Decoder & Inspector' }),
    ).toBeVisible();

    const readonlyAreas = page.locator('textarea[readonly]');
    await expect(readonlyAreas.nth(0)).toHaveValue(/"alg":\s*"HS256"/, { timeout: 15_000 });
    await expect(readonlyAreas.nth(1)).toHaveValue(/"name":\s*"Ada Lovelace"/);

    // Verify invalid signature feedback when a secret is entered
    await page.getByPlaceholder(/Shared secret for HS256/i).fill('wrong-secret');
    await expect(page.getByText(/invalid|mismatch/i)).toBeVisible({ timeout: 10_000 });

    // Malformed JWT shows ErrorBanner
    await page.getByPlaceholder(/Paste a JWT/i).fill('not-a-valid-jwt');
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun crypto jwt "<token>" --json/);
  });

  test('crypto-encode: encodes and decodes Base64 and Hex accurately', async ({ page }) => {
    await page.goto('/base64');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Base64, Base58, Hex & URL Encoder' }),
    ).toBeVisible();

    const input = page.locator('textarea:not([readonly])').first();
    const output = page.locator('textarea[readonly]').first();

    // Default Base64 auto-encode
    await expect(output).toHaveValue('T2d1biBydW5zIDEwMCUgbG9jYWxseSBpbiBSdXN0IFdBU00h', {
      timeout: 15_000,
    });

    // Switch to Hex and encode "Hi" -> 4869
    await page.getByRole('radio', { name: 'Hex', exact: true }).click();
    await input.fill('Hi');
    await expect(output).toHaveValue('4869', { timeout: 10_000 });

    // Decode Base64 "SGVsbG8=" -> "Hello"
    await page.getByRole('radio', { name: 'Decode', exact: true }).click();
    await page.getByRole('radio', { name: 'Base64', exact: true }).click();
    await input.fill('SGVsbG8=');
    await expect(output).toHaveValue('Hello', { timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun crypto decode - --format base64/);
  });

  test('crypto-encrypt: auto-encrypts and auto-decrypts text live across all ciphers', async ({
    page,
  }) => {
    await page.goto('/encrypt');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Local File Encryption' }),
    ).toBeVisible();
    await expect(page.getByText(/Remember your passphrase:/i)).toBeVisible();

    const passInput = page.getByPlaceholder('Enter strong passphrase...');
    const textInput = page.locator('textarea:not([readonly])').first();
    const output = page.locator('textarea[readonly]').first();

    // Auto-runs live when passphrase & text are provided (no Run button needed)
    await passInput.fill('ogun-e2e-passphrase');
    await textInput.fill('Top secret Ogun round-trip payload');

    // 1. Age (ASCII)
    await expect(output).toHaveValue(/-----BEGIN AGE ENCRYPTED FILE-----/, { timeout: 15_000 });
    const armoredAge = await output.inputValue();

    // 2. AES-256-GCM (ASCII)
    await page.getByRole('radio', { name: 'AES-256-GCM', exact: true }).click();
    await expect(page.getByText('aes256gcm-armor', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(output).toHaveValue(/-----BEGIN OGUN ENCRYPTED MESSAGE-----/);
    const armoredAes = await output.inputValue();

    // 3. XChaCha20-Poly1305 (ASCII)
    await page.getByRole('radio', { name: 'XChaCha20-Poly1305', exact: true }).click();
    await expect(page.getByText('xchacha20poly1305-armor', { exact: true })).toBeVisible({
      timeout: 10_000,
    });
    const armoredXChaCha = await output.inputValue();

    // 4. ChaCha20-Poly1305 (ASCII)
    await page.getByRole('radio', { name: 'ChaCha20-Poly1305', exact: true }).click();
    await expect(page.getByText('chacha20poly1305-armor', { exact: true })).toBeVisible({
      timeout: 10_000,
    });
    const armoredChaCha = await output.inputValue();

    // 5. OpenSSL AES-256-CBC (Base64)
    await page.getByRole('radio', { name: 'OpenSSL AES-256-CBC', exact: true }).click();
    await expect(page.getByText('openssl-aes256cbc-base64', { exact: true })).toBeVisible({
      timeout: 10_000,
    });
    await expect(output).toHaveValue(/^U2FsdGVkX1/);
    const opensslB64 = await output.inputValue();

    // Round-trip auto-decrypt every cipher format seamlessly
    await page.getByRole('radio', { name: 'Decrypt', exact: true }).click();
    const decryptInput = page.locator('textarea:not([readonly])').first();

    for (const [ciphertext, expectedAlgo] of [
      [armoredAge, 'age'],
      [armoredAes, 'aes256gcm'],
      [armoredXChaCha, 'xchacha20poly1305'],
      [armoredChaCha, 'chacha20poly1305'],
      [opensslB64, 'openssl-aes256cbc'],
    ] as const) {
      await decryptInput.fill(ciphertext);
      await expect(output).toHaveValue('Top secret Ogun round-trip payload', { timeout: 15_000 });
      await expect(page.getByText(expectedAlgo, { exact: true })).toBeVisible();
    }

    await expectCliCommand(page, /\$ ogun crypto decrypt input\.age/);
  });

  test('crypto-keygen: auto-generates OpenSSH Ed25519 keypair and regenerates on demand', async ({
    page,
  }) => {
    await page.goto('/ssh');
    await expect(
      page.getByRole('heading', { level: 1, name: 'SSH Keypair Generator (Ed25519)' }),
    ).toBeVisible();

    await page.getByPlaceholder('you@hostname').fill('ci@ogun.dev');

    await expect(page.getByText(/SHA256:/)).toBeVisible({ timeout: 15_000 });
    const readonlyAreas = page.locator('textarea[readonly]');
    await expect(readonlyAreas.nth(0)).toHaveValue(/^ssh-ed25519 .+ ci@ogun\.dev$/, {
      timeout: 10_000,
    });
    await expect(readonlyAreas.nth(1)).toHaveValue(/-----BEGIN OPENSSH PRIVATE KEY-----/);

    const firstPub = await readonlyAreas.nth(0).inputValue();
    await page.locator('main').getByRole('button', { name: 'Regenerate', exact: true }).click();
    await expect(readonlyAreas.nth(0)).not.toHaveValue(firstPub, { timeout: 10_000 });

    await expectCliCommand(page, /\$ ogun crypto keygen --comment "ci@ogun\.dev"/);
  });

  test('short URL aliases and legacy /tools/* redirects work cleanly', async ({ page }) => {
    // Alias /passphrase renders Password Generator directly
    await page.goto('/passphrase');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Password, Passphrase & PIN Generator' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/passphrase');

    // Legacy /tools/crypto-hash redirects to /hash
    await page.goto('/tools/crypto-hash');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hash & Checksum Generator' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/hash');

    // Legacy bundled /tools/calc-design-everyday redirects to /contrast
    await page.goto('/tools/calc-design-everyday');
    await expect(
      page.getByRole('heading', { level: 1, name: 'WCAG Contrast Checker' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/contrast');

    // Header address bar jumps directly to a tool via Enter
    const addressBar = page.getByRole('combobox', { name: /Search tools or enter path/i });
    await expect(addressBar).toHaveValue('/contrast');
    await addressBar.click();
    await addressBar.fill('/barcode');
    await addressBar.press('Enter');
    await expect(
      page.getByRole('heading', { level: 1, name: 'QR Code & Barcode Generator' }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/barcode');
  });
});
