import { describe, expect, it } from 'vitest';
import { getDailyTotal } from './kalender';
import type { TransaksiRow } from '#/types/transaction-table';

const row = (id: string, nominal: string, transferId?: string): TransaksiRow => ({
  id, tanggal: '2026-12-01', namaTransaksi: id, waktuId: '', nominal,
  kategoriId: '', kantongId: '', metodePembayaranId: '', catatan: '', tipeId: '', transferId,
});

describe('getDailyTotal', () => {
  it('excludes both transfer rows and retains ordinary transaction totals', () => {
    expect(getDailyTotal([row('sale', '100000'), row('out', '20000', 'pair'), row('in', '20000', 'pair')])).toBe(100_000);
    expect(getDailyTotal([row('out', '20000', 'pair'), row('in', '20000', 'pair')])).toBe(0);
  });
});
