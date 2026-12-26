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
    private static final String TEMP_DIR_NAME = "__ogun_save_tmp";
    private File pendingTempFile = null;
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
        if (pendingTempFile != null) {
            call.reject("Another save operation is already in progress");
            return;
        }

        File authorizedTempFile = resolveAuthorizedTempFile(cacheUri);
        if (authorizedTempFile == null) {
            call.reject("Unauthorized or missing temporary cache file");
            return;
        }

        String safeTitle = sanitizeTitle(filename);
        pendingTempFile = authorizedTempFile;
        pendingFilename = safeTitle;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType((mimeType != null && !mimeType.trim().isEmpty()) ? mimeType : "*/*");
        intent.putExtra(Intent.EXTRA_TITLE, safeTitle);

        startActivityForResult(call, intent, "handleSaveResult");
    }

    @ActivityCallback
    private void handleSaveResult(PluginCall call, ActivityResult result) {
        File tempFile = pendingTempFile;
        String fallbackName = pendingFilename != null ? pendingFilename : "file";
        pendingTempFile = null;
        pendingFilename = null;

        try {
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
                JSObject ret = new JSObject();
                ret.put("saved", false);
                ret.put("cancelled", true);
                call.resolve(ret);
                return;
            }

            if (tempFile == null || !tempFile.isFile()) {
                call.reject("Temporary cache file is no longer available");
                return;
            }

            Uri targetUri = result.getData().getData();
            if (targetUri == null) {
                call.reject("No destination URI returned by file picker");
                return;
            }

            ContentResolver resolver = getContext().getContentResolver();
            try (
                InputStream in = new FileInputStream(tempFile);
                OutputStream out = resolver.openOutputStream(targetUri, "w")
            ) {
                if (out == null) {
                    call.reject("Unable to open destination stream for saving");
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
            cleanupTempFile(tempFile);
        }
    }

    private File resolveAuthorizedTempFile(String cacheUriStr) {
        if (cacheUriStr == null) return null;
        try {
            Uri uri = Uri.parse(cacheUriStr);
            if (!"file".equalsIgnoreCase(uri.getScheme())) {
                return null;
            }
            String path = uri.getPath();
            if (path == null || path.trim().isEmpty()) {
                return null;
            }
            File allowedDir = new File(getContext().getCacheDir(), TEMP_DIR_NAME).getCanonicalFile();
            File target = new File(path).getCanonicalFile();
            String allowedPath = allowedDir.getPath();
            String allowedPrefix = allowedPath.endsWith(File.separator)
                ? allowedPath
                : allowedPath + File.separator;
            if (!target.getPath().startsWith(allowedPrefix) || !target.isFile()) {
                return null;
            }
            return target;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String sanitizeTitle(String filename) {
        if (filename == null) return "ogun-output";
        String cleaned = filename.replaceAll("[/\\\\\\u0000-\\u001f\\u007f]", "_").trim();
        while (cleaned.startsWith(".")) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.isEmpty() || ".".equals(cleaned) || "..".equals(cleaned)) {
            return "ogun-output";
        }
        return cleaned;
    }

    private void cleanupTempFile(File tempFile) {
        if (tempFile == null) return;
        try {
            if (tempFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                tempFile.delete();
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
