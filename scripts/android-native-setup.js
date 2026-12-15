#!/usr/bin/env node
// Applies native/android-app/ to the generated android/ project (not versioned). Idempotent.
// Env: WALLET_APP_ID, WALLET_APP_NAME, WALLET_WEBAUTHN=1 (implied by WALLET_APP_URL).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nativeDir = path.join(root, 'native', 'android-app');
const appDir = path.join(root, 'android', 'app');
const mainDir = path.join(appDir, 'src', 'main');
const env = process.env;

if (!fs.existsSync(mainDir)) {
  console.error('android-native-setup: android/ not found; run `npx cap add android` first');
  process.exit(1);
}

const read = (file) => fs.readFileSync(file, 'utf8');
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const gradleFile = path.join(appDir, 'build.gradle');
const packageName = /namespace\s+"([^"]+)"/.exec(read(gradleFile))?.[1];
if (!packageName) {
  console.error('android-native-setup: no namespace in android/app/build.gradle');
  process.exit(1);
}
if (env.WALLET_APP_ID && env.WALLET_APP_ID !== packageName) {
  console.error(`android-native-setup: android/ is ${packageName}, not ${env.WALLET_APP_ID}; recreate it with that appId`);
  process.exit(1);
}

// WALLET_DEV_CA + WALLET_DEV_CA_DOMAIN: trust a development CA for that domain (local tests only).
const rawDir = path.join(mainDir, 'res', 'raw');
let networkConfig = read(path.join(nativeDir, 'network_security_config.xml'));
fs.rmSync(path.join(rawDir, 'dev_ca.pem'), { force: true });
if (env.WALLET_DEV_CA && env.WALLET_DEV_CA_DOMAIN) {
  write(path.join(rawDir, 'dev_ca.pem'), read(env.WALLET_DEV_CA));
  const domain = env.WALLET_DEV_CA_DOMAIN.replace(/[^a-z0-9.-]/gi, '');
  networkConfig = networkConfig.replace('</network-security-config>', `    <!-- Local tests only (WALLET_DEV_CA). -->
    <domain-config cleartextTrafficPermitted="false">
        <domain includeSubdomains="true">${domain}</domain>
        <trust-anchors>
            <certificates src="@raw/dev_ca" />
        </trust-anchors>
    </domain-config>
</network-security-config>`);
  console.log(`android-native-setup: development CA trusted for ${domain} (do not ship this build)`);
}
write(path.join(mainDir, 'res', 'xml', 'network_security_config.xml'), networkConfig);

const manifestFile = path.join(mainDir, 'AndroidManifest.xml');
let manifest = read(manifestFile);
if (!manifest.includes('android:networkSecurityConfig')) {
  manifest = manifest.replace('<application', '<application\n        android:networkSecurityConfig="@xml/network_security_config"');
}
if (!manifest.includes('android:scheme="openid4vp"')) {
  const filters = read(path.join(nativeDir, 'intent-filters.xml'));
  const launcherEnd = manifest.indexOf('</intent-filter>', manifest.indexOf('android.intent.category.LAUNCHER'));
  const at = launcherEnd + '</intent-filter>'.length;
  manifest = `${manifest.slice(0, at)}\n\n${filters.trimEnd()}${manifest.slice(at)}`;
}
write(manifestFile, manifest);

if (env.WALLET_APP_NAME) {
  const stringsFile = path.join(mainDir, 'res', 'values', 'strings.xml');
  const name = env.WALLET_APP_NAME.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  write(stringsFile, read(stringsFile)
    .replace(/(<string name="app_name">)[^<]*(<\/string>)/, `$1${name}$2`)
    .replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, `$1${name}$2`));
}

const webAuthn = env.WALLET_WEBAUTHN === '1' || Boolean(env.WALLET_APP_URL);
if (webAuthn) {
  const activityFile = path.join(mainDir, 'java', ...packageName.split('.'), 'MainActivity.java');
  write(activityFile, read(path.join(nativeDir, 'MainActivity.java')).replace('__PACKAGE__', packageName));
  const variablesFile = path.join(root, 'android', 'variables.gradle');
  write(variablesFile, read(variablesFile).replace(/androidxWebkitVersion\s*=\s*'[^']*'/, "androidxWebkitVersion = '1.12.1'"));
  const gradle = read(gradleFile);
  if (!gradle.includes('androidx.webkit:webkit')) {
    write(gradleFile, gradle.replace(/dependencies\s*\{/, 'dependencies {\n    implementation "androidx.webkit:webkit:$androidxWebkitVersion"'));
  }
}

console.log(`android-native-setup: ${packageName} updated${webAuthn ? ' (WebAuthn on)' : ''}`);
