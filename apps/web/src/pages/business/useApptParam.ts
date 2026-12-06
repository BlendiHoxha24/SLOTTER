import { useSearchParams } from 'react-router'

/** Opens the drawer from anywhere via `?appt=<id>` in the URL (so it can be linked to). */
export function useApptParam() {
  const [params, setParams] = useSearchParams()
  const id = params.get('appt')
  const open = (aid: string) =>
    setParams(
      (p) => {
        p.set('appt', aid)
        return p
      },
      { preventScrollReset: true },
    )
  const close = () =>
    setParams(
      (p) => {
        p.delete('appt')
        return p
      },
      { preventScrollReset: true },
    )
  return { id, open, close }
}
