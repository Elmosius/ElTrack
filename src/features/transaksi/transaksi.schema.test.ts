import { describe, expect, it } from 'vitest';
import { createTransaksiSchema, updateTransaksiSchema } from './transaksi.schema';

const input = {
  namaTransaksi: 'Transfer ke Tabungan',
  tanggal: '2026-06-01',
  waktu: 'Siang',
  nominal: 20_000,
  kategori: '507f1f77bcf86cd799439011',
  kantong: '507f1f77bcf86cd799439012',
  tipe: '507f1f77bcf86cd799439013',
};

describe('manual transaction schemas', () => {
  it('accepts ordinary create and update payloads', () => {
    expect(createTransaksiSchema.parse(input)).toMatchObject(input);
    expect(updateTransaksiSchema.parse({ ...input, id: '507f1f77bcf86cd799439014' })).toMatchObject(input);
  });

  it('strips transfer markers from manual create and update payloads', () => {
    expect(createTransaksiSchema.parse({ ...input, transferId: 'internal-id' })).not.toHaveProperty('transferId');
    expect(updateTransaksiSchema.parse({ ...input, id: '507f1f77bcf86cd799439014', transferId: 'internal-id' })).not.toHaveProperty('transferId');
  });
});
