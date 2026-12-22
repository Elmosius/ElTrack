import { describe, expect, it } from 'vitest';
import { createDeleteRowPatch } from './transaction-table.store-row.helpers';
import type { TransaksiRow } from '#/types/transaction-table';

const row = (id: string, transferId?: string): TransaksiRow => ({
  id, tanggal: '', namaTransaksi: id, waktuId: '', nominal: '', kategoriId: '',
  kantongId: '', metodePembayaranId: '', catatan: '', tipeId: '', transferId,
});

describe('createDeleteRowPatch', () => {
  it('removes the complete transfer pair and preserves other rows', () => {
    expect(createDeleteRowPatch([row('out', 'pair'), row('in', 'pair'), row('other', 'other'), row('normal')], 'out').rows.map(({ id }) => id)).toEqual(['other', 'normal']);
  });

  it('removes only a normal or draft row and ignores a missing id', () => {
    const rows = [row('normal'), row('draft-1')];
    expect(createDeleteRowPatch(rows, 'normal').rows.map(({ id }) => id)).toEqual(['draft-1']);
    expect(createDeleteRowPatch(rows, 'missing').rows).toEqual(rows);
  });
});
