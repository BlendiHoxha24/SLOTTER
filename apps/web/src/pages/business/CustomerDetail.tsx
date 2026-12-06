import { ArrowLeft, Mail, Phone } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { Button, ButtonLink } from '../../components/ui/Button'
import { Notice, PageHeader } from '../../components/ui/Feedback'
import { TextArea } from '../../components/ui/Field'
import { t } from '../../i18n'
import { patch } from '../../lib/api'
import { longDate } from '../../lib/format'
import { manageUrl, useBizId, useBizMutation, useCustomer, type CustomerDetailData } from './api'
import { AppointmentDrawer } from './AppointmentDrawer'
import { AppointmentItem } from './AppointmentItem'
import { DetailRow, Panel, QueryView } from './ui'
import { useApptParam } from './useApptParam'
import { isNotFound, useBizZone } from './util'

export default function CustomerDetail() {
  const { userId = '' } = useParams()
  const bid = useBizId()
  const q = useCustomer(userId)
  const appt = useApptParam()
  return (
    <div className="flex flex-col gap-5">
      <div>
        <ButtonLink to={`/biz/${bid}/customers`} variant="ghost" size="sm" icon={<ArrowLeft className="size-4" aria-hidden />}>
          {t('business.customers.back')}
        </ButtonLink>
      </div>
      {q.isError && isNotFound(q.error) ? (
        <Notice tone="warning">{t('business.customers.notFound')}</Notice>
      ) : (
        <QueryView query={q} forbiddenText={t('business.customers.forbidden')}>
          {(c) => <Detail c={c} onOpen={appt.open} />}
        </QueryView>
      )}
      <AppointmentDrawer id={appt.id} onClose={appt.close} />
    </div>
  )
}

function Detail({ c, onOpen }: { c: CustomerDetailData; onOpen: (id: string) => void }) {
  const { zone } = useBizZone()
  return (
    <>
      <PageHeader title={c.name} lead={t('business.customers.since', { date: longDate(c.firstBookedAt, zone) })} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-5">
          <Panel id="contact" title={t('business.customers.contact')}>
            <dl>
              <DetailRow label={t('business.customers.email')}>
                <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline">
                  <Mail className="size-3.5" aria-hidden />
                  {c.email}
                </a>
              </DetailRow>
              <DetailRow label={t('business.customers.phone')}>
                {c.phone ? (
                  <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline">
                    <Phone className="size-3.5" aria-hidden />
                    {c.phone}
                  </a>
                ) : (
                  <span className="text-ink-muted">{t('business.customers.noPhone')}</span>
                )}
              </DetailRow>
              <DetailRow label={t('business.customers.bookingsLabel')}>
                <span className="tabular">{c.bookingsCount}</span>
              </DetailRow>
              <DetailRow label={t('business.customers.lastLabel')}>{longDate(c.lastBookedAt, zone)}</DetailRow>
            </dl>
          </Panel>
          <Panel id="note" title={t('business.customers.noteTitle')} description={t('business.customers.noteHint')}>
            <PrivateNote key={c.privateNote} userId={c.userId} saved={c.privateNote} />
          </Panel>
        </div>
        <Panel id="history" title={t('business.customers.history')}>
          {c.history.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('business.customers.noHistory')}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {c.history.map((a) => (
                <AppointmentItem key={a.id} a={a} onOpen={onOpen} />
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  )
}

function PrivateNote({ userId, saved }: { userId: string; saved: string }) {
  const [note, setNote] = useState(saved)
  const save = useBizMutation((privateNote: string, bid) => patch(manageUrl(bid, `/customers/${userId}`), { privateNote }), { success: t('business.customers.noteSaved') })
  return (
    <>
      <TextArea label={t('business.customers.noteLabel')} value={note} maxLength={2000} rows={5} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-3 flex justify-end">
        <Button variant="primary" disabled={note === saved} loading={save.isPending} onClick={() => save.mutate(note)}>
          {t('business.customers.saveNote')}
        </Button>
      </div>
    </>
  )
}
