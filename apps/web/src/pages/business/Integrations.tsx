import { CalendarCheck2, Mail } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { Notice, PageHeader } from '../../components/ui/Feedback'
import { Checkbox, Toggle } from '../../components/ui/Field'
import { useToast } from '../../components/ui/Toast'
import { t, type MessageKey } from '../../i18n'
import { del, errorMessage, get, patch } from '../../lib/api'
import { dateTime } from '../../lib/format'
import { manageUrl, useBizId, useBizMutation, useIntegrations, type IntegrationsData } from './api'
import { DeliveryList } from './AppointmentDrawer'
import { ConfirmDialog, DetailRow, NoAccess, Panel, Pill, QueryView } from './ui'
import { useBizZone, useIsOwner } from './util'

const RESULT: Record<string, { tone: 'success' | 'warning' | 'error'; key: MessageKey }> = {
  connected: { tone: 'success', key: 'business.integrations.result.connected' },
  denied: { tone: 'warning', key: 'business.integrations.result.denied' },
  error: { tone: 'error', key: 'business.integrations.result.error' },
  expired: { tone: 'warning', key: 'business.integrations.result.expired' },
  missing_scope: { tone: 'warning', key: 'business.integrations.result.missing_scope' },
}

export default function Integrations() {
  const owner = useIsOwner()
  const q = useIntegrations()
  const [params, setParams] = useSearchParams()
  const result = RESULT[params.get('google') ?? '']
  if (!owner) return <NoAccess text={t('business.common.ownerOnly')} />
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('business.integrations.title')} lead={t('business.integrations.lead')} />
      {result && (
        <div className="flex flex-col gap-2">
          <Notice tone={result.tone}>{t(result.key)}</Notice>
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() =>
              setParams((p) => {
                p.delete('google')
                return p
              })
            }
          >
            {t('business.integrations.dismiss')}
          </Button>
        </div>
      )}
      <QueryView query={q}>{(d) => <Body d={d} />}</QueryView>
    </div>
  )
}

function Body({ d }: { d: IntegrationsData }) {
  const { zone } = useBizZone()
  return (
    <>
      <GooglePanel d={d} />
      <Panel id="email" title={t('business.integrations.emailTitle')}>
        <div className="flex items-start gap-3">
          <Mail className="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden />
          <div className="flex flex-col gap-1 text-sm">
            <p className="font-medium text-ink">{d.smtpAvailable ? t('business.integrations.smtpOn') : t('business.integrations.smtpOff')}</p>
            <p className="text-ink-muted">{d.smtpAvailable ? t('business.integrations.smtpOnBody') : t('business.integrations.smtpOffBody')}</p>
          </div>
        </div>
      </Panel>
      <Panel id="log" title={t('business.integrations.logTitle')} description={t('business.integrations.logLead')}>
        {d.recentDeliveries.length === 0 ? <p className="text-sm text-ink-muted">{t('business.integrations.logEmpty')}</p> : <DeliveryList items={d.recentDeliveries} zone={zone} />}
      </Panel>
    </>
  )
}

const STATUS_KEY: Record<string, MessageKey> = {
  ACTIVE: 'business.integrations.status.ACTIVE',
  REVOKED: 'business.integrations.status.REVOKED',
  ERROR: 'business.integrations.status.ERROR',
}

function GooglePanel({ d }: { d: IntegrationsData }) {
  const bid = useBizId()
  const { zone } = useBizZone()
  const toast = useToast()
  const [withGmail, setWithGmail] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const update = useBizMutation((body: { calendarSyncEnabled?: boolean; gmailEnabled?: boolean }, b) => patch(manageUrl(b, '/integrations/google'), body), { success: t('business.integrations.saved') })
  const disconnect = useBizMutation((_: void, b) => del(manageUrl(b, '/integrations/google')), { success: t('business.integrations.disconnected') })

  const connectWith = async (gmail: boolean) => {
    setConnecting(true)
    try {
      const { url } = await get<{ url: string }>(manageUrl(bid, `/integrations/google/connect?gmail=${gmail ? 1 : 0}`))
      window.location.href = url
    } catch (e) {
      toast.show(errorMessage(e), 'error')
      setConnecting(false)
    }
  }

  if (!d.googleAvailable) {
    return (
      <Panel id="google" title={t('business.integrations.googleTitle')}>
        <div className="flex items-start gap-3">
          <CalendarCheck2 className="mt-0.5 size-5 shrink-0 text-ink-muted" aria-hidden />
          <div className="flex flex-col gap-2 text-sm text-ink-soft">
            <p className="font-medium text-ink">{t('business.integrations.unavailableTitle')}</p>
            <p>{t('business.integrations.unavailableBody')}</p>
            <p className="text-ink-muted">{t('business.integrations.icsNote')}</p>
          </div>
        </div>
      </Panel>
    )
  }

  const g = d.google
  const connected = g && g.status !== 'REVOKED'
  return (
    <Panel id="google" title={t('business.integrations.googleTitle')} description={t('business.integrations.googleLead')}>
      {g && (
        <dl className="mb-4">
          <DetailRow label={t('business.integrations.statusLabel')}>
            <Pill>{t(STATUS_KEY[g.status] ?? 'business.integrations.status.ERROR')}</Pill>
          </DetailRow>
          {g.googleEmail && <DetailRow label={t('business.integrations.account')}>{g.googleEmail}</DetailRow>}
          <DetailRow label={t('business.integrations.connectedAt')}>{dateTime(g.connectedAt, zone)}</DetailRow>
          {g.lastError && (
            <DetailRow label={t('business.integrations.lastError')}>
              <span className="text-rejected">{g.lastError}</span>
            </DetailRow>
          )}
        </dl>
      )}
      {g?.status === 'ERROR' && <Notice tone="warning" className="mb-4">{t('business.integrations.errorReconnect')}</Notice>}
      {connected ? (
        <div className="flex flex-col gap-4">
          <Toggle label={t('business.integrations.calendarSync')} description={t('business.integrations.calendarSyncHint')} checked={g.calendarSyncEnabled} disabled={update.isPending} onChange={(e) => update.mutate({ calendarSyncEnabled: e.target.checked })} />
          <Toggle
            label={t('business.integrations.gmail')}
            description={g.gmailGranted ? t('business.integrations.gmailHint') : t('business.integrations.gmailNotGranted')}
            checked={g.gmailEnabled}
            disabled={update.isPending || !g.gmailGranted}
            onChange={(e) => update.mutate({ gmailEnabled: e.target.checked })}
          />
          <div className="flex flex-wrap gap-2">
            {!g.gmailGranted && (
              <Button
                loading={connecting}
                onClick={() => void connectWith(true)}
              >
                {t('business.integrations.reconnectGmail')}
              </Button>
            )}
            <Button variant="danger" onClick={() => setConfirm(true)}>
              {t('business.integrations.disconnect')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink-soft">{t('business.integrations.connectBody')}</p>
          <Checkbox className="min-h-11" label={t('business.integrations.alsoGmail')} checked={withGmail} onChange={(e) => setWithGmail(e.target.checked)} />
          <p className="text-xs text-ink-muted">{t('business.integrations.gmailVerification')}</p>
          <div>
            <Button variant="primary" loading={connecting} onClick={() => void connectWith(withGmail)}>
              {t('business.integrations.connect')}
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('business.integrations.disconnectTitle')}
        body={t('business.integrations.disconnectBody')}
        confirmLabel={t('business.integrations.disconnect')}
        danger
        loading={disconnect.isPending}
        onConfirm={() => disconnect.mutate(undefined, { onSuccess: () => setConfirm(false) })}
      />
    </Panel>
  )

}
