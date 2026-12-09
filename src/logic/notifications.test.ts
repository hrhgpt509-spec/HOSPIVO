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

import { notifyApprovalPinAutoChanged } from './notifications';
import { setActiveSessionRole } from './roles';

describe('notifications.ts Approval PIN auto-change phone alert', () => {
  beforeEach(() => {
    scheduleMock.mockClear();
    checkPermissionsMock.mockClear();
    setActiveSessionRole(null);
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
});
