import { isRouteErrorResponse, Link, useRouteError } from 'react-router'
import { Logo } from '../components/brand/Logo'
import { buttonClass } from '../components/ui/Button'

export function RouteError() {
  const error = useRouteError()
  const chunkFailed = error instanceof Error && /dynamically imported module|Loading chunk/i.test(error.message)
  const title = isRouteErrorResponse(error) && error.status === 404 ? 'This page does not exist' : chunkFailed ? 'SLOTTER was updated' : 'Something broke on this page'
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center gap-5 px-6">
      <Logo />
      <h1 className="text-4xl text-ink">{title}</h1>
      <p className="text-ink-muted">{chunkFailed ? 'A newer version is available. Reload to continue.' : 'Try reloading. If it keeps happening, go back to the start page.'}</p>
      <div className="flex gap-3">
        <button type="button" className={buttonClass('primary')} onClick={() => window.location.reload()}>
          Reload
        </button>
        <Link to="/" className={buttonClass('secondary')}>
          Start page
        </Link>
      </div>
    </main>
  )
}
