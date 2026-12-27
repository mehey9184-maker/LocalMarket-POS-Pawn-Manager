import React, { createContext, useContext, useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { Seller, SellerTransaction, SellerTransactionStatus, SellerPaymentStatus, SellerReversalRecord } from '../types';
import Fuse from 'fuse.js';
import { useSync } from './SyncContext';
import { generateUniqueTransactionNumber } from '../utils/identifierGenerator';

import { useAuth } from './AuthContext';
import { isSupabaseConfigured } from '../services/supabase';
import { sellersApi, sellerTransactionsApi } from '../services/supabaseApi';
import { mergeSellerSnapshot } from '../services/sellerHydration';

interface SellerContextType {
  sellers: Seller[];
  refreshSellers: () => Promise<void>;
  sellerSyncStatus: { isLoading: boolean; error: string | null };
  filteredSellers: Seller[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  addSeller: (seller: Omit<Seller, 'id' | 'createdAt'>) => Promise<string>;
  updateSeller: (id: string, updates: Partial<Seller>) => Promise<void>;
  getSellerById: (id: string) => Promise<Seller | undefined>;
  getSellerByIdNumber: (idNumber: string) => Promise<Seller | undefined>;
  getSellerTransactions: (sellerId: string) => Promise<SellerTransaction[]>;
  addSellerTransaction: (tx: Omit<SellerTransaction, 'id' | 'transactionNumber'> & { transactionNumber?: string }) => Promise<string>;
  updateSellerTransactionStatus: (txId: string, status: SellerTransactionStatus, paymentStatus?: SellerPaymentStatus) => Promise<void>;
  reverseSellerAcquisition: (txId: string, itemId: string, reason: string, actorId: string, actorName: string, approvingManagerId: string) => Promise<boolean>;
}

const SellerContext = createContext<SellerContextType | undefined>(undefined);

export const SellerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { queueSyncAction, isOnline } = useSync();
  const { shopId, profile, hasPermission } = useAuth();
  const allowed = hasPermission('sellerAcquisitions');
  const scope = `${shopId ?? ''}:${profile?.id ?? ''}:${allowed}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const requestRef = useRef(0);
  const [sellerSyncStatus, setSellerSyncStatus] = useState<{isLoading:boolean;error:string|null}>({isLoading:false,error:null});
  const refreshSellers = useCallback(async () => {
    const request = ++requestRef.current;
    if (!shopId || !allowed || !isOnline || !isSupabaseConfigured()) { setSellerSyncStatus({isLoading:false,error:null}); return; }
    const current = () => scopeRef.current === scope && requestRef.current === request;
    setSellerSyncStatus({isLoading:true,error:null});
    try {
      const rows = await sellersApi.getSellers({shopId});
      if (!current()) return;
      // Commit person records even if the optional transaction history pull fails.
      await mergeSellerSnapshot(shopId, rows.map(sellersApi.mapRowToSeller), [], current);
      const txs = await sellerTransactionsApi.getTransactions({shopId});
      if (!current()) return;
      await mergeSellerSnapshot(shopId, [], txs.map(sellerTransactionsApi.mapRowToTransaction), current);
      if (current()) setSellerSyncStatus({isLoading:false,error:null});
    } catch (error) {
      if (current()) setSellerSyncStatus({isLoading:false,error:'Seller history could not refresh. Local records are retained.'});
    }
  }, [shopId, allowed, isOnline, scope]);
  useEffect(() => { void refreshSellers(); return () => { requestRef.current++; }; }, [refreshSellers]);
  const [searchQuery, setSearchQuery] = useState('');

  const sellers = useLiveQuery(
    () => shopId && allowed ? db.sellers.where('shopId').equals(shopId).sortBy('fullName') : Promise.resolve([] as Seller[]),
    [shopId, allowed]
  ) || [];

  const fuse = useMemo(() => new Fuse(sellers, {
    keys: ['fullName', 'idNumber', 'mobile'],
    threshold: 0.3
  }), [sellers]);

  const filteredSellers = useMemo(() => {
    if (!searchQuery) return sellers;
    return fuse.search(searchQuery).map(result => result.item);
  }, [searchQuery, sellers, fuse]);

  const addSeller = async (sellerData: Omit<Seller, 'id' | 'createdAt'>) => {
    if (!shopId) throw new Error('Cannot add seller without active shop context.');
    const id = crypto.randomUUID();
    const newSeller = {
      ...sellerData,
      id,
      shopId,
      createdAt: new Date().toISOString()
    };
    await db.sellers.add(newSeller);
    await queueSyncAction('sellers', id, 'create', newSeller);
    return id;
  };

  const updateSeller = async (id: string, updates: Partial<Seller>) => {
    const seller = await db.sellers.get(id);
    if (!seller || seller.shopId !== shopId) {
      throw new Error('Access Denied: Seller record does not belong to this shop.');
    }
    await db.sellers.update(id, updates);
    await queueSyncAction('sellers', id, 'update', updates);
  };

  const getSellerById = async (id: string) => {
    const seller = await db.sellers.get(id);
    if (seller && seller.shopId === shopId) return seller;
    return undefined;
  };

  const getSellerByIdNumber = async (idNumber: string) => {
    if (!shopId) return undefined;
    return await db.sellers.where('shopId').equals(shopId).and(s => s.idNumber === idNumber).first();
  };

  const getSellerTransactions = async (sellerId: string) => {
    if (!shopId) return [];
    return await db.sellerTransactions.where('shopId').equals(shopId).and(tx => tx.sellerId === sellerId).reverse().sortBy('timestamp');
  };

  const addSellerTransaction = async (txData: Omit<SellerTransaction, 'id' | 'transactionNumber'> & { transactionNumber?: string }) => {
    if (!shopId) throw new Error('Cannot add seller transaction without active shop context.');
    const id = crypto.randomUUID();
    let transactionNumber = txData.transactionNumber;
    if (!transactionNumber) {
      const existing = await db.sellerTransactions.where('shopId').equals(shopId).toArray();
      const existingSet = new Set(existing.map(t => t.transactionNumber));
      transactionNumber = generateUniqueTransactionNumber(tn => existingSet.has(tn));
    }
    const newTx: SellerTransaction = { 
      ...txData, 
      id, 
      shopId,
      transactionNumber,
      status: txData.status || 'Draft',
      paymentStatus: txData.paymentStatus || 'Pending',
      complianceStatus: txData.complianceStatus || 'PENDING'
    };
    
    await db.sellerTransactions.add(newTx);
    
    // Also add items to the new relation table if present
    if (newTx.items && newTx.items.length > 0) {
      const itemsWithIds = newTx.items.map(item => ({
        ...item,
        id: item.id || crypto.randomUUID(),
        shopId,
        sellerTransactionId: id
      }));
      await db.sellerTransactionItems.bulkAdd(itemsWithIds);
    }
    
    await queueSyncAction('sellerTransactions', id, 'create', newTx);
    return id;
  };

  const updateSellerTransactionStatus = async (txId: string, status: SellerTransactionStatus, paymentStatus?: SellerPaymentStatus) => {
    const tx = await db.sellerTransactions.get(txId);
    if (!tx || tx.shopId !== shopId) {
      throw new Error('Access Denied: Seller transaction does not belong to this shop.');
    }
    const updates: any = { status };
    if (paymentStatus) updates.paymentStatus = paymentStatus;
    await db.sellerTransactions.update(txId, updates);
    await queueSyncAction('sellerTransactions', txId, 'update', updates);
  };

  const reverseSellerAcquisition = async (
    txId: string, 
    itemId: string, 
    reason: string, 
    actorId: string, 
    actorName: string, 
    approvingManagerId: string
  ): Promise<boolean> => {
    if (!shopId) return false;
    if (actorId && approvingManagerId && actorId === approvingManagerId) {
      throw new Error('Self-Approval Forbidden: Staff member cannot approve their own acquisition reversal.');
    }

    const tx = await db.sellerTransactions.get(txId);
    if (!tx || tx.shopId !== shopId) throw new Error('Seller transaction not found.');

    const item = await db.inventory.get(itemId);
    if (!item || item.shopId !== shopId) throw new Error('Item not found in inventory.');

    // Obtain authoritative seller transaction item for payout calculation
    let txItem = tx.items?.find(i => i.itemId === itemId);
    if (!txItem) {
      txItem = await db.sellerTransactionItems
        .where('sellerTransactionId')
        .equals(txId)
        .and(i => i.itemId === itemId)
        .first();
    }
    if (!txItem) {
      txItem = await db.sellerTransactionItems
        .where('itemId')
        .equals(itemId)
        .and(i => !i.shopId || i.shopId === shopId)
        .first();
    }

    const payoutAmount = txItem?.amountPaid;
    if (payoutAmount === undefined || payoutAmount === null || typeof payoutAmount !== 'number' || isNaN(payoutAmount)) {
      throw new Error('Unable to perform reversal: Authoritative seller transaction item payout amount is unavailable.');
    }

    const reversalId = crypto.randomUUID();
    const reversalRecord: SellerReversalRecord = {
      id: reversalId,
      shopId,
      sellerTransactionId: txId,
      itemId,
      sellerId: tx.sellerId,
      originalPayout: payoutAmount,
      reversalAmount: payoutAmount,
      reason,
      actorId,
      actorName,
      approvedBy: approvingManagerId,
      timestamp: new Date().toISOString(),
      resultingInventoryStatus: 'Returned',
      resultingPaymentStatus: 'Reversed'
    };

    await db.sellerReversals.add(reversalRecord);
    await db.inventory.update(itemId, { status: 'Returned', stockLocation: 'Returned / Quarantined' });

    await queueSyncAction('sellerReversals', reversalId, 'create', reversalRecord);
    await queueSyncAction('inventory', itemId, 'update', { status: 'Returned' });
    return true;
  };

  return (
    <SellerContext.Provider value={{
      sellers,
      refreshSellers,
      sellerSyncStatus,
      filteredSellers,
      searchQuery,
      setSearchQuery,
      addSeller,
      updateSeller,
      getSellerById,
      getSellerByIdNumber,
      getSellerTransactions,
      addSellerTransaction,
      updateSellerTransactionStatus,
      reverseSellerAcquisition
    }}>
      {children}
    </SellerContext.Provider>
  );
};

export const useSellers = () => {
  const context = useContext(SellerContext);
  if (!context) throw new Error('useSellers must be used within SellerProvider');
  return context;
};
