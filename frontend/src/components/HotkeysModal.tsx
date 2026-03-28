import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useT } from '../i18n/index.js';

interface Props {
  onClose: () => void;
}

const SECTIONS = {
  en: [
    {
      title: 'Playback',
      rows: [
        ['Space', 'Play / Pause'],
        ['F', 'Fullscreen'],
        ['R', 'Start / Stop recording'],
      ],
    },
    {
      title: 'Edit',
      rows: [
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Y', 'Redo'],
        ['Ctrl + D', 'Duplicate active layer'],
        ['Delete', 'Remove active layer'],
      ],
    },
    {
      title: 'Project',
      rows: [
        ['Ctrl + S', 'Save project'],
      ],
    },
  ],
  ru: [
    {
      title: 'Воспроизведение',
      rows: [
        ['Space', 'Воспроизведение / Пауза'],
        ['F', 'Полный экран'],
        ['R', 'Начать / остановить запись'],
      ],
    },
    {
      title: 'Редактирование',
      rows: [
        ['Ctrl + Z', 'Отменить'],
        ['Ctrl + Y', 'Повторить'],
        ['Ctrl + D', 'Дублировать активный слой'],
        ['Delete', 'Удалить активный слой'],
      ],
    },
    {
      title: 'Проект',
      rows: [
        ['Ctrl + S', 'Сохранить проект'],
      ],
    },
  ],
} as const;

export default function HotkeysModal({ onClose }: Props) {
  const { lang, t } = useT();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const sections = SECTIONS[lang];

  return (
    <div className="effect-picker-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hotkeys-modal">
        <div className="effect-picker-header">
          <span className="effect-picker-title">{t('hotkeysTitle')}</span>
          <button className="effect-picker-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="hotkeys-body">
          {sections.map((section) => (
            <div key={section.title} className="hotkeys-section">
              <div className="hotkeys-section-title">{section.title}</div>
              {section.rows.map(([key, desc]) => (
                <div key={key} className="hotkeys-row">
                  <kbd className="hotkeys-key">{key}</kbd>
                  <span className="hotkeys-desc">{desc}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
