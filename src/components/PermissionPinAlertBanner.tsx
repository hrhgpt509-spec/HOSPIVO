import React, { useEffect, useState, useCallback } from 'react';
import { liveQuery } from 'dexie';
import { Icon } from './Icon';
import { ChangePermissionPinModal, type ApprovalPinRotationMode } from './ChangePermissionPinModal';
import { useTranslation } from '../i18n';
import { formatRupees } from '../logic/money';
import { db, type DBUser } from '../db';
import {
  dismissPermissionPinSecurityAlert,
  getPermissionPinSecurityAlerts,
  getOwnerActiveApprovalPinInfo,
  OWNER_ACTIVE_APPROVAL_PIN_KEY,
  PERMISSION_PIN_ALERTS_KEY,
  type PermissionPinSecurityAlert,
  type OwnerActiveApprovalPinInfo,
} from '../logic/approvals';
import { triggerFeedback } from '../logic/feedback';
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
  const [activePinInfo, setActivePinInfo] = useState<OwnerActiveApprovalPinInfo | null>(null);
  const [isPinVisible, setIsPinVisible] = useState(false);
  const [copiedActivePin, setCopiedActivePin] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [rotationMode, setRotationMode] = useState<ApprovalPinRotationMode>('auto');

  const ownerAllowed = isOwnerSessionActive(currentUser);

  const loadAlerts = useCallback(async () => {
    if (!ownerAllowed) {
      setAlerts([]);
      setActivePinInfo(null);
      return;
    }
    const [active, pinInfo] = await Promise.all([
      getPermissionPinSecurityAlerts().catch(() => []),
      getOwnerActiveApprovalPinInfo(currentUser).catch(() => null),
    ]);
    setAlerts(active);
    setActivePinInfo(pinInfo);
    if (pinInfo?.autoChanged) {
      setIsPinVisible(true);
    }
  }, [ownerAllowed, currentUser]);

  useEffect(() => {
    void loadAlerts();
    if (!ownerAllowed) return;
    const unsubSync = subscribeToSyncUpdates(() => {
      void loadAlerts();
    }, ['settings']);
    const liveSub = liveQuery(async () => {
      const [pinRow, alertsRow] = await Promise.all([
        db.settings.get(OWNER_ACTIVE_APPROVAL_PIN_KEY),
        db.settings.get(PERMISSION_PIN_ALERTS_KEY),
      ]);
      return { pinRow, alertsRow };
    }).subscribe({
      next: () => {
        void loadAlerts();
      },
    });
    return () => {
      unsubSync();
      liveSub.unsubscribe();
    };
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
  if (!activePinInfo && alerts.length === 0 && !isPinModalOpen) return null;

  const handleCopyActivePin = async () => {
    if (!activePinInfo?.pin) return;
    try {
      await navigator.clipboard?.writeText(activePinInfo.pin);
      setCopiedActivePin(true);
      triggerFeedback('success', t('notifications.toast_pin_copied'));
      setTimeout(() => setCopiedActivePin(false), 2000);
    } catch {
      // Non-fatal
    }
  };

  return (
    <>
      {activePinInfo && (
        <div
          className={`w-full rounded-2xl p-3.5 sm:p-4 mb-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border shadow-xs ${
            activePinInfo.autoChanged
              ? 'bg-primary/10 border-primary/50'
              : 'bg-surface-container-lowest border-outline-variant/40'
          }`}
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Icon name="key" className="text-[22px]" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-extrabold text-on-surface leading-tight">
                  {t('notifications.active_approval_pin_title')}
                </span>
                {activePinInfo.autoChanged && (
                  <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] sm:text-xs font-extrabold leading-none">
                    {t('notifications.active_approval_pin_recently_changed')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="font-mono text-xl sm:text-2xl font-black tracking-[0.25em] text-primary">
                  {isPinVisible ? activePinInfo.pin : '•'.repeat(activePinInfo.pin.length)}
                </span>
                <span className="text-[11px] text-on-surface-variant font-medium">
                  {t('notifications.active_approval_pin_updated_at', {
                    time: new Date(activePinInfo.updatedAt).toLocaleString(),
                  })}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setIsPinVisible((v) => !v)}
              className="min-h-[42px] px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name={isPinVisible ? 'visibility_off' : 'visibility'} className="text-[18px]" />
              <span>{isPinVisible ? t('notifications.btn_hide_pin') : t('notifications.btn_show_pin')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyActivePin()}
              className="min-h-[42px] px-3 py-1.5 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name={copiedActivePin ? 'check' : 'content_copy'} className="text-[18px]" />
              <span>{t('notifications.btn_copy_pin')}</span>
            </button>
          </div>
        </div>
      )}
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
