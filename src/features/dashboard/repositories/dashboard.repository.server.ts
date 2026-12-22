import { Transaksi } from '#/db/models/transaksi.server';
import { connectDB } from '#/db/mongoose.server';

export async function findCashflowTransaksiByUserIdAndDateRange(
  userId: string,
  startDate: string,
  endDate: string,
) {
  await connectDB();

  return Transaksi.find({
    userId,
    transferId: { $in: [null, ''] },
    tanggal: {
      $gte: startDate,
      $lte: endDate,
    },
  })
    .populate('kategori kantong metodePembayaran tipe')
    .sort({ tanggal: -1, createdAt: -1 })
    .lean();
}
