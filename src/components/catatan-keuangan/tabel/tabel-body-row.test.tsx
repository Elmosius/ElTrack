// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabelBodyRow } from './tabel-body-row';
import type { TransaksiRow } from '#/types/transaction-table';

vi.mock('#/features/transaksi/transaksi.functions', () => ({
  deleteTransaksiById: vi.fn(),
  patchTransaksi: vi.fn(),
  postTransaksi: vi.fn(),
}));

vi.mock('#/features/kategori/kategori.functions', () => ({
  deleteKategoriById: vi.fn(),
  patchKategori: vi.fn(),
  postKategori: vi.fn(),
}));

const base: TransaksiRow = {
  id: 'row-1', tanggal: '2026-12-01', namaTransaksi: 'Transfer ke Tabungan',
  waktuId: 'Siang', nominal: '20000', kategoriId: 'category-1', kantongId: 'wallet-1',
  metodePembayaranId: '', catatan: 'pindah saldo', tipeId: 'expense', transferId: 'pair-1',
};
const props = {
  row: base, waktuOptions: [{ id: 'Siang', name: 'Siang' }],
  kantongOptions: [{ id: 'wallet-1', name: 'Tabungan' }],
  tipeOptions: [{ id: 'expense', name: 'Pengeluaran' }],
  waktuLabel: 'Siang', kantongLabel: 'Tabungan', tipeLabel: 'Pengeluaran', kategoriLabel: 'Transfer internal',
  updateRow: vi.fn(), handleNominalChange: vi.fn(), handleDeleteRow: vi.fn(), saveRow: vi.fn(),
};

describe('TabelBodyRow transfer rendering', () => {
  afterEach(cleanup);

  it('renders transfer fields as text and keeps delete available', () => {
    render(<table><tbody><TabelBodyRow {...props} /></tbody></table>);
    expect(screen.getByText('Transfer')).toBeTruthy();
    expect(screen.getByText('Transfer internal')).toBeTruthy();
    expect(screen.getByText('Rp 20.000')).toBeTruthy();
    expect(screen.getByText('Tabungan')).toBeTruthy();
    expect(screen.getByText('pindah saldo')).toBeTruthy();
    expect(document.querySelectorAll('input, textarea')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Hapus baris' }));
    expect(props.handleDeleteRow).toHaveBeenCalledWith('row-1');
  });

  it('keeps a manual transaction in the Transfer category editable', () => {
    const { container } = render(<table><tbody><TabelBodyRow {...props} row={{ ...base, transferId: undefined }} /></tbody></table>);
    expect(container.querySelector('input')).toBeTruthy();
    expect(screen.getByText('Pilih kategori')).toBeTruthy();
  });
});
