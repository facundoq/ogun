// Handles PWA Web Share Target POST requests locally with zero server involvement.
const SHARE_CACHE_NAME = 'ogun-share-target-v1';
const MAX_SHARE_FILES = 20;

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'POST' ||
    url.origin !== self.location.origin ||
    !url.pathname.endsWith('/share-target')
  ) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const formData = await event.request.formData();
        const cache = await caches.open(SHARE_CACHE_NAME);

        // Clear any stale entries from previous shares
        const existingKeys = await cache.keys();
        await Promise.all(existingKeys.map((k) => cache.delete(k)));

        const title = String(formData.get('title') || '').trim();
        const text = String(formData.get('text') || '').trim();
        const sharedUrl = String(formData.get('url') || '').trim();
        const rawFiles = formData
          .getAll('files')
          .filter((f) => f && typeof f !== 'string')
          .slice(0, MAX_SHARE_FILES);

        const fileMeta = [];
        for (let i = 0; i < rawFiles.length; i++) {
          const file = rawFiles[i];
          const key = `/__ogun_share_file_${i}`;
          const safeName =
            String(file.name || `shared-file-${i + 1}`)
              .split(/[/\\]/)
              .pop() || `shared-file-${i + 1}`;
          await cache.put(
            key,
            new Response(file, {
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Content-Type-Options': 'nosniff',
              },
            }),
          );
          fileMeta.push({
            key,
            name: safeName,
            type: file.type || 'application/octet-stream',
            size: file.size || 0,
          });
        }

        await cache.put(
          '/__ogun_share_meta__',
          new Response(
            JSON.stringify({
              title,
              text,
              url: sharedUrl,
              files: fileMeta,
            }),
            { headers: { 'Content-Type': 'application/json' } },
          ),
        );
      } catch {
        // Fall through to redirect even if cache write fails
      }

      const redirectUrl = new URL(url.pathname + '?shared=1', url.origin);
      return Response.redirect(redirectUrl.href, 303);
    })(),
  );
});
