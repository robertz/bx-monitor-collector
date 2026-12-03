import { useQuery } from '@tanstack/react-query'
import { fetchSession, request } from './client'
import type { ErrorGroupDetail, ErrorList, ServerDetail, ServerList } from './types'

/** The dashboard polls: no websockets in v1. */
const POLL_MS = 10_000

export const sessionKey = ['session'] as const

export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: fetchSession, staleTime: Infinity })
}

export function useServers() {
  return useQuery({ queryKey: ['servers'], queryFn: () => request<ServerList>('/api/ui/servers'), refetchInterval: POLL_MS })
}

export function useServer(id: string) {
  return useQuery({
    queryKey: ['servers', id],
    queryFn: () => request<ServerDetail>(`/api/ui/servers/${encodeURIComponent(id)}`),
    refetchInterval: POLL_MS,
  })
}

export function useErrorGroups() {
  return useQuery({ queryKey: ['errors'], queryFn: () => request<ErrorList>('/api/ui/errors'), refetchInterval: POLL_MS })
}

export function useErrorGroup(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['errors', id],
    queryFn: () => request<ErrorGroupDetail>(`/api/ui/errors/${encodeURIComponent(id)}`),
    enabled,
    refetchInterval: POLL_MS,
  })
}
