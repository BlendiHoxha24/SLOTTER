import type { AvailabilityDto, BusinessCardDto, CategoryDto, Paged, PublicBusinessDto } from '@slotter/shared'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { get, qs } from '../../lib/api'

export const useCategories = () => useQuery({ queryKey: ['categories'], queryFn: ({ signal }) => get<CategoryDto[]>('/categories', signal), staleTime: 10 * 60_000 })

export const useFeatured = () => useQuery({ queryKey: ['featured'], queryFn: ({ signal }) => get<BusinessCardDto[]>('/businesses/featured', signal) })

export function useDiscover(params: { q?: string; category?: string; city?: string; page: number }) {
  return useQuery({
    queryKey: ['discover', params],
    queryFn: ({ signal }) => get<Paged<BusinessCardDto>>(`/businesses${qs(params)}`, signal),
    placeholderData: keepPreviousData,
  })
}

export const businessKey = (slug: string) => ['business', slug] as const

export const usePublicBusiness = (slug: string) =>
  useQuery({ queryKey: businessKey(slug), queryFn: ({ signal }) => get<PublicBusinessDto>(`/businesses/${encodeURIComponent(slug)}`, signal) })

export function useAvailability(slug: string, serviceId: string | null, staffId: string, date: string | null) {
  return useQuery({
    queryKey: ['availability', slug, serviceId, staffId, date],
    queryFn: ({ signal }) => get<AvailabilityDto>(`/businesses/${encodeURIComponent(slug)}/availability${qs({ serviceId, staffId, date })}`, signal),
    enabled: Boolean(serviceId && date),
    staleTime: 15_000,
  })
}

