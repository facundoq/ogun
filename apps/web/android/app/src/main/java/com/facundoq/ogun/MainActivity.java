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
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_SHARED_FILE_BYTES = 25 * 1024 * 1024;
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
                    JSONObject item = readUriAsJson(streamUri, intent.getType());
                    if (item != null) files.put(item);
                    if (files.length() > 0) {
                        payload.put("files", files);
                    }
                } else if (sharedText != null && !sharedText.trim().isEmpty()) {
                    payload.put("text", sharedText);
                }
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                List<Uri> uris = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (uris != null && !uris.isEmpty()) {
                    JSONArray files = new JSONArray();
                    for (Uri uri : uris) {
                        JSONObject item = readUriAsJson(uri, intent.getType());
                        if (item != null) files.put(item);
                    }
                    if (files.length() > 0) {
                        payload.put("files", files);
                    }
                }
            } else if (Intent.ACTION_VIEW.equals(action)) {
                Uri dataUri = intent.getData();
                if (dataUri != null) {
                    JSONArray files = new JSONArray();
                    JSONObject item = readUriAsJson(dataUri, intent.getType());
                    if (item != null) files.put(item);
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

    private JSONObject readUriAsJson(Uri uri, String fallbackMime) {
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
                if (total > MAX_SHARED_FILE_BYTES) {
                    return null;
                }
                out.write(buf, 0, read);
            }
            JSONObject obj = new JSONObject();
            obj.put("name", name);
            obj.put("mimeType", mime);
            obj.put("base64", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String resolveDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String displayName = cursor.getString(idx);
                    if (displayName != null && !displayName.trim().isEmpty()) {
                        return displayName;
                    }
                }
            }
        } catch (Exception ignored) {
            // fallback below
        }
        String segment = uri.getLastPathSegment();
        return (segment != null && !segment.trim().isEmpty()) ? segment : "shared-file";
    }

    private void dispatchShareToWebView(String json) {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        String js =
            "(function(){ var payload = "
                + json
                + "; window.__OGUN_PENDING_ANDROID_SHARE__ = payload; window.dispatchEvent(new CustomEvent('ogun:android-share', { detail: payload })); })();";
        webView.post(
            () -> {
                webView.evaluateJavascript(js, null);
                pendingShareJson = null;
            }
        );
    }
}
