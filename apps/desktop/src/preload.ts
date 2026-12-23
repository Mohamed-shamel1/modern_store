import { contextBridge, ipcRenderer } from 'electron';
import type {
  DesktopRuntimeInfo,
  ElectronBridgeContract,
  SystemHealthResponse,
} from '@modern-store/shared-types';
import { IPC_CHANNELS } from './ipc-channels';

/**
 * Hardened Preload Bridge:
 * - contextIsolation: true
 * - nodeIntegration: false
 * - sandbox: true
 * Exposes ONLY explicit, typed methods on `window.modernStoreDesktop`.
 */
const desktopBridge: ElectronBridgeContract = Object.freeze({
  getRuntimeInfo: (): Promise<DesktopRuntimeInfo> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_RUNTIME_INFO),
  checkBackendHealth: (): Promise<SystemHealthResponse> =>
    ipcRenderer.invoke(IPC_CHANNELS.CHECK_BACKEND_HEALTH),
});

contextBridge.exposeInMainWorld('modernStoreDesktop', desktopBridge);
