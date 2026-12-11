import type { CurrentUser } from '@slotter/shared'
import type { FetchQueryOptions, QueryKey } from '@tanstack/react-query'
import type { ComponentType } from 'react'
import { createBrowserRouter, type LoaderFunctionArgs, type RouteObject } from 'react-router'
import { meQuery, RequireAdmin, RequireAuth } from './lib/auth'
import { queryClient } from './lib/queryClient'
import { businessDetailQuery, statsQuery } from './pages/business/queries'
import { myAppointmentsQuery, notificationsQuery, scopeFrom } from './pages/customer/queries'
import { categoriesQuery, discoverParams, discoverQuery, featuredQuery, publicBusinessQuery } from './pages/public/queries'
import { PublicLayout } from './components/layout/PublicLayout'
import { RouteError } from './pages/RouteError'

/** Code-split page: the module's default export becomes the route component. */
const page = (load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
})

const authed = (load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => {
    const C = (await load()).default
    return {
      Component: () => (
        <RequireAuth>
          <C />
        </RequireAuth>
      ),
    }
  },
})

// ---------- Prefetching ----------
// React Router calls a route's static `loader` in parallel with its `lazy` page code. These loaders
// start the page's requests in the shared query cache and return at once, without awaiting them: the
// page still renders its own loading, error and empty states, but its data is already on the way
// instead of waiting for the page's code to download first. prefetchQuery skips fresh cache entries.

// Each argument is a queryOptions() object shared with the page's hook; their data types differ.
const prefetch = (...queries: { queryKey: QueryKey }[]) => {
  for (const q of queries) void queryClient.prefetchQuery(q as FetchQueryOptions)
  return null
}

/** Runs `then` once the session is known, only for a signed-in user (never sends requests that would be 401). */
const whenSignedIn = (then: (me: CurrentUser) => void) => {
  void queryClient.ensureQueryData(meQuery).then((me) => me && then(me), () => undefined)
  return null
}

const searchOf = ({ request }: LoaderFunctionArgs) => new URL(request.url).searchParams

const loaders = {
  root: () => prefetch(meQuery),
  home: () => prefetch(categoriesQuery, featuredQuery),
  discover: (a: LoaderFunctionArgs) => prefetch(categoriesQuery, discoverQuery(discoverParams(searchOf(a)))),
  business: ({ params }: LoaderFunctionArgs) => prefetch(publicBusinessQuery(params.slug ?? '')),
  myAppointments: (a: LoaderFunctionArgs) => whenSignedIn(() => prefetch(myAppointmentsQuery(scopeFrom(searchOf(a))))),
  notifications: () => whenSignedIn(() => prefetch(notificationsQuery)),
  biz: ({ params }: LoaderFunctionArgs) =>
    whenSignedIn((me) => {
      if (me.memberships.some((m) => m.businessId === params.businessId)) prefetch(businessDetailQuery(params.businessId!))
    }),
  // The overview's default period; only owners may read figures.
  overview: ({ params }: LoaderFunctionArgs) =>
    whenSignedIn((me) => {
      if (me.memberships.some((m) => m.businessId === params.businessId && m.role === 'OWNER')) prefetch(statsQuery(params.businessId!, 30))
    }),
}

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    // The prefetch loaders return at once; nothing to show while the first page's code loads.
    HydrateFallback: () => null,
    loader: loaders.root,
    children: [
      {
        Component: PublicLayout,
        children: [
          { index: true, loader: loaders.home, ...page(() => import('./pages/public/Home')) },
          { path: 'discover', loader: loaders.discover, ...page(() => import('./pages/public/Discover')) },
          { path: 'b/:slug', loader: loaders.business, ...page(() => import('./pages/public/BusinessPage')) },
          { path: 'b/:slug/book', loader: loaders.business, ...page(() => import('./pages/public/Book')) },
          { path: 'for-business', ...page(() => import('./pages/public/ForBusiness')) },
          { path: 'pricing', ...page(() => import('./pages/public/Pricing')) },
          { path: 'faq', ...page(() => import('./pages/public/Faq')) },
          { path: 'contact', ...page(() => import('./pages/public/Contact')) },
          { path: 'privacy', ...page(() => import('./pages/public/Privacy')) },
          { path: 'login', ...page(() => import('./pages/auth/Login')) },
          { path: 'register', ...page(() => import('./pages/auth/Register')) },
          { path: 'forgot-password', ...page(() => import('./pages/auth/ForgotPassword')) },
          { path: 'reset-password', ...page(() => import('./pages/auth/ResetPassword')) },
          { path: 'invite', ...page(() => import('./pages/auth/Invite')) },
          { path: 'me', loader: loaders.myAppointments, ...authed(() => import('./pages/customer/MyAppointments')) },
          { path: 'me/appointments/:id', ...authed(() => import('./pages/customer/AppointmentDetail')) },
          { path: 'me/profile', ...authed(() => import('./pages/customer/Profile')) },
          { path: 'notifications', loader: loaders.notifications, ...authed(() => import('./pages/customer/Notifications')) },
          { path: 'onboarding', ...authed(() => import('./pages/onboarding/Onboarding')) },
          { path: '*', ...page(() => import('./pages/public/NotFound')) },
        ],
      },
      {
        path: 'biz/:businessId',
        loader: loaders.biz,
        ...authed(() => import('./pages/business/BizLayout')),
        children: [
          { index: true, loader: loaders.overview, ...page(() => import('./pages/business/Overview')) },
          { path: 'calendar', ...page(() => import('./pages/business/Calendar')) },
          { path: 'appointments', ...page(() => import('./pages/business/Appointments')) },
          { path: 'staff', ...page(() => import('./pages/business/Staff')) },
          { path: 'services', ...page(() => import('./pages/business/Services')) },
          { path: 'resources', ...page(() => import('./pages/business/Resources')) },
          { path: 'schedule', ...page(() => import('./pages/business/Schedule')) },
          { path: 'customers', ...page(() => import('./pages/business/Customers')) },
          { path: 'customers/:userId', ...page(() => import('./pages/business/CustomerDetail')) },
          { path: 'settings', ...page(() => import('./pages/business/Settings')) },
          { path: 'integrations', ...page(() => import('./pages/business/Integrations')) },
        ],
      },
      {
        path: 'admin',
        lazy: async () => {
          const C = (await import('./pages/admin/AdminLayout')).default
          return {
            Component: () => (
              <RequireAdmin>
                <C />
              </RequireAdmin>
            ),
          }
        },
        children: [
          { index: true, ...page(() => import('./pages/admin/AdminOverview')) },
          { path: 'users', ...page(() => import('./pages/admin/AdminUsers')) },
          { path: 'businesses', ...page(() => import('./pages/admin/AdminBusinesses')) },
          { path: 'categories', ...page(() => import('./pages/admin/AdminCategories')) },
          { path: 'audit', ...page(() => import('./pages/admin/AdminAudit')) },
        ],
      },
    ],
  },
]

export const createRouter = () => createBrowserRouter(routes)
