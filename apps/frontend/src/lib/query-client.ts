import { QueryClient } from '@tanstack/react-query';

/**
 * Offline-First QueryClient Configuration:
 * `networkMode: 'always'` is mandatory because an offline Windows PC has
 * `navigator.onLine === false`, while our Express API runs locally on `127.0.0.1:4100`.
 * Without `networkMode: 'always'`, TanStack Query would pause localhost requests!
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: 'always',
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
    mutations: {
      networkMode: 'always',
    },
  },
});
