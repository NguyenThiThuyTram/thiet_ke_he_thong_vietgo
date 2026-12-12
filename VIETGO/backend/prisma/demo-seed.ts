import { prisma } from './client.js';
import { demoServiceCode } from '../src/integrations/carriers/demo-carrier.adapter.js';
import { hashPassword } from '../src/modules/auth/password.js';

if (process.env.NODE_ENV === 'production' || process.env.CARRIER_MODE !== 'demo') {
  throw new Error('Demo seed requires CARRIER_MODE=demo outside production.');
}

try {
  for (const carrier of await prisma.carriers.findMany({ where: { carrier_code: { in: ['GHN', 'GHTK'] } } })) {
    const key = { carrier_id: carrier.carrier_id, service_code: demoServiceCode };
    await prisma.carrierServices.upsert({
      where: { carrier_id_service_code: key }, update: { is_active: true },
      create: { ...key, service_name: 'Giao tiêu chuẩn (mô phỏng)', is_active: true },
    });
  }
  const adminEmail = process.env.DEMO_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
  if (adminEmail || adminPassword) {
    if (!adminEmail?.endsWith('@example.invalid') || !adminPassword || adminPassword.length < 12 || adminPassword.length > 128) {
      throw new Error('Set a dedicated @example.invalid email and a password of at least 12 characters.');
    }
    const existing = await prisma.users.findUnique({ where: { email: adminEmail } });
    if (existing && existing.role !== 'ADMIN') throw new Error('The demo email already belongs to a customer.');
    const password_hash = await hashPassword(adminPassword);
    await prisma.users.upsert({
      where: { email: adminEmail }, update: { password_hash },
      create: { email: adminEmail, full_name: 'CSKH VietGo', role: 'ADMIN', password_hash },
    });
  }
  console.log('Đã chuẩn bị dịch vụ vận chuyển mô phỏng.');
} finally {
  await prisma.$disconnect();
}
