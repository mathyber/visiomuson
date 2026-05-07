import { Link, useSearchParams } from 'react-router-dom';
import { FileText, Keyboard, Layers, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import AppTabNav from '../components/AppTabNav.js';
import TabContentBlock from '../components/TabContentBlock.js';
import { HOTKEY_SECTIONS } from '../hotkeys.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import { getPaletteNames } from '../visualizer/palettes.js';
import type { TabDef } from './app/tabs.js';

const TAB_PARAM = 'tab';
const DEFAULT_TAB_ID = 'project';
const AUDIO_FORMATS = 'MP3, WAV, OGG, FLAC, AAC, M4A';
const GUIDE_SCREENSHOT_BASE = '/screenshots/guide';

const LABEL_TOKEN_KEYS = {
  sectionSource: 'sectionSource',
  sectionAudio: 'sectionAudio',
  sectionProject: 'sectionProject',
  sectionTransform: 'sectionTransform',
  loadFile: 'loadFile',
  mic: 'mic',
  displayAudio: 'displayAudio',
  sidebarRemoveProjectAudio: 'sidebarRemoveProjectAudio',
  sensitivity: 'sensitivity',
  smoothing: 'smoothing',
  beatMinLevel: 'beatMinLevel',
  timelineMode: 'timelineMode',
  paletteColorsTitle: 'paletteColorsTitle',
  choosePalette: 'choosePalette',
  background: 'background',
  aspectRatio: 'aspectRatio',
  fullscreen: 'fullscreen',
  exportVideo: 'exportVideo',
  exportResolution: 'exportResolution',
  recordFps: 'recordFps',
  record: 'record',
  stopRec: 'stopRec',
  exportRangeFrom: 'exportRangeFrom',
  exportRangeTo: 'exportRangeTo',
  rotation: 'rotation',
  mirrorX: 'mirrorX',
  mirrorY: 'mirrorY',
  offsetX: 'offsetX',
  offsetY: 'offsetY',
  scale: 'scale',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  layers: 'layers',
  addLayer: 'addLayer',
  removeLayer: 'removeLayer',
  copyLayer: 'copyLayer',
  hideLayer: 'hideLayer',
  showLayer: 'showLayer',
  layerAppearance: 'layerAppearance',
  opacity: 'opacity',
  blendMode: 'blendMode',
  blendNormal: 'blendNormal',
  blendScreen: 'blendScreen',
  blendLighter: 'blendLighter',
  blendMultiply: 'blendMultiply',
  layerTransform: 'layerTransform',
  layerWarp: 'layerWarp',
  layerCrop: 'layerCrop',
  cropLeft: 'cropLeft',
  cropRight: 'cropRight',
  cropTop: 'cropTop',
  cropBottom: 'cropBottom',
  resetCrop: 'resetCrop',
  layerSensitivity: 'layerSensitivity',
  layerSmoothing: 'layerSmoothing',
  layerAudioGlobal: 'layerAudioGlobal',
  layerAnimation: 'layerAnimation',
  layerSpin: 'layerSpin',
  layerSpinSpeed: 'layerSpinSpeed',
  effectLayer: 'effectLayer',
  spectrumLayer: 'spectrumLayer',
  imageLayer: 'imageLayer',
  textLayer: 'textLayer',
  shapeLayer: 'shapeLayer',
  chooseEffect: 'chooseEffect',
  effectParameters: 'effectParameters',
  spectrumParameters: 'spectrumParameters',
  spectrumProcessing: 'spectrumProcessing',
  chooseSpectrumStyle: 'chooseSpectrumStyle',
  addEffectLayer: 'addEffectLayer',
  addSpectrumLayer: 'addSpectrumLayer',
  addImageLayer: 'addImageLayer',
  addTextLayer: 'addTextLayer',
  addShapeLayer: 'addShapeLayer',
  addLayerTemplate: 'addLayerTemplate',
  chooseLayerTemplate: 'chooseLayerTemplate',
  saveAsLayerTemplate: 'saveAsLayerTemplate',
  shapeKind: 'shapeKind',
  shapeStyle: 'shapeStyle',
  shapeRenderMode: 'shapeRenderMode',
  shapeFill: 'shapeFill',
  shapeStroke: 'shapeStroke',
  shapeFillStroke: 'shapeFillStroke',
  shapeFillColor: 'shapeFillColor',
  shapeFillOpacity: 'shapeFillOpacity',
  shapeStrokeColor: 'shapeStrokeColor',
  shapeStrokeOpacity: 'shapeStrokeOpacity',
  shapeStrokeWidth: 'shapeStrokeWidth',
  shapeGeometry: 'shapeGeometry',
  shapeWidth: 'shapeWidth',
  shapeHeight: 'shapeHeight',
  shapeLockAspect: 'shapeLockAspect',
  shapeCornerRadius: 'shapeCornerRadius',
  shapeSides: 'shapeSides',
  shapeDistribution: 'shapeDistribution',
  shapeRepeatCount: 'shapeRepeatCount',
  shapeLayout: 'shapeLayout',
  shapeGrid: 'shapeGrid',
  shapeRadial: 'shapeRadial',
  shapeGapX: 'shapeGapX',
  shapeGapY: 'shapeGapY',
  shapeRadialRadius: 'shapeRadialRadius',
  shapeRadialStartAngle: 'shapeRadialStartAngle',
  shapePulseMode: 'shapePulseMode',
  shapePulseNone: 'shapePulseNone',
  shapePulseScale: 'shapePulseScale',
  shapePulseStrokeWidth: 'shapePulseStrokeWidth',
  shapePulseFillOpacity: 'shapePulseFillOpacity',
  shapePulseAmount: 'shapePulseAmount',
  imageFit: 'imageFit',
  imageClipMaskSection: 'imageClipMaskSection',
  imageClipMaskApply: 'imageClipMaskApply',
  imageClipPanX: 'imageClipPanX',
  imageClipPanY: 'imageClipPanY',
  imagePulse: 'imagePulse',
  textContent: 'textContent',
  textFont: 'textFont',
  textSize: 'textSize',
  textColor: 'textColor',
  textBold: 'textBold',
  textItalic: 'textItalic',
  textUnderline: 'textUnderline',
  textStrikethrough: 'textStrikethrough',
  textStroke: 'textStroke',
  textStrokeColor: 'textStrokeColor',
  textStrokeOpacity: 'textStrokeOpacity',
  textStrokeWidth: 'textStrokeWidth',
  textAlign: 'textAlign',
} as const satisfies Record<string, TranslationKey>;

type LabelToken = keyof typeof LABEL_TOKEN_KEYS;

type GuideLocale = 'en' | 'ru';

type GuideScreenshot = {
  src: string;
  alt?: string;
  caption?: string;
  width?: number | string;
  maxWidth?: number | string;
  fullWidth?: boolean;
};

type GuideParagraph = string | {
  text: string;
  screenshots?: readonly GuideScreenshot[];
};

type ProjectGuideSection = {
  titleKey?: TranslationKey;
  title?: string;
  body: readonly GuideParagraph[];
};

// To place screenshots after any paragraph, replace a body string with:
// { text: 'Paragraph text', screenshots: [guideScreenshot('project/source.png', { width: 315 })] }
// Relative paths resolve under /screenshots/guide/en or /screenshots/guide/ru.
export function guideScreenshot(src: string, options: Omit<GuideScreenshot, 'src'> = {}): GuideScreenshot {
  return {
    src,
    ...options,
  };
}

const projectGuideCopy = {
  en: {
    sections: [
      {
        titleKey: 'sectionSource',
        body: [
          {
            text: 'Sound is required to visualize sound. In Visiomuson the audio stream can come from an audio file, {mic}, or {displayAudio} from your device.',
            screenshots: [
              guideScreenshot('project/source.png', {
                alt: 'Audio source controls',
                caption: 'Source block',
              }),
            ],
          },
          `{loadFile} - load an audio file from disk. Supported formats: ${AUDIO_FORMATS}.`,
          'Hovering the {loadFile} button shows recent audio files from your other projects. One audio file can be reused in several projects. If the current project has linked audio, the same menu contains {sidebarRemoveProjectAudio}. It unlinks the audio from this project; files that are no longer linked to any project are removed from the server.',
          '{mic} - uses the live audio stream from your microphone. The browser must be allowed to access the microphone.',
          '{displayAudio} - uses audio from your device. Not all browsers support this. Capture works through screen sharing with audio enabled: when choosing the source, you must explicitly share audio. Screen sharing is the only browser-level way to give the app access to system audio; the video stream is not used by the system.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          '{sectionAudio} contains controls for how the incoming stream is interpreted by visual layers.',
          '{sensitivity} - changes how strongly layers react to volume and spectrum data. Increase it for quiet tracks or subtle microphone input; reduce it if effects are constantly overdriven.',
          '{smoothing} - averages audio changes over time. Low values make motion sharper and more nervous; high values make animation calmer and less jumpy.',
          '{beatMinLevel} - the minimum level that is treated as a beat. Lower values catch more hits, including weak ones; higher values react only to stronger accents.',
        ],
      },
      {
        titleKey: 'sectionProject',
        body: [
          '{timelineMode} - enables timeline editing. It is available only when the source is {loadFile}, because {mic} and {displayAudio} are live streams without a known fixed duration.',
          '{paletteColorsTitle} - all colors used by project layers in one place. {choosePalette} replaces the current colors with a ready-made palette: {palettes}. Editing colors here updates the colors used in layers.',
          '{background} - the canvas background color.',
          '{aspectRatio} - canvas proportions. You can enter custom values or choose one of the common presets.',
        ],
      },
      {
        titleKey: 'sectionTransform',
        body: [
          '{sectionTransform} controls the position of the whole canvas image before export. It is useful when you need to slightly rotate, mirror, shift, or scale the entire composition without editing every layer separately.',
          '{rotation} turns the whole scene. {mirrorX} and {mirrorY} flip it horizontally or vertically. {offsetX} and {offsetY} move the canvas inside the frame. {scale} changes the overall size, while {scaleX} and {scaleY} stretch only one axis.',
          'These settings affect preview and export equally.',
        ],
      },
      {
        title: 'Preview and layers',
        body: [
          'The center of the editor is the live preview. It shows the same composition logic that export uses: {background}, {sectionTransform}, and layers drawn in order.',
          'The player bar controls playback for {loadFile} sources and shows the current position. {fullscreen} opens the preview area in fullscreen mode.',
          'Layers are rendered from bottom to top. A project can contain effect, spectrum, shape, text, and image layers. Layer settings are edited in the layer sidebar: opacity, blend mode, transform, crop or mask settings, text settings, image settings, and effect-specific parameters.',
          'When {timelineMode} is enabled, the timeline controls when layers appear and how long they stay active during the track.',
        ],
      },
      {
        titleKey: 'exportVideo',
        body: [
          'Video files are created by local rendering with WebCodecs. Chromium-based browsers such as Google Chrome and Microsoft Edge are recommended because they provide the fastest and most reliable result.',
          'During render the editor redraws the project frame by frame at the selected {exportResolution} and {recordFps}, reads audio analysis for each moment of the track or recording, encodes video in the browser, and then combines it with the audio stream.',
          'In the normal Chromium flow, the browser first opens a save dialog. After you choose the location and file name, rendering starts and the worker writes directly into that selected file through the File System Access API. The file may already appear on disk during rendering, but it is only complete after the render finishes.',
          'If the save dialog API is unavailable, rejected, or the browser falls back to another path, the render is written to browser storage or memory first. In that mode the browser starts a regular download only after rendering and finalization are complete. If WebCodecs itself is unavailable, local video export cannot run in that browser.',
          'For {mic} and {displayAudio} sources the section shows {record}. Pressing it starts recording the live audio stream for the future video render. Pressing {stopRec} finishes the recording, then the normal video render starts.',
          'For {loadFile} sources you can render only a part of the audio file by setting {exportRangeFrom} and {exportRangeTo}. An empty {exportRangeFrom} means from the beginning; an empty {exportRangeTo} means to the end. Supported formats are m:ss, h:mm:ss, and raw seconds. Leave both fields empty to export the whole track.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        titleKey: 'sectionSource',
        body: [
          {
            text: 'Для визуализации звука необходим сам звук. В качестве источника аудиопотока в Visiomuson можно использовать аудиофайлы, {mic} и {displayAudio} вашего устройства.',
            screenshots: [
              guideScreenshot('project/source.png', {
                alt: 'Настройки источника аудио',
                caption: 'Блок источника',
              }),
            ],
          },
          `{loadFile} - загрузите аудиофайл с вашего диска. Поддерживаемые форматы: ${AUDIO_FORMATS}.`,
          'При наведении на кнопку "{loadFile}" отобразится список недавних аудиофайлов из других ваших проектов. В Visiomuson аудиофайл может быть использован в нескольких проектах. Также здесь есть кнопка "{sidebarRemoveProjectAudio}" при наличии привязанного к проекту аудиофайла, она позволяет отвязать аудио от проекта. Аудиофайлы, отвязанные от всех проектов, удаляются с сервера.',
          '{mic} - использование потока звука с вашего микрофона. Для использования этого источника требуется разрешить доступ к микрофону в вашем браузере.',
          '{displayAudio} - использование потока звука из вашего устройства. Поддерживается не во всех браузерах. Поток работает через предоставление доступа к трансляции вашего экрана с включенным звуком: при выборе источника необходимо предоставить доступ к аудио. Включение трансляции экрана для доступа к аудио - единственный технически возможный способ получить системный звук вашего устройства в браузере; видеопоток системой не используется.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          '{sectionAudio} - это настройка того, как входящий аудиопоток считывается и передается визуальным слоям.',
          '{sensitivity} - сила реакции визуализации на громкость и спектр. Увеличивайте значение для тихих треков или слабого сигнала микрофона; уменьшайте, если эффекты постоянно перегружены и почти не возвращаются в спокойное состояние.',
          '{smoothing} - усреднение изменений аудиосигнала во времени. Низкие значения дают резкую, быструю и нервную анимацию; высокие делают движение плавнее и спокойнее.',
          '{beatMinLevel} - минимальный уровень, который считается битовым ударом. Чем ниже значение, тем чаще система отмечает биты, включая слабые акценты; чем выше значение, тем сильнее должен быть удар для реакции.',
        ],
      },
      {
        titleKey: 'sectionProject',
        body: [
          '{timelineMode} - флаг включения режима работы с таймлайном. Доступен только для источника "{loadFile}", потому что у {mic} и {displayAudio} нет заранее известной длительности.',
          '{paletteColorsTitle} - собранные в одном месте все используемые в проекте цвета. Кнопка "{choosePalette}" позволяет заменить цвета на готовую палитру цветов: {palettes}. Изменение цветов здесь приводит к изменению цветов в слоях.',
          '{background} - цвет холста проекта.',
          '{aspectRatio} - пропорции холста. Можно вводить свои значения или выбрать из предустановленных популярных пропорций.',
        ],
      },
      {
        titleKey: 'sectionTransform',
        body: [
          '{sectionTransform} - сектор настройки позиции всего холста перед выводом в превью и экспорт. Он нужен, если нужно повернуть, отзеркалить, сдвинуть или масштабировать всю композицию целиком, не меняя каждый слой отдельно.',
          '{rotation} поворачивает сцену. {mirrorX} и {mirrorY} отражают холст по горизонтали или вертикали. {offsetX} и {offsetY} сдвигают холст внутри кадра. {scale} меняет общий масштаб, а {scaleX} и {scaleY} растягивают только одну ось.',
          'Эти настройки одинаково влияют на предпросмотр и итоговый видеофайл.',
        ],
      },
      {
        title: 'Превью и слои',
        body: [
          'Центральная область редактора - живое превью проекта. Здесь отображается та же логика композиции, которая используется при экспорте: {background}, {sectionTransform} и слои в порядке отрисовки.',
          'Панель плеера управляет воспроизведением для источника "{loadFile}" и показывает текущую позицию. Кнопка "{fullscreen}" раскрывает область превью на весь экран.',
          'Слои рисуются снизу вверх. В проекте можно использовать слои эффектов, спектра, фигур, текста и изображений. Настройки активного слоя открываются в боковой панели: прозрачность, режим наложения, трансформ, обрезка или маска, параметры текста, изображения и конкретного эффекта.',
          'При включенном {timelineMode} можно управлять тем, когда слой появляется и сколько времени он активен на протяжении трека.',
        ],
      },
      {
        titleKey: 'exportVideo',
        body: [
          'Для создания видеофайла в системе используется локальный рендер с использованием WebCodecs. Рекомендуется использовать браузеры на базе Chromium, например Google Chrome или Microsoft Edge: в них обычно самый быстрый и качественный результат.',
          'Во время рендера редактор покадрово перерисовывает проект в выбранном {exportResolution} и {recordFps}, считывает аудиоанализ для каждого момента трека или записи, кодирует видеопоток в браузере и затем собирает его вместе с аудио.',
          'В нормальном сценарии Chromium браузер сначала открывает диалог выбора места сохранения. После выбора папки и имени файла начинается рендер, а worker записывает данные напрямую в выбранный файл через File System Access API. Файл может появиться на диске уже во время рендера, но полностью готовым он становится только после завершения записи.',
          'Если API выбора файла недоступен, был отменен или браузер использует запасной путь, рендер сначала пишется во внутреннее хранилище браузера или в память. В таком режиме обычное скачивание через "Загрузки" запускается только после завершения рендера и финализации файла. Если в браузере нет WebCodecs, локальный экспорт видео в нем не запускается.',
          'Для источников "{mic}" и "{displayAudio}" в разделе находится кнопка "{record}", по нажатию на которую начинается запись аудиопотока для дальнейшего рендера видеофайла. Нажатие на "{stopRec}" завершает запись - после этого выполняется стандартный алгоритм рендера видео.',
          'Для источника "{loadFile}" есть возможность отрендерить кусок аудиофайла, для этого требуется указать время начала и конца куска аудио. Пустое значение в поле "{exportRangeFrom}" равнозначно "с самого начала", пустое значение в "{exportRangeTo}" - "до самого конца". Поддерживается формат m:ss, h:mm:ss и секунды. Чтобы экспортировать весь трек, нужно оставить оба поля пустыми.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const layersGuideCopy = {
  en: {
    sections: [
      {
        titleKey: 'layers',
        body: [
          '{layers} are the visual parts of a project. They are rendered from bottom to top: lower layers become the base, higher layers are drawn over them. Select a layer in the list to edit its settings.',
          '{addLayer} opens the layer creation controls. The project can add {addEffectLayer}, {addSpectrumLayer}, {addShapeLayer}, {addTextLayer}, {addImageLayer}, or {addLayerTemplate}.',
          '{copyLayer} duplicates the selected layer with its current settings. {hideLayer} and {showLayer} toggle visibility without removing settings. {removeLayer} deletes the layer from the project.',
          '{chooseLayerTemplate} inserts a saved composition of layers. {saveAsLayerTemplate} saves the current layer setup as a reusable composition for other projects.',
        ],
      },
      {
        title: 'Layer types',
        body: [
          '{effectLayer} reacts to audio through visual effects from the effect list. It is the main type for abstract audio-reactive visuals.',
          '{spectrumLayer} draws frequency data directly. It is useful for bars, lines, and other spectrum-based views where the shape follows the current audio frequencies.',
          '{shapeLayer} draws configurable geometric elements. It is useful for static design pieces and for simple audio-reactive pulses.',
          '{textLayer} adds text to the composition. It can be used for titles, captions, labels, or typography that reacts together with the rest of the scene.',
          '{imageLayer} places an image in the project. It can be transformed, cropped, fitted into the canvas, and combined with masks or audio pulse.',
        ],
      },
      {
        titleKey: 'layerAppearance',
        body: [
          '{layerAppearance} controls how a layer is mixed into the canvas. {opacity} changes layer transparency without changing the layer itself.',
          '{blendMode} changes how pixels combine with the layers below. {blendNormal} draws the layer normally, {blendScreen} is good for bright light overlays, {blendLighter} adds brightness, and {blendMultiply} darkens by multiplying colors.',
          '{paletteColorsTitle} in a layer is the color set used only by that layer. You can edit colors manually, reorder them, or use {choosePalette} to replace the layer colors with one of the suggested palettes: {palettes}.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          'Layer audio controls let one layer react differently from the project defaults. {layerSensitivity} changes how strongly this layer reacts to volume and spectrum changes.',
          '{layerSmoothing} controls how fast the layer follows audio changes. Lower values make motion sharper; higher values make motion calmer.',
          '{layerAudioGlobal} means the layer uses the project-level audio settings from {sectionAudio}. Use separate layer values when one layer needs stronger or softer reaction than the rest of the composition.',
        ],
      },
      {
        titleKey: 'layerAnimation',
        body: [
          '{layerAnimation} contains simple movement controls that work independently from effect parameters. {layerSpin} enables constant rotation, and {layerSpinSpeed} controls how fast it rotates.',
          '{imagePulse} and shape pulse settings make a layer react to audio by changing its size, stroke, or opacity depending on the layer type.',
        ],
      },
      {
        titleKey: 'layerTransform',
        body: [
          '{layerTransform} moves only the selected layer, unlike {sectionTransform}, which affects the whole canvas. Use it when a single visual element needs its own position or size.',
          '{rotation} turns the layer. {offsetX} and {offsetY} move it inside the canvas. {scale} changes the full size, while {scaleX} and {scaleY} stretch one axis. {mirrorX} and {mirrorY} flip the layer horizontally or vertically.',
          '{layerWarp} adds pseudo-3D deformation to the selected layer. It is applied before the final canvas transform and can be used to tilt or skew only one layer.',
          '{layerCrop} hides parts of the selected layer. {cropLeft}, {cropRight}, {cropTop}, and {cropBottom} trim the layer from each side. {resetCrop} returns the crop values to the default state.',
        ],
      },
      {
        titleKey: 'effectLayer',
        body: [
          '{chooseEffect} selects the visual effect used by an {effectLayer}. Each effect has its own behavior, so the available controls can change after selecting another effect.',
          '{effectParameters} contains the parameters exposed by the selected effect: geometry, color usage, motion, density, audio reaction, and other effect-specific controls.',
          'Use an {effectLayer} when the project needs generated visuals that are driven by the current audio stream instead of a fixed image or text object.',
        ],
      },
      {
        titleKey: 'spectrumLayer',
        body: [
          '{chooseSpectrumStyle} selects how frequency data is drawn. Different styles can emphasize bass, high frequencies, symmetry, or line/bar movement.',
          '{spectrumParameters} controls the visual form of the spectrum. {spectrumProcessing} controls how audio data is prepared before drawing, so it is the right place to tune frequency response and smoothing for this layer.',
          'A {spectrumLayer} is usually the most direct way to show the audio structure because it draws the analyzed frequency bins rather than a decorative effect.',
        ],
      },
      {
        titleKey: 'shapeLayer',
        body: [
          '{shapeKind} selects the geometry of a {shapeLayer}. The layer can be used as a single design element or repeated as a pattern.',
          '{shapeStyle} contains drawing controls. {shapeRenderMode} switches between {shapeFill}, {shapeStroke}, and {shapeFillStroke}. {shapeFillColor}, {shapeFillOpacity}, {shapeStrokeColor}, {shapeStrokeOpacity}, and {shapeStrokeWidth} define the final look.',
          '{shapeGeometry} controls dimensions and proportions: {shapeWidth}, {shapeHeight}, {shapeLockAspect}, {shapeCornerRadius}, and {shapeSides} where they apply.',
          '{shapeDistribution} repeats shapes. {shapeRepeatCount} sets the number of copies, {shapeLayout} switches between {shapeGrid} and {shapeRadial}, and spacing is controlled with {shapeGapX}, {shapeGapY}, {shapeRadialRadius}, and {shapeRadialStartAngle}.',
          '{shapePulseMode} controls audio pulse behavior. {shapePulseNone} disables it, {shapePulseScale} changes size, {shapePulseStrokeWidth} changes stroke width, and {shapePulseFillOpacity} changes fill opacity. {shapePulseAmount} controls the strength of the pulse.',
        ],
      },
      {
        titleKey: 'textLayer',
        body: [
          '{textContent} is the visible text. Use a {textLayer} for titles, captions, and static labels inside the visual composition.',
          '{textFont}, {textSize}, {textColor}, and {textAlign} control the base text appearance. {textBold}, {textItalic}, {textUnderline}, and {textStrikethrough} add typographic styling.',
          '{textStroke} adds an outline around letters. {textStrokeColor}, {textStrokeOpacity}, and {textStrokeWidth} control the outline separately from the fill color.',
          'A {textLayer} still uses normal layer controls: {opacity}, {blendMode}, {layerTransform}, {layerCrop}, and timeline visibility when {timelineMode} is enabled.',
        ],
      },
      {
        titleKey: 'imageLayer',
        body: [
          '{imageLayer} places a raster image into the scene. It can be used as a background, logo, texture, cover art, or any other fixed visual asset.',
          '{imageFit} controls how the image is fitted into its layer area. Use {layerTransform} for position and scale, and {layerCrop} when the source image needs trimming.',
          '{imageClipMaskSection} lets a shape work as a mask for the image. {imageClipMaskApply} enables the mask, while {imageClipPanX} and {imageClipPanY} move the image inside that masked area.',
          '{imagePulse} lets the image react to audio without turning it into an effect layer.',
        ],
      },
      {
        titleKey: 'timelineMode',
        body: [
          'When {timelineMode} is enabled, layers can have their own active ranges on the timeline. This lets one layer appear only for a specific part of the track while other layers continue working.',
          'Timeline ranges do not change layer settings themselves. They only control when the layer participates in preview and export.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        titleKey: 'layers',
        body: [
          '{layers} - визуальные части проекта. Они отрисовываются снизу вверх: нижние слои становятся основой, верхние рисуются поверх них. Выберите слой в списке, чтобы редактировать его настройки.',
          '{addLayer} открывает управление созданием слоев. В проект можно добавить {addEffectLayer}, {addSpectrumLayer}, {addShapeLayer}, {addTextLayer}, {addImageLayer} или {addLayerTemplate}.',
          '{copyLayer} дублирует выбранный слой с текущими настройками. {hideLayer} и {showLayer} переключают видимость без удаления настроек. {removeLayer} удаляет слой из проекта.',
          '{chooseLayerTemplate} добавляет сохраненную композицию слоев. {saveAsLayerTemplate} сохраняет текущий набор слоев как переиспользуемую композицию для других проектов.',
        ],
      },
      {
        title: 'Типы слоев',
        body: [
          '{effectLayer} реагирует на аудио через визуальные эффекты из списка эффектов. Это основной тип для абстрактной аудиореактивной графики.',
          '{spectrumLayer} напрямую рисует частотные данные. Он подходит для столбиков, линий и других видов спектра, где форма следует текущим частотам аудио.',
          '{shapeLayer} рисует настраиваемые геометрические элементы. Он полезен для статичных деталей композиции и для простых аудиореактивных пульсаций.',
          '{textLayer} добавляет текст в композицию. Его можно использовать для заголовков, подписей, меток или типографики, которая работает вместе с остальной сценой.',
          '{imageLayer} размещает изображение в проекте. Его можно трансформировать, обрезать, вписывать в холст и совмещать с маской или аудиопульсацией.',
        ],
      },
      {
        titleKey: 'layerAppearance',
        body: [
          '{layerAppearance} управляет тем, как слой смешивается с холстом. {opacity} меняет прозрачность слоя, не меняя его собственные параметры.',
          '{blendMode} задает способ смешивания пикселей со слоями ниже. {blendNormal} рисует слой обычно, {blendScreen} подходит для световых наложений, {blendLighter} добавляет яркость, а {blendMultiply} затемняет через умножение цветов.',
          '{paletteColorsTitle} в слое - это набор цветов только этого слоя. Цвета можно менять вручную, менять местами или через {choosePalette} заменить цвета слоя одной из предложенных палитр: {palettes}.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          'Аудионастройки слоя позволяют одному слою реагировать иначе, чем задано в проекте. {layerSensitivity} меняет силу реакции этого слоя на громкость и изменения спектра.',
          '{layerSmoothing} управляет тем, как быстро слой следует за изменениями аудио. Низкие значения делают движение резче; высокие - спокойнее.',
          '{layerAudioGlobal} означает, что слой использует общие настройки из {sectionAudio}. Отдельные значения слоя нужны, когда один слой должен реагировать сильнее или слабее остальной композиции.',
        ],
      },
      {
        titleKey: 'layerAnimation',
        body: [
          '{layerAnimation} содержит простое движение, которое работает независимо от параметров конкретного эффекта. {layerSpin} включает постоянное вращение, а {layerSpinSpeed} задает его скорость.',
          '{imagePulse} и настройки пульсации фигур позволяют слою реагировать на аудио изменением размера, обводки или прозрачности в зависимости от типа слоя.',
        ],
      },
      {
        titleKey: 'layerTransform',
        body: [
          '{layerTransform} двигает только выбранный слой, в отличие от {sectionTransform}, который влияет на весь холст. Используйте его, когда отдельному визуальному элементу нужны собственные позиция или размер.',
          '{rotation} поворачивает слой. {offsetX} и {offsetY} смещают его внутри холста. {scale} меняет общий размер, а {scaleX} и {scaleY} растягивают одну ось. {mirrorX} и {mirrorY} отражают слой по горизонтали или вертикали.',
          '{layerWarp} добавляет псевдо-3D деформацию выбранного слоя. Она применяется до финального трансформа холста и позволяет наклонять или искажать только один слой.',
          '{layerCrop} скрывает части выбранного слоя. {cropLeft}, {cropRight}, {cropTop} и {cropBottom} обрезают слой с каждой стороны. {resetCrop} возвращает значения обрезки к исходному состоянию.',
        ],
      },
      {
        titleKey: 'effectLayer',
        body: [
          '{chooseEffect} выбирает визуальный эффект для {effectLayer}. У каждого эффекта свое поведение, поэтому набор доступных настроек может измениться после выбора другого эффекта.',
          '{effectParameters} содержит параметры выбранного эффекта: геометрию, использование цветов, движение, плотность, реакцию на аудио и другие настройки конкретного эффекта.',
          '{effectLayer} нужен, когда проекту требуется генерируемая графика, управляемая текущим аудиопотоком, а не фиксированным изображением или текстом.',
        ],
      },
      {
        titleKey: 'spectrumLayer',
        body: [
          '{chooseSpectrumStyle} выбирает способ отрисовки частотных данных. Разные стили могут выделять бас, высокие частоты, симметрию или движение линий и столбиков.',
          '{spectrumParameters} управляет визуальной формой спектра. {spectrumProcessing} отвечает за подготовку аудиоданных перед отрисовкой, поэтому здесь настраиваются частотная реакция и сглаживание этого слоя.',
          '{spectrumLayer} обычно самый прямой способ показать структуру аудио, потому что он рисует проанализированные частотные диапазоны, а не декоративный эффект.',
        ],
      },
      {
        titleKey: 'shapeLayer',
        body: [
          '{shapeKind} выбирает геометрию {shapeLayer}. Слой можно использовать как один дизайнерский элемент или повторять его как паттерн.',
          '{shapeStyle} содержит настройки отрисовки. {shapeRenderMode} переключает {shapeFill}, {shapeStroke} и {shapeFillStroke}. {shapeFillColor}, {shapeFillOpacity}, {shapeStrokeColor}, {shapeStrokeOpacity} и {shapeStrokeWidth} задают итоговый вид.',
          '{shapeGeometry} управляет размерами и пропорциями: {shapeWidth}, {shapeHeight}, {shapeLockAspect}, {shapeCornerRadius} и {shapeSides}, когда они применимы к выбранной фигуре.',
          '{shapeDistribution} повторяет фигуры. {shapeRepeatCount} задает количество копий, {shapeLayout} переключает {shapeGrid} и {shapeRadial}, а расстояния задаются через {shapeGapX}, {shapeGapY}, {shapeRadialRadius} и {shapeRadialStartAngle}.',
          '{shapePulseMode} управляет аудиопульсацией. {shapePulseNone} отключает ее, {shapePulseScale} меняет размер, {shapePulseStrokeWidth} меняет толщину обводки, а {shapePulseFillOpacity} меняет прозрачность заливки. {shapePulseAmount} задает силу пульсации.',
        ],
      },
      {
        titleKey: 'textLayer',
        body: [
          '{textContent} - видимый текст. {textLayer} подходит для заголовков, подписей и статичных меток внутри визуальной композиции.',
          '{textFont}, {textSize}, {textColor} и {textAlign} управляют базовым видом текста. {textBold}, {textItalic}, {textUnderline} и {textStrikethrough} добавляют типографические стили.',
          '{textStroke} добавляет обводку вокруг букв. {textStrokeColor}, {textStrokeOpacity} и {textStrokeWidth} управляют обводкой отдельно от цвета заливки.',
          '{textLayer} также использует обычные настройки слоя: {opacity}, {blendMode}, {layerTransform}, {layerCrop} и видимость на таймлайне при включенном {timelineMode}.',
        ],
      },
      {
        titleKey: 'imageLayer',
        body: [
          '{imageLayer} размещает растровое изображение в сцене. Его можно использовать как фон, логотип, текстуру, обложку или любой другой фиксированный визуальный материал.',
          '{imageFit} управляет тем, как изображение вписывается в область слоя. Для позиции и масштаба используйте {layerTransform}, а для подрезки исходного изображения - {layerCrop}.',
          '{imageClipMaskSection} позволяет использовать фигуру как маску изображения. {imageClipMaskApply} включает маску, а {imageClipPanX} и {imageClipPanY} сдвигают изображение внутри этой области.',
          '{imagePulse} позволяет изображению реагировать на аудио без превращения его в слой эффекта.',
        ],
      },
      {
        titleKey: 'timelineMode',
        body: [
          'Когда включен {timelineMode}, у слоев могут быть собственные активные диапазоны на таймлайне. Так один слой появляется только на конкретном участке трека, пока остальные продолжают работать.',
          'Диапазоны таймлайна не меняют настройки слоя. Они только управляют тем, когда слой участвует в предпросмотре и экспорте.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

function formatGuideParagraph(
  paragraph: string,
  labels: Record<LabelToken, string>,
  paletteNames: string,
): string {
  return paragraph.replace(/\{([a-zA-Z0-9]+)\}/g, (match, token: string) => {
    if (token === 'palettes') return paletteNames;
    if (token in labels) return labels[token as LabelToken];
    return match;
  });
}

function renderGuideText(
  text: string,
  labels: Record<LabelToken, string>,
  paletteNames: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const tokenPattern = /\{([a-zA-Z0-9]+)\}/g;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[1];
    if (token === 'palettes') {
      nodes.push(paletteNames);
    } else if (token in labels) {
      nodes.push(
        <span key={`${token}-${match.index}`} className="guide-i18n-term">
          {labels[token as LabelToken]}
        </span>,
      );
    } else {
      nodes.push(match[0]);
    }

    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function resolveGuideScreenshotSrc(src: string, lang: GuideLocale): string {
  if (/^(?:[a-z]+:)?\/\//i.test(src) || src.startsWith('/')) return src;
  return `${GUIDE_SCREENSHOT_BASE}/${lang}/${src}`;
}

function guideCssSize(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
}

function buildGuideLabels(t: (key: TranslationKey) => string): Record<LabelToken, string> {
  return Object.fromEntries(
    Object.entries(LABEL_TOKEN_KEYS).map(([token, key]) => [token, t(key)]),
  ) as Record<LabelToken, string>;
}

function GuideDocContent({
  sections,
  labels,
  lang,
  paletteNames,
  t,
}: {
  sections: readonly ProjectGuideSection[];
  labels: Record<LabelToken, string>;
  lang: GuideLocale;
  paletteNames: string;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="guide-project-doc">
      {sections.map((section, index) => {
        const sectionTitle = section.titleKey ? t(section.titleKey) : (section.title ?? '');
        return (
          <section key={`${sectionTitle}-${index}`} className="guide-project-section">
            <h2 className="guide-project-section-title">{sectionTitle}</h2>
            <div className="guide-project-copy">
              {section.body.map((item, paragraphIndex) => {
                const paragraph = typeof item === 'string' ? item : item.text;
                const screenshots = typeof item === 'string' ? [] : (item.screenshots ?? []);
                return (
                  <div key={`${paragraph}-${paragraphIndex}`} className="guide-doc-block">
                    <p>{renderGuideText(paragraph, labels, paletteNames)}</p>
                    {screenshots.length > 0 ? (
                      <div className="guide-screenshots">
                        {screenshots.map((screenshot, screenshotIndex) => {
                          const src = resolveGuideScreenshotSrc(screenshot.src, lang);
                          const alt = formatGuideParagraph(screenshot.alt ?? '', labels, paletteNames);
                          const caption = formatGuideParagraph(screenshot.caption ?? '', labels, paletteNames);
                          const figureStyle = {
                            width: guideCssSize(screenshot.width),
                            maxWidth: guideCssSize(screenshot.maxWidth),
                          };
                          const figureClassName = `guide-screenshot${screenshot.fullWidth ? ' guide-screenshot-full' : ''}`;
                          if (!src) return null;
                          return (
                            <figure key={`${src}-${screenshotIndex}`} className={figureClassName} style={figureStyle}>
                              <img src={src} alt={alt} loading="lazy" decoding="async" />
                              {caption ? <figcaption>{renderGuideText(screenshot.caption ?? '', labels, paletteNames)}</figcaption> : null}
                            </figure>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function GuideProjectTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const text = projectGuideCopy[lang];
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = text.sections;

  return (
    <TabContentBlock label="sectionProject">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideLayersTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = layersGuideCopy[lang].sections;

  return (
    <TabContentBlock label="layers">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideHotkeysTab() {
  const { lang } = useT();

  return (
    <TabContentBlock label="hotkeysTitle">
      <div className="guide-hotkeys-list">
        {HOTKEY_SECTIONS[lang].map((section) => (
          <section key={section.title} className="guide-hotkeys-section">
            <h2 className="guide-hotkeys-section-title">{section.title}</h2>
            <div className="guide-hotkeys-rows">
              {section.rows.map(([key, description]) => (
                <div key={key} className="guide-hotkeys-row">
                  <kbd className="guide-hotkeys-key">{key}</kbd>
                  <span className="guide-hotkeys-desc">{description}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </TabContentBlock>
  );
}

const LEGAL_LINKS: readonly { to: string; labelKey: TranslationKey }[] = [
  { to: '/privacy', labelKey: 'legalPrivacyPolicy' },
  { to: '/terms', labelKey: 'legalTermsOfService' },
  { to: '/cookies', labelKey: 'legalCookiePolicy' },
  { to: '/data-rights', labelKey: 'legalDataSubjectRights' },
  { to: '/security', labelKey: 'legalSecurity' },
  { to: '/copyright', labelKey: 'legalCopyright' },
];

function GuideLegalTab() {
  const { t } = useT();

  return (
    <TabContentBlock label="topbarLegalTitle">
      <div className="guide-legal-links">
        {LEGAL_LINKS.map((item) => (
          <Link key={item.to} to={item.to} className="guide-legal-link">
            <span>{t(item.labelKey)}</span>
          </Link>
        ))}
      </div>
    </TabContentBlock>
  );
}

const GUIDE_TABS: readonly TabDef[] = [
  { id: DEFAULT_TAB_ID, labelKey: 'sectionProject', icon: SlidersHorizontal, component: GuideProjectTab },
  { id: 'layers', labelKey: 'layers', icon: Layers, component: GuideLayersTab },
  { id: 'hotkeys', labelKey: 'hotkeysTitle', icon: Keyboard, component: GuideHotkeysTab },
  { id: 'legal', labelKey: 'topbarLegalTitle', icon: FileText, component: GuideLegalTab },
];

export default function GuidePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = GUIDE_TABS.find((tab) => tab.id === rawTab) ?? GUIDE_TABS[0];
  const Content = activeTab.component;

  const handleSelect = (id: string) => {
    setSearchParams({ [TAB_PARAM]: id }, { replace: true });
  };

  return (
    <div className="app-page">
      <AppTabNav tabs={GUIDE_TABS} activeId={activeTab.id} onSelect={handleSelect} />
      <div className="app-tab-content">
        <Content />
      </div>
    </div>
  );
}
