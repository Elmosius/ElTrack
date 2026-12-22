import { describe, expect, it } from 'vitest';
import { mapTransaksiDocToRow } from './mappers';
import { toTransaksiMutationInput } from './factory';

const raw = {
  _id: 'row-1', namaTransaksi: 'Transfer ke Tabungan', tanggal: '2026-12-01',
  waktu: 'Siang', nominal: 20_000, kategori: 'category-1', kantong: 'wallet-1',
  metodePembayaran: null, catatan: '', tipe: 'expense-type',
};

describe('transaction table transfer mapping', () => {
  it('preserves internal transfer marker but omits it from mutation payloads', () => {
    const row = mapTransaksiDocToRow({ ...raw, transferId: 'pair-1' });
    expect(row.transferId).toBe('pair-1');
    expect(toTransaksiMutationInput(row)).not.toHaveProperty('transferId');
  });

  it('leaves manual rows unmarked', () => {
    expect(mapTransaksiDocToRow(raw).transferId).toBeUndefined();
  });
});
