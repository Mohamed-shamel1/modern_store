/// <reference types="vite/client" />

import type { ElectronBridgeContract } from '@modern-store/shared-types';

declare global {
  interface Window {
    modernStoreDesktop?: ElectronBridgeContract;
  }
}

export {};
