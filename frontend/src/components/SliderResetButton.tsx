import { RotateCcw } from 'lucide-react';

export const SLIDER_RESET_ICON_SIZE = 10;

export function SliderResetButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      className="slider-reset"
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <RotateCcw size={SLIDER_RESET_ICON_SIZE} />
    </button>
  );
}
