import React, { useEffect, useState, useCallback } from 'react';
import { Icon } from './Icon';
import { ChangePermissionPinModal, type ApprovalPinRotationMode } from './ChangePermissionPinModal';
import { useTranslation } from '../i18n';
import { formatRupees } from '../logic/money';
import type { DBUser } from '../db';
import {
  dismissPermissionPinSecurityAlert,
  getPermissionPinSecurityAlerts,
  type PermissionPinSecurityAlert,
} from '../logic/approvals';
import { isOwnerSessionActive } from '../logic/roles';
import { subscribeToSyncUpdates } from '../logic/cloudSync';

interface PermissionPinAlertBannerProps {
  currentUser?: DBUser | { id?: string; name?: string; role?: string } | null;
  openModalSignal?: boolean;
  onModalSignalHandled?: () => void;
}

export const PermissionPinAlertBanner: React.FC<PermissionPinAlertBannerProps> = ({
  currentUser,
  openModalSignal = false,
  onModalSignalHandled,
}) => {
  const { t } = useTranslation();
  const [alerts, setAlerts] = useState<PermissionPinSecurityAlert[]>([]);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [rotationMode, setRotationMode] = useState<ApprovalPinRotationMode>('auto');

  const ownerAllowed = isOwnerSessionActive(currentUser);

  const loadAlerts = useCallback(async () => {
    if (!ownerAllowed) {
      setAlerts([]);
      return;
    }
    const active = await getPermissionPinSecurityAlerts().catch(() => []);
    setAlerts(active);
  }, [ownerAllowed]);

  useEffect(() => {
    void loadAlerts();
    if (!ownerAllowed) return;
    const unsub = subscribeToSyncUpdates(() => {
      void loadAlerts();
    }, ['settings']);
    return () => unsub();
  }, [loadAlerts, ownerAllowed]);

  useEffect(() => {
    if (openModalSignal && ownerAllowed) {
      setRotationMode('auto');
      setIsPinModalOpen(true);
      onModalSignalHandled?.();
    }
  }, [openModalSignal, ownerAllowed, onModalSignalHandled]);

  // Strictly hidden from Staff / Counter Operators
  if (!ownerAllowed) return null;
  if (alerts.length === 0 && !isPinModalOpen) return null;

  return (
    <>
      {alerts.length > 0 && (
        <div className="w-full flex flex-col gap-2.5">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className="w-full rounded-2xl bg-error/10 border-2 border-error/40 p-3.5 sm:p-4 flex flex-col gap-3 shadow-xs"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-error text-on-error flex items-center justify-center shrink-0">
                  <Icon name="shield_lock" className="text-[22px]" />
                </div>
                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                  <span className="text-sm sm:text-base font-extrabold text-error leading-tight">
                    {t('notifications.security_pin_alert_title')}
                  </span>
                  <p className="text-xs sm:text-sm text-on-surface font-medium leading-snug break-words">
                    {t('notifications.security_pin_alert_desc', {
                      operator: alert.operatorName,
                      percent: alert.discountPercent,
                      discount: formatRupees(alert.discountPaise),
                      billNo: alert.billNo,
                      total: formatRupees(alert.totalPaise),
                    })}
                  </p>
                  <span className="text-[11px] text-on-surface-variant font-medium">
                    {new Date(alert.createdAt).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setRotationMode('auto');
                    setIsPinModalOpen(true);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-error hover:bg-error/90 text-on-error font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Icon name="autorenew" className="text-[18px]" />
                  <span>{t('notifications.btn_auto_generate_approval_pin')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRotationMode('custom');
                    setIsPinModalOpen(true);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-on-surface border border-outline-variant font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon name="pin" className="text-[18px]" />
                  <span>{t('notifications.btn_set_custom_approval_pin')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void dismissPermissionPinSecurityAlert(alert.id).then(loadAlerts);
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs cursor-pointer ml-auto"
                >
                  {t('notifications.btn_dismiss_alert')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ChangePermissionPinModal
        isOpen={isPinModalOpen}
        mode={rotationMode}
        onClose={() => setIsPinModalOpen(false)}
        onSuccess={() => {
          void loadAlerts();
        }}
      />
    </>
  );
};
