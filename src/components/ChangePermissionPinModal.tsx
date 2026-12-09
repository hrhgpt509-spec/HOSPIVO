import React, { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { NumericLimitWarning } from './NumericLimitWarning';
import { useTranslation, tButton } from '../i18n';
import { useLimitWarning } from '../logic/format';
import {
  autoRotateApprovalPinWithOwnerPin,
  customRotateApprovalPinWithOwnerPin,
} from '../logic/approvals';
import { getPinLengthSetting } from '../logic/pin';
import { triggerFeedback } from '../logic/feedback';
import { useBackHandler } from '../logic/androidBack';

export type ApprovalPinRotationMode = 'auto' | 'custom';

interface ChangePermissionPinModalProps {
  isOpen: boolean;
  mode?: ApprovalPinRotationMode;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ChangePermissionPinModal: React.FC<ChangePermissionPinModalProps> = ({
  isOpen,
  mode = 'auto',
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [pinLength, setPinLength] = useState<number>(4);
  const [ownerPin, setOwnerPin] = useState<string>('');
  const [customNewPin, setCustomNewPin] = useState<string>('');
  const [generatedPin, setGeneratedPin] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const ownerPinLimit = useLimitWarning();
  const customPinLimit = useLimitWarning();

  useBackHandler(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    setOwnerPin('');
    setCustomNewPin('');
    setGeneratedPin(null);
    setCopied(false);
    setErrorMsg('');
    setIsSaving(false);
    ownerPinLimit.clear();
    customPinLimit.clear();
    getPinLengthSetting()
      .then((len) => setPinLength(len))
      .catch(() => setPinLength(4));
    // Intentionally depend only on [isOpen, mode] so keystrokes never reset typed digits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const btnCancel = tButton('common.btn_cancel');
  const btnDone = tButton('stock_jodo.btn_done');

  const handleOwnerPinChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    setErrorMsg('');
    if (digits.length > pinLength) {
      ownerPinLimit.trigger();
      setOwnerPin(digits.slice(0, pinLength));
    } else {
      setOwnerPin(digits);
    }
  };

  const handleCustomPinChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    setErrorMsg('');
    if (digits.length > pinLength) {
      customPinLimit.trigger();
      setCustomNewPin(digits.slice(0, pinLength));
    } else {
      setCustomNewPin(digits);
    }
  };

  const handleCopyPin = async () => {
    if (!generatedPin) return;
    try {
      await navigator.clipboard?.writeText(generatedPin);
      setCopied(true);
      triggerFeedback('success', t('notifications.toast_pin_copied'));
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    setErrorMsg('');

    try {
      const res =
        mode === 'auto'
          ? await autoRotateApprovalPinWithOwnerPin(ownerPin)
          : await customRotateApprovalPinWithOwnerPin(ownerPin, customNewPin);

      if (!res.ok) {
        if (res.error === 'owner_pin_incorrect') {
          setErrorMsg(t('notifications.err_owner_pin_incorrect'));
        } else if (res.error === 'approval_pin_same_as_current') {
          setErrorMsg(t('notifications.err_perm_pin_same_current'));
        } else if (res.error === 'approval_pin_same_as_owner_or_staff') {
          setErrorMsg(t('setup.step7_err_same_as_owner_or_staff'));
        } else {
          setErrorMsg(t('setup.step7_err_length', { len: pinLength }));
        }
        return;
      }

      triggerFeedback('success', t('notifications.toast_perm_pin_changed'));
      setGeneratedPin(res.newPin || customNewPin);
      onSuccess?.();
    } catch {
      setErrorMsg(t('common.error_occurred'));
    } finally {
      setIsSaving(false);
    }
  };

  const canSubmit =
    !isSaving &&
    ownerPin.length === pinLength &&
    (mode === 'auto' || customNewPin.length === pinLength);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
    >
      {generatedPin ? (
        <div className="w-full max-w-md bg-surface-container-lowest dark:bg-gray-900 rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 border-t sm:border border-outline-variant/40 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Icon name="verified_user" className="text-[32px]" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-headline-md text-xl font-extrabold text-on-surface">
              {t('notifications.generated_approval_pin_title')}
            </h3>
            <p className="text-xs sm:text-sm text-on-surface-variant break-words">
              {t('notifications.generated_approval_pin_sub')}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low border-2 border-primary/30 flex items-center justify-between gap-3">
            <span className="font-mono text-3xl sm:text-4xl font-black tracking-[0.35em] text-primary mx-auto">
              {generatedPin}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopyPin()}
              className="min-h-[48px] px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Icon name={copied ? 'check' : 'content_copy'} className="text-[18px]" />
              <span>{t('notifications.btn_copy_pin')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <Icon name="check" className="text-[20px]" />
              <span>{btnDone.main}</span>
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-md bg-surface-container-lowest dark:bg-gray-900 rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 border-t sm:border border-outline-variant/40"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-error/10 text-error flex items-center justify-center shrink-0">
                <Icon name="lock_reset" className="text-[24px]" />
              </div>
              <div className="min-w-0">
                <h3 className="font-headline-md text-lg font-extrabold text-on-surface">
                  {t('notifications.modal_change_perm_pin_title')}
                </h3>
                <p className="text-xs text-on-surface-variant break-words">
                  {t('notifications.modal_change_perm_pin_sub', { len: pinLength })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={btnCancel.main}
              className="w-10 h-10 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center cursor-pointer shrink-0"
            >
              <Icon name="close" className="text-[20px] text-on-surface" />
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-error-container text-error text-xs font-bold flex items-center gap-2"
            >
              <Icon name="error" className="text-[18px] shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
          )}

          {/* Owner PIN Confirmation */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant">
              {t('notifications.label_confirm_owner_pin')} *
            </label>
            <NumericLimitWarning value={ownerPin} maxLength={pinLength} exceeded={ownerPinLimit.exceeded} />
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              autoFocus
              value={ownerPin}
              onChange={(e) => handleOwnerPinChange(e.target.value)}
              placeholder={'•'.repeat(pinLength)}
              aria-label={t('notifications.label_confirm_owner_pin')}
              className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-primary/50 focus:border-primary text-center text-3xl font-extrabold tracking-[0.5em] text-on-surface outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Optional Custom Approval PIN input */}
          {mode === 'custom' && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface-variant">
                {t('notifications.label_new_approval_pin')} *
              </label>
              <NumericLimitWarning value={customNewPin} maxLength={pinLength} exceeded={customPinLimit.exceeded} />
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={customNewPin}
                onChange={(e) => handleCustomPinChange(e.target.value)}
                placeholder={'•'.repeat(pinLength)}
                aria-label={t('notifications.label_new_approval_pin')}
                className="w-full h-14 px-4 rounded-xl bg-surface-container-low border-2 border-outline-variant focus:border-primary text-center text-3xl font-extrabold tracking-[0.5em] text-on-surface outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-sm cursor-pointer"
            >
              {btnCancel.main}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
            >
              <Icon name={mode === 'auto' ? 'autorenew' : 'check'} className="text-[20px]" />
              <span>
                {mode === 'auto'
                  ? t('notifications.btn_auto_generate_approval_pin')
                  : t('notifications.btn_set_custom_approval_pin')}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
