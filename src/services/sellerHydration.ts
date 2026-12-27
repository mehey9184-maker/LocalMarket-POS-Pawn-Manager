import { db } from '../db';
import { Seller, SellerTransaction } from '../types';

/** Merge a scoped cloud snapshot without deleting local history or overwriting queued work. */
export async function mergeSellerSnapshot(shopId: string, sellers: Seller[], transactions: SellerTransaction[], stillCurrent = () => true) {
  if (!shopId || !stillCurrent()) return;
  await db.transaction('rw', db.sellers, db.sellerTransactions, db.syncLogs, async () => {
    if (!stillCurrent()) return;
    const pending = await db.syncLogs.where('shopId').equals(shopId)
      .and(log => ['pending','syncing','failed'].includes(log.status)).toArray();
    const blockedSeller = new Set<string>();
    const blockedTx = new Set<string>();
    for (const log of pending) {
      if (log.entityType === 'sellers') {
        blockedSeller.add(log.entityId);
        if (log.payload?.id) blockedSeller.add(log.payload.id);
      }
      if (log.entityType === 'sellerTransactions' || log.entityType === 'buyAcquisition' || log.entityType === 'sellerReversals') {
        blockedTx.add(log.entityId);
        if (log.payload?.transactionId) blockedTx.add(log.payload.transactionId);
        if (log.payload?.sellerTransactionId) blockedTx.add(log.payload.sellerTransactionId);
      }
    }
    for (const seller of sellers) {
      if (!stillCurrent()) return;
      if (seller.shopId !== shopId || blockedSeller.has(seller.id)) continue;
      const existing = await db.sellers.get(seller.id);
      if (existing && existing.shopId !== shopId) continue;
      await db.sellers.put(seller);
    }
    for (const tx of transactions) {
      if (!stillCurrent()) return;
      if (tx.shopId !== shopId || blockedTx.has(tx.id)) continue;
      const existing = await db.sellerTransactions.get(tx.id);
      if (existing && existing.shopId !== shopId) continue;
      // Snapshot endpoint supplies transaction header only. Preserve local item breakdown.
      await db.sellerTransactions.put({...existing,...tx, items: tx.items ?? existing?.items});
    }
  });
}
