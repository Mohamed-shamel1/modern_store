import path from 'node:path';
import fs from 'node:fs';
import { fork, type ChildProcess } from 'node:child_process';
import { app, BrowserWindow, ipcMain, session } from 'electron';
import { APP_METADATA } from '@modern-store/shared-config';
import type { DesktopRuntimeInfo, SystemHealthResponse } from '@modern-store/shared-types';
import { IPC_CHANNELS } from './ipc-channels';

const API_BASE_URL =
  process.env.ERP_LOCAL_API_URL ||
  `http://${APP_METADATA.defaultApiHost}:${APP_METADATA.defaultApiPort}${APP_METADATA.apiBasePath}`;

let backendProcess: ChildProcess | null = null;

function startPackagedBackendIfNeeded(): void {
  if (process.env.ELECTRON_RENDERER_URL) {
    // In development mode, `npm run dev` manages the backend process.
    return;
  }

  const backendEntry = path.join(process.resourcesPath, 'backend', 'dist', 'index.js');
  if (!fs.existsSync(backendEntry)) {
    return;
  }

  const runtimeDataDir = path.join(app.getPath('userData'), 'runtime-data');
  backendProcess = fork(backendEntry, [], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      API_HOST: APP_METADATA.defaultApiHost,
      API_PORT: String(APP_METADATA.defaultApiPort),
      ERP_RUNTIME_DATA_DIR: runtimeDataDir,
    },
    stdio: 'ignore',
  });
}

function stopBackendProcess(): void {
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill('SIGTERM');
    backendProcess = null;
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.GET_RUNTIME_INFO, async (): Promise<DesktopRuntimeInfo> => {
    return {
      appVersion: app.getVersion(),
      platform: process.platform,
      isOfflineReady: true,
      apiBaseUrl: API_BASE_URL,
    };
  });

  ipcMain.handle(IPC_CHANNELS.CHECK_BACKEND_HEALTH, async (): Promise<SystemHealthResponse> => {
    const response = await fetch(`${API_BASE_URL}/health`);
    if (!response.ok) {
      throw new Error(`LOCAL_BACKEND_HTTP_${response.status}`);
    }
    return (await response.json()) as SystemHealthResponse;
  });
}

function configureOfflineContentSecurityPolicy(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; " +
            "script-src 'self'; " +
            "style-src 'self' 'unsafe-inline'; " +
            "font-src 'self' data:; " +
            "img-src 'self' data: blob: http://127.0.0.1:4100; " +
            "connect-src 'self' http://127.0.0.1:4100 http://127.0.0.1:5173 ws://127.0.0.1:5173;",
        ],
      },
    });
  });
}

function createMainWindow(): BrowserWindow {
  const mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1200,
    minHeight: 700,
    title: `${APP_METADATA.brandNameAr} — نظام إدارة المعدات وقطع الغيار والصيانة`,
    backgroundColor: '#111114',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  // Prevent navigation to any external untrusted origin
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    const parsed = new URL(navigationUrl);
    const isLocalDev =
      parsed.protocol === 'http:' &&
      parsed.hostname === '127.0.0.1' &&
      (parsed.port === '5173' || parsed.port === '4173');
    const isLocalFile = parsed.protocol === 'file:';

    if (!isLocalDev && !isLocalFile) {
      event.preventDefault();
    }
  });

  // Block external popups
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const devRendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (devRendererUrl) {
    void mainWindow.loadURL(devRendererUrl);
  } else {
    const indexHtmlPath = path.join(process.resourcesPath, 'frontend', 'index.html');
    void mainWindow.loadFile(indexHtmlPath);
  }

  return mainWindow;
}

void app.whenReady().then(() => {
  startPackagedBackendIfNeeded();
  configureOfflineContentSecurityPolicy();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  stopBackendProcess();
});

app.on('window-all-closed', () => {
  stopBackendProcess();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
