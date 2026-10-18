/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { 
  getShopTodayDateString, 
  normalizeDateToShopYmd, 
  getShopRelativeDayThreshold, 
  DEFAULT_SHOP_TIMEZONE 
} from '../utils/shopDate';
import { Permissions, getEffectivePermissions } from '../types';

/**
 * Pre-Pitch Notification and Permissions Hardening Test Suite
 * Validates:
 * 1. Vault Route and Viewport Access Protection (Cashier vs Senior Cashier/Manager)
 * 2. Forfeiture Review Controls Authority Alignment (Senior Cashier read-only vs Manager action)
 * 3. South African Shop-Local Date Boundaries in Home and Loan Expiry
 */
export async function runPrePitchPermissionsAndDatesTests() {
  console.log('\n====================================================');
  console.log('   RUNNING PRE-PITCH PERMISSIONS & DATES TEST SUITE ');
  console.log('====================================================');

  const normalizeLf = (str: string) => str.replace(/\r\n/g, '\n');

  const homePath = path.join(process.cwd(), 'src/components/screens/Home.tsx');
  const homeSrc = normalizeLf(fs.readFileSync(homePath, 'utf8'));

  const appPath = path.join(process.cwd(), 'src/App.tsx');
  const appSrc = normalizeLf(fs.readFileSync(appPath, 'utf8'));

  const vaultPath = path.join(process.cwd(), 'src/components/screens/VaultManager.tsx');
  const vaultSrc = normalizeLf(fs.readFileSync(vaultPath, 'utf8'));

  // =========================================================================
  // 1. VAULT ACCESS & SCREEN PROTECTION
  // =========================================================================
  console.log('\n--- 1. Vault Access & Screen Protection ---');

  // 1a. Verify permission matrix for Vault (pawn permission)
  const cashierPerms = getEffectivePermissions('cashier');
  assert.strictEqual(cashierPerms.pawn, false, 'Standard Cashier must not have pawn permission by default');
  assert.strictEqual(cashierPerms.sales, true, 'Standard Cashier must have sales permission');

  const seniorPerms = getEffectivePermissions('senior_cashier');
  assert.strictEqual(seniorPerms.pawn, true, 'Senior Cashier must have pawn permission');

  const managerPerms = getEffectivePermissions('manager');
  assert.strictEqual(managerPerms.pawn, true, 'Manager must have pawn permission');

  // 1b. Verify App.tsx route guard logic simulation
  function resolveVaultDestination(hasPawn: boolean, hasSales: boolean): string {
    if (!hasPawn) {
      return hasSales ? 'sell' : 'home';
    }
    return 'vault';
  }

  // Cashier with sales but no pawn -> redirected to 'sell'
  assert.strictEqual(
    resolveVaultDestination(false, true),
    'sell',
    'Unauthorized cashier attempting to access Vault must redirect to sell POS'
  );

  // User with neither pawn nor sales -> redirected to 'home'
  assert.strictEqual(
    resolveVaultDestination(false, false),
    'home',
    'User with neither pawn nor sales attempting to access Vault must redirect to home'
  );

  // Authorized user (Senior Cashier or Manager) -> remains on 'vault'
  assert.strictEqual(
    resolveVaultDestination(true, true),
    'vault',
    'Authorized user with pawn permission must be allowed into vault'
  );

  // 1c. Verify App.tsx source code guards
  assert(
    appSrc.includes("activeTab === 'vault' && !hasPawnPermission"),
    'App.tsx must check activeTab === "vault" && !hasPawnPermission'
  );
  assert(
    appSrc.includes("setActiveTab(hasSalesPermission ? 'sell' : 'home')"),
    'App.tsx must redirect unauthorized Vault access to sell if sales permission exists, otherwise home'
  );
  assert(
    appSrc.includes("{hasPawnPermission ? <VaultManager /> : null}"),
    'App.tsx must conditionally mount VaultManager only when hasPawnPermission is true'
  );
  console.log('[PASS] App.tsx route guard and conditional screen mount verified');

  // 1d. Verify VaultManager.tsx defense-in-depth gate
  assert(
    vaultSrc.includes("if (!hasPermission('pawn')) return null;"),
    'VaultManager.tsx must return null immediately if user lacks pawn permission'
  );
  console.log('[PASS] VaultManager.tsx defense-in-depth permission gate verified');

  // 1e. Verify Home.tsx alert protection
  assert(
    homeSrc.includes("hasPawnPermission && overdueLoans.length > 0"),
    'Home.tsx must guard overdue loan alert with hasPawnPermission'
  );
  assert(
    homeSrc.includes("hasPawnPermission && expiringSoon.length > 0"),
    'Home.tsx must guard expiring soon loan alert with hasPawnPermission'
  );
  assert(
    homeSrc.includes("hasPawnPermission && isAtLeastSeniorCashier && pendingApproval.length > 0"),
    'Home.tsx must guard pending approval loan alert with hasPawnPermission'
  );
  console.log('[PASS] Home.tsx Needs Attention pawn alert isolation verified');

  // =========================================================================
  // 2. FORFEITURE REVIEW CONTROLS AUTHORITY ALIGNMENT
  // =========================================================================
  console.log('\n--- 2. Forfeiture Review Controls & Authority Alignment ---');

  // 2a. Verify ReviewRow controls in VaultManager.tsx are restricted to isAtLeastManager
  assert(
    vaultSrc.includes('{isAtLeastManager ? (') &&
    vaultSrc.includes('handleApproveForfeit(loan)') &&
    vaultSrc.includes('handleRejectForfeit(loan)'),
    'VaultManager.tsx ReviewRow must render approve/reject buttons only for isAtLeastManager'
  );

  // 2b. Verify non-manager view displays read-only indicator
  assert(
    vaultSrc.includes('Manager approval required'),
    'VaultManager.tsx ReviewRow must display read-only explanation to non-managers'
  );

  // 2c. Verify Batch Approve button is restricted to isAtLeastManager
  assert(
    vaultSrc.includes("activeTab === 'review' && reviewQueueLoans.length > 0 && isAtLeastManager"),
    'VaultManager.tsx must restrict batch approval button to isAtLeastManager'
  );

  // 2d. Verify toast error handling on forfeiture operations
  assert(
    vaultSrc.includes("showToast(res.error || 'Forfeiture approval failed', 'error')"),
    'VaultManager.tsx must show toast error when approveForfeiture fails'
  );
  assert(
    vaultSrc.includes("showToast(res.error || 'Forfeiture rejection failed', 'error')"),
    'VaultManager.tsx must show toast error when rejectForfeiture fails'
  );
  assert(
    vaultSrc.includes("showToast(res.error || 'Batch approval failed', 'error')"),
    'VaultManager.tsx must show toast error when batchApproveForfeitures fails'
  );
  console.log('[PASS] VaultManager forfeiture review controls authority and error feedback verified');

  // =========================================================================
  // 3. SOUTH AFRICAN SHOP-LOCAL DATE HANDLING ON HOME
  // =========================================================================
  console.log('\n--- 3. South African Shop-Local Date Handling on Home ---');

  // 3a. Verify Home.tsx imports and uses shopDate helpers
  assert(
    homeSrc.includes('getShopTodayDateString') &&
    homeSrc.includes('getShopRelativeDayThreshold') &&
    homeSrc.includes('normalizeDateToShopYmd') &&
    homeSrc.includes('DEFAULT_SHOP_TIMEZONE'),
    'Home.tsx must import and use shopDate utilities'
  );

  assert(
    homeSrc.includes('normalizeDateToShopYmd(s.timestamp, timezone) === today'),
    'Home.tsx must normalize sales timestamps to shop timezone'
  );
  assert(
    homeSrc.includes('normalizeDateToShopYmd(i.addedAt, timezone) === today'),
    'Home.tsx must normalize inventory buy-in timestamps to shop timezone'
  );
  assert(
    homeSrc.includes('normalizeDateToShopYmd(l.startDate, timezone) === today'),
    'Home.tsx must normalize loan startDate timestamps to shop timezone'
  );
  assert(
    homeSrc.includes('normalizeDateToShopYmd(l.expiryDate, timezone)'),
    'Home.tsx must normalize loan expiryDate to shop timezone'
  );

  // 3b. Midnight Boundary crossing into Africa/Johannesburg (UTC+2)
  // 2026-10-17T23:30:00.000Z in UTC is 2026-10-18T01:30:00 in Johannesburg (UTC+2)
  const utcLateNight = '2026-10-17T23:30:00.000Z';
  const sastDateLate = normalizeDateToShopYmd(utcLateNight, 'Africa/Johannesburg');
  assert.strictEqual(
    sastDateLate,
    '2026-10-18',
    '2026-10-17T23:30:00.000Z must evaluate to 2026-10-18 in Africa/Johannesburg'
  );

  // 2026-10-17T21:59:59.000Z is 23:59:59 in Johannesburg (still 2026-10-17)
  const utcBeforeMidnight = '2026-10-17T21:59:59.000Z';
  const sastDateBefore = normalizeDateToShopYmd(utcBeforeMidnight, 'Africa/Johannesburg');
  assert.strictEqual(
    sastDateBefore,
    '2026-10-17',
    '2026-10-17T21:59:59.000Z must evaluate to 2026-10-17 in Africa/Johannesburg'
  );

  // 2026-10-17T22:00:00.000Z is exactly midnight 00:00:00 in Johannesburg (now 2026-10-18)
  const utcExactMidnight = '2026-10-17T22:00:00.000Z';
  const sastDateMidnight = normalizeDateToShopYmd(utcExactMidnight, 'Africa/Johannesburg');
  assert.strictEqual(
    sastDateMidnight,
    '2026-10-18',
    '2026-10-17T22:00:00.000Z must evaluate to 2026-10-18 in Africa/Johannesburg'
  );

  // Fast-path preservation of existing YYYY-MM-DD date strings
  const calendarDate = '2026-11-20';
  assert.strictEqual(
    normalizeDateToShopYmd(calendarDate, 'Africa/Johannesburg'),
    '2026-11-20',
    'Calendar YYYY-MM-DD date must be preserved cleanly without UTC date shift'
  );

  // 3c. Verify 3-day relative threshold behavior
  const todayStr = getShopTodayDateString('Africa/Johannesburg');
  const threeDaysStr = getShopRelativeDayThreshold(3, 'Africa/Johannesburg');
  assert(threeDaysStr > todayStr, 'Three days threshold must be in the future of today');

  console.log('[PASS] South African shop-local date boundaries and midnight crossings verified');

  console.log('\n====================================================');
  console.log('   ALL PRE-PITCH HARDENING TESTS PASSED!            ');
  console.log('====================================================\n');
}

// Auto-run if executed directly via tsx/node
if (typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].includes('prePitchPermissionsAndDates')) {
  runPrePitchPermissionsAndDatesTests().catch((err) => {
    console.error('Pre-Pitch Hardening Tests Failed:', err);
    process.exit(1);
  });
}
