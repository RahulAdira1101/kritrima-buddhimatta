// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import EmailForm from '../EmailForm';
import TermsAcceptance from '../TermsAcceptance';
import { useDialogFocus } from '../../hooks/useDialogFocus';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('public consent controls', () => {
  it('allows keyboard activation of the account consent and names password controls', () => {
    render(<EmailForm onNext={vi.fn()} onClose={vi.fn()} />);
    const checkbox = screen.getByRole('checkbox', { name: /I understand that.*consent to my health data/i });
    const next = screen.getByRole('button', { name: /next/i });
    expect(checkbox).not.toBeChecked();
    expect(next).toBeDisabled();
    checkbox.focus();
    fireEvent.click(checkbox); // native checkbox activation (Space when focused)
    expect(checkbox).toBeChecked();
    expect(next).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Close create account' })).toBeInTheDocument();
  });

  it('allows keyboard activation of the analysis consent', () => {
    render(<TermsAcceptance onAnalyze={vi.fn()} onClose={vi.fn()} isAnalyzing={false} />);
    const checkbox = screen.getByRole('checkbox', { name: /I understand that this is.*consent to my health data/i });
    const analyze = screen.getByRole('button', { name: 'Analyse My Report' });
    expect(analyze).toBeDisabled();
    checkbox.focus();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(analyze).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Close privacy and disclaimer' })).toBeInTheDocument();
  });
});

function FocusFixture() {
  const [open, setOpen] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);
  return (
    <main>
      <button onClick={() => setOpen(true)}>Open dialog</button>
      {open && (
        <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Example">
          <button onClick={() => setOpen(false)} data-autofocus>Close dialog</button>
          <button>Last control</button>
        </div>
      )}
      <button>Background control</button>
    </main>
  );
}

describe('landing dialog focus', () => {
  beforeEach(() => {
    // jsdom does not lay out elements, so make visible controls discoverable.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function () {
      return { length: 1 } as DOMRectList;
    });
  });

  it('focuses the dialog, traps both Tab directions, inerts the page, and restores the trigger', () => {
    render(<FocusFixture />);
    const trigger = screen.getByRole('button', { name: 'Open dialog' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    const close = screen.getByRole('button', { name: 'Close dialog' });
    const last = screen.getByRole('button', { name: 'Last control' });
    expect(close).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Background control' })).toHaveAttribute('inert');
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.click(close);
    expect(dialog).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger.parentElement).not.toHaveAttribute('inert');
  });
});