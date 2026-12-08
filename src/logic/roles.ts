import type { DBUser, UserRole } from '../db';

/**
 * Role checking helpers for Hospivo
 * Rules:
 * - Owner sees everything including profit and purchase price.
 * - Cashier: selling screens only; NO profit, NO purchase price,
 *   cannot edit MRP, cannot edit/delete a finished bill.
 * - Runner: scanner only.
 */

export function isOwner(
  user: DBUser | { role?: UserRole | string } | null | undefined
): boolean {
  return user?.role === 'owner';
}

export function canSeeProfit(
  user: DBUser | { role?: UserRole | string } | null | undefined
): boolean {
  return isOwner(user);
}

export function canSeePurchasePrice(
  user: DBUser | { role?: UserRole | string } | null | undefined
): boolean {
  return isOwner(user);
}

const ACTIVE_ROLE_SESSION_KEY = 'hospivo_active_session_role';
let _memoryActiveRole: string | null = null;

export function setActiveSessionRole(role: string | null | undefined): void {
  _memoryActiveRole = role ? String(role) : null;
  if (typeof sessionStorage !== 'undefined') {
    try {
      if (_memoryActiveRole) {
        sessionStorage.setItem(ACTIVE_ROLE_SESSION_KEY, _memoryActiveRole);
      } else {
        sessionStorage.removeItem(ACTIVE_ROLE_SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }
}

export function getActiveSessionRole(): string | null {
  if (_memoryActiveRole) return _memoryActiveRole;
  if (typeof sessionStorage !== 'undefined') {
    try {
      return sessionStorage.getItem(ACTIVE_ROLE_SESSION_KEY);
    } catch {
      return null;
    }
  }
  return null;
}

export function isOwnerSessionActive(
  user?: DBUser | { role?: UserRole | string } | null
): boolean {
  if (user !== undefined) {
    return isOwner(user);
  }
  return getActiveSessionRole() === 'owner';
}
