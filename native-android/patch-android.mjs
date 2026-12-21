import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const pkgPath = path.join('com', 'aedstudiocreative', 'simpanvid');
const javaDestDir = path.join(androidDir, 'app', 'src', 'main', 'java', pkgPath);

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

// 2. Ensure minSdkVersion >= 24 in android/variables.gradle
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

// 3. Patch android/app/build.gradle for youtubedl-android + ffmpeg + legacy jniLibs packaging
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (!fs.existsSync(appGradlePath)) {
  throw new Error('android/app/build.gradle tidak ditemukan.');
}
let gradle = fs.readFileSync(appGradlePath, 'utf8');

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

const depMarker = 'io.github.junkfood02.youtubedl-android:library';
if (!gradle.includes(depMarker)) {
  gradle = gradle.replace(
    /dependencies\s*\{/,
    `dependencies {\n    implementation platform("org.jetbrains.kotlin:kotlin-bom:1.9.24")\n    implementation "io.github.junkfood02.youtubedl-android:library:${YOUTUBEDL_VERSION}"\n    implementation "io.github.junkfood02.youtubedl-android:ffmpeg:${YOUTUBEDL_VERSION}"`,
  );
}

fs.writeFileSync(appGradlePath, gradle, 'utf8');
console.log('[patch-android] android/app/build.gradle diperbarui dengan youtubedl-android + ffmpeg.');

// 4. Patch AndroidManifest.xml (extractNativeLibs, network state, legacy Downloads write on API <= 28)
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
