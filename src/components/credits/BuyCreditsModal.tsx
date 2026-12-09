import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Coins, Loader2 } from 'lucide-react';
import { useCredits, type CreditPack } from '../../hooks/useCredits';

interface BuyCreditsModalProps {
  onClose: () => void;
  onPurchased?: (balance: number) => void;
}

export default function BuyCreditsModal({ onClose, onPurchased }: BuyCreditsModalProps) {
  const { balance, packs, buyPack } = useCredits();
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleBuy(packId: string) {
    setBuyingPackId(packId);
    setError(null);
    try {
      const result = await buyPack(packId);
      onPurchased?.(result.balance);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purchase failed');
    } finally {
      setBuyingPackId(null);
    }
  }

  const packEntries = Object.entries(packs) as [string, CreditPack][];

  return createPortal(
    <div className="clinical-modal fixed inset-0 z-[10000] flex items-center justify-center p-4">
      <div className="clinical-modal-backdrop absolute inset-0" onClick={onClose} />
      <div className="clinical-modal-panel relative w-full max-w-md overflow-hidden">
        <div className="modal-header flex items-center justify-between px-6 py-4">
          <div>
            <p className="modal-kicker mb-1">Your balance: {balance ?? '…'} credit{balance === 1 ? '' : 's'}</p>
            <h3 className="modal-title text-lg">Buy credits</h3>
          </div>
          <button className="modal-close w-8 h-8 flex items-center justify-center" onClick={onClose} aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          <div className="modal-info text-xs px-3 py-2 mb-1">
            Demo checkout — no real payment is collected. This simulates a purchase while the payment
            provider is finalized.
          </div>

          {packEntries.length === 0 && (
            <p className="text-sm text-clinical-muted text-center py-6">Loading credit packs…</p>
          )}

          {packEntries.map(([packId, pack]) => (
            <button
              key={packId}
              data-testid={`button-buy-pack-${packId}`}
              disabled={buyingPackId !== null}
              onClick={() => handleBuy(packId)}
              className="modal-card w-full flex items-center justify-between px-4 py-3 text-left hover:border-[#1153C0] transition-colors disabled:opacity-60"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-full bg-[#E7F7F0] text-[#0A7D5A] flex items-center justify-center">
                  <Coins className="w-4 h-4" />
                </span>
                <div>
                  <p className="font-semibold text-sm">{pack.label}</p>
                  <p className="text-xs text-clinical-muted">{pack.credits} credit{pack.credits === 1 ? '' : 's'}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">₹{pack.priceRupees}</span>
                {buyingPackId === packId && <Loader2 className="w-4 h-4 animate-spin text-clinical-muted" />}
              </div>
            </button>
          ))}

          {error && <p className="translation-error text-xs text-clinical-urgent-deep">{error}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
