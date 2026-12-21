package com.aedstudiocreative.simpanvid;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.MimeTypeMap;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import kotlin.Unit;

@CapacitorPlugin(name = "SimpanVidNative")
public class SimpanVidNativePlugin extends Plugin {
    private static final ExecutorService EXECUTOR = Executors.newCachedThreadPool();
    private static final Object INIT_LOCK = new Object();
    private static volatile boolean initialized = false;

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
                byte[] buffer = new byte[16 * 1024];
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
                byte[] buffer = new byte[16 * 1024];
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
                result.put("note", "Siap diunduh langsung di HP tanpa server dan tanpa cookies.");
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

        // Resolve immediately with jobId so UI shows live progress events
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
        }
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }
}
