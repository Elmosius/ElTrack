import type { SelectOption, TransaksiRow } from '#/types/transaction-table';
import { formatRupiah } from '#/lib/transaction-table';
import { TableCell, TableRow } from '#/components/selia/table';
import { CategoryPopover } from './category-popover';
import { MenuSelectField } from './menu-select-field';
import {
  DeleteRowButton,
  NominalField,
  NoteField,
  TransactionNameField,
} from './tabel-body-row-fields';

type TabelBodyRowProps = {
  row: TransaksiRow;
  waktuOptions: readonly SelectOption[];
  kantongOptions: readonly SelectOption[];
  tipeOptions: readonly SelectOption[];
  waktuLabel?: string;
  kantongLabel?: string;
  tipeLabel?: string;
  kategoriLabel?: string;
  updateRow: (rowId: string, patch: Partial<TransaksiRow>) => void;
  handleNominalChange: (rowId: string, value: string) => void;
  handleDeleteRow: (rowId: string) => Promise<void>;
  saveRow: (rowId: string) => Promise<void>;
};

export function TabelBodyRow({
  row,
  waktuOptions,
  kantongOptions,
  tipeOptions,
  waktuLabel,
  kantongLabel,
  tipeLabel,
  kategoriLabel,
  updateRow,
  handleNominalChange,
  handleDeleteRow,
  saveRow,
}: TabelBodyRowProps) {
  const isTransfer = Boolean(row.transferId);
  const readOnlyFieldPadding = isTransfer ? 'px-8' : undefined;
  const handleSelectChange = (
    field: 'waktuId' | 'kantongId' | 'tipeId',
    value: string,
  ) => {
    updateRow(row.id, { [field]: value });
    void saveRow(row.id);
  };

  return (
    <TableRow className={isTransfer ? 'text-sm bg-table-accent/70' : 'text-sm'}>
      <TableCell>
        {isTransfer ? row.namaTransaksi : <TransactionNameField row={row} updateRow={updateRow} saveRow={saveRow} />}
      </TableCell>

      <TableCell className={readOnlyFieldPadding}>
        {isTransfer ? waktuLabel || '-' : <MenuSelectField
          value={row.waktuId}
          options={waktuOptions}
          displayValue={waktuLabel}
          onChange={(value) => handleSelectChange('waktuId', value)}
        />}
      </TableCell>

      <TableCell>
        {isTransfer ? formatRupiah(row.nominal) : <NominalField
          row={row}
          handleNominalChange={handleNominalChange}
          saveRow={saveRow}
        />}
      </TableCell>

      <TableCell className={readOnlyFieldPadding}>
        {isTransfer ? kategoriLabel || '-' : <CategoryPopover row={row} />}
      </TableCell>

      <TableCell className={readOnlyFieldPadding}>
        {isTransfer ? kantongLabel || '-' : <MenuSelectField
          value={row.kantongId}
          options={kantongOptions}
          displayValue={kantongLabel}
          onChange={(value) =>
            handleSelectChange('kantongId', value)
          }
        />}
      </TableCell>

      <TableCell className={readOnlyFieldPadding}>
        {isTransfer ? row.catatan || '-' : <NoteField
          row={row}
          updateRow={updateRow}
          saveRow={saveRow}
        />}
      </TableCell>

      <TableCell className={readOnlyFieldPadding}>
        {isTransfer ? 'Transfer' : <MenuSelectField
          value={row.tipeId}
          options={tipeOptions}
          displayValue={tipeLabel}
          onChange={(value) => handleSelectChange('tipeId', value)}
        />}
      </TableCell>

      <TableCell className='text-center'>
        <DeleteRowButton
          rowId={row.id}
          handleDeleteRow={handleDeleteRow}
        />
      </TableCell>
    </TableRow>
  );
}
