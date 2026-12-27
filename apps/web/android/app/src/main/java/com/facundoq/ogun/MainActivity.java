package com.facundoq.ogun;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_FILE_BYTES = 50 * 1024 * 1024;
    private static final int MAX_TOTAL_SHARED_BYTES = 64 * 1024 * 1024;
    private static final int MAX_SHARED_FILES = 20;
    private static final int MAX_SHARED_TEXT_CHARS = 1_000_000;
    private final Object shareLock = new Object();
    private long nextShareId = 1L;
    private String pendingShareJson = null;
    private Intent lastHandledIntent = null;
    private volatile boolean fullscreenEnabled = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(OgunFileSaverPlugin.class);
        registerPlugin(OgunSystemPlugin.class);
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
        if (fullscreenEnabled) {
            applyFullscreenInsets(true);
        }
        String pending;
        synchronized (shareLock) {
            pending = pendingShareJson;
        }
        if (pending != null) {
            notifyShareAvailable();
            dispatchShareToWebView(pending);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && fullscreenEnabled) {
            applyFullscreenInsets(true);
        }
    }

    public String consumePendingShareJson() {
        synchronized (shareLock) {
            String json = pendingShareJson;
            pendingShareJson = null;
            return json;
        }
    }

    public void setFullscreenMode(boolean enabled) {
        fullscreenEnabled = enabled;
        runOnUiThread(() -> applyFullscreenInsets(enabled));
    }

    private void applyFullscreenInsets(boolean enabled) {
        Window window = getWindow();
        if (window == null) return;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            window,
            window.getDecorView()
        );
        if (controller == null) return;
        if (enabled) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null || intent == lastHandledIntent) return;
        String action = intent.getAction();
        if (action == null) return;

        try {
            JSONObject payload = new JSONObject();

            if (Intent.ACTION_SEND.equals(action)) {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                Uri streamUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (streamUri == null) {
                    ClipData clip = intent.getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        streamUri = clip.getItemAt(0).getUri();
                    }
                }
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
                if (uris == null || uris.isEmpty()) {
                    ClipData clip = intent.getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        uris = new ArrayList<>();
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            Uri clipUri = clip.getItemAt(i).getUri();
                            if (clipUri != null) {
                                uris.add(clipUri);
                            }
                        }
                    }
                }
                if (uris != null && !uris.isEmpty()) {
                    JSONArray files = readUrisAsJsonArray(uris, intent.getType());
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
                } else {
                    ClipData clip = intent.getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        List<Uri> uris = new ArrayList<>();
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            Uri clipUri = clip.getItemAt(i).getUri();
                            if (clipUri != null) {
                                uris.add(clipUri);
                            }
                        }
                        JSONArray files = readUrisAsJsonArray(uris, intent.getType());
                        if (files.length() > 0) {
                            payload.put("files", files);
                        }
                    }
                }
            } else {
                return;
            }

            lastHandledIntent = intent;
            if (payload.length() == 0) return;
            String jsonToDispatch;
            synchronized (shareLock) {
                payload.put("id", nextShareId++);
                pendingShareJson = payload.toString();
                jsonToDispatch = pendingShareJson;
            }
            notifyShareAvailable();
            dispatchShareToWebView(jsonToDispatch);
        } catch (Exception ignored) {
            // Keep app resilient even on unreadable external URIs
        }
    }

    private JSONArray readUrisAsJsonArray(List<Uri> uris, String fallbackMime) {
        JSONArray files = new JSONArray();
        int remainingBytes = MAX_TOTAL_SHARED_BYTES;
        int count = 0;
        for (Uri uri : uris) {
            if (count >= MAX_SHARED_FILES || remainingBytes <= 0) {
                break;
            }
            JSONObject item = readUriAsJson(uri, fallbackMime, remainingBytes);
            if (item != null) {
                int byteCount = item.optInt("_byteCount", 0);
                item.remove("_byteCount");
                remainingBytes -= byteCount;
                files.put(item);
                count += 1;
            }
        }
        return files;
    }

    private void notifyShareAvailable() {
        if (getBridge() == null) return;
        PluginHandle handle = getBridge().getPlugin("OgunSystem");
        if (handle == null) return;
        Plugin instance = handle.getInstance();
        if (instance instanceof OgunSystemPlugin) {
            ((OgunSystemPlugin) instance).notifyShareAvailable();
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
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
