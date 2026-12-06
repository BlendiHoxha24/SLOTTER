import { useEffect } from 'react'
import { PageHeader } from '../../components/ui/Feedback'
import { t } from '../../i18n'

const SECTIONS = [1, 2, 3, 4, 5] as const

export default function Privacy() {
  useEffect(() => {
    document.title = `${t('site.privacy.title')} · SLOTTER`
  }, [])
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={t('site.privacy.title')} lead={t('site.privacy.intro')} eyebrow={<span className="text-sm text-ink-muted">{t('site.privacy.updated')}</span>} />
      {SECTIONS.map((n) => (
        <section key={n} aria-labelledby={`p${n}`} className="flex flex-col gap-2">
          <h2 id={`p${n}`} className="text-2xl text-ink">
            {t(`site.privacy.s${n}Title`)}
          </h2>
          <p className="text-ink-soft">{t(`site.privacy.s${n}Body`)}</p>
        </section>
      ))}
    </div>
  )
}
