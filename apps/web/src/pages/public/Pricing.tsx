import { Check } from 'lucide-react'
import { useEffect } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { useMe } from '../../lib/auth'

export default function Pricing() {
  const me = useMe()
  useEffect(() => {
    document.title = `${t('site.pricing.title')} · SLOTTER`
  }, [])
  const items = [t('site.pricing.i1'), t('site.pricing.i2'), t('site.pricing.i3'), t('site.pricing.i4'), t('site.pricing.i5'), t('site.pricing.i6')]
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={t('site.pricing.title')} lead={t('site.pricing.lead')} />
      <section className="surface flex flex-col gap-6 p-6 sm:p-10" aria-labelledby="plan">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="plan" className="text-2xl text-ink">
              {t('site.pricing.planName')}
            </h2>
            <p className="text-sm text-ink-muted">{t('site.pricing.planNote')}</p>
          </div>
          <p className="font-display text-5xl text-ink">{t('site.pricing.planPrice')}</p>
        </div>
        <div>
          <h3 className="font-sans text-sm font-medium text-ink-muted">{t('site.pricing.includes')}</h3>
          <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i} className="flex items-start gap-2.5 text-ink-soft">
                <Check className="mt-0.5 size-4 shrink-0 text-ink" aria-hidden />
                {i}
              </li>
            ))}
          </ul>
        </div>
        <ButtonLink to={me.data ? '/onboarding' : '/register?next=/onboarding'} variant="primary" size="lg" className="self-start">
          {t('site.pricing.cta')}
        </ButtonLink>
      </section>
      <p className="text-sm text-ink-muted">{t('site.pricing.future')}</p>
    </div>
  )
}
