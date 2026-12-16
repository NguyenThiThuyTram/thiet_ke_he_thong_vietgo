import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ShipmentService } from './shipment.service'
import type { BookingInput, DbId, ShipmentDetail, ShipmentFilters } from './shipment.types'

export interface ShipmentContext {
  service: ShipmentService
  scope: string
}

const shipmentKey = (scope: string) => ['shop-shipments', scope] as const
const listKey = (scope: string) => [...shipmentKey(scope), 'list'] as const
const detailKey = (scope: string, id: DbId | undefined) => [...shipmentKey(scope), 'detail', id] as const

export function useShipments({ service, scope }: ShipmentContext, filters: ShipmentFilters) {
  return useQuery({
    queryKey: [...listKey(scope), filters],
    queryFn: ({ signal }) => service.list(filters, signal),
    retry: false,
  })
}

export function useShipment({ service, scope }: ShipmentContext, id: DbId | undefined) {
  const client = useQueryClient()
  const key = detailKey(scope, id)
  return useQuery({
    queryKey: key,
    queryFn: id === undefined ? skipToken : async ({ signal }) => {
      const before = client.getQueryData<ShipmentDetail>(key)
      const shipment = await service.detail(id, signal)
      if (!signal.aborted && before && before.bookingStatus !== shipment.bookingStatus) {
        void client.invalidateQueries({ queryKey: listKey(scope) })
      }
      return shipment
    },
    retry: false,
  })
}

export function useBooking({ service, scope }: ShipmentContext) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: BookingInput) => service.book(input),
    networkMode: 'always', // Report a lost connection instead of queuing a booking until the browser comes online.
    onSuccess: (shipment) => {
      client.setQueryData(detailKey(scope, shipment.id), shipment)
      void client.invalidateQueries({ queryKey: listKey(scope) })
    },
    retry: false,
  })
}
