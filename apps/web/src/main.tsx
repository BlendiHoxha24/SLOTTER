import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { SlowServerNotice } from './components/ui/SlowServerNotice'
import { ToastProvider } from './components/ui/Toast'
import { setLocale } from './i18n'
import { queryClient } from './lib/queryClient'
import { createRouter } from './router'
import './index.css'

setLocale('en')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RouterProvider router={createRouter()} />
        <SlowServerNotice />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
