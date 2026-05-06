import { spawn } from 'child_process';
import { createReadStream, existsSync, mkdirSync, rmSync } from 'fs';
import { copyFile, readFile, stat } from 'fs/promises';
import { createServer, type Server } from 'http';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import type { RenderSettings } from './renderer.js';

type BrowserRenderPatch = Partial<{ progress: number }>;

type BrowserProgress = {
  framesEncoded?: number;
  totalFrames?: number;
  phase?: 'preparing' | 'preroll' | 'rendering' | 'audio' | 'finalizing';
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function contentTypeFor(pathname: string): string {
  const ext = extname(pathname).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js') return 'text/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.wasm') return 'application/wasm';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

function imageMimeTypeFor(pathname: string): string {
  const ext = extname(pathname).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

async function prepareSettingsForBrowser(settings: RenderSettings): Promise<RenderSettings> {
  const layers = await Promise.all(settings.layers.map(async (layer) => {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) return layer;
    if (/^(data:|blob:|https?:\/\/|\/)/i.test(layer.imageDataUrl) && !existsSync(layer.imageDataUrl)) {
      return layer;
    }
    if (!existsSync(layer.imageDataUrl)) return layer;

    const bytes = await readFile(layer.imageDataUrl);
    const mime = imageMimeTypeFor(layer.imageDataUrl);
    return {
      ...layer,
      imageDataUrl: `data:${mime};base64,${bytes.toString('base64')}`,
    };
  }));

  return { ...settings, layers };
}

function resolveBrowserRenderDistDir(): string {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const explicit = process.env.BROWSER_RENDER_DIST_DIR?.trim();
  const candidates = [
    explicit ? resolve(explicit) : null,
    resolve(process.cwd(), 'frontend', 'dist'),
    resolve(process.cwd(), '..', 'frontend', 'dist'),
    resolve(moduleDir, '..', '..', '..', 'frontend', 'dist'),
    resolve(moduleDir, '..', '..', '..', '..', '..', 'frontend', 'dist'),
  ].filter((v): v is string => Boolean(v));

  const found = candidates.find((dir) => existsSync(join(dir, 'browser-render-host.html')));
  if (!found) {
    throw new Error(
      'Browser render host not found. Run `npm --prefix frontend run build` or set BROWSER_RENDER_DIST_DIR.',
    );
  }
  return found;
}

async function startStaticHost(distDir: string): Promise<{ url: string; server: Server }> {
  const root = resolve(distDir);
  const server = createServer((req, res) => {
    void (async () => {
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const requestPath = url.pathname === '/' ? '/browser-render-host.html' : decodeURIComponent(url.pathname);
        const filePath = resolve(root, `.${requestPath}`);
        const rel = relative(root, filePath);
        if (rel.startsWith('..') || isAbsolute(rel)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        const info = await stat(filePath);
        if (!info.isFile()) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        res.writeHead(200, { 'Content-Type': contentTypeFor(filePath) });
        createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    })();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => resolveListen());
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Failed to bind browser render static host');
  }

  return {
    url: `http://127.0.0.1:${address.port}/browser-render-host.html`,
    server,
  };
}

async function importChromium(): Promise<unknown> {
  const dynamicImport = new Function('specifier', 'return import(specifier)') as (
    specifier: string,
  ) => Promise<{ chromium?: unknown }>;
  const mod = await dynamicImport('playwright');
  if (!mod.chromium) throw new Error('Playwright chromium launcher is unavailable');
  return mod.chromium;
}

function browserExecutableCandidates(): string[] {
  return [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ];
}

function browserInstallHint(): string {
  return [
    'Browser renderer requires a Chromium-compatible browser on the server.',
    'Install the bundled Playwright browser with `npx playwright install chromium`.',
    'On bare Linux hosts you may need `npx playwright install --with-deps chromium`.',
    'Alternatively install system Chrome/Chromium and set BROWSER_RENDER_EXECUTABLE_PATH.',
  ].join(' ');
}

async function launchChromium(
  chromium: {
    launch: (options: Record<string, unknown>) => Promise<{
      newContext: (options: Record<string, unknown>) => Promise<{
        newPage: () => Promise<{
          goto: (url: string, options: Record<string, unknown>) => Promise<unknown>;
          waitForFunction: (fn: () => boolean, options: Record<string, unknown>) => Promise<unknown>;
          waitForEvent: (event: string, options: Record<string, unknown>) => Promise<{
            suggestedFilename: () => string;
            saveAs: (path: string) => Promise<void>;
          }>;
          evaluate: <T>(fn: (...args: unknown[]) => T | Promise<T>, arg?: unknown) => Promise<T>;
        }>;
        close: () => Promise<void>;
      }>;
      close: () => Promise<void>;
    }>;
  },
): Promise<{
  newContext: (options: Record<string, unknown>) => Promise<{
    newPage: () => Promise<{
      goto: (url: string, options: Record<string, unknown>) => Promise<unknown>;
      waitForFunction: (fn: () => boolean, options: Record<string, unknown>) => Promise<unknown>;
      waitForEvent: (event: string, options: Record<string, unknown>) => Promise<{
        suggestedFilename: () => string;
        saveAs: (path: string) => Promise<void>;
      }>;
      evaluate: <T>(fn: (...args: unknown[]) => T | Promise<T>, arg?: unknown) => Promise<T>;
    }>;
    close: () => Promise<void>;
  }>;
  close: () => Promise<void>;
}> {
  const baseOptions = {
    headless: true,
    args: ['--disable-dev-shm-usage', '--no-sandbox'],
  };
  const executablePath = process.env.BROWSER_RENDER_EXECUTABLE_PATH?.trim();
  if (executablePath) {
    return chromium.launch({ ...baseOptions, executablePath });
  }

  const configuredChannel = process.env.BROWSER_RENDER_CHROME_CHANNEL?.trim();
  if (configuredChannel) {
    return chromium.launch({ ...baseOptions, channel: configuredChannel });
  }

  try {
    return await chromium.launch(baseOptions);
  } catch (firstErr) {
    const fallbackChannels = ['chrome', 'msedge', 'chromium'];
    for (const channel of fallbackChannels) {
      try {
        return await chromium.launch({ ...baseOptions, channel });
      } catch {
        // Try the next installed browser channel.
      }
    }
    for (const candidate of browserExecutableCandidates()) {
      if (!existsSync(candidate)) continue;
      try {
        return await chromium.launch({ ...baseOptions, executablePath: candidate });
      } catch {
        // Try the next common executable path.
      }
    }
    throw new Error(`Browser render unavailable: ${browserInstallHint()} Original error: ${String(firstErr)}`);
  }
}

function mapBrowserProgress(progress: BrowserProgress | null | undefined): number {
  if (!progress) return 2;
  if (progress.phase === 'audio') return 93;
  if (progress.phase === 'finalizing') return 96;
  if (progress.phase === 'rendering' && progress.totalFrames && progress.totalFrames > 0) {
    return Math.max(5, Math.min(92, Math.round(5 + 85 * (progress.framesEncoded ?? 0) / progress.totalFrames)));
  }
  if (progress.phase === 'preroll' && progress.totalFrames && progress.totalFrames > 0) {
    return Math.max(3, Math.min(8, Math.round(3 + 5 * (progress.framesEncoded ?? 0) / progress.totalFrames)));
  }
  return 3;
}

async function runFfmpeg(args: string[]): Promise<void> {
  await new Promise<void>((resolveRun, rejectRun) => {
    const proc = spawn(config.ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    proc.on('error', (err) => rejectRun(new Error(`FFmpeg error: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolveRun();
      else rejectRun(new Error(`FFmpeg exited with code ${code}: ${stderr}`));
    });
  });
}

async function normalizeBrowserOutput(inputPath: string, outputPath: string, settings: RenderSettings): Promise<void> {
  if (extname(inputPath).toLowerCase() === '.mp4') {
    await copyFile(inputPath, outputPath);
    return;
  }

  await runFfmpeg([
    '-y',
    '-i', inputPath,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-pix_fmt', 'yuv420p',
    '-b:v', `${settings.videoBitrate}`,
    '-c:a', 'aac',
    '-b:a', '192k',
    outputPath,
  ]);
}

export async function runBrowserRenderJob(
  jobId: string,
  audioFilePath: string,
  settings: RenderSettings,
  outputPath: string,
  signal?: AbortSignal,
  options?: { onUpdate?: (patch: BrowserRenderPatch) => void },
): Promise<void> {
  const emitUpdate = (patch: BrowserRenderPatch) => options?.onUpdate?.(patch);
  const checkCancelled = () => {
    if (signal?.aborted) throw new Error('cancelled');
  };

  mkdirSync(dirname(outputPath), { recursive: true });
  emitUpdate({ progress: 1 });

  const audioBase64 = (await readFile(audioFilePath)).toString('base64');
  const browserSettings = await prepareSettingsForBrowser(settings);
  checkCancelled();

  const staticHost = process.env.BROWSER_RENDER_HOST_URL?.trim()
    ? null
    : await startStaticHost(resolveBrowserRenderDistDir());
  const hostUrl = process.env.BROWSER_RENDER_HOST_URL?.trim() || staticHost!.url;

  let browser: { close: () => Promise<void> } | null = null;
  let context: { close: () => Promise<void> } | null = null;
  let downloadedPath: string | null = null;

  try {
    const chromium = await importChromium() as {
      launch: (options: Record<string, unknown>) => Promise<{
        newContext: (options: Record<string, unknown>) => Promise<{
          newPage: () => Promise<{
            goto: (url: string, options: Record<string, unknown>) => Promise<unknown>;
            waitForFunction: (fn: () => boolean, options: Record<string, unknown>) => Promise<unknown>;
            waitForEvent: (event: string, options: Record<string, unknown>) => Promise<{
              suggestedFilename: () => string;
              saveAs: (path: string) => Promise<void>;
            }>;
            evaluate: <T>(fn: (...args: unknown[]) => T | Promise<T>, arg?: unknown) => Promise<T>;
          }>;
          close: () => Promise<void>;
        }>;
        close: () => Promise<void>;
      }>;
    };

    const launchedBrowser = await launchChromium(chromium);
    browser = launchedBrowser;
    const browserContext = await launchedBrowser.newContext({
      acceptDownloads: true,
      viewport: { width: 1280, height: 720 },
    });
    context = browserContext;
    const page = await browserContext.newPage();

    const abortBrowserRender = () => {
      void page.evaluate(() => {
        const browserWindow = globalThis as unknown as {
          cancelVisiomusonBrowserRender?: () => void;
        };
        browserWindow.cancelVisiomusonBrowserRender?.();
      }).catch(() => undefined);
    };
    signal?.addEventListener('abort', abortBrowserRender, { once: true });

    await page.goto(hostUrl, { waitUntil: 'networkidle', timeout: 60_000 });
    await page.waitForFunction(() => {
      const browserWindow = globalThis as unknown as {
        runVisiomusonBrowserRender?: unknown;
      };
      return typeof browserWindow.runVisiomusonBrowserRender === 'function';
    }, { timeout: 60_000 });
    checkCancelled();

    const downloadPromise = page.waitForEvent('download', { timeout: 0 });
    const renderPromise = page.evaluate(
      async (payload) => {
        const browserWindow = globalThis as unknown as {
          runVisiomusonBrowserRender?: (payload: unknown) => Promise<void>;
        };
        if (!browserWindow.runVisiomusonBrowserRender) {
          throw new Error('Browser render host is not ready');
        }
        await browserWindow.runVisiomusonBrowserRender(payload);
      },
      {
        audioBase64,
        audioName: `input${extname(audioFilePath) || '.bin'}`,
        audioType: 'audio/mpeg',
        outputFileName: `${jobId}.mp4`,
        settings: browserSettings,
      },
    );

    let settled = false;
    const settledRender = renderPromise.finally(() => {
      settled = true;
    });

    while (!settled) {
      checkCancelled();
      const progress = await page.evaluate(() => {
        const browserWindow = globalThis as unknown as {
          __VISIOMUSON_BROWSER_RENDER_PROGRESS__?: BrowserProgress;
        };
        return browserWindow.__VISIOMUSON_BROWSER_RENDER_PROGRESS__ ?? null;
      })
        .catch(() => null);
      emitUpdate({ progress: mapBrowserProgress(progress as BrowserProgress | null) });
      await Promise.race([settledRender.catch(() => undefined), sleep(1000)]);
    }

    await settledRender;
    const download = await downloadPromise;
    downloadedPath = join(dirname(outputPath), `browser-output${extname(download.suggestedFilename()) || '.bin'}`);
    await download.saveAs(downloadedPath);
    emitUpdate({ progress: 97 });

    await normalizeBrowserOutput(downloadedPath, outputPath, settings);
    emitUpdate({ progress: 99 });
  } finally {
    if (downloadedPath) {
      try { rmSync(downloadedPath, { force: true }); } catch { /* ignore */ }
    }
    if (context) {
      try { await context.close(); } catch { /* ignore */ }
    }
    if (browser) {
      try { await browser.close(); } catch { /* ignore */ }
    }
    if (staticHost) {
      await new Promise<void>((resolveClose) => staticHost.server.close(() => resolveClose()));
    }
  }
}
