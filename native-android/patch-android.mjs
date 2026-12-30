import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const pkgPath = path.join('com', 'aedstudiocreative', 'simpanvid');
const javaDestDir = path.join(androidDir, 'app', 'src', 'main', 'java', pkgPath);
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const assetsDir = path.join(root, 'native-android', 'assets');

const YOUTUBEDL_VERSION = '0.18.1';

if (!fs.existsSync(androidDir)) {
  throw new Error('Folder android/ belum ada. Jalankan "npx cap add android" terlebih dahulu.');
}

// 1. Copy MainActivity.java and SimpanVidNativePlugin.java
fs.mkdirSync(javaDestDir, { recursive: true });
fs.copyFileSync(
  path.join(root, 'native-android', 'MainActivity.java'),
  path.join(javaDestDir, 'MainActivity.java'),
);
fs.copyFileSync(
  path.join(root, 'native-android', 'SimpanVidNativePlugin.java'),
  path.join(javaDestDir, 'SimpanVidNativePlugin.java'),
);
console.log('[patch-android] Plugin Java & MainActivity berhasil disalin.');

// 2. Copy custom app icons (mipmap-*) & splash screen
const mipmaps = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
for (const dir of mipmaps) {
  const srcDir = path.join(assetsDir, dir);
  const dstDir = path.join(resDir, dir);
  if (fs.existsSync(srcDir)) {
    fs.mkdirSync(dstDir, { recursive: true });
    for (const file of fs.readdirSync(srcDir)) {
      fs.copyFileSync(path.join(srcDir, file), path.join(dstDir, file));
    }
  }
}

// Update adaptive icon background color to #050911 (matching logo midnight background)
const icBgPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
fs.mkdirSync(path.dirname(icBgPath), { recursive: true });
fs.writeFileSync(
  icBgPath,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#050911</color>\n</resources>\n`,
  'utf8',
);

// Replace splash screens across drawable* folders with our custom splash.jpg
const splashSrc = path.join(assetsDir, 'splash.jpg');
if (fs.existsSync(splashSrc)) {
  for (const entry of fs.readdirSync(resDir)) {
    if (entry === 'drawable' || entry.startsWith('drawable-')) {
      const oldSplash = path.join(resDir, entry, 'splash.png');
      if (fs.existsSync(oldSplash)) {
        fs.unlinkSync(oldSplash);
      }
      const oldSplashJpg = path.join(resDir, entry, 'splash.jpg');
      if (entry === 'drawable') {
        fs.copyFileSync(splashSrc, oldSplashJpg);
      } else if (fs.existsSync(oldSplashJpg)) {
        fs.unlinkSync(oldSplashJpg);
      }
    }
  }
  const drawableDir = path.join(resDir, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.copyFileSync(splashSrc, path.join(drawableDir, 'splash.jpg'));
  console.log('[patch-android] Icon & Splash screen kustom berhasil diterapkan.');
}

// Set dark splash background in colors.xml / styles.xml if present
const stylesPath = path.join(resDir, 'values', 'styles.xml');
if (fs.existsSync(stylesPath)) {
  let styles = fs.readFileSync(stylesPath, 'utf8');
  if (!styles.includes('android:windowBackground') && styles.includes('AppTheme.NoActionBarLaunch')) {
    styles = styles.replace(
      /(<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>)/,
      `$1\n        <item name="android:windowBackground">@drawable/splash</item>`,
    );
  }
  fs.writeFileSync(stylesPath, styles, 'utf8');
}

// 3. Ensure minSdkVersion >= 24 in android/variables.gradle
const variablesPath = path.join(androidDir, 'variables.gradle');
if (fs.existsSync(variablesPath)) {
  let vars = fs.readFileSync(variablesPath, 'utf8');
  vars = vars.replace(/minSdkVersion\s*=\s*\d+/g, (m) => {
    const current = Number(m.match(/\d+/)?.[0] || 21);
    return current < 24 ? 'minSdkVersion = 24' : m;
  });
  fs.writeFileSync(variablesPath, vars, 'utf8');
  console.log('[patch-android] variables.gradle diperbarui (minSdkVersion >= 24).');
}

// 4. Patch android/app/build.gradle for versioning, youtubedl-android + ffmpeg + legacy jniLibs packaging
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (!fs.existsSync(appGradlePath)) {
  throw new Error('android/app/build.gradle tidak ditemukan.');
}
let gradle = fs.readFileSync(appGradlePath, 'utf8');

const rawCode = Number.parseInt(process.env.APP_VERSION_CODE || '', 10);
const versionCode = Number.isInteger(rawCode) && rawCode > 0 ? rawCode : 1;
const rawName = (process.env.APP_VERSION_NAME || '').trim().replace(/[^0-9A-Za-z._-]/g, '');
const versionName = rawName || `1.0.${versionCode}`;

if (/versionCode\s+\d+/.test(gradle)) {
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
} else {
  gradle = gradle.replace(/defaultConfig\s*\{/, `defaultConfig {\n        versionCode ${versionCode}`);
}

if (/versionName\s+"[^"]*"/.test(gradle)) {
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
} else {
  gradle = gradle.replace(/defaultConfig\s*\{/, `defaultConfig {\n        versionName "${versionName}"`);
}
console.log(`[patch-android] Versi APK disetel otomatis ke v${versionName} (versionCode: ${versionCode}).`);

if (!gradle.includes('abiFilters')) {
  gradle = gradle.replace(
    /defaultConfig\s*\{/,
    `defaultConfig {\n        ndk {\n            abiFilters 'arm64-v8a', 'armeabi-v7a'\n        }`,
  );
}

if (!gradle.includes('useLegacyPackaging')) {
  gradle = gradle.replace(
    /android\s*\{/,
    `android {\n    packaging {\n        jniLibs {\n            useLegacyPackaging = true\n        }\n    }`,
  );
}

if (!gradle.includes('SIMPANVID_KEYSTORE_PATH')) {
  gradle = gradle.replace(
    /buildTypes\s*\{\s*release\s*\{/,
    `buildTypes {\n        release {\n            if (System.getenv("SIMPANVID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`,
  );
  gradle = gradle.replace(
    /buildTypes\s*\{/,
    `signingConfigs {\n        release {\n            def ksPath = System.getenv("SIMPANVID_KEYSTORE_PATH")\n            if (ksPath != null && !ksPath.isEmpty()) {\n                storeFile file(ksPath)\n                storePassword System.getenv("SIMPANVID_KEYSTORE_PASSWORD")\n                keyAlias System.getenv("SIMPANVID_KEY_ALIAS") ?: "AED"\n                keyPassword System.getenv("SIMPANVID_KEY_PASSWORD") ?: System.getenv("SIMPANVID_KEYSTORE_PASSWORD")\n                enableV1Signing true\n                enableV2Signing true\n            }\n        }\n    }\n    buildTypes {`,
  );
}

const depMarker = 'io.github.junkfood02.youtubedl-android:library';
if (!gradle.includes(depMarker)) {
  gradle = gradle.replace(
    /dependencies\s*\{/,
    `dependencies {\n    implementation platform("org.jetbrains.kotlin:kotlin-bom:1.9.24")\n    implementation "io.github.junkfood02.youtubedl-android:library:${YOUTUBEDL_VERSION}"\n    implementation "io.github.junkfood02.youtubedl-android:ffmpeg:${YOUTUBEDL_VERSION}"`,
  );
}

fs.writeFileSync(appGradlePath, gradle, 'utf8');
console.log('[patch-android] android/app/build.gradle diperbarui dengan youtubedl-android + ffmpeg + signing release.');

// 5. Patch AndroidManifest.xml (extractNativeLibs, network state, legacy Downloads write on API <= 28)
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (!manifest.includes('android:extractNativeLibs')) {
    manifest = manifest.replace(
      /<application\b/,
      '<application\n        android:extractNativeLibs="true"',
    );
  }

  if (!manifest.includes('android.permission.ACCESS_NETWORK_STATE')) {
    manifest = manifest.replace(
      /<\/manifest>/,
      '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n</manifest>',
    );
  }

  if (!manifest.includes('android.permission.WRITE_EXTERNAL_STORAGE')) {
    manifest = manifest.replace(
      /<\/manifest>/,
      '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n</manifest>',
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[patch-android] AndroidManifest.xml diperbarui.');
}
