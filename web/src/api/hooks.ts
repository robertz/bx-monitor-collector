import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchSession, request } from './client'
import { usePollMs } from './live'
import type { CreatedKey, ErrorAction, ErrorFilters, ErrorGroupDetail, ErrorList, KeyList, RangeName, ServerDetail, ServerList } from './types'

export const sessionKey = ['session'] as const

export function useSession() {
  return useQuery({ queryKey: sessionKey, queryFn: fetchSession, staleTime: Infinity })
}

export function useServers() {
  const pollMs = usePollMs()
  return useQuery({ queryKey: ['servers', 'list'], queryFn: () => request<ServerList>('/api/ui/servers'), refetchInterval: pollMs })
}

/** `range` undefined lets the collector pick the shortest one that holds the data. */
export function useServer(id: string, range: RangeName | undefined) {
  const pollMs = usePollMs()
  return useQuery({
    queryKey: ['servers', 'one', id, range ?? 'auto'],
    queryFn: () => request<ServerDetail>(`/api/ui/servers/${encodeURIComponent(id)}${range ? `?range=${range}` : ''}`),
    refetchInterval: pollMs,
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
  const pollMs = usePollMs()
  return useQuery({
    queryKey: ['errors', 'list', filters],
    queryFn: () => request<ErrorList>(`/api/ui/errors?${query}`),
    refetchInterval: pollMs,
    placeholderData: keepPreviousData,
  })
}

export function useErrorGroup(id: string) {
  const pollMs = usePollMs()
  return useQuery({
    queryKey: ['errors', 'one', id],
    queryFn: () => request<ErrorGroupDetail>(`/api/ui/errors/${encodeURIComponent(id)}`),
    refetchInterval: pollMs,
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
  const pollMs = usePollMs()
  return useQuery({ queryKey: ['keys'], queryFn: () => request<KeyList>('/api/ui/keys'), refetchInterval: pollMs })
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

export function useRenameKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      request<void>(`/api/ui/keys/${encodeURIComponent(id)}/rename`, { method: 'POST', json: { name } }),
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
