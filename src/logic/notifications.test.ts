import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { scheduleMock, checkPermissionsMock, requestPermissionsMock, createChannelMock } = vi.hoisted(() => ({
  scheduleMock: vi.fn().mockResolvedValue({ notifications: [] }),
  checkPermissionsMock: vi.fn().mockResolvedValue({ display: 'granted' }),
  requestPermissionsMock: vi.fn().mockResolvedValue({ display: 'granted' }),
  createChannelMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: checkPermissionsMock,
    requestPermissions: requestPermissionsMock,
    createChannel: createChannelMock,
    schedule: scheduleMock,
  },
}));

import {
  notifyApprovalPinAutoChanged,
  OWNER_DEVICE_ID_KEY,
  SECURITY_NOTIFICATION_CHANNEL_ID,
} from './notifications';
import { setActiveSessionRole } from './roles';
import { db } from '../db';
import { getOwnerDeviceId, setOwnerDeviceId } from './cloudSync';

describe('notifications.ts Approval PIN auto-change phone alert', () => {
  beforeEach(async () => {
    scheduleMock.mockClear();
    checkPermissionsMock.mockReset().mockResolvedValue({ display: 'granted' });
    requestPermissionsMock.mockReset().mockResolvedValue({ display: 'granted' });
    createChannelMock.mockClear();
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
    expect(payload.notifications[0].title).toBe('Approval PIN Auto-Changed');
    expect(payload.notifications[0].channelId).toBe(SECURITY_NOTIFICATION_CHANNEL_ID);
    expect(Number.isInteger(payload.notifications[0].id)).toBe(true);
    expect(payload.notifications[0].id).toBeGreaterThan(0);
    expect(payload.notifications[0].id).toBeLessThanOrEqual(2147483647);
    expect(createChannelMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: SECURITY_NOTIFICATION_CHANNEL_ID, importance: 4 })
    );
    expect(payload.notifications[0].body).toContain('Raju');
    expect(payload.notifications[0].body).toContain('2026-27/0012');
    expect(payload.notifications[0].extra).toEqual({ targetScreen: 'owner' });

    setActiveSessionRole(null);
  });

  it('requests notification permission when status is prompt before scheduling', async () => {
    checkPermissionsMock.mockResolvedValueOnce({ display: 'prompt' });
    requestPermissionsMock.mockResolvedValueOnce({ display: 'granted' });
    setActiveSessionRole('owner');

    const res = await notifyApprovalPinAutoChanged({ operatorName: 'Suresh', billNo: 'B-999' });
    expect(res).toBe(true);
    expect(requestPermissionsMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock.mock.calls[0][0].notifications[0].id).toBeLessThanOrEqual(2147483647);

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
