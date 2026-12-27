import { db } from '../db';
import type { SaleTransaction } from '../types';

/** Restore scoped receipts from the cloud while protecting unsynced sales. */
export async function mergeSalesSnapshot(shopId:string, rows: SaleTransaction[], stillCurrent = () => true) {
  if (!shopId || !stillCurrent()) return;
  await db.transaction('rw', db.sales, db.syncLogs, async () => {
    const pending = await db.syncLogs.where('shopId').equals(shopId)
      .and(l => l.entityType === 'sales' && ['pending','syncing','failed'].includes(l.status)).toArray();
    const blocked = new Set(pending.flatMap(l => [l.entityId, l.payload?.id].filter(Boolean)));
    for (const row of rows) {
      if (!stillCurrent()) return;
      if (row.shopId !== shopId || blocked.has(row.id)) continue;
      const local = await db.sales.get(row.id);
      if (local && local.shopId !== shopId) continue;
      await db.sales.put(row);
    }
  });
}
