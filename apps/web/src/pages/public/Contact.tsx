import { CalendarClock, KeyRound, LifeBuoy } from 'lucide-react'
import { useEffect } from 'react'
import { PageHeader } from '../../components/ui/Feedback'
import { t } from '../../i18n'

/** Where platform questions go. Override with VITE_SUPPORT_URL for a self-hosted copy. */
const SUPPORT_URL = (import.meta.env.VITE_SUPPORT_URL as string | undefined) || 'https://github.com/BlendiHoxha24/SLOTTER/issues'

export default function Contact() {
  useEffect(() => {
    document.title = `${t('site.contact.title')} · SLOTTER`
  }, [])
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={t('site.contact.title')} lead={t('site.contact.lead')} />
      <ul className="flex flex-col gap-4">
        <Card icon={CalendarClock} title={t('site.contact.bookingTitle')} body={t('site.contact.bookingBody')} />
        <Card icon={LifeBuoy} title={t('site.contact.platformTitle')} body={t('site.contact.platformBody')}>
          <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">
            {t('site.contact.platformLink')}
          </a>
        </Card>
        <Card icon={KeyRound} title={t('site.contact.accountTitle')} body={t('site.contact.accountBody')} />
      </ul>
    </div>
  )
}

function Card({ icon: Icon, title, body, children }: { icon: typeof LifeBuoy; title: string; body: string; children?: React.ReactNode }) {
  return (
    <li className="surface-flat flex items-start gap-4 p-5 sm:p-6">
      <span className="well grid size-11 shrink-0 place-items-center rounded-full text-ink-soft">
        <Icon className="size-5" aria-hidden />
      </span>
      <div>
        <h2 className="text-xl text-ink">{title}</h2>
        <p className="mt-1 text-ink-soft">{body}</p>
        {children}
      </div>
    </li>
  )
}
