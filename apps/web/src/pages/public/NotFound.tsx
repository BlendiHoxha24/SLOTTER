import { useEffect } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { t } from '../../i18n'

export default function NotFound() {
  useEffect(() => {
    document.title = `${t('site.notFound.title')} · SLOTTER`
  }, [])
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-5 px-4 py-20 sm:px-6">
      <p className="tabular font-display text-7xl text-ink-muted" aria-hidden>
        404
      </p>
      <h1 className="text-4xl text-ink">{t('site.notFound.title')}</h1>
      <p className="text-ink-soft">{t('site.notFound.body')}</p>
      <div className="flex flex-wrap gap-3">
        <ButtonLink to="/" variant="primary">
          {t('site.notFound.home')}
        </ButtonLink>
        <ButtonLink to="/discover">{t('site.notFound.discover')}</ButtonLink>
      </div>
    </div>
  )
}
