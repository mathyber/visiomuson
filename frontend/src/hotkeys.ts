import type { Lang } from './i18n/index.js';

export type HotkeySection = {
  title: string;
  rows: readonly (readonly [key: string, description: string])[];
};

export const HOTKEY_SECTIONS: Record<Lang, readonly HotkeySection[]> = {
  en: [
    {
      title: 'Playback',
      rows: [
        ['Space', 'Play / pause'],
        ['F', 'Fullscreen'],
        ['R', 'Start / stop recording'],
      ],
    },
    {
      title: 'Edit',
      rows: [
        ['Ctrl / Cmd + Z', 'Undo'],
        ['Ctrl / Cmd + Y / Shift + Z', 'Redo'],
        ['Ctrl / Cmd + D', 'Duplicate active layer'],
        ['Delete', 'Remove active layer'],
        ['Arrow keys', 'Nudge active layer position (Shift = larger step)'],
      ],
    },
    {
      title: 'Project',
      rows: [
        ['Ctrl / Cmd + S', 'Save project'],
      ],
    },
  ],
  ru: [
    {
      title: 'Воспроизведение',
      rows: [
        ['Space', 'Воспроизведение / пауза'],
        ['F', 'Полный экран'],
        ['R', 'Начать / остановить запись'],
      ],
    },
    {
      title: 'Редактирование',
      rows: [
        ['Ctrl / Cmd + Z', 'Отменить'],
        ['Ctrl / Cmd + Y / Shift + Z', 'Повторить'],
        ['Ctrl / Cmd + D', 'Дублировать активный слой'],
        ['Delete', 'Удалить активный слой'],
        ['Стрелки', 'Сдвинуть активный слой (Shift — крупный шаг)'],
      ],
    },
    {
      title: 'Проект',
      rows: [
        ['Ctrl / Cmd + S', 'Сохранить проект'],
      ],
    },
  ],
};
