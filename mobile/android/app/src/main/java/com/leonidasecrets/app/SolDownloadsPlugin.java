package com.leonidasecrets.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves the progress backup JSON straight into the phone's public
 * Downloads folder, so it is visible in "My Files" / "Mis archivos".
 *
 * The Android share sheet does not reliably offer "save to Files"
 * (Samsung One UI in particular), so exporting through Share left
 * users with nowhere obvious to put the backup.
 *
 * Android 10+ (API 29+): MediaStore Downloads collection — no
 * permission needed, the file lands in Download/ and every file
 * manager can see it. Older Android: writes to the public Downloads
 * directory directly (WRITE_EXTERNAL_STORAGE, maxSdk 28); if that is
 * not granted the call rejects and the JS shim falls back to the
 * old Filesystem + Share flow.
 */
@CapacitorPlugin(name = "SolDownloads")
public class SolDownloadsPlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String filename = call.getString("filename", "secrets-of-leonida-progress.json");
        String text = call.getString("text", "");
        // Never let a crafted filename escape the Downloads folder.
        filename = new File(filename).getName();
        if (filename.isEmpty()) filename = "secrets-of-leonida-progress.json";

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                saveViaMediaStore(call, filename, text);
            } else {
                saveLegacy(call, filename, text);
            }
        } catch (Exception e) {
            call.reject("Could not save to Downloads: " + e.getMessage(), e);
        }
    }

    private void saveViaMediaStore(PluginCall call, String filename, String text) throws Exception {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
        values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new Exception("MediaStore insert returned null");
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new Exception("Could not open output stream");
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, values, null, null);
        } catch (Exception e) {
            resolver.delete(uri, null, null);
            throw e;
        }

        // MediaStore may rename on collision ("... (1).json"); report
        // the real display name so the UI message matches the file.
        String actualName = filename;
        try (Cursor c = resolver.query(uri,
                new String[]{MediaStore.Downloads.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null && !n.isEmpty()) actualName = n;
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("uri", uri.toString());
        ret.put("filename", actualName);
        ret.put("path", Environment.DIRECTORY_DOWNLOADS + "/" + actualName);
        call.resolve(ret);
    }

    @SuppressWarnings("deprecation")
    private void saveLegacy(PluginCall call, String filename, String text) throws Exception {
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("Downloads folder unavailable");
        File file = new File(dir, filename);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        JSObject ret = new JSObject();
        ret.put("uri", Uri.fromFile(file).toString());
        ret.put("filename", filename);
        ret.put("path", Environment.DIRECTORY_DOWNLOADS + "/" + filename);
        call.resolve(ret);
    }
}
