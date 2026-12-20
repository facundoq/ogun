package com.facundoq.ogun;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "OgunFileSaver")
public class OgunFileSaverPlugin extends Plugin {
    private String pendingCacheUri = null;
    private String pendingFilename = null;

    @PluginMethod
    public void saveFile(PluginCall call) {
        String cacheUri = call.getString("cacheUri");
        String filename = call.getString("filename", "ogun-output");
        String mimeType = call.getString("mimeType", "application/octet-stream");

        if (cacheUri == null || cacheUri.trim().isEmpty()) {
            call.reject("Missing cacheUri parameter");
            return;
        }

        pendingCacheUri = cacheUri;
        pendingFilename = filename;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType((mimeType != null && !mimeType.trim().isEmpty()) ? mimeType : "*/*");
        intent.putExtra(Intent.EXTRA_TITLE, filename);

        startActivityForResult(call, intent, "handleSaveResult");
    }

    @ActivityCallback
    private void handleSaveResult(PluginCall call, ActivityResult result) {
        String cacheUriStr = pendingCacheUri;
        String fallbackName = pendingFilename != null ? pendingFilename : "file";
        pendingCacheUri = null;
        pendingFilename = null;

        try {
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                JSObject ret = new JSObject();
                ret.put("saved", false);
                ret.put("cancelled", true);
                call.resolve(ret);
                return;
            }

            Uri targetUri = result.getData().getData();
            if (targetUri == null) {
                call.reject("No destination URI returned by file picker");
                return;
            }

            ContentResolver resolver = getContext().getContentResolver();
            try (
                InputStream in = openCacheInputStream(resolver, cacheUriStr);
                OutputStream out = resolver.openOutputStream(targetUri, "w")
            ) {
                if (in == null || out == null) {
                    call.reject("Unable to open file streams for saving");
                    return;
                }
                byte[] buffer = new byte[32768];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
                out.flush();
            }

            String displayName = resolveDisplayName(resolver, targetUri, fallbackName);
            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("cancelled", false);
            ret.put("uri", targetUri.toString());
            ret.put("displayName", displayName);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to save file: " + ex.getMessage(), ex);
        } finally {
            cleanupTempFile(cacheUriStr);
        }
    }

    private InputStream openCacheInputStream(ContentResolver resolver, String cacheUriStr) throws Exception {
        if (cacheUriStr == null) return null;
        Uri uri = Uri.parse(cacheUriStr);
        if ("file".equalsIgnoreCase(uri.getScheme()) && uri.getPath() != null) {
            return new FileInputStream(new File(uri.getPath()));
        }
        return resolver.openInputStream(uri);
    }

    private void cleanupTempFile(String cacheUriStr) {
        if (cacheUriStr == null) return;
        try {
            Uri uri = Uri.parse(cacheUriStr);
            if ("file".equalsIgnoreCase(uri.getScheme()) && uri.getPath() != null) {
                File f = new File(uri.getPath());
                if (f.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        } catch (Exception ignored) {
            // Best-effort temp cleanup
        }
    }

    private String resolveDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name;
                    }
                }
            }
        } catch (Exception ignored) {
            // fallback below
        }
        return fallback;
    }
}
