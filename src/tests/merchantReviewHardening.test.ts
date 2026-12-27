import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { db } from '../db';
import { mergeSalesSnapshot } from '../services/salesHydration';
import { mergeSellerSnapshot } from '../services/sellerHydration';
import { canSearchStock } from '../components/Header';
import type { InventoryItem, Seller, SellerTransaction, SaleTransaction } from '../types';

async function run() {
  const shop = 'merchant-review-a', other = 'merchant-review-b';
  const seller = (id:string, shopId:string, fullName:string): Seller => ({id,shopId,fullName,idNumber:'fixture-only',idType:'Passport',mobile:'',address:'',verified:false,createdAt:'2026-01-01'});
  const tx = (id:string, shopId:string, status:SellerTransaction['status']):SellerTransaction => ({id,shopId,sellerId:'s1',transactionNumber:'fixture-tx',paymentStatus:'Pending',status,totalProposedPayout:0,totalApprovedPayout:0,complianceStatus:'PENDING',timestamp:'2026-01-01'});
  await db.sellers.bulkPut([seller('s1',shop,'Local edit'),seller('s2',other,'Other branch'),seller('s3',shop,'Local-only')]);
  await db.sellerTransactions.put({...tx('t1',shop,'Draft'),items:[{id:'i',sellerTransactionId:'t1',shopId:shop,itemId:'i',itemSku:'i',itemTitle:'Sample',amountPaid:1,retailPrice:2,createdAt:'2026-01-01'}]});
  await db.syncLogs.add({shopId:shop,entityType:'sellers',entityId:'s1',action:'update',payload:{},status:'pending',createdAt:'2026-01-01',retryCount:0});
  await mergeSellerSnapshot(shop,[seller('s1',shop,'Cloud edit'), seller('s2',shop,'Collision'),seller('s4',other,'Wrong branch'),seller('s5',shop,'Cloud seller')],[tx('t1',shop,'Draft')]);
  assert.equal((await db.sellers.get('s1'))?.fullName,'Local edit');
  assert.equal((await db.sellers.get('s2'))?.fullName,'Other branch');
  assert.equal((await db.sellers.get('s3'))?.fullName,'Local-only');
  assert.equal(await db.sellers.get('s4'),undefined);
  assert.equal((await db.sellers.get('s5'))?.fullName,'Cloud seller');
  assert.equal((await db.sellerTransactions.get('t1'))?.items?.length,1);
  await mergeSellerSnapshot(shop,[seller('s6',shop,'Stale scope')],[],()=>false);
  assert.equal(await db.sellers.get('s6'),undefined);
  console.log('[PASS] Seller snapshot scoped merge, pending local edits, cross-shop collision, retained transaction items and stale account');

  const item = (status:InventoryItem['status'],pawnTicketId?:string) => ({status,pawnTicketId} as InventoryItem);
  assert.equal(canSearchStock(item('Retail Floor'),false,true,true),true);
  for(const status of ['Vault Hold','Forfeited','Pending Forfeit'] as const)assert.equal(canSearchStock(item(status),false,true,true),false);
  assert.equal(canSearchStock(item('Reserved','ticket'),false,true,true),false);
  assert.equal(canSearchStock(item('Vault Hold'),true,true,true),true);
  assert.equal(canSearchStock(item('Retail Floor'),false,false,false),false);
  console.log('[PASS] Search scopes: restricted pledge stock masked, retail remains searchable');
  const sale = (id: string, shopId: string, total: number): SaleTransaction => ({id,shopId,receiptNumber:id,timestamp:'2026-01-01',items:[],subtotal:total,vatAmount:0,total,tenderMethod:'cash',amountTendered:total,change:0,receiptType:'thermal',cashier:'fixture'});
  await db.sales.bulkPut([sale('receipt-a',shop,100),sale('receipt-b',other,200)]);
  await db.syncLogs.add({shopId:shop,entityType:'sales',entityId:'receipt-a',action:'create',payload:{},status:'pending',createdAt:'2026-01-01',retryCount:0});
  await mergeSalesSnapshot(shop,[sale('receipt-a',shop,999),sale('receipt-b',shop,999),sale('receipt-c',shop,399),sale('receipt-d',other,999)]);
  assert.equal((await db.sales.get('receipt-a'))?.total,100);
  assert.equal((await db.sales.get('receipt-b'))?.shopId,other);
  assert.equal((await db.sales.get('receipt-c'))?.total,399);
  assert.equal(await db.sales.get('receipt-d'),undefined);
  console.log('[PASS] Sales history scoped merge preserves unsynced local receipts and rejects cross-shop rows');

  const handlers:Record<string,(e:any)=>void>={};
  const request = (url:string,method='GET',auth=false,mode='cors')=>({url,method,mode,headers:new Headers(auth?{Authorization:'Bearer fixture'}:{})});
  const scope={location:{origin:'https://shop.invalid'},addEventListener:(n:string,fn:(e:any)=>void)=>{handlers[n]=fn},skipWaiting(){},clients:{claim(){}}};
  const cache={match:async()=>undefined,put:async()=>{},addAll:async()=>{}};
  vm.runInNewContext(fs.readFileSync('public/sw.js','utf8'),{self:scope,URL,Response,fetch:async()=>new Response('fixture'),caches:{open:async()=>cache,keys:async()=>[],delete:async()=>true}});
  function handles(req:any){let response:Promise<unknown>|undefined;handlers.fetch({request:req,respondWith:(p:Promise<unknown>)=>response=p});return response;}
  for(const req of [request('https://shop.invalid/api/staff'),request('https://shop.invalid/api/staff','POST'),request('https://foreign.invalid/assets/test.js'),request('https://shop.invalid/assets/app.js','GET',true),request('https://shop.invalid/assets/app.js?session=x'),request('https://shop.invalid/private/data.json')])assert.equal(handles(req),undefined);
  assert.ok(await handles(request('https://shop.invalid/assets/app-123.js')));
  assert.ok(await handles(request('https://shop.invalid/','GET',false,'navigate')));
  console.log('[PASS] Service worker intercepts only public app shell, not API, auth, private or cross-origin requests');
  db.close();
}
run().catch(e=>{console.error(e); process.exitCode=1;});
