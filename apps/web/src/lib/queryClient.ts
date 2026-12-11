import { QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'

/** The app's single query cache. Exported so route loaders can start requests before a page's code has loaded. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Retry network/5xx (e.g. a sleeping free-tier server waking up), never 4xx.
      retry: (count, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && count < 3,
      retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
    },
  },
})
