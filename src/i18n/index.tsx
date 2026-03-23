import { createContext, useContext, useState, useMemo, type ReactNode } from 'react';

export type Lang = 'en' | 'ru';

const translations = {
  en: {
    loadFile: 'Load File',
    mic: 'Mic',
    micOn: 'Mic On',
    play: 'Play',
    pause: 'Pause',
    volume: 'Volume',
    volumeOutput: 'Playback Volume',
    sensitivity: 'Sensitivity',
    smoothing: 'Smoothing',
    record: 'Record',
    stopRec: 'Stop Rec',
    spectrumBars: 'Spectrum Bars',
    waveform: 'Waveform',
    circularSpectrum: 'Circular',
    dropAudioHere: 'Drop audio file here',
    hotkeys: 'Space Play · 1-3 Effect · F Full · R Rec',
    microphone: 'Microphone',
    failedToLoadAudio: 'Failed to load audio file. Please try a different format.',
    micDenied: 'Microphone access was denied. Please allow it and try again.',
    pleaseDropAudio: 'Please drop an audio file.',
    sectionSource: 'Source',
    sectionPlayback: 'Playback',
    sectionMaster: 'Master',
    sectionAudio: 'Audio',
    sectionVisual: 'Visual',
    sectionOutput: 'Output',
    background: 'Background',
    aspectRatio: 'Aspect Ratio',
    fullscreen: 'Fullscreen',
    sectionTransform: 'Transform',
    layerTransform: 'Layer Transform',
    rotation: 'Rotation',
    scale: 'Scale',
    scaleX: 'Scale X',
    scaleY: 'Scale Y',
    offsetX: 'Offset X',
    offsetY: 'Offset Y',
    mirrorH: 'Mirror H',
    mirrorV: 'Mirror V',
    resetTransform: 'Reset',
    exportResolution: 'Export Res.',
    recordFps: 'FPS',
    recordQuality: 'Quality',
    qualityAuto: 'Auto (browser)',
    qualityHigh: 'High',
    qualityUltra: 'Ultra',
    exportOffline: 'Export Video',
    exportRendering: 'Rendering…',
    exportComplete: 'Done! Downloading…',
    exportFailed: 'Export failed',
    exportClose: 'Close',
    // Project mode
    projectMode: 'Project',
    liveMode: 'Live',
    saveProject: 'Save',
    loadProject: 'Load',
    newProject: 'New Project',
    untitledProject: 'Untitled',
    loginToSave: 'Log in to save projects',
    login: 'Log In',
    register: 'Register',
    logout: 'Log Out',
    email: 'Email',
    password: 'Password',
    confirmPassword: 'Confirm Password',
    passwordMismatch: 'Passwords do not match',
    authError: 'Authentication failed',
    exportVideo: 'Export Video',
    exportProgress: 'Rendering\u2026',
    exportDone: 'Done! Downloading\u2026',
    exportError: 'Export failed',
    noProjects: 'No saved projects',
    clickToRename: 'Click to rename',
    loadFileFirst: 'Load an audio file first',
    layers: 'Layers',
    addLayer: 'Add Layer',
    removeLayer: 'Remove',
    opacity: 'Opacity',
    blendMode: 'Blend',
    blendNormal: 'Normal',
    blendScreen: 'Screen',
    blendLighter: 'Add',
    blendMultiply: 'Multiply',
    customPalette: 'Custom',
    addColor: 'Add Color',
  },
  ru: {
    loadFile: 'Загрузить',
    mic: 'Микр.',
    micOn: 'Микр. Вкл',
    play: 'Играть',
    pause: 'Пауза',
    volume: 'Громкость',
    volumeOutput: 'Громкость воспроизведения',
    sensitivity: 'Чувств.',
    smoothing: 'Сглаж.',
    record: 'Запись',
    stopRec: 'Стоп',
    spectrumBars: 'Спектр',
    waveform: 'Волна',
    circularSpectrum: 'Круговой',
    dropAudioHere: 'Перетащи аудио сюда',
    hotkeys: 'Пробел Играть · 1-3 Эффект · F Полн. · R Запись',
    microphone: 'Микрофон',
    failedToLoadAudio: 'Не удалось загрузить аудио. Попробуй другой формат.',
    micDenied: 'Доступ к микрофону запрещён. Разреши и попробуй снова.',
    pleaseDropAudio: 'Перетащи аудио файл.',
    sectionSource: 'Источник',
    sectionPlayback: 'Воспроизведение',
    sectionMaster: 'Общее',
    sectionAudio: 'Аудио',
    sectionVisual: 'Визуал',
    sectionOutput: 'Запись',
    background: 'Фон',
    aspectRatio: 'Соотношение',
    fullscreen: 'Полный экран',
    sectionTransform: 'Трансформ',
    layerTransform: 'Трансформ слоя',
    rotation: 'Вращение',
    scale: 'Масштаб',
    scaleX: 'Масштаб X',
    scaleY: 'Масштаб Y',
    offsetX: 'Смещение X',
    offsetY: 'Смещение Y',
    mirrorH: 'Зеркало H',
    mirrorV: 'Зеркало V',
    resetTransform: 'Сброс',
    exportResolution: 'Разреш.',
    recordFps: 'Кадр/с',
    recordQuality: 'Качество',
    qualityAuto: 'Авто',
    qualityHigh: 'Высокое',
    qualityUltra: 'Ультра',
    exportOffline: 'Экспорт видео',
    exportRendering: 'Рендер…',
    exportComplete: 'Готово! Скачивание…',
    exportFailed: 'Ошибка экспорта',
    exportClose: 'Закрыть',
    // Project mode
    projectMode: 'Проект',
    liveMode: 'Лайв',
    saveProject: 'Сохр.',
    loadProject: 'Загр.',
    newProject: 'Новый проект',
    untitledProject: 'Без названия',
    loginToSave: 'Войдите чтобы сохранять',
    login: 'Войти',
    register: 'Регистр.',
    logout: 'Выйти',
    email: 'Email',
    password: 'Пароль',
    confirmPassword: 'Повторите пароль',
    passwordMismatch: 'Пароли не совпадают',
    authError: 'Ошибка авторизации',
    exportVideo: 'Экспорт видео',
    exportProgress: 'Рендер…',
    exportDone: 'Готово! Скачивание…',
    exportError: 'Ошибка экспорта',
    noProjects: 'Нет сохранённых проектов',
    clickToRename: 'Нажми чтобы переименовать',
    loadFileFirst: 'Сначала загрузи аудио файл',
    layers: 'Слои',
    addLayer: 'Добавить слой',
    removeLayer: 'Удалить',
    opacity: 'Непрозрачность',
    blendMode: 'Режим',
    blendNormal: 'Обычный',
    blendScreen: 'Осветление',
    blendLighter: 'Добавление',
    blendMultiply: 'Умножение',
    customPalette: 'Своя',
    addColor: 'Цвет',
  },
} as const;

export type TranslationKey = keyof typeof translations.en;

interface LangCtx {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey) => string;
}

const LangContext = createContext<LangCtx>({
  lang: 'en',
  setLang: () => undefined,
  t: (key) => key,
});

const LANG_KEY = 'ml_lang';

function detectLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === 'ru' || saved === 'en') return saved;
  return navigator.language.startsWith('ru') ? 'ru' : 'en';
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem(LANG_KEY, l);
  };

  const value = useMemo<LangCtx>(
    () => ({ lang, setLang, t: (key) => translations[lang][key] }),
    [lang],
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useT() {
  return useContext(LangContext);
}
