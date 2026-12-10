import { Injectable } from '@nestjs/common';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';

@Injectable()
export class GhtkAdapter extends UnavailableCarrierAdapter {
  readonly carrier = 'GHTK' as const;
}
