import { ChevronDown } from 'lucide-react'
import { useEffect } from 'react'
import { PageHeader } from '../../components/ui/Feedback'
import { t } from '../../i18n'

const KEYS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export default function Faq() {
  useEffect(() => {
    document.title = `${t('site.faq.title')} · SLOTTER`
  }, [])
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={t('site.faq.title')} />
      <div className="flex flex-col gap-3">
        {KEYS.map((n) => (
          <details key={n} className="surface-flat group p-0 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-[var(--radius-lg)] px-5 py-4 font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-600">
              {t(`site.faq.items.q${n}`)}
              <ChevronDown className="size-5 shrink-0 text-ink-muted transition-transform duration-200 group-open:rotate-180" aria-hidden />
            </summary>
            <p className="px-5 pb-5 text-ink-soft">{t(`site.faq.items.a${n}`)}</p>
          </details>
        ))}
      </div>
    </div>
  )
}
