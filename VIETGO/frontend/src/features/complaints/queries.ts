import type { ComplaintDetail } from './types'
import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { FeatureScope } from './feature-ui'
import { queryPolicy } from './feature-utils'
import { complaintService } from './service'
import type { ComplaintStatus } from './types'

export function useComplaintList(scope: FeatureScope, admin: boolean, page: number, status?: ComplaintStatus, q?: string) {
  return useQuery({ ...queryPolicy, queryKey: [...scope.key, 'complaints', 'list', admin, page, status, q],
    queryFn: ({ signal }) => complaintService.list(admin, page, status, signal, q) })
}

export function useComplaintDetail(scope: FeatureScope, id: string) {
  return useQuery<ComplaintDetail>({ ...queryPolicy, queryKey: [...scope.key, 'complaints', 'detail', id],
    refetchInterval: query => ['WAITING_CUSTOMER', 'RESOLVED'].includes(query.state.data?.ticket.status ?? '') ? 15000 : false, queryFn: ({ signal }) => complaintService.detail(id, signal) })
}

export function useShipmentChoices(scope: FeatureScope, page: number) {
  return useQuery({ ...queryPolicy, queryKey: [...scope.key, 'shop-shipments', page], queryFn: ({ signal }) => complaintService.shipments(page, signal) })
}

export function useInvalidateComplaints(scope: FeatureScope) {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: [...scope.key, 'complaints'] })
}

export function useOperation<T, V>(run: (value: V) => Promise<T>, onSuccess?: (value: T) => unknown | Promise<unknown>) {
  const locked = useRef(false)
  const mutation = useMutation({ mutationFn: run, onSuccess, onSettled: () => { locked.current = false }, retry: false, gcTime: 0 })
  return { ...mutation, submit(value: V) {
    if (locked.current) return
    locked.current = true
    mutation.mutate(value)
  } }
}
