import { CheckCircle2, AlertTriangle, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

interface ToastItem {
  id: number
  tone: 'success' | 'error'
  text: string
}

const Ctx = createContext<{ show: (text: string, tone?: ToastItem['tone']) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const dismiss = useCallback((id: number) => setItems((all) => all.filter((i) => i.id !== id)), [])
  const show = useCallback(
    (text: string, tone: ToastItem['tone'] = 'success') => {
      const id = Date.now() + Math.random()
      setItems((all) => [...all.slice(-2), { id, tone, text }])
      setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4000)
    },
    [dismiss],
  )
  const value = useMemo(() => ({ show }), [show])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((i) => (
          <div key={i.id} role={i.tone === 'error' ? 'alert' : 'status'} className={cn('surface pointer-events-auto flex max-w-md items-center gap-3 px-4 py-3 text-sm motion-safe:animate-rise', i.tone === 'error' ? 'text-rejected' : 'text-ink')}>
            {i.tone === 'error' ? <AlertTriangle className="size-5 shrink-0" aria-hidden /> : <CheckCircle2 className="size-5 shrink-0 text-confirmed" aria-hidden />}
            <span>{i.text}</span>
            <button type="button" onClick={() => dismiss(i.id)} className="ml-1 rounded-full p-1 text-ink-muted hover:text-ink" aria-label="Dismiss">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast outside ToastProvider')
  return ctx
}
