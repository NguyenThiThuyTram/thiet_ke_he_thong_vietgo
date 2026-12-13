
// Dữ liệu ví dụ kỹ thuật, không phải DTO hay endpoint trong D08.
export type IntegrationDemoItem = { id: string; label: string }

export async function getIntegrationDemoItems(): Promise<IntegrationDemoItem[]> {
  throw new Error('Ví dụ này chưa có API contract được xác nhận trong D08.')
}
