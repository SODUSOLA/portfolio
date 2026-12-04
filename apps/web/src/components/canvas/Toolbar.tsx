import { Panel } from '@xyflow/react';
import { TRACK_CHOICES, TRACK_LABELS, type TrackChoice } from '@/components/track';

/**
 * The small toolbar on the board (Amendment 1 §E): the track selector plus "Reset view" (camera) and "Reset layout" (puts dragged frames back).
 * Picking a track dims the frames that don't belong to it and flies the camera to its projects
 * (the Board does that, it just reacts to the choice changing).
 */
export function Toolbar({
  choice,
  onChoose,
  onReset,
  onResetLayout,
}: {
  choice: TrackChoice;
  onChoose: (choice: TrackChoice) => void;
  onReset: () => void;
  onResetLayout: () => void;
}) {
  return (
    <Panel position="top-center">
      <div className="flex items-center gap-3 rounded-full border border-cv-line bg-cv-frame px-3 py-2 text-cv-ink shadow-lg">
        <div role="group" aria-label="Career track" className="flex gap-1">
          {TRACK_CHOICES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={choice === value}
              onClick={() => onChoose(value)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
                choice === value ? 'bg-cv-accent text-cv-note-ink' : 'hover:bg-cv-bg'
              }`}
            >
              {TRACK_LABELS[value]}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onReset}
          className="rounded-full border border-cv-line px-4 py-1.5 text-sm font-semibold hover:bg-cv-bg"
        >
          Reset view
        </button>
        <button
          type="button"
          onClick={onResetLayout}
          className="rounded-full border border-cv-line px-4 py-1.5 text-sm font-semibold hover:bg-cv-bg"
        >
          Reset layout
        </button>
      </div>
    </Panel>
  );
}
