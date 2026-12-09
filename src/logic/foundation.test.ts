import { describe, it, expect, beforeEach, vi } from 'vitest';
import { rupeesToPaise, paiseToRupees, formatRupees } from './money';
import { validatePin, hashPin, verifyPin } from './pin';
import {
  setApprovalPin,
  verifyApprovalPin,
  validateApprovalPin,
  validateStaffPin,
  recordPermissionPinDiscountAlert,
  getPermissionPinSecurityAlerts,
  rotateApprovalPinWithValidation,
  autoRotateApprovalPinWithOwnerPin,
  customRotateApprovalPinWithOwnerPin,
  resolveExcessDiscountGate,
  getApprovalPinAutoChangeConfig,
  setApprovalPinAutoChangeConfig,
  shouldAutoRotateApprovalPin,
  executeAutoRotateApprovalPinIfConfigured,
  getOwnerActiveApprovalPinInfo,
  _resetApprovalStoreForTesting,
  _seedUserForTesting,
} from './approvals';

describe('money.ts foundation tests', () => {
  it('converts rupees to paise and back correctly', () => {
    expect(rupeesToPaise(100)).toBe(10000);
    expect(rupeesToPaise(12.5)).toBe(1250);
    expect(rupeesToPaise(0)).toBe(0);

    expect(paiseToRupees(10000)).toBe(100);
    expect(paiseToRupees(1250)).toBe(12.5);
    expect(paiseToRupees(0)).toBe(0);
  });

  it('formats rupees in Indian numbering style', () => {
    expect(formatRupees(1240000)).toBe('Rs. 12,400');
    expect(formatRupees(1240050)).toBe('Rs. 12,400.50');
    expect(formatRupees(0)).toBe('Rs. 0');
  });
});

describe('pin.ts foundation tests', () => {
  it('rejects 3, 5 and 6 digit PINs and accepts 4 digits', () => {
    const threeDigitResult = validatePin('123');
    expect(threeDigitResult.valid).toBe(false);

    const fourDigitResult = validatePin('1234');
    expect(fourDigitResult.valid).toBe(true);

    const fiveDigitResult = validatePin('12345');
    expect(fiveDigitResult.valid).toBe(false);

    const sixDigitResult = validatePin('123456');
    expect(sixDigitResult.valid).toBe(false);

    const sevenDigitResult = validatePin('1234567');
    expect(sevenDigitResult.valid).toBe(false);
  });

  it('verifies a correct PIN and fails for a wrong PIN', async () => {
    const { hash, salt } = await hashPin('4567');
    const user = { pinHash: hash, pinSalt: salt };

    const correctVerify = await verifyPin('4567', user);
    expect(correctVerify).toBe(true);

    const wrongVerify = await verifyPin('1111', user);
    expect(wrongVerify).toBe(false);
  });
});

describe('approvals.ts Approval PIN tests', () => {
  beforeEach(() => {
    _resetApprovalStoreForTesting();
    vi.useRealTimers();
  });

  it('Approval PIN equal to Owner PIN rejected', async () => {
    const ownerPin = '1234';
    // 1. Rejected when checked against passed-in plain PINs
    const res = await setApprovalPin('1234', [ownerPin]);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('approval_pin_same_as_owner_or_staff');

    // 2. Rejected when Owner user exists in database
    const { hash, salt } = await hashPin(ownerPin);
    _seedUserForTesting({
      id: 'owner',
      name: 'Owner',
      role: 'owner',
      pinHash: hash,
      pinSalt: salt,
      active: true,
    });

    const resDb = await setApprovalPin('1234');
    expect(resDb.ok).toBe(false);
    expect(resDb.error).toBe('approval_pin_same_as_owner_or_staff');
  });

  it('rejects Approval PIN of invalid length', async () => {
    const res = await setApprovalPin('123');
    expect(res.ok).toBe(false);
    expect(res.error).toBe('approval_pin_length');
  });

  it('validates candidate approval PIN and staff PIN', async () => {
    // Approval PIN candidate validation
    expect(validateApprovalPin('12').error).toBe('approval_pin_length');
    expect(validateApprovalPin('1234', '4321').error).toBe('approval_pin_mismatch');
    expect(validateApprovalPin('1234', '1234', ['1234']).error).toBe('approval_pin_same_as_owner_or_staff');
    expect(validateApprovalPin('1234', '1234', ['9999']).ok).toBe(true);

    // Staff PIN validation
    const resLength = await validateStaffPin('12');
    expect(resLength.ok).toBe(false);
    expect(resLength.error).toBe('staff_pin_length');

    const resOwner = await validateStaffPin('1234', '1234');
    expect(resOwner.ok).toBe(false);
    expect(resOwner.error).toBe('staff_pin_same_as_owner');

    const resDup = await validateStaffPin('2222', '1234', ['2222']);
    expect(resDup.ok).toBe(false);
    expect(resDup.error).toBe('staff_pin_duplicate');

    await setApprovalPin('9876', ['1234']);
    const resApproval = await validateStaffPin('9876', '1234');
    expect(resApproval.ok).toBe(false);
    expect(resApproval.error).toBe('staff_pin_same_as_approval');

    const resOk = await validateStaffPin('3456', '1234', ['2222']);
    expect(resOk.ok).toBe(true);
  });

  it('correct PIN verifies', async () => {
    const setResult = await setApprovalPin('9876', ['1234']);
    expect(setResult.ok).toBe(true);

    const verifyResult = await verifyApprovalPin('9876');
    expect(verifyResult.ok).toBe(true);
    expect(verifyResult.status).toBe('ok');
  });

  it('3 wrong tries lock it', async () => {
    await setApprovalPin('9876', ['1234']);

    // Attempt 1: wrong
    const try1 = await verifyApprovalPin('0000');
    expect(try1.ok).toBe(false);
    expect(try1.status).toBe('wrong');
    if (try1.status === 'wrong') {
      expect(try1.triesLeft).toBe(2);
    }

    // Attempt 2: wrong
    const try2 = await verifyApprovalPin('0000');
    expect(try2.ok).toBe(false);
    expect(try2.status).toBe('wrong');
    if (try2.status === 'wrong') {
      expect(try2.triesLeft).toBe(1);
    }

    // Attempt 3: locks for 5 minutes
    const try3 = await verifyApprovalPin('0000');
    expect(try3.ok).toBe(false);
    expect(try3.status).toBe('locked');
    if (try3.status === 'locked') {
      expect(try3.minutesLeft).toBe(5);
    }

    // Even with the correct PIN, it is now locked
    const lockedTry = await verifyApprovalPin('9876');
    expect(lockedTry.ok).toBe(false);
    expect(lockedTry.status).toBe('locked');
  });

  it('the lock ends after 5 minutes', async () => {
    vi.useFakeTimers();
    await setApprovalPin('9876', ['1234']);

    // Fail 3 times to trigger lock
    await verifyApprovalPin('0000');
    await verifyApprovalPin('0000');
    const lockedRes = await verifyApprovalPin('0000');
    expect(lockedRes.status).toBe('locked');

    // Advance time by 5 minutes + 1 second
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000);

    // Now correct PIN succeeds!
    const afterLockRes = await verifyApprovalPin('9876');
    expect(afterLockRes.ok).toBe(true);
    expect(afterLockRes.status).toBe('ok');

    vi.useRealTimers();
  });
});

import { attemptUserLogin, _resetLoginLockForTesting } from './auth';

describe('auth.ts Login wait tests', () => {
  beforeEach(() => {
    _resetLoginLockForTesting();
    vi.useRealTimers();
  });

  it('5 wrong tries lock the user, lock ends after 2 minutes, and correct PIN resets', async () => {
    const { hash, salt } = await hashPin('5555');
    const user = {
      id: 'test_user_1',
      name: 'Raju',
      role: 'cashier' as const,
      pinHash: hash,
      pinSalt: salt,
      pinLength: 4,
      active: true,
    };

    // Attempts 1 to 4: wrong
    for (let i = 1; i <= 4; i++) {
      const res = await attemptUserLogin(user, '0000');
      expect(res.ok).toBe(false);
      if (!res.ok && res.status === 'wrong') {
        expect(res.attempts).toBe(i);
        expect(res.triesLeft).toBe(5 - i);
      }
    }

    // Attempt 5: locks for 2 minutes
    const res5 = await attemptUserLogin(user, '0000');
    expect(res5.ok).toBe(false);
    expect(res5.status).toBe('locked');
    if (!res5.ok && res5.status === 'locked') {
      expect(res5.minutesLeft).toBe(2);
    }

    // Trying correct PIN while locked is still rejected as locked
    const lockedTry = await attemptUserLogin(user, '5555');
    expect(lockedTry.ok).toBe(false);
    expect(lockedTry.status).toBe('locked');

    // Fast-forward 2 minutes
    vi.useFakeTimers();
    vi.advanceTimersByTime(2 * 60 * 1000 + 1000);

    // Lock has ended, correct PIN succeeds and resets count!
    const successRes = await attemptUserLogin(user, '5555');
    expect(successRes.ok).toBe(true);
    if (successRes.ok) {
      expect(successRes.user.name).toBe('Raju');
    }

    // Subsequent wrong attempt starts back at 1 failed attempt, not 5
    const nextWrong = await attemptUserLogin(user, '0000');
    expect(nextWrong.ok).toBe(false);
    if (!nextWrong.ok && nextWrong.status === 'wrong') {
      expect(nextWrong.attempts).toBe(1);
      expect(nextWrong.triesLeft).toBe(4);
    }

    vi.useRealTimers();
  });
});

import { capitalizeWords, toUpperAlphanumeric, filterDigits } from './format';
import {
  isOwner,
  canSeeProfit,
  canSeePurchasePrice,
  setActiveSessionRole,
  isOwnerSessionActive,
} from './roles';
import type { DBUser } from '../db';

describe('format.ts auto-capitalization and input helpers', () => {
  it('capitalizes first letter of words, preserves uppercase, and does not capitalize after apostrophes', () => {
    expect(capitalizeWords('maa durga medical hall')).toBe('Maa Durga Medical Hall');
    expect(capitalizeWords('sunil kumar')).toBe('Sunil Kumar');
    expect(capitalizeWords("women's")).toBe("Women's");
    expect(capitalizeWords("old women's college road, near kranti hotel")).toBe(
      "Old Women's College Road, Near Kranti Hotel"
    );
    // Preserves existing uppercase
    expect(capitalizeWords('Dolo 650MG')).toBe('Dolo 650MG');
  });

  it('filters digits for phone numbers and converts GST/licence to uppercase', () => {
    expect(filterDigits('9006286255')).toBe('9006286255');
    expect(filterDigits('900-628-6255')).toBe('9006286255');
    expect(filterDigits('Phone: +91 90062 86255')).toBe('919006286255');

    expect(toUpperAlphanumeric('09aaaaa0000a1z5')).toBe('09AAAAA0000A1Z5');
    expect(toUpperAlphanumeric('up-mrt-20b/8892')).toBe('UP-MRT-20B/8892');
  });
});

describe('roles.ts role helper tests', () => {
  const ownerUser: DBUser = {
    id: 'owner-1',
    name: 'Sunil Kumar',
    role: 'owner',
    pinHash: 'dummy_hash',
    pinSalt: 'dummy_salt',
    active: true,
  };

  const cashierUser: DBUser = {
    id: 'cashier-1',
    name: 'Raju Cashier',
    role: 'cashier',
    pinHash: 'dummy_hash',
    pinSalt: 'dummy_salt',
    active: true,
  };

  const runnerUser: DBUser = {
    id: 'runner-1',
    name: 'Mohan Runner',
    role: 'runner',
    pinHash: 'dummy_hash',
    pinSalt: 'dummy_salt',
    active: true,
  };

  it('correctly identifies owner', () => {
    expect(isOwner(ownerUser)).toBe(true);
    expect(isOwner(cashierUser)).toBe(false);
    expect(isOwner(runnerUser)).toBe(false);
    expect(isOwner(null)).toBe(false);
    expect(isOwner(undefined)).toBe(false);
  });

  it('owner can see profit, cashier and runner cannot', () => {
    expect(canSeeProfit(ownerUser)).toBe(true);
    expect(canSeeProfit(cashierUser)).toBe(false);
    expect(canSeeProfit(runnerUser)).toBe(false);
    expect(canSeeProfit(null)).toBe(false);
  });

  it('owner can see purchase price, cashier and runner cannot', () => {
    expect(canSeePurchasePrice(ownerUser)).toBe(true);
    expect(canSeePurchasePrice(cashierUser)).toBe(false);
    expect(canSeePurchasePrice(runnerUser)).toBe(false);
    expect(canSeePurchasePrice(null)).toBe(false);
  });
});

describe('Permission PIN security notification & rotation validation', () => {
  it('records security alert when staff uses Permission PIN and enforces PIN uniqueness on rotation', async () => {
    _resetApprovalStoreForTesting();
    const ownerHash = await hashPin('1111');
    const staffHash = await hashPin('2222');
    _seedUserForTesting({
      id: 'owner',
      name: 'Owner',
      role: 'owner',
      pinHash: ownerHash.hash,
      pinSalt: ownerHash.salt,
      active: true,
    });
    _seedUserForTesting({
      id: 'staff-1',
      name: 'Raju',
      role: 'cashier',
      pinHash: staffHash.hash,
      pinSalt: staffHash.salt,
      active: true,
    });
    await setApprovalPin('9999');

    const alert = await recordPermissionPinDiscountAlert({
      operatorName: 'Raju',
      billId: 42,
      billNo: '25-26/0042',
      totalPaise: 85000,
      discountPaise: 15000,
      discountPercent: 15,
    });
    expect(alert.operatorName).toBe('Raju');
    expect((await getPermissionPinSecurityAlerts()).length).toBe(1);

    // Rejects wrong length
    expect((await rotateApprovalPinWithValidation('12')).error).toBe('approval_pin_length');
    // Rejects current Permission PIN
    expect((await rotateApprovalPinWithValidation('9999')).error).toBe('approval_pin_same_as_current');
    // Rejects Owner PIN and Staff PIN
    expect((await rotateApprovalPinWithValidation('1111')).error).toBe('approval_pin_same_as_owner_or_staff');
    expect((await rotateApprovalPinWithValidation('2222')).error).toBe('approval_pin_same_as_owner_or_staff');

    // Accepts a distinct valid PIN, updates Permission PIN, and clears the alert
    const rotated = await rotateApprovalPinWithValidation('7788');
    expect(rotated.ok).toBe(true);
    expect((await getPermissionPinSecurityAlerts()).length).toBe(0);
    expect((await verifyApprovalPin('7788')).ok).toBe(true);
  });

  it('restricts Approval PIN alerts to Owner session and auto-generates a unique Approval PIN after Owner PIN confirmation', async () => {
    _resetApprovalStoreForTesting();
    const ownerHash = await hashPin('1111');
    const staffHash = await hashPin('2222');
    _seedUserForTesting({
      id: 'owner',
      name: 'Owner',
      role: 'owner',
      pinHash: ownerHash.hash,
      pinSalt: ownerHash.salt,
      active: true,
    });
    _seedUserForTesting({
      id: 'staff-1',
      name: 'Raju',
      role: 'cashier',
      pinHash: staffHash.hash,
      pinSalt: staffHash.salt,
      active: true,
    });
    await setApprovalPin('9999');

    // Staff session must NOT be treated as Owner session
    setActiveSessionRole('cashier');
    expect(isOwnerSessionActive()).toBe(false);

    await recordPermissionPinDiscountAlert({
      operatorName: 'Raju',
      billId: 99,
      billNo: '25-26/0099',
      totalPaise: 50000,
      discountPaise: 10000,
      discountPercent: 20,
    });
    expect((await getPermissionPinSecurityAlerts()).length).toBe(1);

    // Owner session IS active
    setActiveSessionRole('owner');
    expect(isOwnerSessionActive()).toBe(true);

    // Wrong Owner PIN fails and keeps alert open
    const badAttempt = await autoRotateApprovalPinWithOwnerPin('0000');
    expect(badAttempt.ok).toBe(false);
    expect(badAttempt.error).toBe('owner_pin_incorrect');
    expect((await getPermissionPinSecurityAlerts()).length).toBe(1);

    // Valid Owner PIN auto-generates a unique Approval PIN and resolves the alert
    const goodAttempt = await autoRotateApprovalPinWithOwnerPin('1111');
    expect(goodAttempt.ok).toBe(true);
    expect(goodAttempt.newPin).toMatch(/^\d{4}$/);
    expect(goodAttempt.newPin).not.toBe('1111');
    expect(goodAttempt.newPin).not.toBe('2222');
    expect(goodAttempt.newPin).not.toBe('9999');
    expect((await verifyApprovalPin(goodAttempt.newPin!)).ok).toBe(true);
    expect((await getPermissionPinSecurityAlerts()).length).toBe(0);
    setActiveSessionRole(null);
  });

  it('routes Owner excess discount to confirmation dialog (no PIN, block, or remote approval) while keeping Staff gated', () => {
    const owner = { id: 'owner', name: 'Owner', role: 'owner' };
    const cashier = { id: 'staff-1', name: 'Raju', role: 'cashier' };

    expect(resolveExcessDiscountGate(owner, 'local_pin', true)).toBe('owner_confirm');
    expect(resolveExcessDiscountGate(owner, 'remote_approval', true)).toBe('owner_confirm');
    expect(resolveExcessDiscountGate(owner, 'blocked_offline', false)).toBe('owner_confirm');

    expect(resolveExcessDiscountGate(cashier, 'local_pin', true)).toBe('approval_required');
    expect(resolveExcessDiscountGate(cashier, 'remote_approval', false)).toBe('approval_required');
    expect(resolveExcessDiscountGate(cashier, 'blocked_offline', false)).toBe('blocked_offline');
  });

  it('respects configurable Approval PIN auto-change policy (never rotates when OFF/manual, rotates uniquely when ON)', async () => {
    await _seedUserForTesting({ id: 'owner-1', name: 'Owner', role: 'owner', pin: '1111' });
    await _seedUserForTesting({ id: 'staff-1', name: 'Raju', role: 'cashier', pin: '2222' });
    await setApprovalPin('9999');

    // Default policy is disabled (manual only)
    const defCfg = await getApprovalPinAutoChangeConfig();
    expect(defCfg.enabled).toBe(false);
    const noRotate = await executeAutoRotateApprovalPinIfConfigured({
      isStaff: true,
      actionCategory: 'discount_above_limit',
      operatorName: 'Raju',
      billNo: 'B-100',
    });
    expect(noRotate.rotated).toBe(false);
    expect((await verifyApprovalPin('9999')).ok).toBe(true);

    // Scope checks
    expect(
      shouldAutoRotateApprovalPin(
        { enabled: true, scope: 'manual_only', timing: 'immediate', pinRule: 'auto_generate_unique' },
        { isStaff: true, actionCategory: 'discount_above_limit' }
      )
    ).toBe(false);
    expect(
      shouldAutoRotateApprovalPin(
        { enabled: true, scope: 'after_staff_discount', timing: 'immediate', pinRule: 'auto_generate_unique' },
        { isStaff: true, actionCategory: 'price_change' }
      )
    ).toBe(false);
    expect(
      shouldAutoRotateApprovalPin(
        { enabled: true, scope: 'after_any_staff_action', timing: 'immediate', pinRule: 'auto_generate_unique' },
        { isStaff: true, actionCategory: 'price_change' }
      )
    ).toBe(true);

    // Enable auto-change for staff discount override
    await setApprovalPinAutoChangeConfig({
      enabled: true,
      scope: 'after_staff_discount',
      timing: 'immediate',
      pinRule: 'auto_generate_unique',
    });

    const rotated = await executeAutoRotateApprovalPinIfConfigured({
      isStaff: true,
      actionCategory: 'discount_above_limit',
      operatorName: 'Raju',
      billNo: 'B-101',
    });
    expect(rotated.rotated).toBe(true);
    expect(rotated.newPin).toMatch(/^\d{4}$/);
    expect(rotated.newPin).not.toBe('9999');
    expect(rotated.newPin).not.toBe('1111');
    expect(rotated.newPin).not.toBe('2222');
    expect((await verifyApprovalPin(rotated.newPin!)).ok).toBe(true);

    // Owner Area displays the newly auto-changed Approval PIN strictly for Owner sessions
    const { setActiveSessionRole } = await import('./roles');
    setActiveSessionRole('cashier');
    expect(await getOwnerActiveApprovalPinInfo()).toBeNull();
    setActiveSessionRole('owner');
    const pinInfo = await getOwnerActiveApprovalPinInfo();
    expect(pinInfo).not.toBeNull();
    expect(pinInfo?.pin).toBe(rotated.newPin);
    expect(pinInfo?.autoChanged).toBe(true);
    expect(typeof pinInfo?.updatedAt).toBe('string');
    setActiveSessionRole(null);

    // Timing & PIN rule checks: prompt_owner or require_owner_pin blocks background auto-rotation
    const { getAutoChangeDelayMs } = await import('./approvals');
    expect(getAutoChangeDelayMs('immediate')).toBe(0);
    expect(getAutoChangeDelayMs('delay_5s')).toBe(5000);
    expect(getAutoChangeDelayMs('delay_30s')).toBe(30000);
    expect(getAutoChangeDelayMs('delay_1m')).toBe(60000);
    expect(
      shouldAutoRotateApprovalPin(
        { enabled: true, scope: 'after_every_use', timing: 'prompt_owner', pinRule: 'auto_generate_unique' },
        { isStaff: true, actionCategory: 'price_change' }
      )
    ).toBe(false);
    expect(
      shouldAutoRotateApprovalPin(
        { enabled: true, scope: 'after_every_use', timing: 'immediate', pinRule: 'require_owner_pin' },
        { isStaff: true, actionCategory: 'price_change' }
      )
    ).toBe(false);
  });
});


