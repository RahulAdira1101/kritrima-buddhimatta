// Read-aloud narration — header control. New file, touches nothing else.
import { Volume2, Pause } from 'lucide-react';
import type { NarrationPlayer } from '../narration/useNarrationPlayer';
import type { NarrationSegment } from '../narration/scriptBuilder';

interface ReadAloudButtonProps {
  player: NarrationPlayer;
  segments: NarrationSegment[];
}

export default function ReadAloudButton({ player, segments }: ReadAloudButtonProps) {
  const { state, activeIndex, playFrom, pause, resume } = player;

  function handleClick() {
    if (state === 'idle') playFrom(0);
    else if (state === 'playing') pause();
    else resume();
  }

  if (segments.length === 0) return null;

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-1.5 h-[34px] px-3.5 rounded-full border border-clinical-border bg-clinical-surface text-clinical-primary text-xs font-semibold hover:bg-clinical-bg transition-colors"
      >
        {state === 'playing' ? <Pause className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        {state === 'playing' ? 'Pause' : state === 'paused' ? 'Resume' : 'Read aloud'}
      </button>
      {state !== 'idle' && activeIndex !== null && (
        <div className="flex items-center gap-2.5 bg-clinical-normal/10 rounded-xl px-3 py-2 mt-2.5">
          <Volume2 className="w-3.5 h-3.5 text-clinical-primary flex-shrink-0" />
          <p className="text-[11.5px] text-clinical-ink m-0 flex-1 truncate">
            Reading: "{segments[activeIndex].title}"
          </p>
          <span className="text-[10.5px] text-clinical-muted whitespace-nowrap">
            {activeIndex + 1} of {segments.length}
          </span>
        </div>
      )}
    </div>
  );
}
