import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchSession, request } from './client'
import type { CreatedKey, ErrorAction, ErrorFilters, ErrorGroupDetail, ErrorList, KeyList, RangeName, ServerDetail, ServerList } from './types'

/** The dashboard polls: no websockets in v1. */
const POLL_MS = 10_000

export const sessionKey = ['session'] as const

export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: fetchSession, staleTime: Infinity })
}

export function useServers() {
  return useQuery({ queryKey: ['servers', 'list'], queryFn: () => request<ServerList>('/api/ui/servers'), refetchInterval: POLL_MS })
}

/** `range` undefined lets the collector pick the shortest one that holds the data. */
export function useServer(id: string, range: RangeName | undefined) {
  return useQuery({
    queryKey: ['servers', 'one', id, range ?? 'auto'],
    queryFn: () => request<ServerDetail>(`/api/ui/servers/${encodeURIComponent(id)}${range ? `?range=${range}` : ''}`),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  })
}

export function useRemoveServer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/ui/servers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['servers', 'list'] }),
  })
}

export function useErrorGroups(filters: ErrorFilters) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value)
  }
  return useQuery({
    queryKey: ['errors', 'list', filters],
    queryFn: () => request<ErrorList>(`/api/ui/errors?${query}`),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  })
}

export function useErrorGroup(id: string) {
  return useQuery({
    queryKey: ['errors', 'one', id],
    queryFn: () => request<ErrorGroupDetail>(`/api/ui/errors/${encodeURIComponent(id)}`),
    refetchInterval: POLL_MS,
  })
}

export function useSetErrorState() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: { ids: string[]; action: ErrorAction }) => request<void>('/api/ui/errors/state', { method: 'POST', json: change }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['errors'] }), queryClient.invalidateQueries({ queryKey: ['servers', 'one'] })]),
  })
}

export function useKeys() {
  return useQuery({ queryKey: ['keys'], queryFn: () => request<KeyList>('/api/ui/keys'), refetchInterval: POLL_MS })
}

export function useCreateKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => request<CreatedKey>('/api/ui/keys', { method: 'POST', json: { name } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['keys'] }),
  })
}

export function useRevokeKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/ui/keys/${encodeURIComponent(id)}/revoke`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['keys'] }),
  })
}

export function useRemoveKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/ui/keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['keys'] }),
  })
}
