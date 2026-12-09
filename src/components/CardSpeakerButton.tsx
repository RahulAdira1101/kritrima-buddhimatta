// Read-aloud narration — per-card speaker icon. New file, touches nothing else.
import { Volume2, Pause } from 'lucide-react';
import type { NarrationPlayer } from '../narration/useNarrationPlayer';

interface CardSpeakerButtonProps {
  player: NarrationPlayer;
  index: number;
}

export default function CardSpeakerButton({ player, index }: CardSpeakerButtonProps) {
  const { state, activeIndex, playOnly, pause, resume } = player;
  const isActive = activeIndex === index;
  const isPlaying = isActive && state === 'playing';

  function handleClick() {
    if (isActive && state === 'playing') pause();
    else if (isActive && state === 'paused') resume();
    else playOnly(index); // switching cards implicitly stops whatever was playing before
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={isPlaying ? 'Pause reading this finding' : 'Read this finding aloud'}
      className={`w-[26px] h-[26px] rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
        isActive ? 'bg-clinical-normal/15 text-clinical-primary' : 'bg-clinical-bg text-clinical-muted hover:text-clinical-ink'
      }`}
    >
      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
    </button>
  );
}
