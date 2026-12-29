"use client";

import { Trash2 } from "lucide-react";
import { Modal } from "../../../_components/Modal";

interface ConfirmPermanentDeleteProps {
  open: boolean;
  count: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmPermanentDelete({ open, count, busy, onCancel, onConfirm }: ConfirmPermanentDeleteProps) {
  const what = count === 1 ? "this email" : `these ${count} emails`;

  return (
    <Modal
      open={open}
      onClose={() => !busy && onCancel()}
      title="Delete permanently?"
      subtitle={count === 1 ? "1 email" : `${count} emails`}
      icon={<Trash2 className="w-4 h-4" style={{ color: "#c14a5a" }} />}
      size="sm"
      variant="danger"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="w-full sm:w-auto h-11 sm:h-10 px-5 rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-50"
            style={{ background: "var(--d2-surface)", border: "1px solid var(--d2-border)", color: "var(--d2-text-muted)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            autoFocus
            className="w-full sm:w-auto h-11 sm:h-10 px-5 rounded-xl text-sm font-bold text-white whitespace-nowrap flex items-center justify-center gap-2 disabled:opacity-60"
            style={{ background: "#c14a5a", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.10)" }}
          >
            {busy ? (
              <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            ) : (
              <>
                <Trash2 className="w-4 h-4" />
                Delete permanently
              </>
            )}
          </button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed" style={{ color: "var(--d2-text-secondary)" }}>
        {what.charAt(0).toUpperCase() + what.slice(1)} will be gone for good. This can&apos;t be undone.
      </p>
    </Modal>
  );
}
