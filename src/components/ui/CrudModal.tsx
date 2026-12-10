"use client";

import React, { useEffect, useState } from 'react';
import { Loader2, X, AlertTriangle } from 'lucide-react';

export type CrudModalSize = 'sm' | 'md' | 'lg';

interface CrudModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: CrudModalSize;
  isDirty?: boolean;
  isSubmitting?: boolean;
  error?: string | null;
  primaryLabel?: string;
  primaryVariant?: 'primary' | 'danger';
  primaryDisabled?: boolean;
  onPrimary?: () => void;
  cancelLabel?: string;
  hideFooter?: boolean;
  footerExtra?: React.ReactNode;
  children: React.ReactNode;
}

const SIZE_CLASS: Record<CrudModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-4xl',
};

export const CrudModal: React.FC<CrudModalProps> = ({
  open,
  onClose,
  title,
  description,
  size = 'md',
  isDirty = false,
  isSubmitting = false,
  error,
  primaryLabel = 'Save',
  primaryVariant = 'primary',
  primaryDisabled = false,
  onPrimary,
  cancelLabel = 'Cancel',
  hideFooter = false,
  footerExtra,
  children,
}) => {
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmDiscard(false);
    }
  }, [open]);

  if (!open) return null;

  const requestClose = () => {
    if (isSubmitting) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crud-modal-title"
      onClick={requestClose}
    >
      <div
        className={`flex w-full ${SIZE_CLASS[size]} max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#FEFEFE] shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E6ECE8] bg-[#FEFEFE] px-5 py-4">
          <div className="min-w-0">
            <h2 id="crud-modal-title" className="text-lg font-bold text-[#1B5E3A]" style={{ fontFamily: 'var(--font-heading, Manrope, sans-serif)' }}>
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#5B7062]">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#5B7062] transition-colors hover:bg-[#F4F6F5] hover:text-[#1B5E3A] disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Unsaved-change guard */}
        {confirmDiscard && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
            <span className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              You have unsaved changes. Discard them?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => { setConfirmDiscard(false); onClose(); }}
                className="rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Independently Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}
          {children}
        </div>

        {/* Fixed Action Footer */}
        {!hideFooter && (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E6ECE8] bg-[#F8FAF9] px-5 py-3.5">
            <div className="text-xs text-[#5B7062]">{footerExtra}</div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={requestClose}
                disabled={isSubmitting}
                className="rounded-xl border border-[#DCE5DF] bg-white px-4 py-2 text-xs font-semibold text-[#304A39] transition-colors hover:bg-[#F4F6F5] disabled:opacity-50"
              >
                {cancelLabel}
              </button>
              {onPrimary && (
                <button
                  type="button"
                  onClick={onPrimary}
                  disabled={isSubmitting || primaryDisabled}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    primaryVariant === 'danger'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#1B5E3A] hover:bg-[#154A2E]'
                  }`}
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {primaryLabel}
                </button>
              )}
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};
