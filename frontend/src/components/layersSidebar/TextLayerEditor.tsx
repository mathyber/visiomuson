import { useEffect, useRef, useState } from 'react';
import { AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import SidebarSection from '../SidebarSection.js';
import { useT } from '../../i18n/index.js';
import { FONTS } from '../../visualizer/fonts.js';
import { ensureFont } from '../../visualizer/fontLoader.js';
import type { Layer } from '../../api/client.js';
import LabeledToggle from '../LabeledToggle.js';
import { FieldSlider } from '../FieldSlider.js';

interface Props {
  activeLayer: Layer;
  onLayerChange: (id: string, patch: Partial<Layer>) => void;
}

function FontSelect({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    for (const f of FONTS) ensureFont(f.family);
  }, [open]);

  const groups = [
    { labelKey: 'fontGroupBuiltin' as const, fonts: FONTS.filter(f => f.source === 'builtin') },
    { labelKey: 'fontGroupGoogle' as const, fonts: FONTS.filter(f => f.source === 'google') },
  ].filter(g => g.fonts.length > 0);

  const currentFont = FONTS.find(f => f.family === value);

  return (
    <div className="font-select" ref={ref}>
      <button className="font-select-trigger" onClick={() => setOpen(o => !o)} style={{ fontFamily: value }}>
        <span className="sb-font-preview" style={{ fontFamily: value }}>Aa</span>
        <span className="font-select-trigger-label">{currentFont?.label ?? value}</span>
        <span className="font-select-chevron">▾</span>
      </button>
      {open && (
        <div className="font-select-dropdown">
          {groups.map(g => (
            <div key={g.labelKey} className="font-select-group">
              <div className="font-select-group-label">{t(g.labelKey)}</div>
              {g.fonts.map(f => (
                <div
                  key={f.family}
                  className={`font-select-option${f.family === value ? ' active' : ''}`}
                  style={{ fontFamily: f.family }}
                  onMouseDown={() => { onChange(f.family); setOpen(false); }}
                >
                  {f.label}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TextLayerEditor({ activeLayer, onLayerChange }: Props) {
  const { t } = useT();
  return (
    <>
      <textarea rows={3} placeholder={t('textContent')} value={activeLayer.text ?? ''} onChange={e => onLayerChange(activeLayer.id, { text: e.target.value })} className="sb-textarea" />
      <SidebarSection title={t('textStyle')}>
        <div className="sb-ctrl-row sb-layer-inline-select-row">
          <span className="sb-ctrl-label">{t('textFont')}</span>
          <FontSelect value={activeLayer.fontFamily ?? 'Roboto'} onChange={v => onLayerChange(activeLayer.id, { fontFamily: v })} />
        </div>
        <FieldSlider
          label={'textSize'}
          min={8}
          max={300}
          step={1}
          defaultValue={64}
          value={activeLayer.fontSize ?? 64}
          onChange={v => onLayerChange(activeLayer.id, { fontSize: v })}
          getValueString={v => `${v}px`}
        />
        <FieldSlider
          label={'textLineHeight'}
          min={1}
          max={3}
          step={0.05}
          defaultValue={1.25}
          value={activeLayer.textLineHeight ?? 1.25}
          onChange={v => onLayerChange(activeLayer.id, { textLineHeight: v })}
          getValueString={v => `${v.toFixed(2)}×`}
        />
        <div className="sb-row">
          <button className={`btn-full btn-format${activeLayer.fontWeight === 'bold' ? ' active' : ''}`} title={t('textBold')} style={{ fontWeight: 'bold' }} onClick={() => onLayerChange(activeLayer.id, { fontWeight: activeLayer.fontWeight === 'bold' ? 'normal' : 'bold' })}>B</button>
          <button className={`btn-full btn-format${activeLayer.fontStyle === 'italic' ? ' active' : ''}`} title={t('textItalic')} style={{ fontStyle: 'italic' }} onClick={() => onLayerChange(activeLayer.id, { fontStyle: activeLayer.fontStyle === 'italic' ? 'normal' : 'italic' })}>I</button>
          <button className={`btn-full btn-format${activeLayer.textDecoration === 'underline' ? ' active' : ''}`} title={t('textUnderline')} style={{ textDecoration: 'underline' }} onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'underline' ? 'none' : 'underline' })}>U</button>
          <button className={`btn-full btn-format${activeLayer.textDecoration === 'line-through' ? ' active' : ''}`} title={t('textStrikethrough')} style={{ textDecoration: 'line-through' }} onClick={() => onLayerChange(activeLayer.id, { textDecoration: activeLayer.textDecoration === 'line-through' ? 'none' : 'line-through' })}>S</button>
          <input type="color" value={activeLayer.textColor ?? '#ffffff'} onChange={e => onLayerChange(activeLayer.id, { textColor: e.target.value })} title={t('textColor')} className="sb-color-input" style={{ flex: 1 }} />
        </div>
        <div className="sb-row">
          {(['left', 'center', 'right'] as const).map(align => (
            <button key={align} className={`btn-full${(activeLayer.textAlign ?? 'center') === align ? ' active' : ''}`} title={align} onClick={() => onLayerChange(activeLayer.id, { textAlign: align })}>
              {align === 'left' ? <AlignLeft size={14} /> : align === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
            </button>
          ))}
        </div>
      </SidebarSection>
      <SidebarSection title={t('textStroke')}>
        <LabeledToggle
          label={t('textStroke')}
          checked={!!activeLayer.textStrokeEnabled}
          onChange={v => onLayerChange(activeLayer.id, { textStrokeEnabled: v })}
        />
        {activeLayer.textStrokeEnabled && (
          <>
            <div className="sb-row">
              <span className="sb-slider-label sb-slider-label--full">{t('textStrokeColor')}</span>
              <input type="color" value={activeLayer.textStrokeColor ?? '#000000'} onChange={e => onLayerChange(activeLayer.id, { textStrokeColor: e.target.value })} title={t('textStrokeColor')} className="sb-color-input" style={{ width: 48 }} />
            </div>
            <FieldSlider
              label={'textStrokeOpacity'}
              min={0}
              max={1}
              step={0.05}
              value={activeLayer.textStrokeOpacity ?? 1}
              onChange={v => onLayerChange(activeLayer.id, { textStrokeOpacity: v })}
              getValueString={v => `${Math.round(v * 100)}%`}
              defaultValue={1}
            />
            <FieldSlider
              label={'textStrokeWidth'}
              min={1}
              max={30}
              step={1}
              value={activeLayer.textStrokeWidth ?? 3}
              onChange={v => onLayerChange(activeLayer.id, { textStrokeWidth: v })}
              getValueString={v => `${v}px`}
              defaultValue={3}
            />
          </>
        )}
      </SidebarSection>
    </>
  );
}
