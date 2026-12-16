// Administrative evidence only, not a price, street list or physical-location check.
// NQ1685/2025 Article1 clauses68/70 merge these five wards IN FULL.
// Linh Tay/Linh Dong are split: deliberately excluded. No reverse new->old mapping.
export const legacyCrosswalkSource = 'https://imgnvsk.vnanet.vn/mediaupload/file/2025/07/03/tp-hcm.pdf';
const districtSource = 'https://congbaocdn.chinhphu.vn/CongBaoCP/VanBan/2020/12/32796/33933-1-202115-161111-nq-ubtvqh14.pdf';
const wholeWards = [
  { oldWard: 'phường bình thọ', newWard: 'Phường Thủ Đức', clause: 68 },
  { oldWard: 'phường linh chiểu', newWard: 'Phường Thủ Đức', clause: 68 },
  { oldWard: 'phường trường thọ', newWard: 'Phường Thủ Đức', clause: 68 },
  { oldWard: 'phường linh trung', newWard: 'Phường Linh Xuân', clause: 70 },
  { oldWard: 'phường linh xuân', newWard: 'Phường Linh Xuân', clause: 70 },
] as const;
const normalized = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
export function verifiedLegacyTarget(province: string, district: string | undefined, ward: string) {
  const p = normalized(province).replace(/^(tp\.?|thành phố|tỉnh)\s+/u, '');
  // NQ1659/2025 Article1 clause1: all five former wards merge in full.
  if (p === 'đà nẵng' && district && normalized(district) === 'quận hải châu'
    && ['phường thanh bình','phường thuận phước','phường thạch thang','phường phước ninh','phường hải châu'].includes(normalized(ward))) {
    return { newWard:'Phường Hải Châu',clause:1,source:'https://xaydungchinhsach.chinhphu.vn/toan-van-nghi-quyet-so-1659-nq-ubtvqh15-sap-xep-cac-dvhc-cap-xa-cua-thanh-pho-da-nang-nam-2025-119250616202714604.htm' };
  }
  if (p !== 'hồ chí minh' || !district || !['thành phố thủ đức', 'quận thủ đức'].includes(normalized(district))) return undefined;
  const row = wholeWards.find(row => row.oldWard === normalized(ward));
  return row ? { ...row, source: legacyCrosswalkSource + (normalized(district) === 'quận thủ đức' ? `; ${districtSource} Article1` : '') } : undefined;
}
