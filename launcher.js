import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const APP_MODE = process.env.PAYAM_APP_MODE === '1';

const DATA_DIR = process.env.PAYAM_DATA_DIR
  ? path.resolve(APP_ROOT, process.env.PAYAM_DATA_DIR)
  : (APP_MODE || IS_MAC)
    ? path.join(os.homedir(), 'Library', 'Application Support', 'Payam')
    : path.join(APP_ROOT, 'data');

const LOG_DIR = path.join(DATA_DIR, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'launcher.log');
const SERVER_LOG = path.join(LOG_DIR, 'server.log');
const RUNTIME_FILE = path.join(DATA_DIR, 'runtime.json');
const LOCK_FILE = path.join(DATA_DIR, '.launcher.lock');

const PORT_MIN = Number(process.env.PAYAM_PORT_MIN) || 3000;
const PORT_MAX = Number(process.env.PAYAM_PORT_MAX) || 3010;
const FORCED_PORT = process.env.PAYAM_PORT ? Number(process.env.PAYAM_PORT) : null;
const OPEN_BROWSER = process.env.PAYAM_OPEN_BROWSER !== '0';
const START_TIMEOUT = 20000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, `${line}\n`);
  } catch {
    // logging must never prevent the app from starting
  }
}

function sameDataDir(value) {
  if (!value) return false;
  try {
    return path.resolve(value) === path.resolve(DATA_DIR);
  } catch {
    return false;
  }
}

function showError(message) {
  log(`ERROR: ${message}`);
  if (!IS_MAC) return;
  const escaped = String(message)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
  try {
    spawn('osascript', ['-e', `display dialog "${escaped}" buttons {"باشه"} default button 1 with title "پایام"`], { stdio: 'ignore' });
  } catch {
    // dialog is best effort
  }
}

async function health(port, timeout = 700) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.app === 'payam' ? data : null;
  } catch {
    return null;
  }
}

async function findExisting() {
  try {
    const runtime = JSON.parse(await fsp.readFile(RUNTIME_FILE, 'utf8'));
    if (runtime?.port) {
      const info = await health(runtime.port);
      if (info && sameDataDir(info.dataDir)) return { port: runtime.port, info };
    }
  } catch {
    // no runtime file
  }
  const ports = FORCED_PORT ? [FORCED_PORT] : Array.from({ length: PORT_MAX - PORT_MIN + 1 }, (_, index) => PORT_MIN + index);
  for (const port of ports) {
    const info = await health(port, 350);
    if (info && sameDataDir(info.dataDir)) return { port, info };
  }
  return null;
}

function openUrl(url) {
  if (!OPEN_BROWSER) {
    log(`browser disabled (PAYAM_OPEN_BROWSER=0); URL: ${url}`);
    return;
  }
  const command = IS_MAC ? 'open' : IS_WIN ? 'cmd' : 'xdg-open';
  const args = IS_WIN ? ['/c', 'start', '', url] : [url];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', (error) => showError(`مرورگر باز نشد. آدرس را دستی باز کنید:\n${url}\n${error.message}`));
  child.unref();
  log(`browser opened: ${url}`);
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen({ port, host: '127.0.0.1', exclusive: true });
  });
}

async function choosePort() {
  if (FORCED_PORT) {
    const info = await health(FORCED_PORT);
    if (info) {
      if (sameDataDir(info.dataDir)) return { port: FORCED_PORT, existing: true };
      throw new Error(`پورت ${FORCED_PORT} توسط برنامه دیگری استفاده می‌شود`);
    }
    if (!(await isPortFree(FORCED_PORT))) throw new Error(`پورت ${FORCED_PORT} آزاد نیست`);
    return { port: FORCED_PORT, existing: false };
  }
  for (let port = PORT_MIN; port <= PORT_MAX; port += 1) {
    const info = await health(port, 300);
    if (info) {
      if (sameDataDir(info.dataDir)) return { port, existing: true };
      continue;
    }
    if (await isPortFree(port)) return { port, existing: false };
  }
  throw new Error('هیچ پورت آزادی پیدا نشد');
}

function processAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fsp.open(LOCK_FILE, 'wx');
      await handle.writeFile(String(process.pid));
      await handle.close();
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const pid = Number((await fsp.readFile(LOCK_FILE, 'utf8').catch(() => '')).trim());
      if (pid && processAlive(pid)) {
        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          const existing = await findExisting();
          if (existing) {
            openUrl(`http://127.0.0.1:${existing.port}`);
            log('existing instance detected through lock; opening it');
            return false;
          }
          await sleep(300);
        }
        throw new Error('پایام در حال اجراست؛ چند لحظه بعد دوباره تلاش کنید.');
      }
      await fsp.rm(LOCK_FILE, { force: true });
    }
  }
  throw new Error('قفل اجرای برنامه باز نشد');
}

async function releaseLock() {
  try {
    const content = await fsp.readFile(LOCK_FILE, 'utf8').catch(() => '');
    if (Number(content.trim()) === process.pid) await fsp.rm(LOCK_FILE, { force: true });
  } catch {
    // ignore
  }
}

async function writeRuntime(info) {
  await fsp.writeFile(RUNTIME_FILE, JSON.stringify(info, null, 2));
}

async function clearRuntime() {
  try {
    const runtime = JSON.parse(await fsp.readFile(RUNTIME_FILE, 'utf8'));
    if (runtime.launcherPid === process.pid) await fsp.rm(RUNTIME_FILE, { force: true });
  } catch {
    // ignore
  }
}

async function main() {
  await fsp.mkdir(LOG_DIR, { recursive: true });
  log(`Payam launcher starting; data=${DATA_DIR}; platform=${process.platform}; node=${process.version}`);

  const existing = await findExisting();
  if (existing) {
    const url = `http://127.0.0.1:${existing.port}`;
    log(`existing instance on ${url}; opening it`);
    openUrl(url);
    return;
  }

  if (!(await acquireLock())) return;

  try {
    const again = await findExisting();
    if (again) {
      openUrl(`http://127.0.0.1:${again.port}`);
      await releaseLock();
      return;
    }

    const chosen = await choosePort();
    if (chosen.existing) {
      openUrl(`http://127.0.0.1:${chosen.port}`);
      await releaseLock();
      return;
    }
    const port = chosen.port;
    const url = `http://127.0.0.1:${port}`;
    const serverEntry = path.join(APP_ROOT, 'server', 'index.js');
    if (!fs.existsSync(serverEntry)) throw new Error('فایل‌های برنامه پیدا نشدند');

    const output = fs.openSync(SERVER_LOG, 'a');
    fs.writeSync(output, `\n--- start ${new Date().toISOString()} port=${port} ---\n`);
    const child = spawn(process.execPath, [serverEntry], {
      cwd: APP_ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        PAYAM_DATA_DIR: DATA_DIR,
        PAYAM_PARENT_PID: String(process.pid),
        NODE_ENV: 'production',
      },
      stdio: ['ignore', output, output],
    });

    let shuttingDown = false;
    const stop = (reason) => {
      if (shuttingDown) return;
      shuttingDown = true;
      log(`stopping (${reason})`);
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
      }, 2500).unref();
      sleep(400).then(async () => {
        await clearRuntime();
        await releaseLock();
        process.exit(0);
      });
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
    process.on('SIGHUP', () => stop('SIGHUP'));
    child.on('exit', (code, signal) => {
      log(`server exited code=${code} signal=${signal}`);
      clearRuntime().finally(async () => {
        await releaseLock();
        if (!shuttingDown && code && code !== 0) {
          showError(`سرور پایام متوقف شد (کد ${code}). فایل گزارش:\n${SERVER_LOG}`);
        }
        process.exit(code ?? 0);
      });
    });

    let info = null;
    const started = Date.now();
    while (Date.now() - started < START_TIMEOUT) {
      if (child.exitCode !== null) break;
      info = await health(port, 900);
      if (info?.ok) break;
      await sleep(250);
    }
    if (!info?.ok) {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      throw new Error(`سرور در ${Math.round(START_TIMEOUT / 1000)} ثانیه بالا نیامد. گزارش:\n${SERVER_LOG}`);
    }

    await writeRuntime({
      app: 'payam',
      version: info.version || '1.0.0',
      port,
      url,
      launcherPid: process.pid,
      serverPid: child.pid,
      dataDir: DATA_DIR,
      startedAt: new Date().toISOString(),
    });
    log(`server ready on ${url}`);
    openUrl(url);
  } catch (error) {
    showError(error.message || String(error));
    await releaseLock();
    await clearRuntime();
    process.exit(1);
  }
}

main().catch(async (error) => {
  showError(error.message || String(error));
  await releaseLock().catch(() => {});
  process.exit(1);
});
