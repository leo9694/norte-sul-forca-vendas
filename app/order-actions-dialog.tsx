'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

export function OrderActionsDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={ref} className="order-actions-dialog" aria-labelledby={titleId} onCancel={event => {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar opções" autoFocus><X size={18} /></button>
      </header>
      <div className="order-actions-list">{children}</div>
    </dialog>
  );
}
