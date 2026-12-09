import { Coins } from 'lucide-react';

export default function CreditBalanceBadge({ balance, onClick }: { balance: number | null; onClick: () => void }) {
  return (
    <button
      data-testid="button-credit-balance"
      onClick={onClick}
      className="flex items-center gap-1.5 h-8 px-3 rounded-full border border-[#BFE3CD] bg-[#E7F7F0] text-[#0A7D5A] text-xs font-semibold hover:bg-[#E7F7F0] transition-colors"
      title="View credits and buy more"
    >
      <Coins className="w-3.5 h-3.5" />
      {balance === null ? '…' : balance} credit{balance === 1 ? '' : 's'}
    </button>
  );
}
