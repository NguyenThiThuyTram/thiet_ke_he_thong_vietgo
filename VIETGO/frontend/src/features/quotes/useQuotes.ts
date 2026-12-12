import { useMutation, useQuery } from '@tanstack/react-query'
import { createQuote, getQuote } from './service'

export function useCreateQuote() { return useMutation({ mutationFn: createQuote, retry: false }) }
export function useQuote(id?: string) { return useQuery({ queryKey: ['quotes', id], queryFn: () => getQuote(id!), enabled: !!id, retry: false }) }
