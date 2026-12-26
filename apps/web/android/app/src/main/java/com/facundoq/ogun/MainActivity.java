package com.facundoq.ogun;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_FILE_BYTES = 25 * 1024 * 1024;
    private static final int MAX_TOTAL_SHARED_BYTES = 50 * 1024 * 1024;
    private static final int MAX_SHARED_FILES = 20;
    private static final int MAX_SHARED_TEXT_CHARS = 1_000_000;
    private String pendingShareJson = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(OgunFileSaverPlugin.class);
        super.onCreate(savedInstanceState);
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingShareJson != null) {
            dispatchShareToWebView(pendingShareJson);
        }
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        try {
            JSONObject payload = new JSONObject();

            if (Intent.ACTION_SEND.equals(action)) {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (streamUri != null) {
                    JSONArray files = new JSONArray();
                    JSONObject item = readUriAsJson(streamUri, intent.getType(), MAX_SHARED_FILE_BYTES);
                    if (item != null) {
                        item.remove("_byteCount");
                        files.put(item);
                    }
                    if (files.length() > 0) {
                        payload.put("files", files);
                    }
                } else if (sharedText != null && !sharedText.trim().isEmpty()) {
                    String bounded = sharedText.length() > MAX_SHARED_TEXT_CHARS
                        ? sharedText.substring(0, MAX_SHARED_TEXT_CHARS)
                        : sharedText;
                    payload.put("text", bounded);
                }
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                List<Uri> uris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (uris != null && !uris.isEmpty()) {
                    JSONArray files = new JSONArray();
                    int remainingBytes = MAX_TOTAL_SHARED_BYTES;
                    int count = 0;
                    for (Uri uri : uris) {
                        if (count >= MAX_SHARED_FILES || remainingBytes <= 0) {
                            break;
                        }
                        JSONObject item = readUriAsJson(uri, intent.getType(), remainingBytes);
                        if (item != null) {
                            int byteCount = item.optInt("_byteCount", 0);
                            item.remove("_byteCount");
                            remainingBytes -= byteCount;
                            files.put(item);
                            count += 1;
                        }
                    }
                    if (files.length() > 0) {
                        payload.put("files", files);
                    }
                }
            } else if (Intent.ACTION_VIEW.equals(action)) {
                Uri dataUri = intent.getData();
                if (dataUri != null) {
                    JSONArray files = new JSONArray();
                    JSONObject item = readUriAsJson(dataUri, intent.getType(), MAX_SHARED_FILE_BYTES);
                    if (item != null) {
                        item.remove("_byteCount");
                        files.put(item);
                    }
                    if (files.length() > 0) {
                        payload.put("files", files);
                    }
                }
            } else {
                return;
            }

            if (payload.length() == 0) return;
            pendingShareJson = payload.toString();
            dispatchShareToWebView(pendingShareJson);
        } catch (Exception ignored) {
            // Keep app resilient even on unreadable external URIs
        }
    }

    private boolean isWithinDir(String canonicalPath, File dir) {
        if (dir == null) return false;
        try {
            String dirPath = dir.getCanonicalPath();
            String prefix = dirPath.endsWith(File.separator) ? dirPath : dirPath + File.separator;
            return canonicalPath.equals(dirPath) || canonicalPath.startsWith(prefix);
        } catch (Exception ignored) {
            return true;
        }
    }

    private boolean isSafeExternalUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if ("content".equalsIgnoreCase(scheme)) {
            String authority = uri.getAuthority();
            if (authority == null || authority.trim().isEmpty()) {
                return false;
            }
            String pkg = getPackageName();
            return !authority.equalsIgnoreCase(pkg) && !authority.startsWith(pkg + ".");
        }
        if ("file".equalsIgnoreCase(scheme)) {
            String path = uri.getPath();
            if (path == null || path.trim().isEmpty()) {
                return false;
            }
            try {
                String canonical = new File(path).getCanonicalPath();
                if (canonical.startsWith("/proc/")
                    || canonical.startsWith("/sys/")
                    || canonical.startsWith("/dev/")
                    || canonical.equals("/proc")
                    || canonical.equals("/sys")
                    || canonical.equals("/dev")) {
                    return false;
                }
                if (getApplicationInfo() != null && getApplicationInfo().dataDir != null) {
                    if (isWithinDir(canonical, new File(getApplicationInfo().dataDir))) {
                        return false;
                    }
                }
                if (isWithinDir(canonical, getFilesDir())
                    || isWithinDir(canonical, getCacheDir())
                    || isWithinDir(canonical, getNoBackupFilesDir())) {
                    return false;
                }
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
        return false;
    }

    private JSONObject readUriAsJson(Uri uri, String fallbackMime, int maxBytes) {
        if (!isSafeExternalUri(uri)) return null;
        int limit = Math.min(MAX_SHARED_FILE_BYTES, maxBytes);
        if (limit <= 0) return null;

        ContentResolver resolver = getContentResolver();
        String mime = resolver.getType(uri);
        if (mime == null || mime.isEmpty()) {
            mime = fallbackMime != null ? fallbackMime : "application/octet-stream";
        }
        String name = resolveDisplayName(resolver, uri);

        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int total = 0;
            int read;
            while ((read = in.read(buf)) != -1) {
                total += read;
                if (total > limit) {
                    return null;
                }
                out.write(buf, 0, read);
            }
            byte[] data = out.toByteArray();
            JSONObject obj = new JSONObject();
            obj.put("name", name);
            obj.put("mimeType", mime);
            obj.put("base64", Base64.encodeToString(data, Base64.NO_WRAP));
            obj.put("_byteCount", data.length);
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String sanitizeSharedName(String raw) {
        if (raw == null) return "shared-file";
        int lastSlash = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
        String leaf = lastSlash >= 0 ? raw.substring(lastSlash + 1) : raw;
        String cleaned = leaf.replaceAll("[\\u0000-\\u001f\\u007f]", "_").trim();
        if (cleaned.isEmpty() || ".".equals(cleaned) || "..".equals(cleaned)) {
            return "shared-file";
        }
        return cleaned;
    }

    private String resolveDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String displayName = cursor.getString(idx);
                    if (displayName != null && !displayName.trim().isEmpty()) {
                        return sanitizeSharedName(displayName);
                    }
                }
            }
        } catch (Exception ignored) {
            // fallback below
        }
        String segment = uri.getLastPathSegment();
        return (segment != null && !segment.trim().isEmpty()) ? sanitizeSharedName(segment) : "shared-file";
    }

    private void dispatchShareToWebView(String json) {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        String quotedJson = JSONObject.quote(json)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029");
        String js =
            "(function(){ var payload = JSON.parse("
                + quotedJson
                + "); window.__OGUN_PENDING_ANDROID_SHARE__ = payload; window.dispatchEvent(new CustomEvent('ogun:android-share', { detail: payload })); })();";
        webView.post(
            () -> {
                webView.evaluateJavascript(js, null);
                pendingShareJson = null;
            }
        );
    }
}
