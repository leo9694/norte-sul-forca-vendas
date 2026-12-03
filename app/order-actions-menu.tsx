'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

type Bounds = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>;

export function positionOrderActions(anchor: Bounds, viewport: Bounds, menuWidth: number, menuHeight: number) {
  const edge = 8;
  const gap = 6;
  const width = Math.min(menuWidth, viewport.right - viewport.left - edge * 2);
  const minTop = viewport.top + edge;
  const maxBottom = viewport.bottom - edge;
  const above = Math.max(0, Math.min(anchor.top - gap, maxBottom) - minTop);
  const below = Math.max(0, maxBottom - Math.max(anchor.bottom + gap, minTop));
  const opensAbove = menuHeight > below && above > below;
  const maxHeight = opensAbove ? above : below;
  const height = Math.min(menuHeight, maxHeight);
  return {
    left: Math.max(viewport.left + edge, Math.min(anchor.right - width, viewport.right - edge - width)),
    top: opensAbove ? Math.min(anchor.top - gap, maxBottom) - height : Math.max(anchor.bottom + gap, minTop),
    width,
    maxHeight,
  };
}

export function OrderActionsMenu({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  useLayoutEffect(() => {
    const menu = ref.current;
    const trigger = menu?.parentElement?.querySelector<HTMLButtonElement>('.draft-menu-trigger');
    if (!menu || !trigger) return;
    menu.showPopover?.();
    const view = window.visualViewport;
    let frame = 0;
    const place = () => {
      const anchor = trigger.getBoundingClientRect();
      const top = view?.offsetTop ?? 0, left = view?.offsetLeft ?? 0;
      const right = left + (view?.width ?? document.documentElement.clientWidth);
      let bottom = top + (view?.height ?? document.documentElement.clientHeight);
      const nav = !trigger.closest('dialog') ? document.querySelector('.mobile-nav')?.getBoundingClientRect() : undefined;
      if (nav && nav.height && nav.top > top && nav.top < bottom) bottom = nav.top;
      if (anchor.bottom <= top || anchor.top >= bottom) { closeRef.current(); return; }
      menu.style.width = `${Math.min(244, right - left - 16)}px`;
      const borderHeight = menu.offsetHeight - menu.clientHeight;
      const position = positionOrderActions(anchor, { top, left, right, bottom }, 244, menu.scrollHeight + borderHeight);
      if (!position.maxHeight) { closeRef.current(); return; }
      menu.style.left = `${position.left}px`;
      menu.style.top = `${position.top}px`;
      menu.style.maxHeight = `${position.maxHeight}px`;
      menu.style.visibility = 'visible';
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => { frame = 0; place(); });
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.contains(event.target) && !trigger.contains(event.target)) closeRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
      trigger.focus({ preventScroll: true });
    };
    place();
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    view?.addEventListener('resize', schedule);
    view?.addEventListener('scroll', schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      view?.removeEventListener('resize', schedule);
      view?.removeEventListener('scroll', schedule);
      const restoreFocus = menu.contains(document.activeElement);
      if (menu.hidePopover && menu.matches(':popover-open')) menu.hidePopover();
      if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={ref} popover="manual" className="order-actions-list" role="group" aria-label={title}>{children}</div>
  );
}
