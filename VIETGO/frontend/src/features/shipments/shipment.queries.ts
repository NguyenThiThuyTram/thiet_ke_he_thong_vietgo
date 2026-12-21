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
    refetchInterval: 10000,
  })
}

export function useShipment({ service, scope }: ShipmentContext, id: DbId | undefined,
  validate?: (shipment: ShipmentDetail, before: ShipmentDetail | undefined) => void) {
  const client = useQueryClient()
  const key = detailKey(scope, id)
  return useQuery({
    queryKey: key,
    queryFn: id === undefined ? skipToken : async ({ signal }) => {
      const before = client.getQueryData<ShipmentDetail>(key)
      const shipment = await service.detail(id, signal)
      validate?.(shipment, before)
      if (!signal.aborted && before && before.bookingStatus !== shipment.bookingStatus) {
        void client.invalidateQueries({ queryKey: listKey(scope) })
      }
      return shipment
    },
    retry: false,
    refetchInterval: 10000,
  })
}

export function useGhnOrderFees({ service, scope }: ShipmentContext, shipment?: ShipmentDetail) {
  const lookup = service.ghnFees
  const eligible = shipment?.bookingStatus === 'SUCCESS' && shipment.carrier === 'GHN' && shipment.carrierTrackingCode
  return useQuery({
    queryKey: [...detailKey(scope, shipment?.id), 'ghn-fees', shipment?.carrierTrackingCode],
    queryFn: eligible && lookup ? ({ signal }) => lookup(shipment.id, signal) : skipToken,
    retry: false,
    staleTime: 60_000,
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
