import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(fss.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const NODE_VERSION = process.env.PAYAM_NODE_VERSION || 'v22.23.4';
const CACHE = path.join(ROOT, 'dist', '.cache');
const OUT = path.join(ROOT, 'dist', 'mac');

const ARCHS = [
  { id: 'arm64', label: 'AppleSilicon' },
  { id: 'x64', label: 'Intel' },
];

const exists = (file) => fss.existsSync(file);

function run(command, args, options = {}) {
  console.log(`> ${command} ${args.join(' ')}`);
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

async function download(url, destination) {
  if (exists(destination) && (await fs.stat(destination)).size > 1_000_000) {
    console.log(`cached ${path.basename(destination)}`);
    return;
  }
  console.log(`downloading ${url}`);
  run('curl', ['-L', '--fail', '--retry', '3', '--connect-timeout', '20', '-o', destination, url]);
}

async function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fss.createReadStream(file);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function getExpectedChecksum(fileName) {
  const response = await fetch(`https://nodejs.org/dist/${NODE_VERSION}/SHASUMS256.txt`);
  if (!response.ok) throw new Error(`cannot fetch checksums (${response.status})`);
  const text = await response.text();
  const line = text.split('\n').find((item) => item.endsWith(`  ${fileName}`));
  if (!line) throw new Error(`checksum for ${fileName} not found`);
  return line.split(/\s+/)[0];
}

function plist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Payam</string>
  <key>CFBundleDisplayName</key><string>پایام</string>
  <key>CFBundleIdentifier</key><string>ir.payam.app</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleSignature</key><string>????</string>
  <key>CFBundleExecutable</key><string>Payam</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleDevelopmentRegion</key><string>fa</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.finance</string>
  <key>LSMultipleInstancesProhibited</key><false/>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>نمایش پیام‌های وضعیت و خطای پایام</string>
  <key>NSHumanReadableCopyright</key><string>پایام — مدیریت ساختمان</string>
</dict>
</plist>
`;
}

function macReadme(label) {
  return `پایام ${VERSION} — اجرای یک‌کلیکی روی macOS (${label})

فایل بسته مخصوص این معماری است:
${label === 'AppleSilicon' ? 'Apple Silicon — M1 / M2 / M3 / M4' : 'Intel — پردازنده‌های Intel'}

مراحل اجرا:
1) فایل zip را دوبار کلیک کنید تا باز شود.
2) اگر macOS اجازه اجرا نداد (برنامه با امضای Apple توزیع نشده است):
   - روی Payam.app راست‌کلیک کنید و Open را بزنید و دوباره Open را تایید کنید.
   - یا در Terminal این دستور را اجرا کنید:
     xattr -dr com.apple.quarantine "/مسیر/Payam.app"
   - در macOS جدید: System Settings > Privacy & Security > Open Anyway
3) روی Payam.app دوبار کلیک کنید. مرورگر به‌صورت خودکار باز می‌شود.
4) در اولین اجرا داده‌های نمونه ساخته می‌شوند.

محل نگهداری داده‌ها:
~/Library/Application Support/Payam
فایل داده: db.json
نسخه‌های پشتیبان: backups
گزارش‌ها: logs

برای خروج/توقف برنامه:
Stop Payam.command را دوبار کلیک کنید.

نکات:
- Node 22 همراه برنامه است؛ نیازی به نصب Node یا npm ندارید.
- اگر پورت 3000 اشغال باشد، برنامه اولین پورت آزاد بعدی را انتخاب می‌کند.
- برای انتقال داده‌های فعلی، از تنظیمات > دانلود پشتیبان استفاده کنید و در نسخه مک بازیابی کنید.
- این نسخه unsigned است. برای توزیع به دیگران باید با Apple Developer ID امضا و notarize شود.
`;
}

async function buildArch(arch) {
  console.log(`\n=== Building macOS ${arch.label} ===`);
  const fileName = `node-${NODE_VERSION}-darwin-${arch.id}.tar.gz`;
  const tarPath = path.join(CACHE, fileName);
  await download(`https://nodejs.org/dist/${NODE_VERSION}/${fileName}`, tarPath);
  const expected = await getExpectedChecksum(fileName);
  const actual = await sha256(tarPath);
  if (expected !== actual) throw new Error(`checksum mismatch for ${fileName}`);
  console.log(`checksum ok (${actual.slice(0, 12)}…)`);

  const temp = await fs.mkdtemp(path.join(os.tmpdir(), `payam-node-${arch.id}-`));
  run('tar', ['-xzf', tarPath, '-C', temp]);
  const nodeRoot = path.join(temp, `node-${NODE_VERSION}-darwin-${arch.id}`);
  const nodeBin = path.join(nodeRoot, 'bin', 'node');
  if (!exists(nodeBin)) throw new Error('node binary not found in archive');

  const stage = path.join(OUT, `Payam-${VERSION}-macOS-${arch.label}`);
  await fs.rm(stage, { recursive: true, force: true });
  const app = path.join(stage, 'Payam.app');
  const contents = path.join(app, 'Contents');
  const macos = path.join(contents, 'MacOS');
  const resources = path.join(contents, 'Resources');
  const appDir = path.join(resources, 'app');
  await fs.mkdir(macos, { recursive: true });
  await fs.mkdir(appDir, { recursive: true });

  await fs.copyFile(nodeBin, path.join(resources, 'node'));
  await fs.chmod(path.join(resources, 'node'), 0o755);
  await fs.copyFile(path.join(nodeRoot, 'LICENSE'), path.join(resources, 'Node-LICENSE.txt')).catch(() => {});

  for (const item of ['server', 'shared', 'public', 'launcher.js', 'package.json', 'package-lock.json']) {
    await fs.cp(path.join(ROOT, item), path.join(appDir, item), { recursive: true });
  }
  await fs.cp(path.join(ROOT, 'node_modules'), path.join(appDir, 'node_modules'), {
    recursive: true,
    filter: (source) => !source.split(path.sep).includes('@fontsource'),
  });

  if (exists(path.join(ROOT, 'build', 'AppIcon.icns'))) {
    await fs.copyFile(path.join(ROOT, 'build', 'AppIcon.icns'), path.join(resources, 'AppIcon.icns'));
  }

  await fs.writeFile(path.join(contents, 'Info.plist'), plist());
  await fs.writeFile(path.join(contents, 'PkgInfo'), 'APPL????');
  await fs.writeFile(path.join(macos, 'Payam'), `#!/bin/bash
set -e
DIR="$(cd "$(dirname "$0")/../Resources" && pwd)"
export PAYAM_APP_MODE=1
exec "$DIR/node" "$DIR/app/launcher.js"
`, { mode: 0o755 });
  await fs.chmod(path.join(macos, 'Payam'), 0o755);

  await fs.writeFile(path.join(stage, 'Payam.command'), `#!/bin/bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
export PAYAM_APP_MODE=1
exec "$DIR/Payam.app/Contents/Resources/node" "$DIR/Payam.app/Contents/Resources/app/launcher.js"
`, { mode: 0o755 });
  await fs.chmod(path.join(stage, 'Payam.command'), 0o755);

  await fs.writeFile(path.join(stage, 'Stop Payam.command'), `#!/bin/bash
NODE="$(cd "$(dirname "$0")" && pwd)/Payam.app/Contents/Resources/node"
"$NODE" -e 'const fs = require("fs"); const path = require("path"); const file = path.join(process.env.HOME, "Library", "Application Support", "Payam", "runtime.json"); try { const runtime = JSON.parse(fs.readFileSync(file, "utf8")); for (const pid of [runtime.launcherPid, runtime.serverPid]) { try { process.kill(pid, "SIGTERM"); } catch {} } fs.rmSync(file, { force: true }); fs.rmSync(path.join(path.dirname(file), ".launcher.lock"), { force: true }); console.log("پایام متوقف شد."); } catch { console.log("پایام در حال اجرا نیست."); }'
sleep 1
`, { mode: 0o755 });
  await fs.chmod(path.join(stage, 'Stop Payam.command'), 0o755);

  await fs.writeFile(path.join(stage, 'README-MAC.txt'), macReadme(arch.label));
  await fs.chmod(stage, 0o755);

  const zipName = `Payam-${VERSION}-macOS-${arch.label}.zip`;
  const zipPath = path.join(OUT, zipName);
  await fs.rm(zipPath, { force: true });
  run('zip', ['-qry', zipPath, 'Payam.app', 'Payam.command', 'Stop Payam.command', 'README-MAC.txt'], { cwd: stage });

  const [size, hash] = await Promise.all([fs.stat(zipPath), sha256(zipPath)]);
  console.log(`\n${zipName}`);
  console.log(`  size: ${(size.size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`  sha256: ${hash}`);
  await fs.rm(temp, { recursive: true, force: true });
  return { zipPath, zipName, size: size.size, hash, stage };
}

async function main() {
  await fs.mkdir(CACHE, { recursive: true });
  await fs.mkdir(OUT, { recursive: true });
  if (!exists(path.join(ROOT, 'node_modules', 'express'))) {
    throw new Error('node_modules/express is missing; run npm install first');
  }
  if (!exists(path.join(ROOT, 'build', 'AppIcon.icns'))) {
    console.warn('warning: build/AppIcon.icns not found; the app will use a generic icon');
  }
  const results = [];
  for (const arch of ARCHS) results.push(await buildArch(arch));
  const manifest = results.map(({ zipName, size, hash }) => ({ file: zipName, bytes: size, sha256: hash }));
  await fs.writeFile(path.join(OUT, 'SHA256SUMS.txt'), manifest.map((item) => `${item.sha256}  ${item.file}`).join('\n') + '\n');
  console.log('\nCreated:');
  for (const item of manifest) console.log(`  dist/mac/${item.file}`);
  console.log('  dist/mac/SHA256SUMS.txt');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
