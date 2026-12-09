import { describe, it, expect } from 'vitest';
import { getRemoteApprovalReasonKeys } from './ApprovalDialog';
import { en } from '../i18n/en';
import type { ApprovalActionCategory } from '../logic/approvals';

describe('ApprovalDialog situation-specific remote approval reasons', () => {
  const categories: ApprovalActionCategory[] = [
    'delete_or_correct_bill',
    'price_change',
    'discount_above_limit',
    'stock_correction',
    'cash_mismatch',
  ];

  it('returns 3 distinct situation-specific reason keys for each of the 5 categories', () => {
    const firstDefaults = new Set<string>();

    for (const cat of categories) {
      const keys = getRemoteApprovalReasonKeys(cat);
      expect(keys).toHaveLength(3);
      for (const fullKey of keys) {
        const subKey = fullKey.replace('remote_approval.', '') as keyof typeof en.remote_approval;
        const label = en.remote_approval[subKey];
        expect(typeof label).toBe('string');
        expect(label.length).toBeGreaterThan(5);
        expect(label.toLowerCase()).not.toContain('grahak ne mana kiya');
      }
      firstDefaults.add(keys[0]);
    }

    // Every category has its own distinct default reason
    expect(firstDefaults.size).toBe(categories.length);
  });

  it('supports rule alias keys delete_finished_bill, price_override, and stock_adjustment', () => {
    expect(getRemoteApprovalReasonKeys('delete_finished_bill')).toEqual(
      getRemoteApprovalReasonKeys('delete_or_correct_bill')
    );
    expect(getRemoteApprovalReasonKeys('price_override')).toEqual(
      getRemoteApprovalReasonKeys('price_change')
    );
    expect(getRemoteApprovalReasonKeys('stock_adjustment')).toEqual(
      getRemoteApprovalReasonKeys('stock_correction')
    );
  });
});
