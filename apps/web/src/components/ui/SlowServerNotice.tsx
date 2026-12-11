import { Clock } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { t } from '../../i18n'
import { slowRequests } from '../../lib/api'

/** Shown only while a real API request has been waiting for more than a few seconds (a sleeping server). */
export function SlowServerNotice() {
  const slow = useSyncExternalStore(slowRequests.subscribe, slowRequests.isSlow)
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
      {slow && (
        <div role="status" className="surface pointer-events-auto flex max-w-md items-start gap-3 px-4 py-3 text-sm text-ink motion-safe:animate-rise">
          <Clock className="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden />
          <p>
            <span className="font-medium">{t('common.slowServer.title')}</span>
            <span className="block text-ink-muted">{t('common.slowServer.body')}</span>
          </p>
        </div>
      )}
    </div>
  )
}
