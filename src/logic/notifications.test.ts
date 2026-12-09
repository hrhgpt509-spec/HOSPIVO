import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { scheduleMock, checkPermissionsMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn().mockResolvedValue({ notifications: [] }),
  checkPermissionsMock: vi.fn().mockResolvedValue({ display: 'granted' }),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: checkPermissionsMock,
    schedule: scheduleMock,
  },
}));

import {
  notifyApprovalPinAutoChanged,
  OWNER_DEVICE_ID_KEY,
} from './notifications';
import { setActiveSessionRole } from './roles';
import { db } from '../db';
import { getOwnerDeviceId, setOwnerDeviceId } from './cloudSync';

describe('notifications.ts Approval PIN auto-change phone alert', () => {
  beforeEach(async () => {
    scheduleMock.mockClear();
    checkPermissionsMock.mockClear();
    setActiveSessionRole(null);
    await db.settings.delete(OWNER_DEVICE_ID_KEY).catch(() => {});
    await db.settings.delete('cloud_sync_config').catch(() => {});
  });

  it('dispatches Android local notification ONLY for Owner session when Approval PIN auto-changes', async () => {
    setActiveSessionRole('cashier');
    const cashierResult = await notifyApprovalPinAutoChanged({
      operatorName: 'Raju',
      actionCategory: 'discount_above_limit',
      billNo: '2026-27/0012',
    });
    expect(cashierResult).toBe(false);
    expect(scheduleMock).not.toHaveBeenCalled();

    setActiveSessionRole('owner');
    const ownerResult = await notifyApprovalPinAutoChanged({
      operatorName: 'Raju',
      actionCategory: 'discount_above_limit',
      billNo: '2026-27/0012',
    });
    expect(ownerResult).toBe(true);
    expect(scheduleMock).toHaveBeenCalledTimes(1);
    const payload = scheduleMock.mock.calls[0][0];
    expect(payload.notifications[0].title).toBe('Approval PIN Auto-Updated');
    expect(payload.notifications[0].body).toContain('Raju');
    expect(payload.notifications[0].body).toContain('2026-27/0012');
    expect(payload.notifications[0].extra).toEqual({ targetScreen: 'owner' });

    setActiveSessionRole(null);
  });

  it('persists designated Owner Device and routes notifications ONLY to matching Owner Phone even outside Owner Area', async () => {
    await db.settings.put({
      key: 'cloud_sync_config',
      value: { cloudEnabled: true, deviceId: 'device-owner-phone', deviceName: 'Owner Phone' },
    });

    await setOwnerDeviceId('device-owner-phone');
    expect(await getOwnerDeviceId()).toBe('device-owner-phone');

    // Outside Owner Area (activeSessionRole === null) on the designated Owner Phone -> STILL notifies phone!
    setActiveSessionRole(null);
    const matchingRes = await notifyApprovalPinAutoChanged({
      operatorName: 'Amit',
      actionCategory: 'price_change',
      billNo: 'B-205',
    });
    expect(matchingRes).toBe(true);
    expect(scheduleMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock.mock.calls[0][0].notifications[0].extra).toEqual({
      targetScreen: 'owner',
      targetDeviceId: 'device-owner-phone',
    });

    // Different device (e.g. counter tablet) -> does NOT notify even if designated Owner Device exists in store
    scheduleMock.mockClear();
    await db.settings.put({
      key: 'cloud_sync_config',
      value: { cloudEnabled: true, deviceId: 'device-counter-pc', deviceName: 'Counter PC' },
    });
    setActiveSessionRole('owner');
    const otherDeviceRes = await notifyApprovalPinAutoChanged({
      operatorName: 'Amit',
      actionCategory: 'price_change',
      billNo: 'B-205',
    });
    expect(otherDeviceRes).toBe(false);
    expect(scheduleMock).not.toHaveBeenCalled();

    setActiveSessionRole(null);
  });
});
