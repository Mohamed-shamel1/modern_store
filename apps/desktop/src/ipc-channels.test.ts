import { describe, expect, it } from 'vitest';
import { IPC_CHANNELS, isAllowedIpcChannel } from './ipc-channels';

describe('Electron Preload IPC channel allow-list', () => {
  it('allows only explicitly declared system channels', () => {
    expect(isAllowedIpcChannel(IPC_CHANNELS.GET_RUNTIME_INFO)).toBe(true);
    expect(isAllowedIpcChannel(IPC_CHANNELS.CHECK_BACKEND_HEALTH)).toBe(true);
  });

  it('rejects arbitrary shell or filesystem channels', () => {
    expect(isAllowedIpcChannel('fs:readFile')).toBe(false);
    expect(isAllowedIpcChannel('shell:exec')).toBe(false);
  });
});
