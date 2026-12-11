import type { AvailabilityDto, BusinessCardDto, CategoryDto, Paged, PublicBusinessDto } from '@slotter/shared'
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'
import { get, qs } from '../../lib/api'

// Query options are shared by the hooks and the route loaders (router.tsx), so a prefetch fills the
// exact cache entry the page reads.
export const categoriesQuery = queryOptions({ queryKey: ['categories'], queryFn: ({ signal }) => get<CategoryDto[]>('/categories', signal), staleTime: 10 * 60_000 })
export const useCategories = () => useQuery(categoriesQuery)

export const featuredQuery = queryOptions({ queryKey: ['featured'], queryFn: ({ signal }) => get<BusinessCardDto[]>('/businesses/featured', signal) })
export const useFeatured = () => useQuery(featuredQuery)

export type DiscoverParams = { q?: string; category?: string; city?: string; page: number }

/** Discover's filters as the page reads them from the URL. */
export function discoverParams(search: URLSearchParams): DiscoverParams {
  const page = Math.max(1, Number(search.get('page')) || 1)
  return { q: search.get('q') || undefined, city: search.get('city') || undefined, category: search.get('category') || undefined, page }
}

export const discoverQuery = (params: DiscoverParams) =>
  queryOptions({ queryKey: ['discover', params], queryFn: ({ signal }) => get<Paged<BusinessCardDto>>(`/businesses${qs(params)}`, signal) })

export function useDiscover(params: DiscoverParams) {
  return useQuery({ ...discoverQuery(params), placeholderData: keepPreviousData })
}

export const businessKey = (slug: string) => ['business', slug] as const

export const publicBusinessQuery = (slug: string) =>
  queryOptions({ queryKey: businessKey(slug), queryFn: ({ signal }) => get<PublicBusinessDto>(`/businesses/${encodeURIComponent(slug)}`, signal) })
export const usePublicBusiness = (slug: string) => useQuery(publicBusinessQuery(slug))

export function useAvailability(slug: string, serviceId: string | null, staffId: string, date: string | null) {
  return useQuery({
    queryKey: ['availability', slug, serviceId, staffId, date],
    queryFn: ({ signal }) => get<AvailabilityDto>(`/businesses/${encodeURIComponent(slug)}/availability${qs({ serviceId, staffId, date })}`, signal),
    enabled: Boolean(serviceId && date),
    staleTime: 15_000,
  })
}

