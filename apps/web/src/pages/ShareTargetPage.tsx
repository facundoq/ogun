import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { OgunLoader, type LoadedFile } from '../components/ui';
import {
  dispatchIncomingShare,
  inferMimeFromFilename,
  isSinglePdfPayload,
  setPendingHandoff,
  setSmartDropSnapshot,
} from '../platform';

const SHARE_CACHE_NAME = 'ogun-share-target-v1';

interface CachedShareMeta {
  title?: string;
  text?: string;
  url?: string;
  files?: { key: string; name: string; type: string; size: number }[];
}

export async function consumeCachedShareTargetPayload(): Promise<{
  text?: string;
  files?: LoadedFile[];
} | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const metaRes = await cache.match('/__ogun_share_meta__');
    if (!metaRes) return null;
    const meta = (await metaRes.json()) as CachedShareMeta;
    const loadedFiles: LoadedFile[] = [];

    for (const entry of meta.files ?? []) {
      const fileRes = await cache.match(entry.key);
      if (!fileRes) continue;
      const buf = await fileRes.arrayBuffer();
      const bytes = new Uint8Array(buf);
      loadedFiles.push({
        name: entry.name || 'shared-file',
        size: bytes.byteLength,
        type:
          entry.type && entry.type !== 'application/octet-stream'
            ? entry.type
            : inferMimeFromFilename(entry.name || 'shared-file'),
        bytes,
      });
    }

    await caches.delete(SHARE_CACHE_NAME);

    if (loadedFiles.length > 0) {
      return { files: loadedFiles };
    }

    const combinedText = [meta.url, meta.text, meta.title]
      .map((s) => (s ?? '').trim())
      .filter(Boolean)
      .join('\n');
    return combinedText ? { text: combinedText } : null;
  } catch {
    return null;
  }
}

export default function ShareTargetPage() {
  const { t } = useTranslation('pages');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    let active = true;
    const run = async () => {
      // 1. Check Service Worker cached POST payload first
      if (searchParams.get('shared') === '1') {
        const cached = await consumeCachedShareTargetPayload();
        if (cached && active) {
          if (isSinglePdfPayload(cached.files)) {
            setSmartDropSnapshot({ text: '', files: cached.files!, source: 'share-target' });
            setPendingHandoff({
              targetToolId: 'pdf-viewer',
              files: cached.files!,
              source: 'share-target',
            });
            navigate('/pdf-viewer', { replace: true });
            return;
          }
          dispatchIncomingShare({
            ...cached,
            source: 'share-target',
          });
          navigate('/', { replace: true });
          return;
        }
      }

      // 2. Fallback to GET query params (?text=..., ?url=..., ?title=...)
      const parts = [
        searchParams.get('url'),
        searchParams.get('text'),
        searchParams.get('title'),
      ]
        .map((v) => (v ?? '').trim())
        .filter(Boolean);

      if (parts.length > 0 && active) {
        dispatchIncomingShare({
          text: parts.join('\n'),
          source: 'share-target',
        });
      }

      if (active) {
        navigate('/', { replace: true });
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [navigate, searchParams]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface-canvas p-6">
      <OgunLoader size="lg" label={t('shareTarget.receiving')} />
    </div>
  );
}
