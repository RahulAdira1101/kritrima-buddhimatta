import { useEffect, useRef } from 'react';

/**
 * Focus management for modal dialogs (WCAG 2.2 SC 2.4.3, Focus Order).
 *
 * Attach the returned ref to the outermost dialog element. Dialogs stack: when
 * a second dialog opens on top of a first (e.g. the identity-mismatch dialog
 * portalled to `document.body` over the upload dialog), only the topmost one
 * traps Tab, so the nested dialog stays keyboard operable and the parent
 * resumes trapping once the child closes.
 *
 * While the dialog is mounted this hook:
 *   1. moves focus into the dialog (first `[data-autofocus]` element, else the
 *      first focusable one — usually the close button);
 *   2. keeps Tab / Shift+Tab cycling inside the dialog;
 *   3. marks everything outside the dialog `inert`, so background controls
 *      cannot be reached by keyboard, pointer, or assistive technology;
 *   4. restores focus to whatever was focused before the dialog opened.
 *
 * The focusable list is recomputed on every Tab rather than cached, because
 * these dialogs swap their contents between stages (choose → details →
 * processing) while staying mounted.
 */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Open dialogs, oldest first. Only the last entry owns the Tab trap — without
 * this, a parent dialog's document-level handler would keep yanking focus back
 * out of any dialog opened on top of it.
 */
const dialogStack: HTMLElement[] = [];

function isVisible(element: HTMLElement): boolean {
  // Offset boxes are zero for `display:none` / detached nodes. Visually hidden
  // but focusable controls (our consent checkboxes) keep a 1px client rect, so
  // they correctly stay in the tab cycle.
  return !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);
}

/**
 * @param active Pass `false` while the dialog is not rendered. Only needed
 * when the dialog is conditionally rendered *inside* a component that stays
 * mounted (the legacy landing page does this); a component that unmounts with
 * its dialog can leave this at the default.
 */
export function useDialogFocus<T extends HTMLElement>(active = true) {
  const containerRef = useRef<T | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    dialogStack.push(container);

    const focusableItems = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible);

    const initial =
      container.querySelector<HTMLElement>('[data-autofocus]') ?? focusableItems()[0] ?? container;
    initial.focus?.();

    // Make every element outside the dialog inert by walking up the ancestor
    // chain and inerting each ancestor's *other* children. Only attributes we
    // added ourselves are removed on cleanup, so pre-existing `inert` state
    // (e.g. a nested dialog that inerted us) is left untouched.
    const inerted: HTMLElement[] = [];
    let node: HTMLElement = container;
    while (node !== document.body) {
      const parent: HTMLElement | null = node.parentElement;
      if (!parent) break;
      const children: Element[] = Array.from(parent.children);
      for (const sibling of children) {
        if (sibling === node || !(sibling instanceof HTMLElement)) continue;
        if (sibling.hasAttribute('inert')) continue;
        sibling.setAttribute('inert', '');
        inerted.push(sibling);
      }
      node = parent;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      // A dialog opened on top of this one owns the trap.
      if (dialogStack[dialogStack.length - 1] !== container) return;
      const items = focusableItems();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const insideDialog = !!active && container.contains(active);

      if (event.shiftKey) {
        if (!insideDialog || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!insideDialog || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const index = dialogStack.indexOf(container);
      if (index !== -1) dialogStack.splice(index, 1);
      inerted.forEach(element => element.removeAttribute('inert'));
      // Only restore focus if the trigger is still in the document — after a
      // successful upload the whole landing page is replaced.
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus?.();
    };
  }, [active]);

  return containerRef;
}
