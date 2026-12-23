/**
 * Explicit allow-listed IPC channels between Electron Renderer (Preload) and Main process.
 * Arbitrary IPC channel invocation, unrestricted fs, and shell execution are prohibited.
 */
export const IPC_CHANNELS = {
  GET_RUNTIME_INFO: 'erp:system:get-runtime-info',
  CHECK_BACKEND_HEALTH: 'erp:system:check-backend-health',
} as const;

export type AllowedIpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export function isAllowedIpcChannel(channel: string): channel is AllowedIpcChannel {
  return (Object.values(IPC_CHANNELS) as string[]).includes(channel);
}
