import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { connectDB } from '#/db/mongoose.server';
import { Kantong } from '#/db/models/kantong.server';
import { Kategori } from '#/db/models/kategori.server';
import { Transaksi } from '#/db/models/transaksi.server';
import { Tipe } from '#/db/models/tipe.server';
import { getDashboardHomeDataService } from './dashboard.service.server';
import { getChatbotFinancialContextService } from '#/features/chatbot/services/chatbot-financial-context.server';

describe('dashboard and chatbot cashflow reports', () => {
  let userId: string;
  let otherUserId: string;
  let wallets: mongoose.Types.ObjectId[];
  let categories: mongoose.Types.ObjectId[];
  let expenseType: mongoose.Types.ObjectId;
  let incomeType: mongoose.Types.ObjectId;

  beforeAll(async () => {
    await connectDB();
    expenseType = (await Tipe.findOneAndUpdate({ nama: 'Pengeluaran' }, { $setOnInsert: { nama: 'Pengeluaran' } }, { upsert: true, new: true }))._id;
    incomeType = (await Tipe.findOneAndUpdate({ nama: 'Penghasilan' }, { $setOnInsert: { nama: 'Penghasilan' } }, { upsert: true, new: true }))._id;
  });

  beforeEach(async () => {
    userId = `cashflow-${crypto.randomUUID()}`;
    otherUserId = `cashflow-other-${crypto.randomUUID()}`;
    wallets = (await Kantong.create([
      { userId, nama: 'Dompet', normalizedName: 'dompet', bucket: 'cash', openingBalance: 0 },
      { userId, nama: 'Tabungan', normalizedName: 'tabungan', bucket: 'cash', openingBalance: 0 },
    ])).map((item: { _id: mongoose.Types.ObjectId }) => item._id);
    categories = (await Kategori.create([
      { userId, nama: 'Makan' },
      { userId, nama: 'Transfer' },
    ])).map((item: { _id: mongoose.Types.ObjectId }) => item._id);
  });

  afterEach(async () => {
    await Promise.all([
      Kantong.deleteMany({ userId }),
      Kategori.deleteMany({ userId }),
      Transaksi.deleteMany({ userId }),
      Transaksi.deleteMany({ userId: otherUserId }),
    ]);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  async function insertTransaction({
    user = userId,
    name,
    date,
    amount,
    category = categories[0],
    type = expenseType,
    wallet = wallets[0],
    transferId,
  }: {
    user?: string;
    name: string;
    date: string;
    amount: number;
    category?: mongoose.Types.ObjectId;
    type?: mongoose.Types.ObjectId;
    wallet?: mongoose.Types.ObjectId;
    transferId?: string | null;
  }) {
    await Transaksi.create({
      userId: user,
      namaTransaksi: name,
      tanggal: date,
      waktu: 'Siang',
      nominal: amount,
      kategori: category,
      kantong: wallet,
      tipe: type,
      ...(transferId !== undefined ? { transferId } : {}),
    });
  }

  it('excludes both marked transfer rows while keeping manual Transfer-category expenses and other users separate', async () => {
    await insertTransaction({ name: 'Gaji', date: '2026-11-01', amount: 5_000_000, type: incomeType });
    await insertTransaction({ name: 'Belanja', date: '2026-11-05', amount: 900_000 });
    await insertTransaction({ name: 'Kirim orang', date: '2026-11-06', amount: 100_000, category: categories[1] });
    await insertTransaction({ name: 'Transfer keluar', date: '2026-11-30', amount: 500_000, transferId: 'pair-nov', wallet: wallets[0] });
    await insertTransaction({ name: 'Transfer masuk', date: '2026-11-30', amount: 500_000, type: incomeType, transferId: 'pair-nov', wallet: wallets[1] });
    await insertTransaction({ name: 'Marker kosong', date: '2026-11-07', amount: 0, transferId: '' });
    await insertTransaction({ name: 'Marker null', date: '2026-11-08', amount: 0, transferId: null });
    await insertTransaction({ name: 'Tanpa marker', date: '2026-11-09', amount: 0 });
    await insertTransaction({ name: 'Bulan lalu', date: '2026-10-05', amount: 50_000, category: categories[1] });
    await insertTransaction({ user: otherUserId, name: 'Data orang lain', date: '2026-11-06', amount: 8_000_000, type: incomeType });

    const dashboard = await getDashboardHomeDataService(userId, { month: '2026-11' });
    expect(dashboard.overview).toMatchObject({ income: 5_000_000, expenses: 1_000_000, balance: 4_000_000, averageDailyExpense: 33_333 });
    expect(dashboard.categoryDistribution.find((item) => item.label === 'Transfer')?.value).toBe(100_000);
    expect(dashboard.paymentMethodDistribution.reduce((sum, item) => sum + item.value, 0)).toBe(1_000_000);
    expect(dashboard.topCategories.find((item) => item.name === 'Transfer')).toMatchObject({ previousAmount: 50_000, percentageChange: 100 });
    expect(dashboard.recentTransactions.map((item) => item.namaTransaksi)).not.toContain('Transfer masuk');
    expect(dashboard.recentTransactions.map((item) => item.namaTransaksi)).not.toContain('Transfer keluar');
    expect(dashboard.recentTransactions.map((item) => item.namaTransaksi)).toEqual(expect.arrayContaining(['Marker kosong', 'Marker null', 'Tanpa marker']));
    expect(dashboard.trend.weekly.reduce((sum, item) => sum + item.expenses, 0)).toBe(dashboard.overview.expenses);
    expect(dashboard.trend.monthly.find((item) => item.label === 'Nov')?.expenses).toBe(1_000_000);
  });

  it('keeps a previous-month expense in chatbot context when the current month only has transfers', async () => {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const previousMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 5);
    const previousDate = `${previousMonthDate.getFullYear()}-${String(previousMonthDate.getMonth() + 1).padStart(2, '0')}-05`;
    const currentDate = `${currentMonth}-10`;
    await insertTransaction({ name: 'Belanja bulan lalu', date: previousDate, amount: 75_000 });
    await insertTransaction({ name: 'Transfer keluar', date: currentDate, amount: 900_000, transferId: 'pair-current', wallet: wallets[0] });
    await insertTransaction({ name: 'Transfer masuk', date: currentDate, amount: 900_000, type: incomeType, transferId: 'pair-current', wallet: wallets[1] });

    const context = await getChatbotFinancialContextService(userId);
    const dashboard = await getDashboardHomeDataService(userId, { month: currentMonth });
    expect(dashboard.isEmpty).toBe(true);
    expect(dashboard.overview).toMatchObject({ income: 0, expenses: 0, balance: 0, averageDailyExpense: 0 });
    expect(dashboard.recentTransactions).toEqual([]);
    expect(dashboard.categoryDistribution).toEqual([]);
    expect(dashboard.topCategories).toEqual([]);
    expect(context.summary.currentMonthExpenses).toBe(0);
    expect(context.recentTransactions).toEqual([]);
    expect(context.largestExpenses).toMatchObject([{ namaTransaksi: 'Belanja bulan lalu', nominal: 75_000 }]);
    expect(context.isEmpty).toBe(false);
  });

  it('marks an all-window transfer-only chatbot context empty', async () => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-10`;
    await insertTransaction({ name: 'Transfer keluar', date, amount: 400_000, transferId: 'only-pair', wallet: wallets[0] });
    await insertTransaction({ name: 'Transfer masuk', date, amount: 400_000, type: incomeType, transferId: 'only-pair', wallet: wallets[1] });

    const context = await getChatbotFinancialContextService(userId);
    expect(context.isEmpty).toBe(true);
    expect(context.largestExpenses).toEqual([]);
    expect(context.recentTransactions).toEqual([]);
  });
});
