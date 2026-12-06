import { CalendarRange, ShieldCheck, SlidersHorizontal, Users, Bell, NotebookPen } from 'lucide-react'
import { useEffect } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { PageHeader } from '../../components/ui/Feedback'
import { t } from '../../i18n'
import { useMe } from '../../lib/auth'

export default function ForBusiness() {
  const me = useMe()
  useEffect(() => {
    document.title = `${t('common.nav.forBusiness')} · SLOTTER`
  }, [])
  const start = me.data ? '/onboarding' : '/register?next=/onboarding'
  const features = [
    { icon: ShieldCheck, title: t('site.forBusiness.f1Title'), body: t('site.forBusiness.f1Body') },
    { icon: Users, title: t('site.forBusiness.f2Title'), body: t('site.forBusiness.f2Body') },
    { icon: SlidersHorizontal, title: t('site.forBusiness.f3Title'), body: t('site.forBusiness.f3Body') },
    { icon: CalendarRange, title: t('site.forBusiness.f4Title'), body: t('site.forBusiness.f4Body') },
    { icon: NotebookPen, title: t('site.forBusiness.f5Title'), body: t('site.forBusiness.f5Body') },
    { icon: Bell, title: t('site.forBusiness.f6Title'), body: t('site.forBusiness.f6Body') },
  ]
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader
        title={t('site.forBusiness.title')}
        lead={t('site.forBusiness.lead')}
        actions={
          <ButtonLink to={start} variant="primary" size="lg">
            {me.data ? t('site.forBusiness.start') : t('site.forBusiness.signedOutStart')}
          </ButtonLink>
        }
      />
      <section aria-labelledby="features">
        <h2 id="features" className="text-3xl text-ink">
          {t('site.forBusiness.featuresTitle')}
        </h2>
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <li key={f.title} className="surface-flat flex flex-col gap-3 p-6">
              <span className="well grid size-11 place-items-center rounded-full text-ink-soft">
                <f.icon className="size-5" aria-hidden />
              </span>
              <h3 className="text-xl text-ink">{f.title}</h3>
              <p className="text-ink-soft">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="steps" className="surface grid gap-6 p-6 sm:p-10 lg:grid-cols-[1fr_1.3fr]">
        <div className="flex flex-col gap-3">
          <h2 id="steps" className="text-3xl text-ink">
            {t('site.forBusiness.stepsTitle')}
          </h2>
          <p className="text-ink-soft">{t('site.forBusiness.honest')}</p>
        </div>
        <ol className="flex flex-col gap-4">
          {[t('site.forBusiness.s1'), t('site.forBusiness.s2'), t('site.forBusiness.s3')].map((s, i) => (
            <li key={s} className="flex items-start gap-4">
              <span className="well tabular grid size-9 shrink-0 place-items-center rounded-full text-sm text-ink-soft">{i + 1}</span>
              <p className="pt-1.5 text-ink">{s}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
