package com.aedstudiocreative.simpanvid;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import kotlin.Unit;

@CapacitorPlugin(name = "SimpanVidNative")
public class SimpanVidNativePlugin extends Plugin {
    private static final ExecutorService EXECUTOR = Executors.newCachedThreadPool();
    private static final Object INIT_LOCK = new Object();
    private static volatile boolean initialized = false;

    private static final ConcurrentHashMap<String, LocalUploadRecord> UPLOADS = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Process> ACTIVE_FFMPEG = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Long> LAST_PROGRESS_EMIT = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, Integer> LAST_PROGRESS_PCT = new ConcurrentHashMap<>();

    private static final class LocalUploadRecord {
        final String id;
        final String originalName;
        final File file;
        final double duration;
        final String videoCodec;
        final String audioCodec;
        final long createdAt;

        LocalUploadRecord(String id, String originalName, File file, double duration, String videoCodec, String audioCodec) {
            this.id = id;
            this.originalName = originalName;
            this.file = file;
            this.duration = duration;
            this.videoCodec = videoCodec != null ? videoCodec.toLowerCase(Locale.ROOT) : "";
            this.audioCodec = audioCodec != null ? audioCodec.toLowerCase(Locale.ROOT) : "";
            this.createdAt = System.currentTimeMillis();
        }
    }

    private static final Set<String> AUDIO_FORMATS = new HashSet<>(
            Arrays.asList("mp3", "m4a", "wav", "flac")
    );
    private static final Set<String> ALLOWED_FORMATS = new HashSet<>(
            Arrays.asList("mp4", "webm", "mkv", "mov", "avi", "mp3", "m4a", "wav", "flac", "gif")
    );
    private static final Set<String> ALLOWED_RESOLUTIONS = new HashSet<>(
            Arrays.asList("original", "2160", "1440", "1080", "720", "480", "360")
    );
    private static final Set<String> ALLOWED_BITRATES = new HashSet<>(
            Arrays.asList("320k", "256k", "192k", "128k", "96k")
    );
    private static final Set<String> ALLOWED_FPS = new HashSet<>(
            Arrays.asList("original", "60", "30", "24")
    );
    private static final Pattern TIME_PATTERN = Pattern.compile("^\\d{1,2}:\\d{2}(:\\d{2})?$");
    private static final Pattern DIRECT_MEDIA_PATTERN = Pattern.compile(
            "\\.(mp4|webm|mov|mkv|m4v|avi|mp3|m4a|wav|flac|ogg)(\\?|#|$)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DURATION_PATTERN = Pattern.compile("Duration:\\s*(\\d+):(\\d+):(\\d+(?:\\.\\d+)?)");
    private static final Pattern TIME_PROGRESS_PATTERN = Pattern.compile("time=(\\d+):(\\d+):(\\d+(?:\\.\\d+)?)");
    private static final Pattern VIDEO_STREAM_PATTERN = Pattern.compile("Stream\\s+#\\d+:\\d+.*Video:\\s*([a-zA-Z0-9_]+).*?(\\d{2,5})x(\\d{2,5})");
    private static final Pattern AUDIO_STREAM_PATTERN = Pattern.compile("Stream\\s+#\\d+:\\d+.*Audio:\\s*([a-zA-Z0-9_]+)");

    private static final Map<String, String> MIME_MAP = new HashMap<>();
    static {
        MIME_MAP.put("mp4", "video/mp4");
        MIME_MAP.put("webm", "video/webm");
        MIME_MAP.put("mkv", "video/x-matroska");
        MIME_MAP.put("mov", "video/quicktime");
        MIME_MAP.put("avi", "video/x-msvideo");
        MIME_MAP.put("mp3", "audio/mpeg");
        MIME_MAP.put("m4a", "audio/mp4");
        MIME_MAP.put("wav", "audio/wav");
        MIME_MAP.put("flac", "audio/flac");
        MIME_MAP.put("gif", "image/gif");
    }

    private void ensureInitialized(Context ctx) throws Exception {
        if (initialized) return;
        synchronized (INIT_LOCK) {
            if (initialized) return;
            Context appCtx = ctx.getApplicationContext();
            YoutubeDL.getInstance().init(appCtx);
            FFmpeg.getInstance().init(appCtx);
            initialized = true;
        }
    }

    private ProcessBuilder createFfmpegProcessBuilder(Context ctx, List<String> args) {
        Context appCtx = ctx.getApplicationContext();
        File baseDir = new File(appCtx.getNoBackupFilesDir(), "youtubedl-android");
        File packagesDir = new File(baseDir, "packages");
        File binDir = new File(appCtx.getApplicationInfo().nativeLibraryDir);
        File ffmpegBin = new File(binDir, "libffmpeg.so");

        String ldLibPath = new File(packagesDir, "python/usr/lib").getAbsolutePath()
                + ":" + new File(packagesDir, "ffmpeg/usr/lib").getAbsolutePath()
                + ":" + new File(packagesDir, "aria2c/usr/lib").getAbsolutePath();

        List<String> fullCmd = new ArrayList<>();
        fullCmd.add(ffmpegBin.getAbsolutePath());
        fullCmd.addAll(args);

        ProcessBuilder pb = new ProcessBuilder(fullCmd);
        Map<String, String> env = pb.environment();
        env.put("LD_LIBRARY_PATH", ldLibPath);
        env.put("TMPDIR", appCtx.getCacheDir().getAbsolutePath());
        pb.redirectErrorStream(true);
        return pb;
    }

    private void cleanupOldUploads() {
        long cutoff = System.currentTimeMillis() - (30L * 60L * 1000L);
        for (Map.Entry<String, LocalUploadRecord> entry : UPLOADS.entrySet()) {
            if (entry.getValue().createdAt < cutoff) {
                UPLOADS.remove(entry.getKey());
                //noinspection ResultOfMethodCallIgnored
                entry.getValue().file.delete();
            }
        }
    }

    private String validateHttpUrl(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        try {
            URI uri = new URI(trimmed);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) return null;
            String lowerScheme = scheme.toLowerCase(Locale.ROOT);
            if (!"http".equals(lowerScheme) && !"https".equals(lowerScheme)) {
                return null;
            }
            return uri.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private String detectPlatform(String rawUrl) {
        try {
            URI uri = new URI(rawUrl);
            String host = uri.getHost() != null
                    ? uri.getHost().toLowerCase(Locale.ROOT).replaceFirst("^(www\\.|m\\.)", "")
                    : "";
            String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
            if (DIRECT_MEDIA_PATTERN.matcher(path).find()) return "direct";
            if ("youtu.be".equals(host) || host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) return "youtube";
            if (host.endsWith("tiktok.com")) return "tiktok";
            if (host.endsWith("instagram.com") || "instagr.am".equals(host)) return "instagram";
            if (host.endsWith("facebook.com") || "fb.watch".equals(host) || "fb.com".equals(host)) return "facebook";
            if ("x.com".equals(host) || host.endsWith("twitter.com") || "t.co".equals(host)) return "x";
            if (host.endsWith("reddit.com") || "v.redd.it".equals(host) || "redd.it".equals(host)) return "reddit";
            if (host.endsWith("vimeo.com")) return "vimeo";
            if (host.endsWith("dailymotion.com") || "dai.ly".equals(host)) return "dailymotion";
            if (host.endsWith("pinterest.com") || "pin.it".equals(host)) return "pinterest";
            if (host.endsWith("threads.net")) return "threads";
            if (host.endsWith("soundcloud.com")) return "soundcloud";
        } catch (Exception ignored) {
        }
        return "unknown";
    }

    private String platformLabel(String platform) {
        switch (platform) {
            case "youtube": return "YouTube";
            case "tiktok": return "TikTok";
            case "instagram": return "Instagram";
            case "facebook": return "Facebook";
            case "x": return "X (Twitter)";
            case "reddit": return "Reddit";
            case "vimeo": return "Vimeo";
            case "dailymotion": return "Dailymotion";
            case "pinterest": return "Pinterest";
            case "threads": return "Threads";
            case "soundcloud": return "SoundCloud";
            case "direct": return "Tautan Langsung";
            default: return "Web Video";
        }
    }

    private String sanitizeFilename(String input, String fallback) {
        String base = (input == null || input.trim().isEmpty()) ? fallback : input.trim();
        base = base.replaceAll("[\\x00-\\x1f\\x7f<>:\"/\\\\|?*]+", " ");
        base = base.replaceAll("\\.{2,}", " ");
        base = base.replaceAll("\\s+", " ").trim();
        while (base.startsWith(".")) base = base.substring(1).trim();
        while (base.endsWith(".")) base = base.substring(0, base.length() - 1).trim();
        if (base.length() > 110) {
            int dot = base.lastIndexOf('.');
            if (dot > 0 && base.length() - dot <= 8) {
                String ext = base.substring(dot);
                base = base.substring(0, 110 - ext.length()).trim() + ext;
            } else {
                base = base.substring(0, 110).trim();
            }
        }
        return base.isEmpty() ? fallback : base;
    }

    private String stripExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot > 0 ? filename.substring(0, dot) : filename;
    }

    private String getExtension(String filename, String fallback) {
        int dot = filename.lastIndexOf('.');
        if (dot > 0 && dot < filename.length() - 1) {
            String ext = filename.substring(dot + 1).replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
            if (!ext.isEmpty() && ext.length() <= 6) return ext;
        }
        return fallback;
    }

    private String friendlyError(String raw, String label) {
        if (raw == null || raw.trim().isEmpty()) {
            return "Gagal memproses tautan dari " + label + ".";
        }
        String lower = raw.toLowerCase(Locale.ROOT);
        if (lower.contains("private video") || lower.contains("video unavailable") || lower.contains("has been removed")) {
            return "Video di " + label + " tidak tersedia, bersifat privat, atau telah dihapus.";
        }
        if (lower.contains("unable to resolve") || lower.contains("network") || lower.contains("timed out") || lower.contains("connection")) {
            return "Koneksi internet bermasalah atau sumber tidak merespons. Periksa jaringan HP Anda lalu coba lagi.";
        }
        if (lower.contains("requested format is not available")) {
            return "Format yang dipilih belum tersedia untuk tautan ini. Coba resolusi lain (mis. 1080p atau Asli).";
        }
        if (lower.contains("not a bot") || lower.contains("sign in")) {
            return label + " meminta verifikasi tambahan. Coba ketuk 'Perbarui Mesin yt-dlp' di menu Tentang Aplikasi lalu ulangi.";
        }
        String first = raw.split("\\n")[0].replaceFirst("(?i)^ERROR:\\s*", "").trim();
        return first.length() > 220 ? first.substring(0, 220) : first;
    }

    private int parseTimeSeconds(String t) {
        if (t == null || !TIME_PATTERN.matcher(t.trim()).matches()) return -1;
        String[] parts = t.trim().split(":");
        try {
            if (parts.length == 2) {
                return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
            }
            if (parts.length == 3) {
                return Integer.parseInt(parts[0]) * 3600 + Integer.parseInt(parts[1]) * 60 + Integer.parseInt(parts[2]);
            }
        } catch (NumberFormatException ignored) {
        }
        return -1;
    }

    private File findOutputFile(File dir, String prefix) {
        File[] files = dir.listFiles();
        if (files == null) return null;
        File best = null;
        for (File f : files) {
            if (!f.isFile()) continue;
            String name = f.getName();
            if (name.startsWith(prefix) && !name.endsWith(".part") && !name.endsWith(".ytdl") && !name.endsWith(".temp")) {
                if (best == null || f.lastModified() > best.lastModified()) {
                    best = f;
                }
            }
        }
        return best;
    }

    private String queryDisplayName(Context ctx, Uri uri) {
        String name = null;
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = ctx.getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) name = cursor.getString(idx);
                }
            } catch (Exception ignored) {
            }
        }
        if (name == null || name.trim().isEmpty()) {
            String last = uri.getLastPathSegment();
            name = (last != null && !last.trim().isEmpty()) ? last : "media.mp4";
        }
        return sanitizeFilename(name, "media.mp4");
    }

    private String saveToPublicDownloads(Context ctx, File srcFile, String displayName, String ext) throws Exception {
        String safeExt = ext.toLowerCase(Locale.ROOT);
        String mime = MIME_MAP.get(safeExt);
        if (mime == null) {
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(safeExt);
            mime = guessed != null ? guessed : "application/octet-stream";
        }
        String safeName = sanitizeFilename(displayName, "simpanvid." + safeExt);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = ctx.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
            values.put(MediaStore.Downloads.MIME_TYPE, mime);
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SimpanVid");
            values.put(MediaStore.Downloads.IS_PENDING, 1);

            Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (itemUri == null) {
                throw new Exception("Gagal membuat berkas di folder Downloads/SimpanVid.");
            }
            try (InputStream in = new FileInputStream(srcFile);
                 OutputStream out = resolver.openOutputStream(itemUri)) {
                if (out == null) {
                    throw new Exception("Tidak dapat menulis ke folder Downloads.");
                }
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
                out.flush();
            } catch (Exception writeErr) {
                resolver.delete(itemUri, null, null);
                throw writeErr;
            }
            values.clear();
            values.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(itemUri, values, null, null);
            return safeName;
        } else {
            File baseDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            File targetDir = new File(baseDir, "SimpanVid");
            if (!targetDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                targetDir.mkdirs();
            }
            File dest = new File(targetDir, safeName);
            int counter = 2;
            while (dest.exists()) {
                int dot = safeName.lastIndexOf('.');
                String nameOnly = dot > 0 ? safeName.substring(0, dot) : safeName;
                String suffix = dot > 0 ? safeName.substring(dot) : "";
                dest = new File(targetDir, nameOnly + "-" + counter + suffix);
                counter++;
            }
            try (InputStream in = new FileInputStream(srcFile);
                 OutputStream out = new FileOutputStream(dest)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                }
                out.flush();
            }
            MediaScannerConnection.scanFile(ctx, new String[]{dest.getAbsolutePath()}, new String[]{mime}, null);
            return dest.getName();
        }
    }

    private void emitProgress(String jobId, String state, int progress, String message, String outputFilename, long outputSize, String error) {
        boolean isTerminal = "completed".equals(state) || "error".equals(state);
        if (!isTerminal) {
            long now = System.currentTimeMillis();
            Long prevTime = LAST_PROGRESS_EMIT.get(jobId);
            Integer prevPct = LAST_PROGRESS_PCT.get(jobId);
            if (prevTime != null && prevPct != null && (now - prevTime) < 180L && Math.abs(progress - prevPct) < 5) {
                return;
            }
            LAST_PROGRESS_EMIT.put(jobId, now);
            LAST_PROGRESS_PCT.put(jobId, progress);
        } else {
            LAST_PROGRESS_EMIT.remove(jobId);
            LAST_PROGRESS_PCT.remove(jobId);
        }
        JSObject payload = new JSObject();
        payload.put("jobId", jobId);
        payload.put("state", state);
        payload.put("progress", progress);
        payload.put("message", message);
        if (outputFilename != null) payload.put("outputFilename", outputFilename);
        if (outputSize > 0) payload.put("outputSize", outputSize);
        if (error != null) payload.put("error", error);
        notifyListeners("downloadProgress", payload);
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    activity.finishAndRemoveTask();
                } else {
                    activity.finish();
                }
            });
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void getVersion(PluginCall call) {
        EXECUTOR.execute(() -> {
            try {
                Context ctx = getContext();
                ensureInitialized(ctx);
                String ver = YoutubeDL.getInstance().version(ctx.getApplicationContext());
                JSObject res = new JSObject();
                res.put("ready", true);
                res.put("engine", "native-android");
                res.put("ytdlpVersion", ver != null ? ver : "terpasang");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Gagal menyiapkan mesin unduhan lokal: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void updateEngine(PluginCall call) {
        EXECUTOR.execute(() -> {
            try {
                Context ctx = getContext();
                ensureInitialized(ctx);
                YoutubeDL.UpdateStatus status = YoutubeDL.getInstance().updateYoutubeDL(
                        ctx.getApplicationContext(),
                        YoutubeDL.UpdateChannel._STABLE
                );
                String ver = YoutubeDL.getInstance().version(ctx.getApplicationContext());
                JSObject res = new JSObject();
                res.put("status", status != null ? status.name() : "DONE");
                res.put("ytdlpVersion", ver != null ? ver : "terbaru");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Gagal memperbarui mesin yt-dlp: " + (e.getMessage() != null ? e.getMessage() : "periksa koneksi internet."));
            }
        });
    }

    @PluginMethod
    public void pickAndProbeLocalMedia(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"video/*", "audio/*", "image/gif"});
        startActivityForResult(call, intent, "handlePickedMedia");
    }

    @ActivityCallback
    private void handlePickedMedia(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("CANCELLED");
            return;
        }
        final Uri uri = result.getData().getData();
        EXECUTOR.execute(() -> {
            try {
                cleanupOldUploads();
                Context ctx = getContext();
                ensureInitialized(ctx);

                String displayName = queryDisplayName(ctx, uri);
                String ext = getExtension(displayName, "bin");
                String uploadId = UUID.randomUUID().toString();
                File uploadsDir = new File(ctx.getCacheDir(), "simpanvid-uploads");
                if (!uploadsDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    uploadsDir.mkdirs();
                }
                File tempFile = new File(uploadsDir, uploadId + "." + ext);

                try (InputStream in = ctx.getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(tempFile)) {
                    if (in == null) throw new Exception("Tidak dapat membaca berkas yang dipilih.");
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                    out.flush();
                }

                // Probe file metadata using bundled ffmpeg binary
                double duration = -1;
                int width = -1;
                int height = -1;
                String videoCodec = null;
                String audioCodec = null;
                boolean hasVideo = false;
                boolean hasAudio = false;

                ProcessBuilder pb = createFfmpegProcessBuilder(ctx, Arrays.asList("-hide_banner", "-i", tempFile.getAbsolutePath()));
                Process proc = pb.start();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        Matcher dm = DURATION_PATTERN.matcher(line);
                        if (duration < 0 && dm.find()) {
                            duration = Double.parseDouble(dm.group(1)) * 3600
                                    + Double.parseDouble(dm.group(2)) * 60
                                    + Double.parseDouble(dm.group(3));
                        }
                        Matcher vm = VIDEO_STREAM_PATTERN.matcher(line);
                        if (!hasVideo && vm.find()) {
                            hasVideo = true;
                            videoCodec = vm.group(1);
                            try {
                                width = Integer.parseInt(vm.group(2));
                                height = Integer.parseInt(vm.group(3));
                            } catch (NumberFormatException ignored) {
                            }
                        }
                        Matcher am = AUDIO_STREAM_PATTERN.matcher(line);
                        if (!hasAudio && am.find()) {
                            hasAudio = true;
                            audioCodec = am.group(1);
                        }
                    }
                }
                proc.waitFor();

                UPLOADS.put(uploadId, new LocalUploadRecord(uploadId, displayName, tempFile, duration, videoCodec, audioCodec));

                JSObject res = new JSObject();
                res.put("uploadId", uploadId);
                res.put("originalName", displayName);
                res.put("size", tempFile.length());
                if (duration > 0) res.put("duration", duration);
                if (width > 0) res.put("width", width);
                if (height > 0) res.put("height", height);
                if (videoCodec != null) res.put("videoCodec", videoCodec);
                if (audioCodec != null) res.put("audioCodec", audioCodec);
                res.put("hasVideo", hasVideo);
                res.put("hasAudio", hasAudio);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Gagal membaca berkas lokal: " + (e.getMessage() != null ? e.getMessage() : "format tidak didukung."));
            }
        });
    }

    @PluginMethod
    public void convertLocalFile(PluginCall call) {
        String uploadId = call.getString("uploadId", "");
        LocalUploadRecord record = uploadId != null ? UPLOADS.get(uploadId) : null;
        if (record == null || !record.file.exists()) {
            call.reject("Berkas sumber tidak ditemukan. Silakan pilih ulang berkasnya.");
            return;
        }

        String rawFormat = call.getString("format", "mp4");
        String format = rawFormat != null ? rawFormat.toLowerCase(Locale.ROOT) : "mp4";
        if (!ALLOWED_FORMATS.contains(format)) format = "mp4";

        String rawRes = call.getString("resolution", "original");
        String resolution = rawRes != null ? rawRes : "original";
        if (!ALLOWED_RESOLUTIONS.contains(resolution)) resolution = "original";

        String rawBitrate = call.getString("audioBitrate", "192k");
        String audioBitrate = rawBitrate != null ? rawBitrate : "192k";
        if (!ALLOWED_BITRATES.contains(audioBitrate)) audioBitrate = "192k";

        String rawFps = call.getString("fps", "original");
        String fps = rawFps != null ? rawFps : "original";
        if (!ALLOWED_FPS.contains(fps)) fps = "original";

        boolean noAudio = Boolean.TRUE.equals(call.getBoolean("noAudio", false));
        String rawStart = call.getString("startTime", "");
        String rawEnd = call.getString("endTime", "");
        String startTime = rawStart != null ? rawStart.trim() : "";
        String endTime = rawEnd != null ? rawEnd.trim() : "";

        String rawJobId = call.getString("jobId");
        final String jobId = (rawJobId != null && !rawJobId.trim().isEmpty())
                ? rawJobId.trim()
                : UUID.randomUUID().toString();
        final String baseTitle = sanitizeFilename(stripExtension(record.originalName), "simpanvid");
        final String finalFormat = format;
        final String finalRes = resolution;
        final String finalBitrate = audioBitrate;
        final String finalFps = fps;
        final boolean isAudioOnly = AUDIO_FORMATS.contains(finalFormat);

        JSObject started = new JSObject();
        started.put("jobId", jobId);
        started.put("title", baseTitle);
        call.resolve(started);

        EXECUTOR.execute(() -> {
            File jobsDir = new File(getContext().getCacheDir(), "simpanvid-jobs");
            if (!jobsDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                jobsDir.mkdirs();
            }
            File outFile = new File(jobsDir, jobId + "." + finalFormat);

            try {
                Context ctx = getContext();
                ensureInitialized(ctx);
                emitProgress(jobId, "converting", 5, "Memulai konversi offline di HP...", null, 0, null);

                List<String> args = new ArrayList<>();
                args.add("-y");
                args.add("-hide_banner");
                args.add("-threads");
                args.add("0");

                int startSec = parseTimeSeconds(startTime);
                int endSec = parseTimeSeconds(endTime);
                double effectiveDuration = record.duration;

                if (startSec >= 0) {
                    args.add("-ss");
                    args.add(startTime);
                    if (endSec > startSec) {
                        effectiveDuration = endSec - startSec;
                    } else if (record.duration > startSec) {
                        effectiveDuration = Math.max(0.5, record.duration - startSec);
                    }
                }

                args.add("-i");
                args.add(record.file.getAbsolutePath());

                if (endSec >= 0) {
                    if (startSec >= 0 && endSec > startSec) {
                        args.add("-t");
                        args.add(String.valueOf(endSec - startSec));
                    } else {
                        args.add("-to");
                        args.add(endTime);
                        if (endSec > 0) effectiveDuration = endSec;
                    }
                }

                boolean canStreamCopyVideo = "original".equals(finalRes)
                        && "original".equals(finalFps)
                        && ("mp4".equals(finalFormat) || "mkv".equals(finalFormat) || "mov".equals(finalFormat))
                        && ("h264".equals(record.videoCodec) || "avc1".equals(record.videoCodec));
                boolean canStreamCopyAac = "aac".equals(record.audioCodec) || "mp4a".equals(record.audioCodec);

                if (isAudioOnly) {
                    args.add("-vn");
                    switch (finalFormat) {
                        case "mp3":
                            args.add("-c:a"); args.add("libmp3lame");
                            args.add("-b:a"); args.add(finalBitrate);
                            break;
                        case "m4a":
                            if (canStreamCopyAac && startSec < 0 && endSec < 0) {
                                args.add("-c:a"); args.add("copy");
                            } else {
                                args.add("-c:a"); args.add("aac");
                                args.add("-b:a"); args.add(finalBitrate);
                            }
                            break;
                        case "wav":
                            args.add("-c:a"); args.add("pcm_s16le");
                            break;
                        case "flac":
                            args.add("-c:a"); args.add("flac");
                            break;
                    }
                } else if ("gif".equals(finalFormat)) {
                    int h = !"original".equals(finalRes) ? Math.min(Integer.parseInt(finalRes), 720) : 480;
                    int gifFps = !"original".equals(finalFps) ? Math.min(Integer.parseInt(finalFps), 24) : 12;
                    args.add("-an");
                    args.add("-vf");
                    args.add("fps=" + gifFps + ",scale=-2:'min(" + h + ",ih)':flags=bicubic,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse");
                } else {
                    List<String> filters = new ArrayList<>();
                    if (!"original".equals(finalRes)) {
                        filters.add("scale=-2:" + finalRes + ":flags=bicubic");
                    }
                    if (!"original".equals(finalFps)) {
                        filters.add("fps=" + finalFps);
                    }
                    if (!filters.isEmpty()) {
                        args.add("-vf");
                        args.add(String.join(",", filters));
                    }
                    if ("webm".equals(finalFormat)) {
                        args.add("-c:v"); args.add("libvpx-vp9");
                        args.add("-crf"); args.add("32");
                        args.add("-b:v"); args.add("0");
                        args.add("-deadline"); args.add("realtime");
                        args.add("-cpu-used"); args.add("6");
                        args.add("-row-mt"); args.add("1");
                        if (noAudio) {
                            args.add("-an");
                        } else {
                            args.add("-c:a"); args.add("libopus");
                            args.add("-b:a"); args.add(finalBitrate);
                        }
                    } else if ("avi".equals(finalFormat)) {
                        args.add("-c:v"); args.add("mpeg4");
                        args.add("-q:v"); args.add("4");
                        if (noAudio) {
                            args.add("-an");
                        } else {
                            args.add("-c:a"); args.add("libmp3lame");
                            args.add("-b:a"); args.add(finalBitrate);
                        }
                    } else if (canStreamCopyVideo) {
                        args.add("-c:v"); args.add("copy");
                        if ("mp4".equals(finalFormat) || "mov".equals(finalFormat)) {
                            args.add("-movflags"); args.add("+faststart");
                        }
                        if (noAudio) {
                            args.add("-an");
                        } else if (canStreamCopyAac) {
                            args.add("-c:a"); args.add("copy");
                        } else {
                            args.add("-c:a"); args.add("aac");
                            args.add("-b:a"); args.add(finalBitrate);
                        }
                    } else {
                        args.add("-c:v"); args.add("libx264");
                        args.add("-preset"); args.add("superfast");
                        args.add("-crf"); args.add("23");
                        args.add("-pix_fmt"); args.add("yuv420p");
                        if ("mp4".equals(finalFormat) || "mov".equals(finalFormat)) {
                            args.add("-movflags"); args.add("+faststart");
                        }
                        if (noAudio) {
                            args.add("-an");
                        } else if (canStreamCopyAac) {
                            args.add("-c:a"); args.add("copy");
                        } else {
                            args.add("-c:a"); args.add("aac");
                            args.add("-b:a"); args.add(finalBitrate);
                        }
                    }
                }
                args.add(outFile.getAbsolutePath());

                Process proc = createFfmpegProcessBuilder(ctx, args).start();
                ACTIVE_FFMPEG.put(jobId, proc);

                String lastLine = "";
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (!line.trim().isEmpty()) lastLine = line.trim();
                        if (effectiveDuration > 0) {
                            Matcher tm = TIME_PROGRESS_PATTERN.matcher(line);
                            if (tm.find()) {
                                double curSec = Double.parseDouble(tm.group(1)) * 3600
                                        + Double.parseDouble(tm.group(2)) * 60
                                        + Double.parseDouble(tm.group(3));
                                int pct = (int) Math.min(95, Math.max(8, Math.round((curSec / effectiveDuration) * 100.0)));
                                emitProgress(jobId, "converting", pct, "Mengonversi ke " + finalFormat.toUpperCase(Locale.ROOT) + "...", null, 0, null);
                            }
                        }
                    }
                }

                int exitCode = proc.waitFor();
                boolean wasCancelled = (ACTIVE_FFMPEG.remove(jobId) == null);

                if (wasCancelled) {
                    emitProgress(jobId, "error", 0, "Dibatalkan.", null, 0, "Konversi dibatalkan.");
                    return;
                }

                if (exitCode != 0 || !outFile.exists()) {
                    throw new Exception(lastLine.isEmpty() ? "Konversi ffmpeg gagal (kode " + exitCode + ")." : lastLine);
                }

                String suffix = (!isAudioOnly && !"original".equals(finalRes)) ? "_" + finalRes + "p" : "";
                String desiredName = baseTitle + suffix + "." + finalFormat;
                String savedName = saveToPublicDownloads(ctx, outFile, desiredName, finalFormat);
                long fileSize = outFile.length();

                emitProgress(
                        jobId,
                        "completed",
                        100,
                        "Hasil konversi tersimpan di Downloads/SimpanVid.",
                        savedName,
                        fileSize,
                        null
                );
            } catch (Exception e) {
                emitProgress(
                        jobId,
                        "error",
                        0,
                        "Konversi gagal.",
                        null,
                        0,
                        e.getMessage() != null ? e.getMessage() : "Gagal mengonversi berkas."
                );
            } finally {
                ACTIVE_FFMPEG.remove(jobId);
                //noinspection ResultOfMethodCallIgnored
                outFile.delete();
            }
        });
    }

    @PluginMethod
    public void inspect(PluginCall call) {
        String validUrl = validateHttpUrl(call.getString("url"));
        if (validUrl == null) {
            call.reject("Masukkan tautan video yang valid (http:// atau https://).");
            return;
        }
        String platform = detectPlatform(validUrl);
        String label = platformLabel(platform);

        EXECUTOR.execute(() -> {
            try {
                ensureInitialized(getContext());
                YoutubeDLRequest request = new YoutubeDLRequest(validUrl);
                request.addOption("--dump-single-json");
                request.addOption("--skip-download");
                request.addOption("--no-playlist");
                request.addOption("--no-warnings");

                YoutubeDLResponse response = YoutubeDL.getInstance().execute(request);
                JSONObject json = new JSONObject(response.getOut());

                String title = json.optString("title", "Video " + label);
                String author = json.optString("uploader", json.optString("channel", ""));
                String thumbnail = json.optString("thumbnail", "");
                double duration = json.optDouble("duration", -1);
                int width = json.optInt("width", -1);
                int height = json.optInt("height", -1);

                Set<Integer> resSet = new HashSet<>();
                JSONArray formats = json.optJSONArray("formats");
                if (formats != null) {
                    for (int i = 0; i < formats.length(); i++) {
                        JSONObject f = formats.optJSONObject(i);
                        if (f == null) continue;
                        String vcodec = f.optString("vcodec", "none");
                        int fh = f.optInt("height", 0);
                        if (!"none".equals(vcodec) && fh >= 240) {
                            if (fh >= 2000) resSet.add(2160);
                            else if (fh >= 1400) resSet.add(1440);
                            else if (fh >= 1000) resSet.add(1080);
                            else if (fh >= 700) resSet.add(720);
                            else if (fh >= 460) resSet.add(480);
                            else resSet.add(360);
                        }
                    }
                }
                List<Integer> sortedRes = new ArrayList<>(resSet);
                if (sortedRes.isEmpty()) {
                    sortedRes = Arrays.asList(2160, 1440, 1080, 720, 480, 360);
                } else {
                    Collections.sort(sortedRes, Collections.reverseOrder());
                }
                JSArray resArr = new JSArray();
                for (Integer r : sortedRes) resArr.put(r);

                JSObject result = new JSObject();
                result.put("url", validUrl);
                result.put("platform", platform);
                result.put("platformLabel", label);
                result.put("title", title);
                if (!author.isEmpty()) result.put("author", author);
                if (!thumbnail.isEmpty()) result.put("thumbnail", thumbnail);
                if (duration > 0) result.put("duration", duration);
                if (width > 0) result.put("width", width);
                if (height > 0) result.put("height", height);
                result.put("availableResolutions", resArr);
                result.put("directDownloadAvailable", true);
                result.put("extractionMode", "yt-dlp");
                result.put("ytdlpInstalled", true);
                result.put("note", "Siap disedot langsung di HP tanpa server & tanpa cookies.");
                call.resolve(result);
            } catch (Exception e) {
                call.reject(friendlyError(e.getMessage(), label));
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        String validUrl = validateHttpUrl(call.getString("url"));
        if (validUrl == null) {
            call.reject("Tautan video tidak valid.");
            return;
        }
        String rawFormat = call.getString("format", "mp4");
        String format = rawFormat != null ? rawFormat.toLowerCase(Locale.ROOT) : "mp4";
        if (!ALLOWED_FORMATS.contains(format)) format = "mp4";

        String rawRes = call.getString("resolution", "1080");
        String resolution = rawRes != null ? rawRes : "1080";
        if (!ALLOWED_RESOLUTIONS.contains(resolution)) resolution = "1080";

        String rawBitrate = call.getString("audioBitrate", "192k");
        String audioBitrate = rawBitrate != null ? rawBitrate : "192k";
        if (!ALLOWED_BITRATES.contains(audioBitrate)) audioBitrate = "192k";

        String rawFps = call.getString("fps", "original");
        String fps = rawFps != null ? rawFps : "original";
        if (!ALLOWED_FPS.contains(fps)) fps = "original";

        boolean noAudio = Boolean.TRUE.equals(call.getBoolean("noAudio", false));
        String rawStart = call.getString("startTime", "");
        String rawEnd = call.getString("endTime", "");
        String rawTitle = call.getString("title", "simpanvid");
        String startTime = rawStart != null ? rawStart.trim() : "";
        String endTime = rawEnd != null ? rawEnd.trim() : "";
        String title = (rawTitle != null && !rawTitle.trim().isEmpty()) ? rawTitle.trim() : "simpanvid";

        String rawJobId = call.getString("jobId");
        final String jobId = (rawJobId != null && !rawJobId.trim().isEmpty())
                ? rawJobId.trim()
                : UUID.randomUUID().toString();
        final String finalFormat = format;
        final String finalRes = resolution;
        final String finalBitrate = audioBitrate;
        final String finalFps = fps;
        final boolean isAudioOnly = AUDIO_FORMATS.contains(finalFormat);
        final String platform = detectPlatform(validUrl);
        final String label = platformLabel(platform);

        JSObject started = new JSObject();
        started.put("jobId", jobId);
        started.put("title", title);
        call.resolve(started);

        EXECUTOR.execute(() -> {
            File jobsDir = new File(getContext().getCacheDir(), "simpanvid-jobs");
            if (!jobsDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                jobsDir.mkdirs();
            }
            String prefix = jobId + "_src";
            File outputTemplate = new File(jobsDir, prefix + ".%(ext)s");

            try {
                emitProgress(jobId, "downloading", 4, "Menyiapkan mesin unduh di perangkat...", null, 0, null);
                ensureInitialized(getContext());

                YoutubeDLRequest request = new YoutubeDLRequest(validUrl);
                request.addOption("--no-playlist");
                request.addOption("--no-warnings");
                request.addOption("--newline");
                request.addOption("--socket-timeout", "15");
                request.addOption("--retries", "3");
                request.addOption("--fragment-retries", "3");
                request.addOption("--concurrent-fragments", "4");
                request.addOption("--buffer-size", "16K");
                request.addOption("--http-chunk-size", "10M");
                request.addOption("-o", outputTemplate.getAbsolutePath());

                if (isAudioOnly) {
                    request.addOption("-f", "bestaudio/best");
                    request.addOption("-x");
                    request.addOption("--audio-format", finalFormat);
                    if ("mp3".equals(finalFormat) || "m4a".equals(finalFormat)) {
                        request.addOption("--audio-quality", finalBitrate.toUpperCase(Locale.ROOT));
                    }
                } else if ("gif".equals(finalFormat)) {
                    request.addOption("-f", "bestvideo[height<=720]/best[height<=720]/best");
                    request.addOption("--recode-video", "gif");
                } else {
                    String formatExpr;
                    if ("original".equals(finalRes)) {
                        formatExpr = noAudio
                                ? "bestvideo/best"
                                : "bestvideo+bestaudio/best";
                    } else {
                        formatExpr = noAudio
                                ? "bestvideo[height<=" + finalRes + "]/best[height<=" + finalRes + "]/best"
                                : "bestvideo[height<=" + finalRes + "]+bestaudio/best[height<=" + finalRes + "]/best";
                    }
                    request.addOption("-f", formatExpr);
                    if ("mp4".equals(finalFormat) || "mkv".equals(finalFormat) || "webm".equals(finalFormat)) {
                        request.addOption("--merge-output-format", finalFormat);
                    } else {
                        request.addOption("--recode-video", finalFormat);
                    }
                    if (noAudio || !"original".equals(finalFps)) {
                        StringBuilder ppArgs = new StringBuilder();
                        if (noAudio) ppArgs.append("-an");
                        if (!"original".equals(finalFps)) {
                            if (ppArgs.length() > 0) ppArgs.append(" ");
                            ppArgs.append("-r ").append(finalFps);
                        }
                        request.addOption("--postprocessor-args", "ffmpeg:" + ppArgs);
                    }
                }

                int startSec = parseTimeSeconds(startTime);
                int endSec = parseTimeSeconds(endTime);
                if (startSec >= 0 || endSec >= 0) {
                    String sectionStart = startSec >= 0 ? startTime : "00:00";
                    String sectionEnd = endSec >= 0 ? endTime : "inf";
                    request.addOption("--download-sections", "*" + sectionStart + "-" + sectionEnd);
                }

                emitProgress(
                        jobId,
                        "downloading",
                        8,
                        isAudioOnly ? "Mengunduh trek audio di HP..." : "Mengunduh video langsung di HP...",
                        null,
                        0,
                        null
                );

                YoutubeDL.getInstance().execute(request, jobId, (progress, etaInSeconds, line) -> {
                    int pct = Math.max(8, Math.min(92, Math.round(progress)));
                    String msg = (line != null && line.contains("[ExtractAudio]"))
                            ? "Mengonversi audio ke " + finalFormat.toUpperCase(Locale.ROOT) + "..."
                            : (line != null && (line.contains("[Merger]") || line.contains("[VideoConvertor]")))
                                ? "Menggabungkan & memproses " + finalFormat.toUpperCase(Locale.ROOT) + "..."
                                : etaInSeconds != null && etaInSeconds > 0
                                    ? "Mengunduh... (sisa ±" + etaInSeconds + " dtk)"
                                    : "Mengunduh dari sumber...";
                    emitProgress(jobId, "downloading", pct, msg, null, 0, null);
                    return Unit.INSTANCE;
                });

                File resultFile = findOutputFile(jobsDir, prefix + ".");
                if (resultFile == null || !resultFile.exists()) {
                    throw new Exception("Berkas hasil unduhan tidak ditemukan.");
                }

                emitProgress(jobId, "converting", 96, "Menyimpan ke folder Downloads/SimpanVid...", null, 0, null);

                String actualName = resultFile.getName();
                int dotIdx = actualName.lastIndexOf('.');
                String actualExt = dotIdx > 0 ? actualName.substring(dotIdx + 1) : finalFormat;
                String suffix = (!isAudioOnly && !"original".equals(finalRes)) ? "_" + finalRes + "p" : "";
                String desiredFilename = sanitizeFilename(title, "simpanvid") + suffix + "." + actualExt;
                String savedName = saveToPublicDownloads(getContext(), resultFile, desiredFilename, actualExt);
                long fileSize = resultFile.length();

                emitProgress(
                        jobId,
                        "completed",
                        100,
                        "Tersimpan di folder Downloads/SimpanVid.",
                        savedName,
                        fileSize,
                        null
                );
            } catch (Exception e) {
                emitProgress(
                        jobId,
                        "error",
                        0,
                        "Proses gagal.",
                        null,
                        0,
                        friendlyError(e.getMessage(), label)
                );
            } finally {
                File[] cleanup = jobsDir.listFiles();
                if (cleanup != null) {
                    for (File f : cleanup) {
                        if (f.getName().startsWith(prefix)) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
            }
        });
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String jobId = call.getString("jobId");
        if (jobId != null && !jobId.isEmpty()) {
            try {
                YoutubeDL.getInstance().destroyProcessById(jobId);
            } catch (Exception ignored) {
            }
            Process ff = ACTIVE_FFMPEG.remove(jobId);
            if (ff != null) {
                ff.destroyForcibly();
            }
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }
}
