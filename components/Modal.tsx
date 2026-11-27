"use client";

import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  size = "md",
  busy = false,
  onClose,
  children,
  footer,
}: {
  title: string;
  size?: "sm" | "md" | "lg";
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`modal ${size === "sm" ? "modal-sm" : size === "lg" ? "modal-lg" : ""}`}
      >
        <div className="modal-header">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="關閉視窗"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({
  title,
  message,
  confirmLabel = "確認",
  cancelLabel = "取消",
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <span />
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onClose}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`btn ${danger ? "btn-danger-solid" : "btn-primary"}`}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? "處理中…" : confirmLabel}
            </button>
          </div>
        </>
      }
    >
      <p style={{ margin: 0, color: "var(--ink-secondary)" }}>{message}</p>
    </Modal>
  );
}
