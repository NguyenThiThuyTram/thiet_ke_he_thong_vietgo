import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import '@/styles/globals.css'
import { Alert } from '@/components/ui'
import { QuotesPage } from './QuotesPage'
import type { BookingSelection } from './schema'

/** Isolated review entry; does not register a shared application route or book shipments. */
export function QuotesPreview() {
  const [selected, setSelected] = useState<BookingSelection>()
  return <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-8">
    <QuotesPage onSelectRate={setSelected} />
    {selected && <Alert title="Đã nhận callback chọn dịch vụ">quoteId: {selected.quoteId} · rateId: {selected.rateId} · {selected.isMock ? 'Mock / Demo' : 'API'}. Chưa tạo vận đơn.</Alert>}
  </main>
}
const client = new QueryClient()
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><QuotesPreview /></QueryClientProvider>)
