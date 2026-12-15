/**
 * Example response bodies for Swagger. They mirror what the service
 * returns; update them when a response changes. Ids and names are made up.
 */
const metric = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent:
    lastWeekValue > 0
      ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
      : null,
});

export const expenseStatsExample = {
  totalExpenses: metric(2550000, 1700000),
  totalTransactions: metric(3, 2),
};

export const expenseStatsEmptyExample = {
  totalExpenses: metric(0, 0),
  totalTransactions: metric(0, 0),
};

export const expensePageExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      expenseId: '6b24d5e6f708192a3b4c5d6e',
      reference: 'EXP-4K8Q2M1Z',
      title: 'Billboard Payment',
      vendor: { id: '6b0d5cf101f96dedc4985bdd', name: 'Skyline Media' },
      amount: 700000,
      date: '2026-09-13T23:00:00.000Z',
      paymentMethod: 'BANK_TRANSFER',
      hasReceipt: true,
    },
  ],
};

export const expenseDetailsExample = {
  expenseId: '6b24d5e6f708192a3b4c5d6e',
  reference: 'EXP-4K8Q2M1Z',
  title: 'Billboard Payment',
  vendor: { id: '6b0d5cf101f96dedc4985bdd', name: 'Skyline Media' },
  amount: 700000,
  date: '2026-09-13T23:00:00.000Z',
  paymentMethod: 'BANK_TRANSFER',
  paymentReference: 'TRF-20260914-0098',
  description: 'N/A',
  receipt: {
    url: 'https://vaad-bucket.s3.amazonaws.com/application/pdf/example-Payment%20Receipt.pdf?X-Amz-Signature=example',
    name: 'Payment Receipt.pdf',
    size: 1258291,
    contentType: 'application/pdf',
    uploadedAt: '2026-10-12T09:24:00.000Z',
  },
  recordedBy: '6b0c1a2b3c4d5e6f70819203',
  createdAt: '2026-10-12T09:25:10.000Z',
};

export const receiptUploadExample = {
  fileUrl:
    'https://vaad-bucket.s3.amazonaws.com/application/pdf/2f1c9a4e-Payment%20Receipt.pdf',
  name: 'Payment Receipt.pdf',
  size: 1258291,
  contentType: 'application/pdf',
  uploadedAt: '2026-10-12T09:24:00.000Z',
};
