import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';
import { useLoans } from '../../context/LoanContext';
import { useSales } from '../../context/SalesContext';
import { 
  ShoppingBag, 
  ArrowRightLeft, 
  Lock, 
  Clock, 
  TrendingUp, 
  ChevronRight,
  Package,
  User,
  Plus,
  Search,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';
import {
  getShopTodayDateString,
  getShopRelativeDayThreshold,
  normalizeDateToShopYmd,
  DEFAULT_SHOP_TIMEZONE
} from '../../utils/shopDate';

export const Home: React.FC = () => {
  const { setActiveTab, shopProfile, setSelectedInventoryItem, isOnline, pendingSyncCount = 0, failedSyncCount = 0 } = useApp();
  const { user, profile, hasPermission, isAtLeastSeniorCashier } = useAuth();
  const { inventory } = useInventory();
  const { loans } = useLoans();
  const { salesHistory, saleSyncStatus, refreshSales } = useSales();

  const timezone = (shopProfile as any)?.timezone || DEFAULT_SHOP_TIMEZONE;

  // 1. Calculate Operational States (South African Shop-Local Calendar Dates)
  const today = useMemo(() => getShopTodayDateString(timezone), [timezone]);
  const expiryThreshold = useMemo(() => getShopRelativeDayThreshold(3, timezone), [timezone]);

  const hasPawnPermission = hasPermission('pawn');

  const dailySales = useMemo(() => salesHistory.filter(s => normalizeDateToShopYmd(s.timestamp, timezone) === today), [salesHistory, today, timezone]);
  const dailyBuys = useMemo(() => inventory.filter(i => (i.acquisitionType === 'Buy' || i.acquisitionType === 'Existing Stock') && normalizeDateToShopYmd(i.addedAt, timezone) === today), [inventory, today, timezone]);
  const dailyPawns = useMemo(() => loans.filter(l => normalizeDateToShopYmd(l.startDate, timezone) === today), [loans, today, timezone]);

  const activeLoans = useMemo(() => loans.filter(l => l.status === 'Active'), [loans]);
  const expiringSoon = useMemo(() => activeLoans.filter(l => {
    const expYmd = normalizeDateToShopYmd(l.expiryDate, timezone);
    return expYmd >= today && expYmd <= expiryThreshold;
  }), [activeLoans, expiryThreshold, today, timezone]);
  const overdueLoans = useMemo(() => activeLoans.filter(l => {
    const expYmd = normalizeDateToShopYmd(l.expiryDate, timezone);
    return expYmd < today;
  }), [activeLoans, today, timezone]);
  const pendingApproval = useMemo(() => loans.filter(l => l.status === 'Pending Forfeit'), [loans]);
  
  const readyForRetail = useMemo(() => inventory.filter(i => i.status === 'Vault Hold' && i.acquisitionType === 'Forfeited'), [inventory]);

  const todayTotals = useMemo(() => ({
    sales: dailySales.length,
    salesValue: dailySales.reduce((sum, s) => sum + s.total, 0),
    buys: dailyBuys.length,
    pawns: dailyPawns.length,
    payouts: dailyBuys.reduce((sum, i) => sum + (i.costBasis || 0), 0) + dailyPawns.reduce((sum, l) => sum + l.principal, 0)
  }), [dailySales, dailyBuys, dailyPawns]);

  // Check if this is a brand-new empty shop
  const isBrandNewShop = inventory.length === 0 && loans.length === 0 && salesHistory.length === 0;

  // Context-aware greeting
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const staffName = profile?.full_name || user?.user_metadata?.full_name || 'Staff Member';

  return (
    <div className="relative flex-1 overflow-y-auto no-scrollbar font-sans text-stone-900 bg-stone-50/60 selection:bg-[#E5F3EC] selection:text-[#00634E]">
      {/* Subtle Atmospheric Sky Background (Consistent with Auth & Setup, restrained for workspace) */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-gradient-to-b from-[#EEF4F8]/60 via-[#F7F7F5]/70 to-[#F6EFE8]/40" />
        <div className="cloud-layer-1 absolute -top-20 -left-20 w-[140%] h-[35%] opacity-20 filter blur-3xl" />
        <div className="cloud-layer-2 absolute top-[30%] -left-32 w-[150%] h-[35%] opacity-15 filter blur-[46px]" />
      </div>

      {/* MAIN CONTENT AREA */}
      <div className="relative z-10 p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto space-y-6 animate-auth-fade">
        
        {/* ============================================================
            HERO / WELCOME SECTION
           ============================================================ */}
        {isBrandNewShop ? (
          /* Brand-New Shop Welcome (Intentional first-run experience) */
          <section className="bg-white/95 backdrop-blur-md border border-stone-200/90 rounded-2xl p-7 sm:p-9 shadow-sm">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E5F3EC] text-[#00634E] text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shop initialized successfully</span>
              </div>
              <h1 className="font-headline font-bold text-2xl sm:text-3xl text-stone-900 tracking-tight">
                Welcome to LocalMarket
              </h1>
              <p className="text-stone-600 text-sm sm:text-base leading-relaxed">
                Start by recording an item you already own, then sell it or choose the appropriate intake workflow.
              </p>
            </div>
          </section>
        ) : (
          /* Established Shop Header */
          <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="font-headline font-bold text-2xl sm:text-3xl text-stone-900 tracking-tight">
                {greeting}, {staffName}
              </h1>
              <p className="text-stone-500 text-sm mt-1">
                Choose your next task.
              </p>
            </div>
          </section>
        )}

        {/* Permanent management roles only: today's operational summary, not profit. */}
        {!isBrandNewShop && (profile?.role === 'owner' || profile?.role === 'manager' || profile?.role === 'admin') && (
          <section aria-label="Today at this shop" className="rounded-2xl bg-white border border-[#DCE5DF] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <div><h2 className="text-sm font-bold text-[#00634E]">Today at {shopProfile.shop_name || 'your shop'}</h2>
                <p className="text-xs text-stone-500">Shop-local date · {today} · {saleSyncStatus.isLoading ? 'Restoring receipts…' : saleSyncStatus.lastSyncedAt ? 'Receipts refreshed' : 'Locally available receipts'}</p></div>
              <button onClick={() => setActiveTab('analysis')} className="text-xs font-semibold text-[#00634E] hover:underline px-2 py-1">View reports →</button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {label:'Sales today', value:'R '+todayTotals.salesValue.toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2}), sub:'Recorded sale totals'},
                {label:'Transactions', value:todayTotals.sales, sub:'Sales recorded today'},
                {label:'Active pawns', value:activeLoans.length, sub:'Active loan records'},
                {label:'Due or overdue', value:expiringSoon.length+overdueLoans.length, sub:'Requires follow-up'}
              ].map(metric => <div key={metric.label} className="min-w-0 rounded-xl bg-[#F3F6F4] p-3 sm:p-4"><p className="text-xs text-stone-600 font-medium">{metric.label}</p><p className="mt-1 text-lg sm:text-2xl font-bold text-stone-900 tabular-nums break-words">{metric.value}</p><p className="text-[11px] text-stone-500 mt-1">{metric.sub}</p></div>)}
            </div>
            {(!isOnline || pendingSyncCount > 0 || failedSyncCount > 0 || saleSyncStatus.error) && <p className="mt-3 text-xs text-amber-800">Showing locally available records. {failedSyncCount > 0 ? 'Some changes require sync review.' : 'Cloud totals may not be current.'}</p>}
            {saleSyncStatus.error && <button type="button" onClick={refreshSales} className="text-xs text-[#00634E] font-bold mt-2">{saleSyncStatus.error} Retry</button>}
          </section>
        )}
        {/* ============================================================
            PRIMARY ACTION CARDS
           ============================================================ */}
        {isBrandNewShop ? (
          /* FIRST-RUN ACTION LAYOUT: Clear primary emphasis on Add Stock */
          <section className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* PRIMARY CARD: Add First Item */}
              {(hasPermission('inventory') || hasPermission('sellerAcquisitions') || hasPermission('pawn')) && (
                <div className="lg:col-span-2 group relative p-7 rounded-2xl bg-gradient-to-br from-white via-white to-[#F0F7F3] border-2 border-[#00634E]/30 hover:border-[#00634E] shadow-sm hover:shadow-md transition-all duration-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div className="space-y-3 max-w-md">
                      <div className="w-12 h-12 rounded-xl bg-[#E5F3EC] text-[#00634E] flex items-center justify-center shadow-xs">
                        <Package className="w-6 h-6" />
                      </div>
                      <div>
                        <h2 className="text-xl font-bold text-stone-900 group-hover:text-[#00634E] transition-colors">
                          Add your first item
                        </h2>
                        <p className="text-sm text-stone-600 mt-1 leading-relaxed">
                          {(hasPermission('sellerAcquisitions') || hasPermission('pawn'))
                            ? 'Intake existing store inventory, record an outright purchase from a seller, or book a customer pawn loan.'
                            : 'Add existing stock to your shop inventory.'}
                        </p>
                      </div>
                    </div>

                    <button 
                      type="button"
                      onClick={() => setActiveTab('buy-pawn')}
                      className="self-start sm:self-center shrink-0 h-12 px-6 rounded-xl bg-[#00634E] hover:bg-[#005440] active:scale-[0.99] text-white font-semibold text-sm flex items-center gap-2 shadow-sm shadow-[#00634E]/25 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00634E]"
                    >
                      <span>Add Stock Now</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* SECONDARY SHORTCUTS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
                {hasPermission('sales') && (
                  <button 
                    type="button"
                    onClick={() => setActiveTab('sell')}
                    className="p-4 rounded-xl bg-white/95 border border-stone-200 hover:border-[#00634E] hover:shadow-xs transition-all flex items-center gap-3.5 text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00634E]"
                  >
                    <div className="w-10 h-10 rounded-lg bg-stone-100 group-hover:bg-[#E5F3EC] text-stone-600 group-hover:text-[#00634E] flex items-center justify-center transition-colors">
                      <ShoppingBag className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-stone-900 group-hover:text-[#00634E] transition-colors">
                        Point of Sale
                      </h3>
                      <p className="text-xs text-stone-400">Ring up retail sales</p>
                    </div>
                  </button>
                )}

                {hasPermission('pawn') && (
                  <button 
                    type="button"
                    onClick={() => { if (isAtLeastSeniorCashier) setActiveTab('customers'); else setActiveTab('buy-pawn'); }}
                    className="p-4 rounded-xl bg-white/95 border border-stone-200 hover:border-blue-500 hover:shadow-xs transition-all flex items-center gap-3.5 text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <div className="w-10 h-10 rounded-lg bg-stone-100 group-hover:bg-blue-50 text-stone-600 group-hover:text-blue-600 flex items-center justify-center transition-colors">
                      <User className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-stone-900 group-hover:text-blue-600 transition-colors">
                        Find Customer
                      </h3>
                      <p className="text-xs text-stone-400">Look up RSA ID or phone</p>
                    </div>
                  </button>
                )}

                {hasPermission('inventory') && (
                  <button 
                    type="button"
                    onClick={() => setActiveTab('inventory')}
                    className="p-4 rounded-xl bg-white/95 border border-stone-200 hover:border-stone-400 hover:shadow-xs transition-all flex items-center gap-3.5 text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-400"
                  >
                    <div className="w-10 h-10 rounded-lg bg-stone-100 text-stone-600 flex items-center justify-center">
                      <Search className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">
                        Search Inventory
                      </h3>
                      <p className="text-xs text-stone-400">Browse current stock list</p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : (
          /* ACTIVE SHOP ACTION GRID: 4 Coordinated, Balanced Cards */
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {/* ACTION 1: SELL */}
            {hasPermission('sales') && (
              <button 
                type="button"
                onClick={() => setActiveTab('sell')}
                className="group p-5 sm:p-6 rounded-2xl bg-white/95 backdrop-blur-xs border border-stone-200/90 hover:border-[#00634E] hover:shadow-md transition-all duration-150 flex flex-col items-center justify-center text-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00634E]"
              >
                <div className="w-12 h-12 rounded-xl bg-[#E5F3EC] text-[#00634E] flex items-center justify-center group-hover:scale-105 transition-transform shadow-2xs">
                  <ShoppingBag className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-stone-900 group-hover:text-[#00634E] transition-colors">
                    Sell
                  </h2>
                  <p className="text-xs text-stone-400 mt-0.5">Counter sales & receipts</p>
                </div>
              </button>
            )}

            {/* ACTION 2: ADD STOCK */}
            {(hasPermission('inventory') || hasPermission('sellerAcquisitions') || hasPermission('pawn')) && (
              <button 
                type="button"
                onClick={() => setActiveTab('buy-pawn')}
                className="group p-5 sm:p-6 rounded-2xl bg-white/95 backdrop-blur-xs border border-stone-200/90 hover:border-[#00634E] hover:shadow-md transition-all duration-150 flex flex-col items-center justify-center text-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00634E]"
              >
                <div className="w-12 h-12 rounded-xl bg-orange-50 text-[#00634E] flex items-center justify-center group-hover:scale-105 transition-transform shadow-2xs">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-stone-900 group-hover:text-[#00634E] transition-colors">
                    Add Stock
                  </h2>
                  <p className="text-xs text-stone-400 mt-0.5">
                    {(hasPermission('sellerAcquisitions') || hasPermission('pawn'))
                      ? 'Purchases, buy-ins & pawns'
                      : 'Add existing stock to inventory'}
                  </p>
                </div>
              </button>
            )}

            {/* ACTION 3: FIND CUSTOMER */}
            {hasPermission('pawn') && (
              <button 
                type="button"
                onClick={() => { if (isAtLeastSeniorCashier) setActiveTab('customers'); else setActiveTab('buy-pawn'); }}
                className="group p-5 sm:p-6 rounded-2xl bg-white/95 backdrop-blur-xs border border-stone-200/90 hover:border-blue-500 hover:shadow-md transition-all duration-150 flex flex-col items-center justify-center text-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-2xs">
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-stone-900 group-hover:text-blue-600 transition-colors">
                    Find Customer
                  </h2>
                  <p className="text-xs text-stone-400 mt-0.5">Pawn history & profiles</p>
                </div>
              </button>
            )}
            
            {/* ACTION 4: INVENTORY */}
            {hasPermission('inventory') && (
              <button 
                type="button"
                onClick={() => setActiveTab('inventory')}
                className="group p-5 sm:p-6 rounded-2xl bg-white/95 backdrop-blur-xs border border-stone-200/90 hover:border-stone-500 hover:shadow-md transition-all duration-150 flex flex-col items-center justify-center text-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-500"
              >
                <div className="w-12 h-12 rounded-xl bg-stone-100 text-stone-600 flex items-center justify-center group-hover:scale-105 transition-transform shadow-2xs">
                  <Search className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-stone-900 group-hover:text-stone-900 transition-colors">
                    Find Item
                  </h2>
                  <p className="text-xs text-stone-400 mt-0.5">Search stock & barcodes</p>
                </div>
              </button>
            )}
          </section>
        )}

        {/* ============================================================
            ACTIVITY & MANAGEMENT SECTION
           ============================================================ */}
        {isBrandNewShop ? (
          /* Empty Shop Supporting Section: Quiet & Reassuring */
          <section className="bg-white/80 border border-stone-200/80 rounded-2xl p-8 text-center max-w-xl mx-auto space-y-2">
            <div className="w-10 h-10 rounded-full bg-stone-100 text-stone-400 mx-auto flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-semibold text-stone-700">No activity yet</h3>
            <p className="text-xs text-stone-400 leading-relaxed">
              Your first sale, inventory intake, or pawn pledge will automatically appear here once recorded.
            </p>
          </section>
        ) : (
          /* Active Shop Operational Center & Management Overview */
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-white/95 border border-stone-200/90 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
              <h2 className="text-lg font-bold text-stone-900 font-headline">Needs attention</h2>
              
              {/* Attention List */}
              {(() => {
                const items: React.ReactNode[] = [];

                if (hasPawnPermission && overdueLoans.length > 0) {
                  items.push(
                    <button
                      key="overdue"
                      onClick={() => setActiveTab('vault')}
                      className="w-full flex items-center justify-between p-4 bg-rose-50/50 hover:bg-rose-50 border border-rose-100/80 rounded-xl transition text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 group-hover:text-rose-700 transition-colors text-sm">
                            {overdueLoans.length} pawn {overdueLoans.length === 1 ? 'loan' : 'loans'} overdue
                          </span>
                          <p className="text-xs text-stone-500 mt-0.5">Pledge periods have expired and require immediate action</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  );
                }

                if (hasPawnPermission && expiringSoon.length > 0) {
                  items.push(
                    <button
                      key="expiring"
                      onClick={() => setActiveTab('vault')}
                      className="w-full flex items-center justify-between p-4 bg-amber-50/50 hover:bg-amber-50 border border-amber-100/80 rounded-xl transition text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 group-hover:text-amber-700 transition-colors text-sm">
                            {expiringSoon.length} pawn {expiringSoon.length === 1 ? 'loan' : 'loans'} due soon
                          </span>
                          <p className="text-xs text-stone-500 mt-0.5">Pledge periods are expiring within 3 days</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  );
                }

                if (hasPawnPermission && isAtLeastSeniorCashier && pendingApproval.length > 0) {
                  items.push(
                    <button
                      key="pending"
                      onClick={() => setActiveTab('vault')}
                      className="w-full flex items-center justify-between p-4 bg-blue-50/50 hover:bg-blue-50 border border-blue-100/80 rounded-xl transition text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-stone-900 group-hover:text-blue-700 transition-colors text-sm">
                            {pendingApproval.length} forfeiture awaiting review
                          </span>
                          <p className="text-xs text-stone-500 mt-0.5">Expired pledges ready to be approved for store inventory</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  );
                }

                if (isAtLeastSeniorCashier && readyForRetail.length > 0) {
                  readyForRetail.forEach(item => {
                    items.push(
                      <button
                        key={`retail-${item.id}`}
                        onClick={() => {
                          setSelectedInventoryItem(item);
                          setActiveTab('inventory');
                        }}
                        className="w-full flex items-center justify-between p-4 bg-emerald-50/50 hover:bg-emerald-50 border border-emerald-100/80 rounded-xl transition text-left cursor-pointer group animate-auth-fade"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-bold text-stone-900 group-hover:text-emerald-700 transition-colors text-sm">
                              {item.title} ready for retail
                            </span>
                            <p className="text-xs text-stone-500 mt-0.5">Finalize price and move to retail floor</p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    );
                  });
                }

                if (items.length === 0) {
                  return (
                    <div className="p-6 text-center bg-stone-50 border border-stone-200/60 rounded-xl space-y-1.5">
                      <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <p className="text-sm font-semibold text-stone-700">Nothing needs your attention right now.</p>
                      <p className="text-xs text-stone-400">No outstanding items visible in your permitted workspaces.</p>
                    </div>
                  );
                }

                return <div className="space-y-3">{items}</div>;
              })()}

              {/* Vault Overview Concise Actionable Row */}
              {hasPawnPermission && isAtLeastSeniorCashier && (expiringSoon.length > 0 || overdueLoans.length > 0) && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-stone-50 border border-stone-200/60 rounded-xl text-xs">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-stone-500 shrink-0" />
                    <span className="font-medium text-stone-700">
                      Vault: {expiringSoon.length} due soon · {overdueLoans.length} overdue
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('vault')}
                    className="self-start sm:self-center font-bold text-[#00634E] hover:text-[#005440] inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>Open Vault</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Today's Summary smaller secondary link */}
              {isAtLeastSeniorCashier && (
                <div className="pt-4 border-t border-stone-200/60">
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="text-xs text-[#00634E] hover:text-[#005440] font-semibold uppercase tracking-wider flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>View today’s activity</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
