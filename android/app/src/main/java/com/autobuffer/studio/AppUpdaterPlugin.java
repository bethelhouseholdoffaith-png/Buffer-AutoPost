package com.autobuffer.studio;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final String[] TRUSTED_URL_PREFIXES = new String[] {
        "https://github.com/bethelhouseholdoffaith-png/Buffer-AutoPost/releases/download/",
        "https://objects.githubusercontent.com/",
        "https://github-releases.githubusercontent.com/",
        "https://release-assets.githubusercontent.com/"
    };
    private static final int MAX_REDIRECTS = 6;
    private static final String UPDATE_FILE_NAME = "BufferPlus-update.apk";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloadCancelled = new AtomicBoolean(false);

    @PluginMethod
    public void getInstalledAppInfo(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String pkgName = getContext().getPackageName();
            PackageInfo pkgInfo = getPackageInfoWithSignatures(pm, pkgName);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pkgInfo.getLongVersionCode()
                : pkgInfo.versionCode;

            Set<String> certHashes = extractCertSha256Set(pkgInfo);
            String primaryHash = certHashes.isEmpty() ? "" : certHashes.iterator().next();

            JSObject ret = new JSObject();
            ret.put("appName", "BufferPlus");
            ret.put("packageName", pkgName);
            ret.put("versionName", pkgInfo.versionName != null ? pkgInfo.versionName : "v1-beta.2");
            ret.put("versionCode", versionCode);
            ret.put("signingCertSha256", primaryHash);
            ret.put("canRequestPackageInstalls", canInstallUnknownPackages());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to read installed Android application metadata: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canInstallUnknownPackages());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestInstallPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || canInstallUnknownPackages()) {
            JSObject ret = new JSObject();
            ret.put("allowed", true);
            call.resolve(ret);
            return;
        }

        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            startActivityForResult(call, intent, "onInstallPermissionResult");
        } catch (Exception e) {
            call.reject("Could not open Android install permission settings: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onInstallPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("allowed", canInstallUnknownPackages());
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        downloadCancelled.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String rawUrl = call.getString("url");
        String expectedSha256 = call.getString("expectedSha256");
        String version = call.getString("version", "");

        if (!isTrustedUrl(rawUrl)) {
            call.reject("Rejected untrusted APK download source. Only official GitHub Release assets over HTTPS are permitted.", "UNTRUSTED_URL");
            return;
        }

        downloadCancelled.set(false);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File updatesDir = new File(getContext().getCacheDir(), "updates");
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                call.reject("Unable to allocate cache directory for APK update.", "STORAGE_ERROR");
                return;
            }
            File outFile = new File(updatesDir, UPDATE_FILE_NAME);
            if (outFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
            }

            try {
                conn = openTrustedHttpsConnection(rawUrl, 0);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("APK download failed with HTTP status " + status + ".", "DOWNLOAD_HTTP_ERROR");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0;
                long lastEmitAt = 0;

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(outFile)
                ) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (downloadCancelled.get()) {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                            call.reject("Update download was cancelled.", "DOWNLOAD_CANCELLED");
                            return;
                        }
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        downloaded += read;

                        long now = System.currentTimeMillis();
                        if (now - lastEmitAt >= 180 || (totalBytes > 0 && downloaded >= totalBytes)) {
                            lastEmitAt = now;
                            JSObject progress = new JSObject();
                            progress.put("version", version);
                            progress.put("bytesDownloaded", downloaded);
                            progress.put("totalBytes", totalBytes);
                            int pct = totalBytes > 0
                                ? (int) Math.min(100, (downloaded * 100L) / totalBytes)
                                : -1;
                            progress.put("percent", pct);
                            notifyListeners("downloadProgress", progress);
                        }
                    }
                    out.flush();
                }

                String actualSha256 = toHex(digest.digest());
                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    if (!actualSha256.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        call.reject(
                            "Downloaded APK failed SHA-256 integrity verification.",
                            "SHA256_MISMATCH"
                        );
                        return;
                    }
                }

                // Verify APK package identity & signing certificate match before offering install
                PackageManager pm = getContext().getPackageManager();
                String installedPkgName = getContext().getPackageName();
                PackageInfo installedPkg = getPackageInfoWithSignatures(pm, installedPkgName);
                long installedVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? installedPkg.getLongVersionCode()
                    : installedPkg.versionCode;

                PackageInfo archivePkg = getPackageArchiveInfoWithSignatures(pm, outFile.getAbsolutePath());
                if (archivePkg == null || archivePkg.packageName == null) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    call.reject("Downloaded file is not a valid Android APK package.", "INVALID_APK");
                    return;
                }

                if (!installedPkgName.equals(archivePkg.packageName)) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    call.reject(
                        "Downloaded APK package ID (" + archivePkg.packageName + ") does not match BufferPlus.",
                        "PACKAGE_MISMATCH"
                    );
                    return;
                }

                long archiveVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? archivePkg.getLongVersionCode()
                    : archivePkg.versionCode;
                if (archiveVersionCode < installedVersionCode) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    call.reject(
                        "Refusing downgrade from build " + installedVersionCode + " to " + archiveVersionCode + ".",
                        "DOWNGRADE_BLOCKED"
                    );
                    return;
                }

                Set<String> installedCerts = extractCertSha256Set(installedPkg);
                Set<String> archiveCerts = extractCertSha256Set(archivePkg);
                if (!installedCerts.isEmpty()) {
                    boolean matches = false;
                    for (String cert : archiveCerts) {
                        if (installedCerts.contains(cert)) {
                            matches = true;
                            break;
                        }
                    }
                    if (!matches) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        call.reject(
                            "Downloaded APK signing certificate does not match the currently installed BufferPlus build.",
                            "SIGNATURE_MISMATCH"
                        );
                        return;
                    }
                }

                JSObject res = new JSObject();
                res.put("filePath", outFile.getAbsolutePath());
                res.put("sha256", actualSha256);
                res.put("packageName", archivePkg.packageName);
                res.put("versionName", archivePkg.versionName != null ? archivePkg.versionName : version);
                res.put("versionCode", archiveVersionCode);
                res.put("signingVerified", !installedCerts.isEmpty());
                call.resolve(res);
            } catch (Exception e) {
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                call.reject("APK download failed: " + e.getMessage(), "DOWNLOAD_ERROR");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        if (!canInstallUnknownPackages()) {
            call.reject(
                "BufferPlus needs permission to install app updates on this Android device.",
                "INSTALL_PERMISSION_REQUIRED"
            );
            return;
        }

        String requestedPath = call.getString("filePath");
        File apkFile = requestedPath != null && !requestedPath.trim().isEmpty()
            ? new File(requestedPath)
            : new File(new File(getContext().getCacheDir(), "updates"), UPDATE_FILE_NAME);

        if (!apkFile.exists() || apkFile.length() == 0) {
            call.reject("Update APK file is missing. Download the update again.", "APK_MISSING");
            return;
        }

        try {
            Uri apkUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
            installIntent.putExtra(Intent.EXTRA_RETURN_RESULT, true);
            startActivityForResult(call, installIntent, "onApkInstallResult");
        } catch (Exception e) {
            call.reject("Unable to launch Android package installer: " + e.getMessage(), "INSTALL_LAUNCH_ERROR");
        }
    }

    @ActivityCallback
    private void onApkInstallResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK) {
            ret.put("status", "installed");
        } else if (result.getResultCode() == Activity.RESULT_CANCELED) {
            ret.put("status", "cancelled");
        } else {
            ret.put("status", "dispatched");
        }
        call.resolve(ret);
    }

    private boolean canInstallUnknownPackages() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private static boolean isTrustedUrl(String rawUrl) {
        if (rawUrl == null) return false;
        String trimmed = rawUrl.trim();
        if (!trimmed.startsWith("https://")) return false;
        for (String prefix : TRUSTED_URL_PREFIXES) {
            if (trimmed.startsWith(prefix)) {
                return true;
            }
        }
        return false;
    }

    private HttpURLConnection openTrustedHttpsConnection(String urlString, int redirectDepth) throws Exception {
        if (!isTrustedUrl(urlString)) {
            throw new SecurityException("Blocked redirect or request to untrusted host.");
        }
        URL url = new URL(urlString);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.setRequestProperty("Accept", "application/octet-stream");
        conn.setRequestProperty("User-Agent", "BufferPlus-Android-Updater");

        int code = conn.getResponseCode();
        if (code == HttpURLConnection.HTTP_MOVED_TEMP
            || code == HttpURLConnection.HTTP_MOVED_PERM
            || code == HttpURLConnection.HTTP_SEE_OTHER
            || code == 307
            || code == 308) {
            if (redirectDepth >= MAX_REDIRECTS) {
                conn.disconnect();
                throw new IllegalStateException("Too many redirects while downloading APK.");
            }
            String location = conn.getHeaderField("Location");
            conn.disconnect();
            return openTrustedHttpsConnection(location, redirectDepth + 1);
        }
        return conn;
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageInfoWithSignatures(PackageManager pm, String pkgName)
        throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return pm.getPackageInfo(
                pkgName,
                PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_SIGNATURES
            );
        }
        return pm.getPackageInfo(pkgName, PackageManager.GET_SIGNATURES);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getPackageArchiveInfoWithSignatures(PackageManager pm, String archivePath) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return pm.getPackageArchiveInfo(
                archivePath,
                PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_SIGNATURES
            );
        }
        return pm.getPackageArchiveInfo(archivePath, PackageManager.GET_SIGNATURES);
    }

    @SuppressWarnings("deprecation")
    private Set<String> extractCertSha256Set(PackageInfo pkgInfo) {
        Set<String> out = new HashSet<>();
        if (pkgInfo == null) return out;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && pkgInfo.signingInfo != null) {
            SigningInfo info = pkgInfo.signingInfo;
            Signature[] sigs = info.hasMultipleSigners()
                ? info.getApkContentsSigners()
                : info.getSigningCertificateHistory();
            if (sigs != null) {
                for (Signature sig : sigs) {
                    String hash = sha256OfBytes(sig.toByteArray());
                    if (hash != null) out.add(hash);
                }
            }
        }

        if (out.isEmpty() && pkgInfo.signatures != null) {
            for (Signature sig : pkgInfo.signatures) {
                String hash = sha256OfBytes(sig.toByteArray());
                if (hash != null) out.add(hash);
            }
        }
        return out;
    }

    private static String sha256OfBytes(byte[] bytes) {
        if (bytes == null) return null;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return toHex(md.digest(bytes));
        } catch (Exception e) {
            return null;
        }
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return sb.toString();
    }
}
