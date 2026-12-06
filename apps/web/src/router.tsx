import type { ComponentType } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { RequireAdmin, RequireAuth } from './lib/auth'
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

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      {
        Component: PublicLayout,
        children: [
          { index: true, ...page(() => import('./pages/public/Home')) },
          { path: 'discover', ...page(() => import('./pages/public/Discover')) },
          { path: 'b/:slug', ...page(() => import('./pages/public/BusinessPage')) },
          { path: 'b/:slug/book', ...page(() => import('./pages/public/Book')) },
          { path: 'for-business', ...page(() => import('./pages/public/ForBusiness')) },
          { path: 'pricing', ...page(() => import('./pages/public/Pricing')) },
          { path: 'faq', ...page(() => import('./pages/public/Faq')) },
          { path: 'contact', ...page(() => import('./pages/public/Contact')) },
          { path: 'privacy', ...page(() => import('./pages/public/Privacy')) },
          { path: 'login', ...page(() => import('./pages/auth/Login')) },
          { path: 'register', ...page(() => import('./pages/auth/Register')) },
          { path: 'forgot-password', ...page(() => import('./pages/auth/ForgotPassword')) },
          { path: 'reset-password', ...page(() => import('./pages/auth/ResetPassword')) },
          { path: 'invite/:token', ...authed(() => import('./pages/auth/Invite')) },
          { path: 'me', ...authed(() => import('./pages/customer/MyAppointments')) },
          { path: 'me/appointments/:id', ...authed(() => import('./pages/customer/AppointmentDetail')) },
          { path: 'me/profile', ...authed(() => import('./pages/customer/Profile')) },
          { path: 'notifications', ...authed(() => import('./pages/customer/Notifications')) },
          { path: 'onboarding', ...authed(() => import('./pages/onboarding/Onboarding')) },
          { path: '*', ...page(() => import('./pages/public/NotFound')) },
        ],
      },
      {
        path: 'biz/:businessId',
        ...authed(() => import('./pages/business/BizLayout')),
        children: [
          { index: true, ...page(() => import('./pages/business/Overview')) },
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
