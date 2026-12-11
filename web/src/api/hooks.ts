import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchSession, request } from './client'
import { usePollMs } from './live'
import type {
  CreatedKey,
  ErrorAction,
  ErrorFilters,
  ErrorGroupDetail,
  ErrorList,
  FindingVerdict,
  KeyList,
  RangeName,
  ServerDetail,
  ServerDiagnosis,
  ServerList,
  ThreadDumpStatus,
} from './types'

export const sessionKey = ['session'] as const
const DIAGNOSING_POLL_MS = 2_000
const EXPLAINING_POLL_MS = 2_000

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
    // while a diagnosis is under way, look often: the stream's nudge usually gets there first
    refetchInterval: (query) => (query.state.data?.diagnosing || query.state.data?.threadDump?.waiting ? DIAGNOSING_POLL_MS : pollMs),
    placeholderData: keepPreviousData,
  })
}

export function useDiagnoseServer(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<{ diagnosing: boolean }>(`/api/ui/servers/${encodeURIComponent(id)}/diagnosis`, { method: 'POST' }),
    // The collector has only started: every range of this server's page says so until the answer arrives with a refetch.
    onSuccess: () =>
      queryClient.setQueriesData<ServerDetail>({ queryKey: ['servers', 'one', id] }, (detail) =>
        detail ? { ...detail, diagnosing: true, diagnosisError: undefined } : detail,
      ),
  })
}

/** What a person says about one finding of a diagnosis: wrong, fixed, or '' to take it back. */
export function useJudgeFinding(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ diagnosisId, index, verdict }: { diagnosisId: number; index: number; verdict: FindingVerdict | '' }) =>
      request<ServerDiagnosis>(`/api/ui/servers/${encodeURIComponent(id)}/diagnoses/${diagnosisId}/findings/${index}`, { method: 'POST', json: { verdict } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['servers', 'one', id] }),
  })
}

/** Asks the server's agent for a thread dump; it arrives with the heartbeat after next. */
export function useRequestThreadDump(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<ThreadDumpStatus>(`/api/ui/servers/${encodeURIComponent(id)}/thread-dump`, { method: 'POST' }),
    onSuccess: (threadDump) =>
      queryClient.setQueriesData<ServerDetail>({ queryKey: ['servers', 'one', id] }, (detail) => (detail ? { ...detail, threadDump } : detail)),
  })
}

/** The dump's text, fetched only once someone opens it; `takenAt` keys it, so a newer dump is fetched afresh. */
export function useThreadDump(id: string, takenAt: number | undefined, open: boolean) {
  return useQuery({
    queryKey: ['servers', 'thread-dump', id, takenAt],
    queryFn: () => request<ThreadDumpStatus & { text: string }>(`/api/ui/servers/${encodeURIComponent(id)}/thread-dump`),
    enabled: open && takenAt !== undefined,
    staleTime: Infinity,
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
    refetchInterval: (query) => (query.state.data?.explaining ? EXPLAINING_POLL_MS : pollMs),
  })
}

export function useExplainError(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => request<{ explaining: boolean }>(`/api/ui/errors/${encodeURIComponent(id)}/explanation`, { method: 'POST' }),
    onSuccess: () =>
      queryClient.setQueryData<ErrorGroupDetail>(['errors', 'one', id], (detail) =>
        detail ? { ...detail, explaining: true, explanationError: undefined } : detail,
      ),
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
