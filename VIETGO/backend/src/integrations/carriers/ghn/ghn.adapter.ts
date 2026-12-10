import { Injectable } from '@nestjs/common';
import { UnavailableCarrierAdapter } from '../unavailable-carrier.adapter.js';

@Injectable()
export class GhnAdapter extends UnavailableCarrierAdapter {
  readonly carrier = 'GHN' as const;
}
