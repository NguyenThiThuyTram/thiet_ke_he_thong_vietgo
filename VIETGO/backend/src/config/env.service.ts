import 'dotenv/config';
import { Injectable } from '@nestjs/common';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set in backend/.env`);
  return value;
}

function integerInRange(name: string, fallback: number, minimum: number, maximum: number): number {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

@Injectable()
export class EnvService {
  readonly databaseUrl = required('DATABASE_URL');
  readonly jwtSecret = required('JWT_SECRET');
  readonly port = integerInRange('BACKEND_PORT', 3000, 1, 65535);
  readonly carrierRequestTimeoutMs = integerInRange('CARRIER_REQUEST_TIMEOUT_MS', 10000, 1, 10000);
  readonly carrierMode = process.env.CARRIER_MODE ?? 'live';
  readonly ghnBaseUrl = process.env.GHN_BASE_URL?.trim() ?? '';
  readonly ghnToken = process.env.GHN_TOKEN?.trim() ?? '';
  readonly ghnShopId = process.env.GHN_SHOP_ID?.trim() ?? '';
  readonly ghtkBaseUrl = process.env.GHTK_BASE_URL?.trim() ?? '';
  readonly ghtkToken = process.env.GHTK_TOKEN?.trim() ?? '';
  readonly ghtkPartnerCode = process.env.GHTK_PARTNER_CODE?.trim() ?? '';
  readonly carrierQuoteCatalogPath = process.env.CARRIER_QUOTE_CATALOG_PATH?.trim() ?? '';
  readonly corsOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  constructor() {
    if (this.carrierMode !== 'live' && this.carrierMode !== 'demo') {
      throw new Error('CARRIER_MODE must be live or demo');
    }
    if (this.carrierMode === 'demo' && process.env.NODE_ENV === 'production') {
      throw new Error('CARRIER_MODE=demo is disabled in production');
    }
    if (Buffer.byteLength(this.jwtSecret, 'utf8') < 32 || this.jwtSecret.includes('REPLACE_WITH')) {
      throw new Error('JWT_SECRET must be at least 32 bytes');
    }
    if ((process.env.JWT_ACCESS_TTL ?? '1h') !== '1h') {
      throw new Error('JWT_ACCESS_TTL must be 1h for API Contract v1.0.0');
    }
    for (const origin of this.corsOrigins) {
      if (!/^https?:\/\/[^/\s]+$/.test(origin)) {
        throw new Error('CORS_ORIGINS must contain comma-separated origins without paths');
      }
    }
  }
}
