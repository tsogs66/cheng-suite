#!/usr/bin/env node
/**
 * Patch Capacitor's generated android/app/build.gradle for CI releases:
 * - versionCode / versionName from package.json
 * - release signing from the committed sideload keystore (stable signature so
 *   each new APK installs over the previous one without uninstalling)
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const [major, minor, patch] = pkg.version.split('.').map(Number);
const versionCode = major * 10000 + minor * 100 + (patch || 0);
const versionName = pkg.version;

const gradlePath = path.join(root, 'android/app/build.gradle');
if (!fs.existsSync(gradlePath)) {
  console.error('Run `npx cap add android` first.');
  process.exit(1);
}

const srcKeystore = path.join(root, 'signing', 'chengpro-sideload.keystore');
const dstKeystore = path.join(root, 'android', 'app', 'sideload.keystore');
if (!fs.existsSync(srcKeystore)) {
  console.error('Missing signing/chengpro-sideload.keystore — commit the stable sideload key.');
  process.exit(1);
}
fs.mkdirSync(path.dirname(dstKeystore), { recursive: true });
fs.copyFileSync(srcKeystore, dstKeystore);

const pass = process.env.CHENGPRO_KEYSTORE_PASS || 'chengpro';

let gradle = fs.readFileSync(gradlePath, 'utf8');
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);

if (!gradle.includes('signingConfigs')) {
  gradle = gradle.replace(
    /(\s+buildTypes\s*\{)/,
    `
    signingConfigs {
        release {
            storeFile file('sideload.keystore')
            storePassword System.getenv('CHENGPRO_KEYSTORE_PASS') ?: '${pass}'
            keyAlias 'chengpro'
            keyPassword System.getenv('CHENGPRO_KEYSTORE_PASS') ?: '${pass}'
        }
    }$1`
  );
  gradle = gradle.replace(
    /(release\s*\{\s*\n\s*minifyEnabled)/,
    'release {\n            signingConfig signingConfigs.release\n            minifyEnabled'
  );
} else {
  /* Ensure release uses the sideload config even if Cap regenerated a stub. */
  if (!/signingConfig\s+signingConfigs\.release/.test(gradle)) {
    gradle = gradle.replace(
      /(release\s*\{)/,
      '$1\n            signingConfig signingConfigs.release'
    );
  }
}

fs.writeFileSync(gradlePath, gradle);

const manifestPath = path.join(root, 'android/app/src/main/AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"'
    );
  }
  if (!manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES')) {
    manifest = manifest.replace(
      /<manifest([^>]*)>/,
      '<manifest$1>\n    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />'
    );
  }
  if (!manifest.includes('android.permission.CAMERA')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <uses-permission android:name="android.permission.CAMERA" />\n'
      + '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n'
      + '    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />\n'
      + '</manifest>'
    );
  }
  /* Notes alarms: permission to notify (Android 13+), to put alarms back after a reboot, and
     the receivers that ring them. Each is added once, so re-running the prep changes nothing. */
  const reminders = require('./android-reminders-java');
  for (const perm of reminders.PERMISSIONS) {
    if (!manifest.includes(perm)) {
      manifest = manifest.replace(
        /<manifest([^>]*)>/,
        '<manifest$1>\n    <uses-permission android:name="' + perm + '" />'
      );
    }
  }
  if (!manifest.includes('.ReminderReceiver')) {
    manifest = manifest.replace('</application>', reminders.RECEIVERS + '    </application>');
  }
  /* Without this, Android 11+ hides the calendar apps from the check that the event screen can open. */
  if (!manifest.includes('android.intent.action.INSERT')) {
    manifest = manifest.replace(
      '</manifest>',
      '    <queries>\n        <intent>\n            <action android:name="android.intent.action.INSERT" />\n'
      + '            <data android:mimeType="vnd.android.cursor.dir/event" />\n        </intent>\n'
      + '        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n</manifest>'
    );
  }
  /* The main screen must NOT be declared showWhenLocked / turnScreenOn: that left the whole program on the lock screen,
     visible and touchable, every time the tablet was locked with it open (pressed by accident in a pocket or bag). A
     bunkering warning is shown over the lock screen by MainActivity itself, only for the alarm's own launch, and only
     until the person unlocks or the screen goes off. An earlier build wrote the two attributes: take them out again. */
  manifest = manifest.replace(/(<activity\b[^>]*?android:name="[^"]*MainActivity"[^>]*?)\s+android:showWhenLocked="[^"]*"/g, '$1')
    .replace(/(<activity\b[^>]*?android:name="[^"]*MainActivity"[^>]*?)\s+android:turnScreenOn="[^"]*"/g, '$1');
  /* Android restarts the whole app (the WebView reloads: "Loading vessels…", back on the dashboard) when a
     configuration change reaches an activity that does not declare it. Capacitor's template declares most, but not
     navigation, touchscreen, density, font scale, layout direction or colour mode. A Galaxy tablet with a keyboard
     cover or pen fires those when an input box is tapped, so the app is told about them instead of restarted. */
  const WANT_CONFIG = ['orientation', 'keyboardHidden', 'keyboard', 'navigation', 'touchscreen', 'screenSize',
    'smallestScreenSize', 'screenLayout', 'uiMode', 'density', 'fontScale', 'layoutDirection', 'locale', 'colorMode'];
  manifest = manifest.replace(/android:configChanges="([^"]*)"/, (m, cur) => {
    const have = cur.split('|').filter(Boolean);
    WANT_CONFIG.forEach((f) => { if (have.indexOf(f) < 0) have.push(f); });
    return 'android:configChanges="' + have.join('|') + '"';
  });
  fs.writeFileSync(manifestPath, manifest);
}

execSync('node scripts/apply-android-icons.js', { cwd: root, stdio: 'inherit' });
execSync('node scripts/apply-android-print-bridge.js', { cwd: root, stdio: 'inherit' });

console.log(`Android release prep: versionName=${versionName} versionCode=${versionCode} (stable sideload key)`);
