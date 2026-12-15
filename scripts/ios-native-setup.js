#!/usr/bin/env node
// Applies native/ios-app/ to the generated ios/ project (not versioned). Idempotent.
// Env: WALLET_APP_ID, WALLET_APP_NAME, WALLET_RP_ID (passkey domains), WALLET_IOS_TEAM_ID.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nativeDir = path.join(root, 'native', 'ios-app');
const projectDir = path.join(root, 'ios', 'App');
const appDir = path.join(projectDir, 'App');
const pbxFile = path.join(projectDir, 'App.xcodeproj', 'project.pbxproj');
const env = process.env;
const MIN_IOS = '16.0';

if (!fs.existsSync(pbxFile)) {
  console.error('ios-native-setup: ios/ not found; run `npm run cap -- add ios` first');
  process.exit(1);
}

const read = (file) => fs.readFileSync(file, 'utf8');
const write = (file, content) => fs.writeFileSync(file, content);
const xml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const capConfig = path.join(appDir, 'capacitor.config.json');
const appId = env.WALLET_APP_ID || (fs.existsSync(capConfig) ? JSON.parse(read(capConfig)).appId : '');
if (!/^[A-Za-z0-9.-]+$/.test(appId)) {
  console.error(`ios-native-setup: invalid bundle identifier "${appId}"`);
  process.exit(1);
}

const plistFile = path.join(appDir, 'Info.plist');
let plist = read(plistFile);
if (env.WALLET_APP_NAME) {
  plist = plist.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${xml(env.WALLET_APP_NAME)}$2`);
}
if (!plist.includes('<key>CFBundleURLTypes</key>')) {
  const at = plist.lastIndexOf('</dict>');
  plist = `${plist.slice(0, at)}${read(path.join(nativeDir, 'url-types.plist')).trimEnd()}\n${plist.slice(at)}`;
}
plist = plist.replace(/<string>armv7<\/string>/, '<string>arm64</string>');
write(plistFile, plist);

// 2. Xcode build settings of the App target (the two blocks that point at App/Info.plist).
const domains = (env.WALLET_RP_ID || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
if (domains.some((d) => !/^[a-z0-9.-]+$/.test(d))) {
  console.error('ios-native-setup: WALLET_RP_ID must be host names');
  process.exit(1);
}
const team = env.WALLET_IOS_TEAM_ID || '';
if (team && !/^[A-Z0-9]{10}$/.test(team)) {
  console.error('ios-native-setup: WALLET_IOS_TEAM_ID must be the 10-character Apple team ID');
  process.exit(1);
}
let pbx = read(pbxFile)
  .replace(/IPHONEOS_DEPLOYMENT_TARGET = [0-9.]+;/g, `IPHONEOS_DEPLOYMENT_TARGET = ${MIN_IOS};`)
  .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${appId};`)
  .replace(/\n\s*CODE_SIGN_ENTITLEMENTS = [^;]+;/g, '')
  .replace(/\n\s*DEVELOPMENT_TEAM = [^;]+;/g, '');
pbx = pbx.replace(/(\n(\s*)INFOPLIST_FILE = App\/Info\.plist;)/g, (match, line, indent) => {
  let extra = '';
  if (domains.length) extra += `\n${indent}CODE_SIGN_ENTITLEMENTS = App/App.entitlements;`;
  if (team) extra += `\n${indent}DEVELOPMENT_TEAM = ${team};`;
  return line + extra;
});
write(pbxFile, pbx);

const podfile = path.join(projectDir, 'Podfile');
write(podfile, read(podfile).replace(/platform :ios, '[0-9.]+'/, `platform :ios, '${MIN_IOS}'`));

const entitlementsFile = path.join(appDir, 'App.entitlements');
if (domains.length) {
  const entries = domains.map((d) => `\t\t<string>webcredentials:${d}</string>`).join('\n');
  write(entitlementsFile, read(path.join(nativeDir, 'App.entitlements')).replace('__DOMAINS__', entries));
} else {
  fs.rmSync(entitlementsFile, { force: true });
}

console.log(`ios-native-setup: ${appId} updated (iOS ${MIN_IOS}+${domains.length ? `, passkeys for ${domains.join(', ')}` : ', no passkey domain: set WALLET_RP_ID'}${team ? `, team ${team}` : ''})`);
