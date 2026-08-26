import { useEffect, useState } from 'react';
import { ASPECT_RATIOS, parseRatio, type AspectRatio } from './CanvasArea.js';

function splitAr(ar: string): [number, number] {
  return parseRatio(ar) ?? [16, 9];
}

interface Props {
  value: AspectRatio;
  onChange: (ar: AspectRatio) => void;
  disabled?: boolean;
}

/** Custom W:H number fields + the preset buttons (16:9/4:3/1:1/21:9/9:16) — extracted out of
 * Sidebar.tsx so Quick Create's form (QuickCreateTab.tsx) can use the exact same control instead
 * of a second hand-rolled picker. Caller supplies its own label/row wrapper (Sidebar.tsx keeps its
 * SliderRow, matching its own sidebar rhythm). */
export default function AspectRatioField({ value, onChange, disabled }: Props) {
  const [w, setW] = useState(() => splitAr(value)[0]);
  const [h, setH] = useState(() => splitAr(value)[1]);

  // Sync fields when parent changes (preset button click, or an external value change)
  useEffect(() => {
    const [nw, nh] = splitAr(value);
    setW(nw);
    setH(nh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleField = (nw: number, nh: number) => {
    if (nw > 0 && nh > 0) onChange(`${nw}:${nh}`);
  };

  return (
    <div className="btn-group">
      <div className="ar-fields">
        <input
          className="ar-input"
          type="number"
          min="1"
          value={w}
          disabled={disabled}
          onChange={(e) => {
            const v = Math.max(1, parseInt(e.target.value) || 1);
            setW(v);
            handleField(v, h);
          }}
        />
        <span className="ar-sep">:</span>
        <input
          className="ar-input"
          type="number"
          min="1"
          value={h}
          disabled={disabled}
          onChange={(e) => {
            const v = Math.max(1, parseInt(e.target.value) || 1);
            setH(v);
            handleField(w, v);
          }}
        />
      </div>
      {ASPECT_RATIOS.map((ar) => (
        <button
          key={ar}
          type="button"
          className={value === ar ? 'active' : ''}
          style={{ padding: '0 4px', fontSize: '11px' }}
          disabled={disabled}
          onClick={() => onChange(ar)}
        >
          {ar}
        </button>
      ))}
    </div>
  );
}
