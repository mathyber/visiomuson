import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Boxes, FolderOpen, Headphones, Info, Keyboard, Layers, Lightbulb, LogIn, PanelTop, Rocket, Sparkles, SlidersHorizontal } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import AppTabNav from '../components/AppTabNav.js';
import TabContentBlock from '../components/TabContentBlock.js';
import { SITE_VERSION } from '../config/siteMeta.js';
import { HOTKEY_SECTIONS } from '../hotkeys.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import { getPaletteNames } from '../visualizer/palettes.js';
import type { TabDef } from './app/tabs.js';
import Logo from '../components/Logo.js';
import { useAuth } from '../auth/AuthContext.js';
import { api } from '../api/client.js';
import TurnstileWidget from '../components/TurnstileWidget.js';

const TAB_PARAM = 'tab';
const DEFAULT_TAB_ID = 'getting-started';
const AUDIO_FORMATS = 'MP3, WAV, OGG, FLAC, AAC, M4A';
const FEEDBACK_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,audio/mpeg,audio/wav,audio/ogg,audio/flac,audio/aac,audio/mp4,video/mp4,video/webm,video/quicktime,video/x-matroska,text/plain,text/markdown,.txt,.md';
const MAX_FEEDBACK_MESSAGE_LENGTH = 5000;
const GUIDE_SCREENSHOT_BASE = '/screenshots/guide';
const CURRENT_YEAR = new Date().getFullYear();

const GUIDE_TOKEN_PATTERN = /\{([a-zA-Z0-9]+)\}/g;

type LabelToken = TranslationKey;
type GuideLocale = 'en' | 'ru';

type GuideScreenshot = {
  src: string;
  alt?: string;
  caption?: string;
  width?: number | string;
  maxWidth?: number | string;
  fullWidth?: boolean;
};

type GuideVideo = {
  url: string;
  title?: string;
};

type GuideParagraph = string | {
  text: string;
  screenshots?: readonly GuideScreenshot[];
  video?: GuideVideo;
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

// Accepts a normal YouTube URL (youtu.be/... or youtube.com/watch?v=...); rendered as a responsive embed.
export function guideVideo(url: string, options: Omit<GuideVideo, 'url'> = {}): GuideVideo {
  return {
    url,
    ...options,
  };
}

export const aboutGuideCopy = {
  en: {
    lead: 'Visiomuson is a audio visualization system',
    sections: [
      {
        body: [],
      },
    ],
  },
  ru: {
    lead: 'Visiomuson - система визуализации аудио',
    sections: [
      {
        body: [],
      },
    ],
  },
} as const satisfies Record<string, { lead: string; sections: readonly ProjectGuideSection[] }>;

const gettingStartedGuideCopy = {
  en: {
    sections: [
      {
        body: [
          'Visiomuson is an audio visualization system: layers react to sound in real time, and the final video is rendered locally in the browser. This page covers the core concepts of the system; where specific interface controls live is covered in {sectionProject}, {layers}, and {guideAudioDataTab}.',
        ],
      },
      {
        title: 'Project',
        body: [
          {
            text: 'A project consists of: an audio source, a set of layers, canvas settings ({aspectRatio}, {background}, {paletteColorsTitle}), and a project-level processor chain. A project can be saved, copied, renamed, or exported to video. A layer set can be saved separately as a reusable template ({saveAsMyComposition}) and used in other projects.',
            screenshots: [
              guideScreenshot('project/project.png', {
                alt: 'Project editor interface',
                caption: 'Project editor interface',
              }),
            ],
          },
        ],
      },
      {
        title: 'Audio',
        body: [
          'The audio source ({loadFile}, {mic}, or {displayAudio}) is converted into one shared analysis frame: waveform, spectrum, frequency bands, loudness/energy, pitch, transients. Every layer reads the same frame, so their reactions stay in sync with each other. {sensitivity} and {smoothing} control this analysis globally; a layer has its own local versions of the same parameters.',
        ],
      },
      {
        title: 'Layer',
        body: [
          {
            text: 'Each layer draws exactly one thing: an effect, a spectrum, a shape, text, an image, a 3D scene, or subtitles. The result then passes through {layerProcessorChain} - crop, pulse, warp, transform, layer motion, plus a repeatable library of steps like blur, color grade, and opacity - which starts empty by default ({moduleChainEmpty}) and steps are added as needed ({moduleChainAdd}). Separate from the chain, a layer only has {blendMode} - it depends on the shared canvas with all other layers, so it cannot be a chain step itself.',
            screenshots: [
              guideScreenshot('project/processing-chain.png', {
                alt: 'Processing chain example',
                caption: 'Processing chain example',
              }),
            ],
          },
        ],
      },
      {
        title: 'Project-level processing',
        body: [
          'The same chain of steps as in a layer (except changing opacity, which only applies to a single layer), but applied not to one layer but to the whole already-composited frame - for example, to fit the final frame to a required aspect ratio or add a post effect to the entire scene at once.',
        ],
      },
      {
        title: 'Export',
        body: [
          'Video is rendered locally in the browser (WebCodecs), without uploading anything to a server. Chromium-based browsers are recommended for speed and reliability.',
        ],
      },
      {
        title: 'First project',
        body: [
          {
            text: 'After clicking {newProject} you see the project editor: the left panel holds project-wide settings ({sectionSource}, audio analysis, project settings, processing chain), the right panel holds layer settings. A new project starts with one default {spectrumLayer} layer - click its thumbnail below the layer list to replace it, or delete it.',
            video: guideVideo('https://youtu.be/8HRHQ5KAM5w'),
          },
          'Press {play} to see the visualization react to the demo audio. Pick your own audio source in {sectionSource} on the left. When using an audio file, turning on {loop} while building the project is recommended.',
          'Add layers with the buttons to the right of the {layers} title. Try {addVisualLayer} and choose {waveform}. You will see a simple wave effect - try changing "Line width" in {effectParameters}. Try changing a color in {layerAppearance}: {addColor} a new one, then {removeColor} an existing one.',
          'Below that is {layerProcessorChain}: hover the {moduleChainAdd} button and pick {layerCrop} from the dropdown. Crop the layer with the sliders, or directly on the preview using the white crop handles.',
          'Add {layerTransform} and try rotating it with the {rotation} slider. Then try swapping the order of {layerTransform} and {layerCrop} and notice the difference - order matters.',
          'Add a new layer, for example {imageLayer}. Load a file with {uploadImage}. Try {imageClipMaskApply} and change {shapeWidth} and {shapeHeight}. Add {imagePulse} in {layerProcessorChain} and try changing its pulse strength.',
          'In {layers}, try swapping two layers and notice the difference.',
          'In {exportVideo} on the left, pick {exportResolution}, {recordFps}, {recordQuality}, and press {localExportBtn}. Choose where to save the video and wait for the render to finish - progress is shown in the site header. Once it is done, open the video from the folder you chose (it will not appear in the browser\'s Downloads). Your first video is ready.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          'Visiomuson - система визуализации аудио: слои реагируют на звук в реальном времени, а итоговый ролик рендерится локально в браузере. Эта страница описывает базовые понятия системы; расположение конкретных элементов интерфейса - в разделах {sectionProject}, {layers} и {guideAudioDataTab}.',
        ],
      },
      {
        title: 'Проект',
        body: [
          {
            text: 'Проект состоит из: источника аудио, набора слоев, настроек холста ({aspectRatio}, {background}, {paletteColorsTitle}) и цепочки обработки на уровне всего проекта. Проект можно сохранить, скопировать, переименовать или экспортировать в видео. Набор слоев можно отдельно сохранить как шаблон ({saveAsMyComposition}) и использовать в других проектах.',
            screenshots: [
              guideScreenshot('project/project.png', {
                alt: 'Интерфейс редактора проекта',
                caption: 'Интерфейс редактора проекта',
              }),
            ],
          },
        ],
      },
      {
        title: 'Аудио',
        body: [
          'Источник звука ({loadFile}, {mic} или {displayAudio}) преобразуется в один общий кадр анализа: форма волны, спектр, частотные полосы, громкость/энергия, высота тона, атаки. Все слои читают один и тот же кадр, поэтому их реакция синхронна между собой. {sensitivity} и {smoothing} управляют этим анализом глобально; у слоя есть свои локальные версии этих же параметров.',
        ],
      },
      {
        title: 'Слой',
        body: [
          {
            text: 'Каждый слой рисует что-то одно: эффект, спектр, фигуру, текст, изображение, 3D-сцену или субтитры. Дальше к результату применяется {layerProcessorChain} - обрезка, пульсация, деформация, трансформ, движение слоя, плюс повторяемая библиотека шагов вроде размытия, цветокоррекции и непрозрачности; по умолчанию цепочка пустая ({moduleChainEmpty}), шаги добавляются по необходимости ({moduleChainAdd}). Отдельно от цепочки у слоя есть только {blendMode} - он завязан на общий холст со всеми остальными слоями, поэтому не может быть шагом самой цепочки.',
            screenshots: [
              guideScreenshot('project/processing-chain.png', {
                alt: 'Пример цепочки обработки',
                caption: 'Пример цепочки обработки',
              }),
            ],
          },
        ],
      },
      {
        title: 'Обработка на уровне проекта',
        body: [
          'Та же цепочка шагов, что и в слое (кроме изменения непрозрачности - оно применимо только к одному слою), но применяется не к одному слою, а ко всему уже скомпонованному кадру - например, чтобы подогнать финальный кадр под нужные пропорции или добавить пост-эффект на всю сцену сразу.',
        ],
      },
      {
        title: 'Экспорт',
        body: [
          'Видео рендерится локально в браузере (WebCodecs), без загрузки на сервер. Рекомендуются Chromium-браузеры для скорости и надежности.',
        ],
      },
      {
        title: 'Первый проект',
        body: [
          {
            text: 'После нажатия на {newProject} вы увидите редактор проекта: слева - настройка всего проекта ({sectionSource}, аудиоанализ, настройки проекта, цепочка обработки), справа - настройка слоев. Новый проект начинается с одного слоя {spectrumLayer} по умолчанию - его можно заменить, кликнув на миниатюру ниже списка слоев, или удалить.',
            video: guideVideo('https://youtu.be/8HRHQ5KAM5w'),
          },
          'Нажмите {play} - вы увидите визуализацию под демо-аудио. Выбрать свой источник звука можно в блоке {sectionSource} слева. При выборе аудиофайла рекомендуем включить {loop} во время создания проекта.',
          'Добавьте слои - кнопки добавления разных типов слоев находятся справа от названия блока {layers}. Попробуйте нажать {addVisualLayer} и выберите {waveform}. Вы увидите простой эффект в виде волны - попробуйте изменить "Толщина линии" в блоке {effectParameters}. Попробуйте изменить цвет в разделе {layerAppearance}: {addColor}, затем {removeColor} существующий.',
          'Внизу вы увидите блок {layerProcessorChain}: наведите на кнопку {moduleChainAdd} и в выпадающем списке выберите {layerCrop}. Обрежьте слой с помощью ползунков или прямо на превью с помощью белых маркеров обрезки.',
          'Добавьте {layerTransform}, попробуйте повернуть с помощью ползунка {rotation}. Затем попробуйте поменять местами {layerTransform} и {layerCrop} и заметьте разницу - порядок значим.',
          'Добавьте новый слой, например {imageLayer}. Загрузите файл с помощью кнопки {uploadImage}. Попробуйте нажать {imageClipMaskApply}, измените {shapeWidth} и {shapeHeight}. Добавьте в блоке {layerProcessorChain} обработку {imagePulse}, попробуйте менять силу пульсации.',
          'В блоке {layers} попробуйте поменять местами два слоя и заметьте разницу.',
          'В блоке {exportVideo} слева выберите {exportResolution}, {recordFps}, {recordQuality} и нажмите {localExportBtn}. Выберите место, куда скачать видео, и подождите окончания рендера - процесс отображается в шапке сайта. После готовности откройте видео в выбранной папке (видео не отобразится в "Загрузках" браузера). Ваше первое видео готово.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const projectGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: 'This page describes the project editor interface and its functions, as well as the video export process.',
            screenshots: [
              guideScreenshot('project/project.png', {
                alt: 'Project editor interface',
                caption: 'Project editor interface',
              }),
            ],
          },
        ]
      },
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
          {
            text: '{sectionAudio} contains controls for how the incoming stream is interpreted by visual layers.',
            screenshots: [
              guideScreenshot('project/audio.png', {
                alt: 'Audio settings controls',
                caption: 'Audio settings block',
              }),
            ],
          },
          '{sensitivity} - changes how strongly layers react to volume and spectrum data. Increase it for quiet tracks or subtle microphone input; reduce it if effects are constantly overdriven.',
          '{smoothing} - averages audio changes over time. Low values make motion sharper and more nervous; high values make animation calmer and less jumpy.',
          {
            text: '{sectionCrossingDetector} is a separate, addable trigger: it watches a chosen frequency range and fires a project-level event whenever the signal in that range crosses a threshold. Effects and spectrum styles across the project can react to this event, with the range, sensitivity, and timing fully configurable per detector.',
            screenshots: [
              guideScreenshot('project/crossing-detector.png', {
                alt: 'Crossing Detector controls',
                caption: 'Crossing Detector block',
              }),
            ],
          },
          'On the graph, the dashed green lines mark the zone boundaries and the red line marks the threshold; bars turn red and the background flashes green while the detector is active.',
          '{crossingFreqMin} and {crossingFreqMax} set which part of the spectrum the detector watches, from 0 (lowest frequencies) to 1 (highest). A narrow low range picks out kick/bass hits; a narrow high range picks out hi-hats or cymbals.',
          '{crossingThreshold} is the level the signal in that range must rise above to trigger the detector.',
          '{crossingHysteresis} sets a gap between the trigger level and the reset level. Once triggered, the detector will not arm again for the next hit until the signal falls below threshold minus this gap - not just below the threshold itself. With hysteresis at 0, a signal hovering right at the threshold can retrigger repeatedly from tiny fluctuations (chattering); raising it creates a buffer zone the signal has to clear before the next hit counts.',
          '{crossingHoldFrames} keeps the triggered state on for at least this many frames after a hit, so a very short spike still produces a usable, visible pulse instead of flickering for a single frame.',
          '{addDetector} adds another independent detector with its own frequency range, threshold, and hysteresis - useful for reacting to more than one part of the spectrum separately, for example bass hits and hi-hats at the same time. {removeDetector} deletes a detector when more than one exists.',
        ],
      },
      {
        titleKey: 'sectionProject',
        body: [
          {
            text: '',
            screenshots: [
              guideScreenshot('project/prj.png', {
                alt: 'Project settings controls',
                caption: 'Project settings block',
              }),
            ],
          },
          '{timelineMode} - enables timeline editing. It is available only when the source is {loadFile}, because {mic} and {displayAudio} are live streams without a known fixed duration.',
          '{paletteColorsTitle} - all colors used by project layers in one place. {choosePalette} replaces the current colors with a ready-made palette: {palettes}. Editing colors here updates the colors used in layers.',
          '{background} - the canvas background color.',
          '{aspectRatio} - canvas proportions. You can enter custom values or choose one of the common presets.',
          '{cropToDefaultRatio} keeps the layout fixed at 16:9 and crops/zooms into the chosen aspect ratio instead of repositioning every layer for the new frame. Pan and zoom the crop from the Transform step in the processing chain below.',
        ],
      },
      {
        titleKey: 'layerProcessorChain',
        body: [
          {
            text: 'The processing chain applies a sequence of steps to the whole composited canvas before export. It starts empty ({moduleChainEmpty}); use {moduleChainAdd} to add one or more of five fixed steps ({projectCrop}, {imagePulse}, {layerWarp}, {projectTransform}, {layerMotion}), plus any number of repeatable ones ({layerBlur}, {layerColorGrade}, {opacity}, and more) from its {moduleChainOther} library. Each added step can be reordered by dragging, expanded to edit its fields, or removed. This is the same chain mechanic used inside individual layers (see {layers}), just applied to the final scene instead of one layer.',
            screenshots: [
              guideScreenshot('project/processing-chain.png', {
                alt: 'Project processing chain',
                caption: 'Project processing chain',
              }),
            ],
          },
          'See the {layerProcessorChain} tab in this guide for a full explanation of every step type, including steps that are only available inside individual layers.',
        ],
      },
      {
        title: 'Project header',
        body: [
          {
            text: 'On the project page the header contains project-specific controls before the common site controls.',
            screenshots: [
              guideScreenshot('project/header.png', {
                alt: 'Project header controls',
                caption: 'Project header controls',
              }),
            ],
          },
          '{openProject} opens the saved projects dropdown. Selecting a row loads that project. If the account has no saved projects, the dropdown shows {noProjects}. The delete icon in a project row opens {deleteProjectTitle}; {deleteProjectConfirm} removes the saved project after confirmation.',
          '{newProject} clears the current editor state and starts a new unsaved project.',
          '{copyProjectTitle} creates a copy of the current saved project and opens that copy. The button is disabled for unsaved projects and demo projects.',
          '{saveProject} saves the current project. For guests, save-related actions ask for {loginToSave}. For demo projects, the same save action is shown as {demoSaveCopy}.',
          '{saveAsMyComposition} saves the current project (if it is not saved yet) and marks its current layer set as reusable. Marked projects appear under {myCompositions} in the {chooseLayerTemplate} picker (see {layers}), so the same layer set can be dropped into other projects. Pressing the same button again on an already-marked project shows {myCompositionUnmark} and removes the mark. This action is not available for demo projects or guests.',
          'The project name field edits the saved project name. If the field is left empty, the project uses {untitledProject}. Press Enter to apply the name; press Escape to return to the current saved name.',
        ],
      },
      {
        title: 'Preview and layers',
        body: [
          {
            text: 'The center of the editor is the live preview. It shows the same composition logic that export uses: {background}, {sectionTransform}, and layers drawn in order.',
            screenshots: [
              guideScreenshot('project/preview.png', {
                alt: 'Project preview area',
                caption: 'Project preview area',
              }),
            ],
          },
          'The player bar controls playback for {loadFile} sources and shows the current position. {loop} repeats playback from the start when the track ends. {mute} and {unmute} toggle preview audio output; the volume slider changes preview volume only. The resolution dropdown changes preview rendering quality. {fullscreen} opens the preview area in fullscreen mode.',
          {
            text: 'Layers are rendered from bottom to top. A project can contain effect, spectrum, shape, text, and image layers. Layer settings are edited in the layer sidebar: opacity, blend mode, transform, crop or mask settings, text settings, image settings, and effect-specific parameters.',
            screenshots: [
              guideScreenshot('project/layers.png', {
                alt: 'Project layers',
                caption: 'Project layers',
              }),
            ],
          },
          {
            text: 'When {timelineMode} is enabled, the timeline controls when layers appear and how long they stay active during the track.',
            screenshots: [
              guideScreenshot('project/timelines.png', {
                alt: 'Project timelines',
                caption: 'Project timelines',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'exportVideo',
        body: [
          {
            text: 'Video files are created by local rendering with WebCodecs. Chromium-based browsers such as Google Chrome and Microsoft Edge are recommended because they provide the fastest and most reliable result.',
            screenshots: [
              guideScreenshot('project/export.png', {
                alt: 'Project export',
                caption: 'Project export',
              }),
            ],
          },
          'During render the editor redraws the project frame by frame at the selected {exportResolution} and {recordFps}, reads audio analysis for each moment of the track or recording, encodes video in the browser, and then combines it with the audio stream. {recordQuality} controls the target video bitrate for that resolution.',
          'In the normal Chromium flow, the browser first opens a save dialog. After you choose the location and file name, rendering starts and the worker writes directly into that selected file through the File System Access API. The file may already appear on disk during rendering, but it is only complete after the render finishes. The file will not appear in the browser\'s "Downloads" section after rendering is complete.',
          'If the save dialog API is unavailable, rejected, or the browser falls back to another path, the render is written to browser storage or memory first. In that mode the browser starts a regular download only after rendering and finalization are complete. If WebCodecs itself is unavailable, local video export cannot run in that browser.',
          'For {mic} and {displayAudio} sources the section shows {record}. Pressing it starts recording the live audio stream for the future video render. Pressing {stopRec} finishes the recording, then the normal video render starts.',
          'For {loadFile} sources, {exportRange} lets you render only part of the audio file: two fields for the start and end of the piece. An empty start field means from the beginning; an empty end field means to the end. Hover over the {exportRange} label to see the supported time formats (m:ss, h:mm:ss, or plain seconds). Leave both fields empty to export the whole track.',
          'When the range starts partway through the track, {accuratePreroll} appears. Effects with their own memory between frames (particles, fire, some spectrum styles, 3D scenes) normally need to be computed from the very beginning of the track to look exactly as in a full render; this checkbox turns that on. It is off by default so exporting from the middle of a track stays fast - turn it on if such a layer looks visibly "cold" right at the start of the exported clip.',
          '{exportAsGif} renders a transparent-background GIF instead of a video, without an audio track; the {recordQuality} selector is hidden in this mode. Because GIF only supports 1-bit transparency, anti-aliased edges such as glow, blur, or soft text show a hard cutoff instead of a smooth fade.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: 'На этой странице руководства пользователя описывается интерфейс редактора проекта и его функции, а также процесс экспорта видео.',
            screenshots: [
              guideScreenshot('project/project.png', {
                alt: 'Интерфейс редактора проекта',
                caption: 'Интерфейс редактора проекта',
              }),
            ],
          },
        ]
      },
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
          {
            text: '{sectionAudio} - это настройка того, как входящий аудиопоток считывается и передается визуальным слоям.',
            screenshots: [
              guideScreenshot('project/audio.png', {
                alt: 'Настройки аудиоанализа',
                caption: 'Блок аудиоанализа',
              }),
            ],
          },
          '{sensitivity} - сила реакции визуализации на громкость и спектр. Увеличивайте значение для тихих треков или слабого сигнала микрофона; уменьшайте, если эффекты постоянно перегружены и почти не возвращаются в спокойное состояние.',
          '{smoothing} - усреднение изменений аудиосигнала во времени. Низкие значения дают резкую, быструю и нервную анимацию; высокие делают движение плавнее и спокойнее.',
          {
            text: '{sectionCrossingDetector} - отдельный, добавляемый триггер: он следит за выбранным частотным диапазоном и создает событие на уровне проекта каждый раз, когда сигнал в этом диапазоне пересекает порог. Эффекты и стили спектра в проекте могут реагировать на это событие, при этом диапазон, чувствительность и тайминг настраиваются отдельно для каждого детектора.',
            screenshots: [
              guideScreenshot('project/crossing-detector.png', {
                alt: 'Настройки детектора пересечения',
                caption: 'Блок детектора пересечения',
              }),
            ],
          },
          'На графике пунктирные зеленые линии отмечают границы диапазона, а красная линия - порог; столбики становятся красными, а фон вспыхивает зеленым, пока детектор активен.',
          '{crossingFreqMin} и {crossingFreqMax} задают, за какой частью спектра следит детектор: от 0 (самые низкие частоты) до 1 (самые высокие). Узкий диапазон в начале шкалы выделяет удары баса и бочки; узкий диапазон в конце - хай-хэт или тарелки.',
          '{crossingThreshold} - уровень, который сигнал в этом диапазоне должен превысить, чтобы сработал детектор.',
          '{crossingHysteresis} задает зазор между уровнем срабатывания и уровнем сброса. После срабатывания детектор не готов сработать повторно, пока сигнал не опустится ниже порога минус этот зазор - а не просто ниже порога. При зазоре 0 сигнал, который держится ровно на уровне порога, может срабатывать многократно от малейших колебаний (дребезг); увеличение зазора создает буферную зону, которую сигнал должен пройти, прежде чем следующий удар засчитается.',
          '{crossingHoldFrames} удерживает состояние "сработал" не меньше указанного числа кадров после удара, поэтому даже очень короткий всплеск дает заметный, пригодный для использования импульс, а не мигание на один кадр.',
          '{addDetector} добавляет еще один независимый детектор со своим частотным диапазоном, порогом и зазором - удобно, когда нужно реагировать на разные части спектра отдельно, например одновременно на удары баса и хай-хэт. {removeDetector} удаляет детектор, если их больше одного.',
        ],
      },
      {
        titleKey: 'sectionProject',
        body: [
          {
            text: '',
            screenshots: [
              guideScreenshot('project/prj.png', {
                alt: 'Настройки проекта',
                caption: 'Блок настроек проекта',
              }),
            ],
          },
          '{timelineMode} - флаг включения режима работы с таймлайном. Доступен только для источника "{loadFile}", потому что у {mic} и {displayAudio} нет заранее известной длительности.',
          '{paletteColorsTitle} - собранные в одном месте все используемые в проекте цвета. Кнопка "{choosePalette}" позволяет заменить цвета на готовую палитру цветов: {palettes}. Изменение цветов здесь приводит к изменению цветов в слоях.',
          '{background} - цвет холста проекта.',
          '{aspectRatio} - пропорции холста. Можно вводить свои значения или выбрать из предустановленных популярных пропорций.',
          '{cropToDefaultRatio} держит раскладку фиксированной как 16:9 и обрезает/масштабирует под выбранное соотношение сторон, вместо пересчета позиций всех слоев под новый кадр. Панорамирование и зум обрезки настраиваются через шаг "Трансформ" в цепочке обработки ниже.',
        ],
      },
      {
        titleKey: 'layerProcessorChain',
        body: [
          {
            text: 'Цепочка обработки применяет последовательность шагов ко всему итоговому холсту перед выводом в превью и экспорт. По умолчанию она пуста ({moduleChainEmpty}); кнопка "{moduleChainAdd}" добавляет один или несколько из пяти фиксированных шагов ({projectCrop}, {imagePulse}, {layerWarp}, {projectTransform}, {layerMotion}), а также сколько угодно повторяемых ({layerBlur}, {layerColorGrade}, {opacity} и другие) из библиотеки "{moduleChainOther}". Каждый добавленный шаг можно перетащить для смены порядка, раскрыть для редактирования полей или удалить. Это тот же механизм цепочки, что используется внутри отдельных слоев (см. {layers}), только применяется ко всей сцене целиком, а не к одному слою.',
            screenshots: [
              guideScreenshot('project/processing-chain.png', {
                alt: 'Цепочка обработки проекта',
                caption: 'Цепочка обработки проекта',
              }),
            ],
          },
          'Подробное описание каждого шага - во вкладке гайда «{layerProcessorChain}», включая шаги, доступные только внутри отдельных слоев.',
        ],
      },
      {
        title: 'Шапка проекта',
        body: [
          {
            text: 'На странице проекта в шапке перед общими элементами сайта отображаются элементы управления текущим проектом.',
            screenshots: [
              guideScreenshot('project/header.png', {
                alt: 'Элементы управления проектом в шапке',
                caption: 'Элементы управления проектом в шапке',
              }),
            ],
          },
          '{openProject} открывает выпадающий список сохраненных проектов. Выбор строки загружает этот проект. Если сохраненных проектов нет, в списке отображается {noProjects}. Иконка удаления в строке проекта открывает {deleteProjectTitle}; {deleteProjectConfirm} удаляет сохраненный проект после подтверждения.',
          '{newProject} очищает текущее состояние редактора и начинает новый несохраненный проект.',
          '{copyProjectTitle} создает копию текущего сохраненного проекта и открывает эту копию. Кнопка недоступна для несохраненных проектов и демо-проектов.',
          '{saveProject} сохраняет текущий проект. Для гостей действия сохранения требуют {loginToSave}. Для демо-проектов это же действие сохранения отображается как {demoSaveCopy}.',
          '{saveAsMyComposition} сохраняет текущий проект (если он еще не сохранен) и помечает его текущий набор слоев как переиспользуемый. Помеченные проекты появляются в разделе {myCompositions} в окне "{chooseLayerTemplate}" (см. {layers}), откуда тот же набор слоев можно добавить в другие проекты. Повторное нажатие той же кнопки на уже помеченном проекте показывает "{myCompositionUnmark}" и убирает пометку. Для демо-проектов и гостей это действие недоступно.',
          'Поле имени проекта редактирует название сохраненного проекта. Если оставить поле пустым, используется {untitledProject}. Enter применяет название, Escape возвращает текущее сохраненное название.',
        ],
      },
      {
        title: 'Превью и слои',
        body: [
          {
            text: 'Центральная область редактора - живое превью проекта. Здесь отображается та же логика композиции, которая используется при экспорте: {background}, {sectionTransform} и слои в порядке отрисовки.',
            screenshots: [
              guideScreenshot('project/preview.png', {
                alt: 'Превью проекта',
                caption: 'Превью проекта',
              }),
            ],
          },
          'Панель плеера управляет воспроизведением для источника "{loadFile}" и показывает текущую позицию. {loop} повторяет воспроизведение с начала после окончания трека. {mute} и {unmute} переключают звук предпрослушивания; ползунок громкости меняет только громкость предпрослушивания. Выпадающий список разрешения меняет качество отрисовки превью. Кнопка "{fullscreen}" раскрывает область превью на весь экран.',
          {
            text: 'Слои рисуются снизу вверх. В проекте можно использовать слои эффектов, спектра, фигур, текста и изображений. Настройки активного слоя открываются в боковой панели: прозрачность, режим наложения, трансформ, обрезка или маска, параметры текста, изображения и конкретного эффекта.',
            screenshots: [
              guideScreenshot('project/layers.png', {
                alt: 'Слои проекта',
                caption: 'Слои проекта',
              }),
            ],
          },
          {
            text: 'При включенном {timelineMode} можно управлять тем, когда слой появляется и сколько времени он активен на протяжении трека.',
            screenshots: [
              guideScreenshot('project/timelines.png', {
                alt: 'Слои проекта с таймлайном',
                caption: 'Слои проекта с таймлайном',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'exportVideo',
        body: [
          {
            text: 'Для создания видеофайла в системе используется локальный рендер с использованием WebCodecs. Рекомендуется использовать браузеры на базе Chromium, например Google Chrome или Microsoft Edge: в них обычно самый быстрый и качественный результат.',
            screenshots: [
              guideScreenshot('project/export.png', {
                alt: 'Экспорт проекта',
                caption: 'Экспорт проекта',
              }),
            ],
          },
          'Во время рендера редактор покадрово перерисовывает проект в выбранном {exportResolution} и {recordFps}, считывает аудиоанализ для каждого момента трека или записи, кодирует видеопоток в браузере и затем собирает его вместе с аудио. "{recordQuality}" задает целевой битрейт видео для выбранного разрешения.',
          'В нормальном сценарии Chromium браузер сначала открывает диалог выбора места сохранения. После выбора папки и имени файла начинается рендер, а worker записывает данные напрямую в выбранный файл через File System Access API. Файл может появиться на диске уже во время рендера, но полностью готовым он становится только после завершения записи. Файл не отобразится в "Загрузках" браузера, после завершения рендера он будет доступен в указанной папке.',
          'Если API выбора файла недоступен, был отменен или браузер использует запасной путь, рендер сначала пишется во внутреннее хранилище браузера или в память. В таком режиме обычное скачивание через "Загрузки" запускается только после завершения рендера и финализации файла. Если в браузере нет WebCodecs, локальный экспорт видео в нем не запускается.',
          'Для источников "{mic}" и "{displayAudio}" в разделе находится кнопка "{record}", по нажатию на которую начинается запись аудиопотока для дальнейшего рендера видеофайла. Нажатие на "{stopRec}" завершает запись - после этого выполняется стандартный алгоритм рендера видео.',
          'Для источника "{loadFile}" поле "{exportRange}" позволяет отрендерить только часть аудиофайла: два поля для начала и конца отрезка. Пустое поле начала равнозначно "с самого начала", пустое поле конца - "до самого конца". Наведите курсор на подпись "{exportRange}", чтобы увидеть поддерживаемые форматы времени (m:ss, h:mm:ss или просто секунды). Чтобы экспортировать весь трек, оставьте оба поля пустыми.',
          'Если диапазон начинается не с начала трека, появляется чекбокс "{accuratePreroll}". Эффектам с собственной памятью между кадрами (частицы, огонь, некоторые стили спектра, 3D-сцены) обычно нужно просчитать состояние с самого начала трека, чтобы выглядеть точно как при полном рендере - этот чекбокс включает такой просчёт. По умолчанию он выключен, чтобы экспорт с середины трека оставался быстрым - включайте его, если такой слой выглядит заметно "холодным" в самом начале экспортированного отрезка.',
          '"{exportAsGif}" рендерит GIF с прозрачным фоном вместо видео, без звуковой дорожки; в этом режиме селектор "{recordQuality}" скрывается. Так как GIF поддерживает только 1-битную прозрачность, сглаженные края (свечение, блюр, мягкий текст) обрезаются резко, а не плавно затухают.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const headerGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: 'The site header is the fixed top navigation shared by application pages.',
            screenshots: [
              guideScreenshot('header/header.png', {
                alt: 'Site header',
                caption: 'Site header',
              }),
            ],
          },
          'The Visiomuson logo on the left works as a home link. For signed-in users it opens the main application area; for guests it opens the public start page.',
          '{userGuide} opens this guide. It is available from the help icon in the header, so reference information can be opened from any main page.',
          'While a local export is rendering, a progress badge appears in the header next to the help icon. Clicking it opens a popover with export progress, an estimated time remaining, and a cancel action; after the export finishes or fails, the same popover shows the result or the error.',
        ],
      },
      {
        titleKey: 'settings',
        body: [
          {
            text: '{settings} opens a compact menu with interface preferences.',
            screenshots: [
              guideScreenshot('header/settings.png', {
                alt: 'Site header settings menu',
                caption: 'Site header settings menu',
              }),
            ],
          },
          '{language} switches the interface language.',
          '{theme} changes the visual theme of the interface. Available options are {themeStandard}, {themeLight}, {themeBlue}, and {themeUltraBlack}.',
        ],
      },
      {
        titleKey: 'accountSettings',
        body: [
          {
            text: 'When you are signed in, the account icon button opens the account menu. The menu header repeats your email address above the menu items.',
            screenshots: [
              guideScreenshot('header/account.png', {
                alt: 'Site header account menu',
                caption: 'Site header account menu',
              }),
            ],
          },
          '{accountSettings} opens the account/profile area. It contains personal settings, email management, legal links, data export, and account deletion controls.',
          '{logout} ends the current session and returns the interface to the guest state.',
          'When you are not signed in, the header shows {login}. It opens the authentication dialog.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: 'Шапка сайта - это верхняя навигация, общая для основных страниц приложения.',
            screenshots: [
              guideScreenshot('header/header.png', {
                alt: 'Шапка сайта',
                caption: 'Шапка сайта',
              }),
            ],
          },
          'Логотип Visiomuson слева работает как ссылка домой. Для авторизованного пользователя он открывает основную область приложения, для гостя - публичную стартовую страницу.',
          '{userGuide} открывает это руководство. Кнопка доступна через иконку помощи в шапке, поэтому справку можно открыть с любой основной страницы.',
          'Пока идёт локальный рендер экспорта, рядом с иконкой помощи в шапке появляется значок прогресса. Клик по нему открывает всплывающее окно с прогрессом экспорта, оценкой оставшегося времени и кнопкой отмены; после завершения или ошибки экспорта то же окно показывает результат или текст ошибки.',
        ],
      },
      {
        titleKey: 'settings',
        body: [
          {
            text: '{settings} открывают компактное меню с настройками интерфейса.',
            screenshots: [
              guideScreenshot('header/settings.png', {
                alt: 'Меню настроек в шапке сайта',
                caption: 'Меню настроек в шапке сайта',
              }),
            ],
          },
          '{language} переключает язык интерфейса.',
          '{theme} меняет визуальную тему интерфейса. Доступные варианты: {themeStandard}, {themeLight}, {themeBlue} и {themeUltraBlack}.',
        ],
      },
      {
        titleKey: 'accountSettings',
        body: [
          {
            text: 'Когда пользователь авторизован, кнопка с иконкой аккаунта открывает меню аккаунта. В шапке меню повторяется email пользователя, над пунктами меню.',
            screenshots: [
              guideScreenshot('header/account.png', {
                alt: 'Меню аккаунта в шапке сайта',
                caption: 'Меню аккаунта в шапке сайта',
              }),
            ],
          },
          '{accountSettings} открывает область аккаунта и профиля. В ней находятся личные настройки, управление email, юридические ссылки, экспорт данных и удаление аккаунта.',
          '{logout} завершает текущую сессию и возвращает интерфейс в состояние гостя.',
          'Когда пользователь не авторизован, в шапке отображается {login}. Кнопка открывает окно авторизации.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const myProjectsGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: '{myProjects} is the account page with saved projects. It is available only after login and opens as the first tab in the app area.',
            screenshots: [
              guideScreenshot('dashboard/projects.png', {
                alt: 'My Projects page',
                caption: 'My Projects page',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'newProject',
        body: [
          'The first card in the grid is {newProject}. It creates a new project.',
        ],
      },
      {
        title: 'Project cards',
        body: [
          'Each saved project is shown as a card. Clicking the card opens that project in the editor.',
          'If the project has an attached audio file, the card shows the audio file name. The footer shows the last update date and time.',
          'If the project was saved as a reusable layer template with {saveAsMyComposition}, the card also shows a {layerCompositionBadge} badge.',
          '{copyProjectTitle} creates a separate copy of the selected project. After the copy is created, the app opens the copied project in the editor.',
          '{deleteProjectTitle} opens a confirmation dialog for the selected project. Deleting irreversibly removes the project and its files.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: '{myProjects} - страница аккаунта с сохраненными проектами. Она доступна после входа и открывается первой вкладкой в области приложения.',
            screenshots: [
              guideScreenshot('dashboard/projects.png', {
                alt: 'Страница «Мои проекты»',
                caption: 'Страница «Мои проекты»',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'newProject',
        body: [
          'Первая карточка в сетке - {newProject}. Она создает новый проект.',
        ],
      },
      {
        title: 'Карточки проектов',
        body: [
          'Каждый сохраненный проект отображается отдельной карточкой. Клик по карточке открывает этот проект в редакторе.',
          'Если к проекту привязан аудиофайл, карточка показывает имя этого файла. В нижней части отображаются дата и время последнего изменения.',
          'Если проект сохранён как переиспользуемый шаблон слоёв через {saveAsMyComposition}, карточка также показывает бейдж {layerCompositionBadge}.',
          '{copyProjectTitle} создает отдельную копию выбранного проекта. После создания копии приложение открывает скопированный проект в редакторе.',
          '{deleteProjectTitle} открывает окно подтверждения для выбранного проекта. Удаление безвозвратно удаляет проект и его файлы.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const myAudioGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: 'On this page you can see all audio files used by your projects. It is not a file-sharing service or a cloud drive for arbitrary audio files. Audio that is no longer referenced by any project is deleted.',
            screenshots: [
              guideScreenshot('dashboard/my-audio.png', {
                alt: 'My Audio page',
                caption: 'My Audio page',
                width: 1200,
              }),
            ],
          },
        ],
      },
      {
        title: 'What the list shows',
        body: [
          'Audio is shown in the list as cards with the file name, upload date, and a list of projects that use that audio.',
        ],
      },
      {
        title: 'Preview player',
        body: [
          'At the top of the page is a player for previewing audio from the list.',
        ],
      },
      {
        title: 'Where audio is managed',
        body: [
          'Audio lifecycle is controlled from projects. To add audio, open a project and use {loadFile} in {sectionSource}.',
          'To stop using a track in a project, use {sidebarRemoveProjectAudio} from that project. If no other project uses the same audio, the file is deleted from the server.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: 'На этой странице собраны все аудиофайлы, использованные в ваших проектах. Это не файлообменник и не облачный диск для произвольных аудиофайлов. Отвязанные от проекта аудиофайлы удаляются.',
            screenshots: [
              guideScreenshot('dashboard/my-audio.png', {
                alt: 'Страница «Мои аудио»',
                caption: 'Страница «Мои аудио»',
                width: 1200,
              }),
            ],
          },
        ],
      },
      {
        title: 'Что показывает список',
        body: [
          'Аудиофайлы в списке отображаются в виде карточек, на которых указано название файла, дата загрузки и список проектов, в которых используется этот аудиофайл.',
        ],
      },
      {
        title: 'Плеер предпрослушивания',
        body: [
          'На странице вверху находится плеер для предпрослушивания аудио из списка.',
        ],
      },
      {
        title: 'Где управляется аудио',
        body: [
          'Жизненный цикл аудио управляется через проекты. Чтобы добавить аудио, откройте проект и используйте {loadFile} в разделе {sectionSource}.',
          'Чтобы перестать использовать трек в проекте, используйте {sidebarRemoveProjectAudio} в этом проекте. Если это аудио больше не используется ни в одном другом проекте, файл удаляется с сервера.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const audioDataGuideCopy = {
  en: {
    sections: [
      {
        title: 'Analysis pipeline',
        body: [
          'The visualizer does not draw directly from the encoded file or from a microphone stream. Every layer receives an AudioData frame: a structured snapshot of the current audio moment with waveform, spectrum, frequency-band, dynamics, pitch, and transient fields.',
          'All {sectionSource} variants are converted to PCM samples first. {loadFile} is decoded by the browser into an AudioBuffer. {mic} and {displayAudio} are connected as MediaStream audio sources. For {displayAudio}, the screen capture API is used only to get the audio track; video tracks are stopped and are not used for analysis.',
          'The live editor reads time-domain samples through Web Audio. Export uses the same shared analysis code, but runs it offline from decoded or recorded PCM so the render can request deterministic audio data for each video frame.',
        ],
      },
      {
        title: 'Frame and timing',
        body: [
          'The base analysis window is 8192 samples. With a 48 kHz device that is about 170 ms of source audio; with 44.1 kHz it is about 186 ms. The actual frequency step is sampleRate / 8192, so 48 kHz gives about 5.86 Hz per FFT bin.',
          'Each analysis call receives the current FPS. The returned deltaTime is 1 / FPS and is used by visual code to make frame-based movement independent from the display or export frame rate.',
          'During offline video export, audio analysis is intentionally advanced at 30 Hz. Render frames then reuse the latest analysis frame for their timestamp.',
        ],
      },
      {
        title: 'Waveform',
        body: [
          'waveform is a Float32Array with 4096 values derived from the time-domain PCM window. It is the data used by waveform-style effects and by logic that needs the shape of the signal rather than its frequencies.',
          'When the input window is large enough, pairs of samples are averaged down to 4096 points. A short automatic gain stage keeps the visible waveform readable: it targets about 0.95 peak level, limits gain to 4x, and uses different attack and release speeds so the scale does not jump aggressively.',
          'Values that exceed the normal range are softened with tanh-style limiting. This protects visuals from sharp clipping while still preserving the shape of loud attacks.',
        ],
      },
      {
        title: 'Spectrum',
        body: [
          'The spectrum starts from the same 8192-sample window. Samples are multiplied by a Hann window, then an FFT is calculated. Only the single-sided result is kept, so frequencies contains 4096 bins from 0 Hz up to the Nyquist frequency.',
          'Magnitude values are normalized with Hann-window correction and then mapped through a decibel curve. {sensitivity} scales the normalized magnitudes. {smoothing} blends the new spectrum with the previous spectrum; higher values make spectrum movement slower and more stable.',
          'octaveBands contains 30 logarithmic one-third-octave bands from about 20 Hz to 20 kHz. This is useful for effects that need musical bands rather than raw linear FFT bins.',
        ],
      },
      {
        title: 'Frequency bands',
        body: [
          'Broad bands are calculated from FFT power: bass is 0-250 Hz, mid is 250-4000 Hz, and treble is 4000 Hz to Nyquist.',
          'Additional narrow bands are calculated for common musical regions: subBass is 0-60 Hz, presence is 2000-5000 Hz, air is 10000 Hz to Nyquist, kick is 40-120 Hz, snare is 180-2500 Hz, and hat is 6000-12000 Hz.',
          'Band fields are normalized scalar values and clamped to the visual range. They are used by effect layers for direct reaction to low-end weight, vocal or attack presence, cymbals, and drum-like hits without making every layer inspect the raw FFT.',
        ],
      },
      {
        title: 'Dynamics and spectral shape',
        body: [
          'energy is RMS level multiplied by {sensitivity}. energySmoothed is a slower exponential average used when an effect needs stable loudness rather than instant peaks. energySlope is the change of that smoothed energy from the previous frame.',
          'crestFactor is peak / RMS. loudnessDb is RMS converted to dBFS. dynamicRangeDb is the crest factor expressed in decibels. These values describe whether the signal is dense, quiet, peaky, compressed, or transient-heavy.',
          'spectralCentroid is the spectrum center of gravity normalized by Nyquist. spectralRolloff is the point where 85% of spectral power has accumulated, with spectralRolloffHz holding the same point in Hz. spectralSpread, spectralSkewness, and spectralKurtosis describe width, asymmetry, and peakiness of the spectrum.',
          'spectralFlatness estimates noise-like content. noiseRatio follows flatness; tonalRatio is the opposite side of the same interpretation. spectralFlux measures positive spectral change from the previous frame and is the basis for onsetStrength and novelty.',
        ],
      },
      {
        title: 'Pitch',
        body: [
          'pitchHz is estimated with an autocorrelation/YIN-style pass over the time-domain window. The detector searches roughly 50-1000 Hz and returns 0 when confidence is too low.',
          'pitchConfidence describes how reliable that estimate is. pitchClass is the musical pitch class 0-11 when a pitch is known, or -1 when the detector cannot determine it.',
          'Pitch detection is meant as analysis data for visuals. It is not a tuner and it will be less stable on drums, noisy material, chords, and heavily processed audio.',
        ],
      },
      {
        title: 'Onsets and transients',
        body: [
          'onsetStrength mirrors spectralFlux: it rises sharply on a new attack and settles down between attacks. transientRate is a smoothed density of recent onsets, useful for effects that care how busy the transient activity is right now rather than reacting to every single hit.',
          'novelty combines spectral flux with rising smoothed energy into a single 0-1 change hint, useful for effects that want to react to a new section or a sudden jump in intensity.',
          'There is no explicit beat or tempo field (no isBeat, bpm, or beat-phase value) in the current analysis. Layers that want a per-hit or rhythmic reaction read the kick, snare, and hat band levels, or onsetStrength and transientRate, directly on each frame.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          '{sensitivity} changes analysis values; it does not increase the playback volume. Globally it is applied while building the base audio data. Layer-level {layerSensitivity} can then scale the data again for only one layer.',
          '{smoothing} affects how quickly the spectrum and derived layer data move toward new values. Global smoothing is applied in the analyzer, and {layerSmoothing} can add additional per-layer smoothing after the shared AudioData frame is created.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        title: 'Пайплайн анализа',
        body: [
          'Визуализатор не рисует напрямую из закодированного файла или потока микрофона. Каждый слой получает кадр AudioData: структурированный снимок текущего момента аудио с waveform, spectrum, полосами частот, dynamics, pitch и transient-полями.',
          'Все варианты {sectionSource} сначала приводятся к PCM-сэмплам. {loadFile} декодируется браузером в AudioBuffer. {mic} и {displayAudio} подключаются как MediaStream-источники аудио. Для {displayAudio} API захвата экрана используется только для получения аудиодорожки; видеодорожки останавливаются и не участвуют в анализе.',
          'В живом редакторе временные сэмплы читаются через Web Audio. Экспорт использует тот же общий код анализа, но выполняет его офлайн по декодированному или записанному PCM, чтобы рендер мог получать детерминированные аудиоданные для каждого кадра видео.',
        ],
      },
      {
        title: 'Кадр и время',
        body: [
          'Базовое окно анализа - 8192 сэмпла. При 48 кГц это примерно 170 мс исходного аудио; при 44.1 кГц - примерно 186 мс. Шаг частоты равен sampleRate / 8192, поэтому 48 кГц дает около 5.86 Гц на один FFT-бин.',
          'Каждый вызов анализа получает текущий FPS. Возвращаемый deltaTime равен 1 / FPS и используется визуальным кодом, чтобы покадровое движение не зависело от частоты экрана или FPS экспорта.',
          'Во время офлайн-экспорта видео аудиоанализ намеренно продвигается с частотой 30 Гц. Кадры рендера затем используют последний кадр анализа для своего timestamp.',
        ],
      },
      {
        title: 'Waveform',
        body: [
          'waveform - это Float32Array из 4096 значений, полученных из временного PCM-окна. Эти данные используют waveform-эффекты и логика, которой нужна форма сигнала, а не его частоты.',
          'Когда входное окно достаточно большое, пары сэмплов усредняются до 4096 точек. Короткий auto-gain делает видимую форму сигнала читаемой: целевой peak около 0.95, максимальное усиление 4x, attack и release разные, чтобы масштаб не дергался слишком резко.',
          'Значения, выходящие за нормальный диапазон, смягчаются tanh-лимитером. Это защищает визуализацию от жесткого клиппинга, но сохраняет форму громких атак.',
        ],
      },
      {
        title: 'Spectrum',
        body: [
          'Спектр строится из того же окна на 8192 сэмпла. На сэмплы накладывается Hann window, затем считается FFT. Сохраняется только односторонний результат, поэтому frequencies содержит 4096 бинов от 0 Гц до частоты Найквиста.',
          'Амплитуды нормализуются с поправкой на Hann window и затем переводятся через децибельную кривую. {sensitivity} масштабирует нормализованные амплитуды. {smoothing} смешивает новый спектр с предыдущим; чем выше значение, тем медленнее и стабильнее движется спектр.',
          'octaveBands содержит 30 логарифмических третьоктавных полос примерно от 20 Гц до 20 кГц. Это нужно эффектам, которым важнее музыкальные диапазоны, чем сырые линейные FFT-бины.',
        ],
      },
      {
        title: 'Частотные полосы',
        body: [
          'Широкие полосы считаются по мощности FFT: bass - 0-250 Гц, mid - 250-4000 Гц, treble - от 4000 Гц до частоты Найквиста.',
          'Дополнительные узкие полосы считаются для типичных музыкальных областей: subBass - 0-60 Гц, presence - 2000-5000 Гц, air - от 10000 Гц до Найквиста, kick - 40-120 Гц, snare - 180-2500 Гц, hat - 6000-12000 Гц.',
          'Поля полос нормализованы и ограничены визуальным диапазоном. Слои эффектов используют их для прямой реакции на низ, присутствие вокала или атаки, тарелки и ударные события без необходимости разбирать сырой FFT в каждом слое.',
        ],
      },
      {
        title: 'Динамика и форма спектра',
        body: [
          'energy - это RMS-уровень, умноженный на {sensitivity}. energySmoothed - более медленное экспоненциальное среднее для эффектов, которым нужна стабильная громкость, а не мгновенные пики. energySlope - изменение этой сглаженной энергии относительно предыдущего кадра.',
          'crestFactor - это peak / RMS. loudnessDb - RMS, переведенный в dBFS. dynamicRangeDb - crest factor в децибелах. Эти значения описывают, является ли сигнал плотным, тихим, пиковым, сжатым или насыщенным транзиентами.',
          'spectralCentroid - центр тяжести спектра, нормализованный частотой Найквиста. spectralRolloff - точка, в которой накоплено 85% спектральной мощности, а spectralRolloffHz хранит ту же точку в Гц. spectralSpread, spectralSkewness и spectralKurtosis описывают ширину, асимметрию и пиковость спектра.',
          'spectralFlatness оценивает шумоподобность. noiseRatio следует flatness; tonalRatio является противоположной стороной этой же интерпретации. spectralFlux измеряет положительное изменение спектра относительно предыдущего кадра и лежит в основе onsetStrength и novelty.',
        ],
      },
      {
        title: 'Pitch',
        body: [
          'pitchHz оценивается через autocorrelation/YIN-проход по временному окну. Детектор ищет примерно в диапазоне 50-1000 Гц и возвращает 0, когда confidence слишком низкий.',
          'pitchConfidence показывает надежность оценки. pitchClass - музыкальный класс высоты 0-11, если высота определена, или -1, если детектор не может ее определить.',
          'Pitch detection здесь нужен как аналитические данные для визуализации. Это не тюнер: на барабанах, шумном материале, аккордах и сильно обработанном аудио значение будет менее стабильным.',
        ],
      },
      {
        title: 'Атаки и транзиенты',
        body: [
          'onsetStrength повторяет spectralFlux: резко растет на новой атаке и спадает между атаками. transientRate - сглаженная плотность недавних атак; она полезна эффектам, которым важна текущая "плотность" транзиентной активности, а не реакция на каждый отдельный удар.',
          'novelty объединяет spectral flux и рост сглаженной энергии в единую метку изменения 0-1 - полезно эффектам, которым нужно реагировать на новую часть композиции или резкий скачок интенсивности.',
          'Явного поля бита или темпа (isBeat, bpm, фаза бита) в текущем анализе нет. Слоям, которым нужна реакция на конкретный удар или ритм, стоит напрямую читать уровни полос kick, snare и hat, либо onsetStrength и transientRate, покадрово.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          '{sensitivity} меняет значения анализа; она не увеличивает громкость воспроизведения. Глобально она применяется при сборке базовых аудиоданных. Затем {layerSensitivity} может дополнительно масштабировать данные только для одного слоя.',
          '{smoothing} влияет на то, как быстро спектр и производные данные слоя движутся к новым значениям. Глобальное сглаживание применяется в анализаторе, а {layerSmoothing} может добавить дополнительное сглаживание на уровне конкретного слоя после создания общего кадра AudioData.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const authGuideCopy = {
  en: {
    sections: [
      {
        body: [
          'This page of the guide describes account and authentication features. It covers the login, registration, password recovery processes, as well as the user profile with security settings, legal links, data export, and account deletion.',
        ],
      },
      {
        titleKey: 'login',
        body: [
          {
            text: 'The authentication dialog is opened from {login} in the site header, or automatically when a guest tries to use an action that requires an account.',
            screenshots: [
              guideScreenshot('account/login.png', {
                alt: 'Authentication dialog',
                caption: 'Authentication dialog',
              }),
            ],
          },
          '{login} uses {email} and {password}. After successful login, the dialog closes and the account session becomes active.',
          '{forgotPassword} switches the dialog to password recovery.',
          '{register} switches the dialog to account creation.'
        ],
      },
      {
        titleKey: 'register',
        body: [
          {
            text: '{register} asks for {email}, {password}, and {confirmPassword}. The two password fields must match.',
            screenshots: [
              guideScreenshot('account/register.png', {
                alt: 'Account registration form',
                caption: 'Account registration form',
              }),
            ],
          },
          'Before creating an account, the user must accept the legal agreement row: {agreeToPolicy} {agreeToPolicyTerms} and {privacyPolicy}.',
          'After successful registration, the dialog shows {verifyEmailNotice}. {resendVerification} sends the verification email again; after sending, the dialog shows {verificationSent}.',
        ],
      },
      {
        titleKey: 'forgotPasswordTitle',
        body: [
          {
            text: '{forgotPasswordTitle} is opened from {forgotPassword}. The form asks only for {email}.',
            screenshots: [
              guideScreenshot('account/reset-password.png', {
                alt: 'Password recovery form',
                caption: 'Password recovery form',
              }),
            ],
          },
          '{sendResetLink} sends a password reset email. After a successful request, the dialog shows {resetLinkSent} and offers returning to {login}.',
        ],
      },
      {
        titleKey: 'resetPasswordTitle',
        body: [
          '{resetPasswordTitle} opens from a password reset link. It uses {newPassword} and {confirmPassword}.',
          '{resetPassword} saves the new password. If both fields do not match, the dialog shows {passwordMismatch}.',
          'After a successful reset, the app shows {passwordResetSuccess}.',
        ],
      },
      {
        titleKey: 'emailVerificationRequiredTitle',
        body: [
          {
            text: 'Email verification protects the account and confirms that the address belongs to the user.',
            screenshots: [
              guideScreenshot('account/email-verification.png', {
                alt: 'Email verification warning',
                caption: 'Email verification warning in the profile',
              }),
            ],
          },
          'A successful verification link shows {emailVerifiedSuccess}. An expired or invalid link shows {emailVerifyFailed}.',
        ],
      },
      {
        titleKey: 'tabProfile',
        body: [
          {
            text: '{tabProfile} is opened from {accountSettings} in the account menu. It contains account state, security settings, storage information, legal links, data export, and account deletion.',
            screenshots: [
              guideScreenshot('account/profile.png', {
                width: 700,
                alt: 'Profile tab overview',
                caption: 'Profile tab with security settings, storage, and legal links',
              }),
            ],
          },
          'The top card shows {yourEmail} and the email status: {emailStatusVerified} or {emailStatusUnverified}. If the email is not verified, the profile shows {emailVerificationRequiredTitle} with {resendVerification}.',
        ],
      },
      {
        titleKey: 'storageSectionTitle',
        body: [
          {
            text: '{storageSectionTitle} shows how much account storage is used. {storageUsed} displays the current percentage and total size, while {storageProjectMedia} shows the media size used by projects.',
            screenshots: [
              guideScreenshot('account/storage.png', {
                alt: 'Storage usage block',
                caption: 'Storage usage with percentage bar and breakdown by category',
              }),
            ],
          },
          'When storage is close to the limit, the profile shows {storageNearLimitWarning}. If the limit is exceeded, it shows {storageExceededWarning}; new uploads are blocked until storage usage is reduced.',
        ],
      },
      {
        titleKey: 'changePasswordSection',
        body: [
          '{changePasswordSection} changes the account password. The form uses {currentPassword}, {newPassword}, and {confirmPassword}.',
          '{changePassword} saves the new password. If the new password fields do not match, the form shows {passwordMismatch}. After success, it shows {changePasswordSuccess}.',
        ],
      },
      {
        titleKey: 'changeEmailSection',
        body: [
          '{changeEmailSection} changes the account email. The form uses {newEmail} and {currentPassword}.',
          '{profileChangeEmailHint}',
          'If there is a pending email change, the profile shows {profilePendingEmailPrefix}. After submitting the form successfully, it shows {changeEmailSuccess}.',
        ],
      },
      {
        titleKey: 'profileDataExportSectionTitle',
        body: [
          '{profileDataExportSectionTitle} lets the user download account data.',
          '{profileDataExportAction} starts the download. After success, the app shows {profileDataExportSuccess}.',
        ],
      },
      {
        titleKey: 'profileLegalSectionTitle',
        body: [
          '{profileLegalSectionTitle} contains links to user-facing legal documents: {profileLegalPrivacyPolicy}, {profileLegalTerms}, {profileLegalCookies}, {profileLegalDataSubjectRights}, {profileLegalSecurity}, and {profileLegalCopyright}.',
        ],
      },
      {
        titleKey: 'dangerZone',
        body: [
          '{dangerZone} contains irreversible account actions.',
          {
            text: 'The {deleteAccount} button allows users to delete their account. The system will prompt for confirmation and request the current password.',
            screenshots: [
              guideScreenshot('account/delete-account.png', {
                alt: 'Delete account confirmation dialog',
                caption: 'Delete account confirmation dialog',
              }),
            ],
          },
          'After successful deletion, the app shows {deleteAccountSuccess}, logs the user out, and returns to the public page.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          'Эта страница руководства описывает функции аккаунта и авторизации. Она охватывает процесс входа, регистрации, восстановления пароля, а также профиль пользователя с настройками безопасности, юридическими ссылками, экспортом данных и удалением аккаунта.',
        ],
      },
      {
        titleKey: 'login',
        body: [
          {
            text: 'Окно авторизации открывается через "{login}" в шапке сайта или автоматически, когда гость пытается выполнить действие, требующее аккаунт.',
            screenshots: [
              guideScreenshot('account/login.png', {
                alt: 'Окно авторизации',
                caption: 'Окно авторизации',
              }),
            ],
          },
          '"{login}" использует поля {email} и {password}. После успешного входа окно закрывается, а сессия аккаунта становится активной.',
          '"{forgotPassword}" переключает окно в режим восстановления пароля.',
          '"{register}" переключает окно в режим создания аккаунта.'
        ],
      },
      {
        titleKey: 'register',
        body: [
          {
            text: '{register} запрашивает {email}, {password} и {confirmPassword}. Оба поля пароля должны совпадать.',
            screenshots: [
              guideScreenshot('account/register.png', {
                alt: 'Форма регистрации аккаунта',
                caption: 'Форма регистрации аккаунта',
              }),
            ],
          },
          'Перед созданием аккаунта пользователь должен принять юридическое согласие: {agreeToPolicy} {agreeToPolicyTerms} и {privacyPolicy}.',
          'После успешной регистрации окно показывает {verifyEmailNotice}. {resendVerification} отправляет письмо подтверждения повторно; после отправки отображается {verificationSent}.',
        ],
      },
      {
        titleKey: 'forgotPasswordTitle',
        body: [
          {
            text: '{forgotPasswordTitle} открывается через "{forgotPassword}". Форма запрашивает только {email}.',
            screenshots: [
              guideScreenshot('account/reset-password.png', {
                alt: 'Форма восстановления пароля',
                caption: 'Форма восстановления пароля',
              }),
            ],
          },
          '{sendResetLink} отправляет письмо для сброса пароля. После успешного запроса окно показывает {resetLinkSent} и предлагает вернуться к {login}.',
        ],
      },
      {
        titleKey: 'resetPasswordTitle',
        body: [
          '{resetPasswordTitle} открывается по ссылке сброса пароля. В нем используются поля {newPassword} и {confirmPassword}.',
          '{resetPassword} сохраняет новый пароль. Если оба поля не совпадают, окно показывает {passwordMismatch}.',
          'После успешного сброса приложение показывает {passwordResetSuccess}.',
        ],
      },
      {
        titleKey: 'emailVerificationRequiredTitle',
        body: [
          {
            text: 'Подтверждение email защищает аккаунт и подтверждает, что адрес принадлежит пользователю.',
            screenshots: [
              guideScreenshot('account/email-verification.png', {
                alt: 'Предупреждение о подтверждении email',
                caption: 'Предупреждение о верификации email в профиле',
              }),
            ],
          },
          'Успешная ссылка подтверждения показывает "{emailVerifiedSuccess}"; устаревшая или недействительная ссылка показывает "{emailVerifyFailed}"',
        ],
      },
      {
        titleKey: 'tabProfile',
        body: [
          {
            text: '{tabProfile} открывается через {accountSettings} в меню аккаунта. Здесь находятся состояние аккаунта, настройки безопасности, информация о хранилище, юридические ссылки, экспорт данных и удаление аккаунта.',
            screenshots: [
              guideScreenshot('account/profile.png', {
                width: 700,
                alt: 'Обзор вкладки профиля',
                caption: 'Профиль с настройками безопасности, хранилищем и юридическими ссылками',
              }),
            ],
          },
          'Верхняя карточка показывает {yourEmail} и статус email: {emailStatusVerified} или {emailStatusUnverified}. Если email не подтвержден, в профиле отображается {emailVerificationRequiredTitle} с кнопкой {resendVerification}.',
        ],
      },
      {
        titleKey: 'storageSectionTitle',
        body: [
          {
            text: '{storageSectionTitle} показывает, сколько места занято аккаунтом. {storageUsed} отображает текущий процент и общий объем, а {storageProjectMedia} показывает размер медиафайлов, используемых проектами.',
            screenshots: [
              guideScreenshot('account/storage.png', {
                alt: 'Блок использования хранилища',
                caption: 'Использование хранилища: полоса заполнения и разбивка по категориям',
              }),
            ],
          },
          'Когда место близко к лимиту, профиль показывает {storageNearLimitWarning}. Если лимит превышен, отображается {storageExceededWarning}; новые загрузки блокируются, пока пользователь не освободит место.',
        ],
      },
      {
        titleKey: 'changePasswordSection',
        body: [
          '{changePasswordSection} меняет пароль аккаунта. Форма использует {currentPassword}, {newPassword} и {confirmPassword}.',
          '{changePassword} сохраняет новый пароль. Если поля нового пароля не совпадают, форма показывает {passwordMismatch}. После успешного изменения отображается {changePasswordSuccess}.',
        ],
      },
      {
        titleKey: 'changeEmailSection',
        body: [
          '{changeEmailSection} меняет email аккаунта. Форма использует {newEmail} и {currentPassword}.',
          '{profileChangeEmailHint}',
          'Если уже есть ожидающая смена email, профиль показывает {profilePendingEmailPrefix}. После успешной отправки формы отображается {changeEmailSuccess}.',
        ],
      },
      {
        titleKey: 'profileDataExportSectionTitle',
        body: [
          '{profileDataExportSectionTitle} позволяет скачать данные аккаунта.',
          '{profileDataExportAction} запускает скачивание. После успеха приложение показывает {profileDataExportSuccess}.',
        ],
      },
      {
        titleKey: 'profileLegalSectionTitle',
        body: [
          '{profileLegalSectionTitle} содержит ссылки на пользовательские юридические документы: {profileLegalPrivacyPolicy}, {profileLegalTerms}, {profileLegalCookies}, {profileLegalDataSubjectRights}, {profileLegalSecurity} и {profileLegalCopyright}.',
        ],
      },
      {
        titleKey: 'dangerZone',
        body: [
          '{dangerZone} содержит необратимые действия с аккаунтом.',
          {
            text: 'Кнопка {deleteAccount} позволяет удалить аккаунт. Система попросит подтвердить действие и запросит текущий пароль.',
            screenshots: [
              guideScreenshot('account/delete-account.png', {
                alt: 'Окно подтверждения удаления аккаунта',
                caption: 'Окно подтверждения удаления аккаунта',
              }),
            ],
          },
          'После успешного удаления приложение показывает {deleteAccountSuccess}, выходит из аккаунта и возвращает пользователя на публичную страницу.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const layersGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: '{layers} are the visual parts of a project. They are rendered from bottom to top: lower layers become the base, higher layers are drawn over them. Select a layer in the list to edit its settings.',
            screenshots: [
              guideScreenshot('layers/toolbar.png', {
                alt: 'Layer list and toolbar',
                caption: 'Layer list and toolbar',
              }),
            ],
          },
          {
            text: 'The {addVisualLayer} button opens the {chooseVisualLayer} modal, a unified picker for Effect, Spectrum, and 3D layers organized into category tabs, plus a {pickerTabFavorites} tab shown by default. Hover any card and click the star to pin it there; until something is pinned, that tab shows a small starter set instead. {addImageLayer}, {addTextLayer}, and {addShapeLayer} buttons each add that layer type directly. {addSubtitleLayer} button appears only while {timelineMode} is on, since subtitle cues are timed against the timeline.',
            screenshots: [
              guideScreenshot('layers/add-visual-picker.png', {
                alt: 'Choose visual layer picker',
                caption: 'Choose visual layer picker',
              }),
            ],
          },
          'The {copyLayer} button duplicates the selected layer with its current settings. {hideLayer} and {showLayer} toggle visibility without removing settings. {removeLayer} deletes the layer from the project.',
          'The {chooseLayerTemplate} button inserts a saved composition of layers (a shared preset or one you saved yourself). {saveAsLayerTemplate} saves the current layer stack as a new preset.', 
          'The {randomizeLayers} button replaces all layers with a random set of effects with random settings.',
        ],
      },
      {
        title: 'Layer types',
        body: [
          '{effectLayer} - an animated visual that reacts to the music, picked from a list of ready-made effects. The main type for abstract, ever-changing visuals.',
          '{spectrumLayer} - draws the audio itself as bars, lines, or other shapes that move with the current frequencies.',
          '{threeDLayer} - like {effectLayer}, but rendered in 3D instead of flat on the canvas. Still a new feature, so only a handful of scenes are available so far.',
          '{shapeLayer} - a geometric shape (circle, rectangle, star, and more) that can stay static or pulse with the beat.',
          '{textLayer} - text on the canvas: titles, captions, or any typography that can move together with the rest of the scene.',
          '{imageLayer} - a picture placed into the project. It can be positioned, cropped, fitted to the canvas, or masked into a shape.',
          '{subtitleLayer} - captions that change over the track, one line at a time. Only available while {timelineMode} is on, since each line needs its own start and end time.',
        ],
      },
      {
        titleKey: 'layerAppearance',
        body: [
          '{blendMode} changes how pixels combine with the layers below. {blendNormal} draws the layer normally, {blendScreen} is good for bright light overlays, {blendLighter} adds brightness, and {blendMultiply} darkens by multiplying colors.',
          '{paletteColorsTitle} is available on {effectLayer}, {spectrumLayer}, and {threeDLayer} - the color set used only by that layer. Edit colors manually, reorder them, or use {choosePalette} to replace them with one of the suggested palettes: {palettes}.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          'Layer audio controls let one layer react differently from the project defaults. {layerSensitivity} changes how strongly this layer reacts to volume and spectrum changes.',
          '{layerSmoothing} controls how fast the layer follows audio changes. Lower values make motion sharper; higher values make motion calmer.',
          '{layerCrossingSources} appears on {effectLayer} and {spectrumLayer} once the project has more than one crossing detector. It picks which detector this layer reacts to, instead of every detector at once.',
        ],
      },
      {
        titleKey: 'layerProcessorChain',
        body: [
          'Beyond blend mode and audio reaction, each layer has its own optional processing chain: the same reorderable crop/pulse/warp/transform/motion/post-FX mechanic used at the project level, applied to just this layer instead of the whole scene. It starts empty, and nothing runs until a step is added.',
          'One step, {opacity}, only exists inside this per-layer chain.',
          'See the {layerProcessorChain} tab in this guide for what each step does.',
        ],
      },
      {
        titleKey: 'effectLayer',
        body: [
          '{effectParameters} contains the parameters exposed by the selected effect: geometry, color usage, motion, density, audio reaction, and other effect-specific controls.',
          'Use an {effectLayer} when the project needs generated visuals that are driven by the current audio stream instead of a fixed image or text object.',
        ],
      },
      {
        title: 'AI effects',
        body: [
          'The {addAiEffectLayer} button, next to the other layer-adding buttons, creates an {effectLayer} generated from a text description using AI. Describe the visual you want and optionally attach a reference image. After generation, you can ask the AI to make edits. {aiEffectStartOver} switches back to describing a brand-new effect from scratch.',
          'Each generation or fix spends one credit. Credits refill once a day. The current balance is shown in the account menu in the site header and on the {tabProfile} page.',
          'Prompts, and any attached reference image, are sent to a third-party AI provider to generate the effect, and are checked by automatic content moderation before generation runs - see the Privacy Policy for details on this processing.',
          '{aiEffectSaveToLibrary} keeps a generated effect in your personal library so it can be reused in other projects without regenerating or re-describing it. Rename or delete saved effects later from the {tabMyAiEffects} tab.',
        ],
      },
      {
        titleKey: 'spectrumLayer',
        body: [
          '{spectrumParameters} controls the visual form of the spectrum. {spectrumProcessing} controls how audio data is prepared before drawing, so it is the right place to tune frequency response and smoothing for this layer.',
          'A {spectrumLayer} is usually the most direct way to show the audio structure because it draws the analyzed frequency bins rather than a decorative effect.',
        ],
      },
      {
        titleKey: 'threeDLayer',
        body: [
          {
            text: '{chooseVisualLayer} lists the available 3D scenes in their own category.',
            screenshots: [
              guideScreenshot('layers/3d-scenes.png', {
                alt: '3D scene category in the visual layer picker',
                caption: '3D scene category in the visual layer picker',
              }),
            ],
          },
          {
            text: '{threeDParameters} contains the parameters exposed by that scene - audio reaction, geometry, and other scene-specific controls, the same role {effectParameters} plays for a 2D effect.',
            screenshots: [
              guideScreenshot('layers/3d-parameters.png', {
                alt: '3D Parameters panel',
                caption: '3D Parameters panel',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'shapeLayer',
        body: [
          '{shapeKind} selects the geometry of a {shapeLayer}.',
          '{shapeStyle} contains drawing controls. {shapeRenderMode} switches between {shapeFill}, {shapeStroke}, and {shapeFillStroke}. {shapeFillColor}, {shapeFillOpacity}, {shapeStrokeColor}, {shapeStrokeOpacity}, and {shapeStrokeWidth} define the final look. {shapeStrokeDash} switches the outline itself between solid, dashed, dotted, and dash-dot.',
          '{shapeGeometry} controls dimensions and proportions: {shapeWidth}, {shapeHeight}, {shapeLockAspect}, {shapeCornerRadius}, and {shapeSides} where they apply.',
          '{shapeDistribution} repeats shapes. {shapeRepeatCount} sets the number of copies, {shapeLayout} switches between {shapeGrid} and {shapeRadial}, and spacing is controlled with {shapeGapX}, {shapeGapY}, {shapeRadialRadius}, and {shapeRadialStartAngle}.',
          '{shapePulseMode} controls audio pulse behavior. {shapePulseScale} changes size, {shapePulseStrokeWidth} changes stroke width, and {shapePulseFillOpacity} changes fill opacity. {shapePulseAmount} controls the strength of the pulse. This pulse is built into the shape itself, separate from the {layerProcessorChain}\'s general-purpose pulse step.',
          '{shapeLayer} also has a direct {layerSpin} toggle in its own panel, next to the pulse controls - a shortcut for constant rotation without opening the processing chain\'s {layerMotion} step, which additionally offers swing, sway, and pan/zoom.',
        ],
      },
      {
        titleKey: 'textLayer',
        body: [
          'Use a {textLayer} for titles, captions, and static labels inside the visual composition.',
          '{textFont}, {textSize}, {textColor}, and {textAlign} control the base text appearance. {textBold}, {textItalic}, {textUnderline}, and {textStrikethrough} add typographic styling.',
          '{textStroke} adds an outline around letters. {textStrokeColor}, {textStrokeOpacity}, and {textStrokeWidth} control the outline separately from the fill color.',
        ],
      },
      {
        titleKey: 'imageLayer',
        body: [
          '{imageLayer} places a raster image into the scene. It can be used as a background, logo, texture, cover art, or any other fixed visual asset.',
          '{imageFit} controls how the image is fitted into its layer area. Use {layerTransform} for position and scale, and {layerCrop} when the source image needs trimming.',
          '{imageClipMaskSection} lets a shape work as a mask for the image. {imageClipMaskApply} enables the mask, while {imageClipPanX} and {imageClipPanY} move the image inside that masked area.',
        ],
      },
      {
        titleKey: 'subtitleLayer',
        body: [
          {
            text: 'The {subtitleCues} section lists each caption with its own start and end time on the timeline. The {subtitleAddCue} button inserts an empty cue at the playhead, and {subtitleImport} reads a subtitle file\'s cues and text at once - overlapping timings from the import are adjusted automatically rather than rejected.',
            screenshots: [
              guideScreenshot('layers/subtitle-cues.png', {
                alt: 'Subtitle cues list',
                caption: 'Subtitle cues list',
              }),
            ],
          },
          '{subtitleKaraoke} highlights each word of the active cue as playback reaches it. Turn it on with {subtitleKaraokeEnable} and pick a {subtitleKaraokeHighlightColor} for words already sung - once a word lights up it stays highlighted for the rest of the cue.',
          'Import supports plain SRT/VTT as well as three ready-made karaoke formats: WebVTT files with inline <hh:mm:ss.mmm> timestamps between words, "enhanced" LRC lyric files (one timestamp per word), and ASS/SSA files using \\k karaoke tags. Any of these gives per-word timing automatically.',
          'Without imported timing, {subtitleKaraokeWords} lets you set each word\'s start time by hand under a cue - tap it in as playback crosses the word. {subtitleKaraokeAutoSplit} seeds an even split of the cue\'s duration across its words as a starting point to fine-tune. Cues with no per-word timing at all still highlight word-by-word, using that same even split automatically.',
        ],
      },
      {
        titleKey: 'timelineMode',
        body: [
          'When {timelineMode} is enabled, layers can have their own active ranges on the timeline.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: '{layers} - визуальные части проекта. Они отрисовываются снизу вверх: нижние слои становятся основой, верхние рисуются поверх них. Выберите слой в списке, чтобы редактировать его настройки.',
            screenshots: [
              guideScreenshot('layers/toolbar.png', {
                alt: 'Список слоев и панель инструментов',
                caption: 'Список слоев и панель инструментов',
              }),
            ],
          },
          {
            text: 'Кнопка {addVisualLayer} открывает модальное окно "{chooseVisualLayer}" - единый выбор для слоев Effect, Spectrum и 3D, организованный по вкладкам-категориям, плюс вкладка {pickerTabFavorites}, открытая по умолчанию. Наведите на карточку и нажмите на звёздочку, чтобы закрепить её там; пока ничего не закреплено, эта вкладка показывает небольшой стартовый набор. Кнопки {addImageLayer}, {addTextLayer} и {addShapeLayer} добавляют соответствующий слой напрямую. Кнопка {addSubtitleLayer} появляется только при включенном {timelineMode}, поскольку реплики субтитров привязаны по времени к таймлайну.',
            screenshots: [
              guideScreenshot('layers/add-visual-picker.png', {
                alt: 'Окно выбора визуального слоя',
                caption: 'Окно выбора визуального слоя',
              }),
            ],
          },
          'Кнопка {copyLayer} дублирует выбранный слой с текущими настройками. {hideLayer} и {showLayer} переключают видимость без удаления настроек. {removeLayer} удаляет слой из проекта.',
          'Кнопка "{chooseLayerTemplate}" добавляет сохраненную композицию слоев (общий пресет или сохраненную вами). С помощью кнопки {saveAsLayerTemplate} в выпадающем меню в шапке сайта сохраняется текущий набор слоев для повторного использования.',
          'Кнопка "{randomizeLayers}" заменяет все слои случайным набором эффектов со случайными настройками.'
        ],
      },
      {
        title: 'Типы слоев',
        body: [
          '{effectLayer} - анимированная картинка, которая реагирует на музыку; эффект выбирается из готового списка. Основной тип для абстрактной, постоянно меняющейся визуализации.',
          '{spectrumLayer} - рисует само аудио: столбики, линии или другие формы, которые двигаются вместе с текущими частотами.',
          '{threeDLayer} - похож на {effectLayer}, но рисуется в 3D, а не плоско на холсте. Это пока новая возможность, поэтому доступно всего несколько сцен.',
          '{shapeLayer} - геометрическая фигура (круг, прямоугольник, звезда и другие), которая может оставаться статичной или пульсировать в такт музыке.',
          '{textLayer} - текст на холсте: заголовки, подписи или любая типографика, которая может двигаться вместе с остальной сценой.',
          '{imageLayer} - изображение, добавленное в проект. Его можно позиционировать, обрезать, вписать в холст или наложить через маску произвольной формы.',
          '{subtitleLayer} - субтитры, которые меняются по ходу трека, по одной строке за раз. Доступен только при включенном {timelineMode}, поскольку у каждой строки свое время начала и конца.',
        ],
      },
      {
        titleKey: 'layerAppearance',
        body: [
          '{blendMode} задает способ смешивания пикселей со слоями ниже. {blendNormal} рисует слой обычно, {blendScreen} подходит для световых наложений, {blendLighter} добавляет яркость, а {blendMultiply} затемняет через умножение цветов.',
          '{paletteColorsTitle} доступна у {effectLayer}, {spectrumLayer} и {threeDLayer} - это набор цветов только этого слоя. Цвета можно менять вручную, менять местами или через {choosePalette} заменить одной из предложенных палитр: {palettes}.',
        ],
      },
      {
        titleKey: 'sectionAudio',
        body: [
          'Аудионастройки слоя позволяют одному слою реагировать иначе, чем задано в проекте. {layerSensitivity} меняет силу реакции этого слоя на громкость и изменения спектра.',
          '{layerSmoothing} управляет тем, как быстро слой следует за изменениями аудио. Низкие значения делают движение резче; высокие - спокойнее.',
          '{layerCrossingSources} появляется у {effectLayer} и {spectrumLayer}, когда в проекте больше одного детектора пересечения. Он выбирает, на какой именно детектор реагирует слой, вместо реакции на все сразу.',
        ],
      },
      {
        titleKey: 'layerProcessorChain',
        body: [
          'Помимо смешивания и реакции на аудио, у каждого слоя есть собственная опциональная цепочка обработки - тот же переставляемый набор crop/pulse/warp/transform/motion/post-FX, что и на уровне проекта, но применяемый только к этому слою, а не ко всей сцене. Изначально она пуста, и ничего не выполняется, пока не добавлен шаг.',
          'Один шаг, {opacity}, существует только в этой цепочке уровня слоя.',
          'Что делает каждый шаг - см. вкладку гайда «{layerProcessorChain}».',
        ],
      },
      {
        titleKey: 'effectLayer',
        body: [
          '{effectParameters} содержат параметры выбранного эффекта: геометрию, использование цветов, движение, плотность, реакцию на аудио и другие настройки конкретного эффекта.',
          '{effectLayer} нужен, когда проекту требуется генерируемая графика, управляемая текущим аудиопотоком, а не фиксированным изображением или текстом.',
        ],
      },
      {
        title: 'ИИ-эффекты',
        body: [
          'Кнопка {addAiEffectLayer} рядом создает {effectLayer}, сгенерированный по текстовому описанию с помощью ИИ. Опишите нужную визуализацию и при желании прикрепите референс-изображение. После генерации можно попросить ИИ внести правки. Кнопка {aiEffectStartOver} возвращает к описанию нового эффекта с нуля.',
          'Каждая генерация или исправление тратит один кредит. Кредиты пополняются раз в день. Текущий баланс отображается в меню аккаунта в шапке сайта и на странице {tabProfile}.',
          'Текст запроса и прикрепленное референс-изображение (если есть) отправляются стороннему провайдеру ИИ для генерации эффекта и проходят автоматическую модерацию контента перед началом генерации - подробности об этой обработке данных см. в Политике конфиденциальности.',
          'Кнопка {aiEffectSaveToLibrary} сохраняет сгенерированный эффект в личной библиотеке, чтобы использовать его в других проектах без повторной генерации или описания. Переименовать или удалить сохранённые эффекты позже можно на вкладке {tabMyAiEffects}.',
        ],
      },
      {
        titleKey: 'spectrumLayer',
        body: [
          '{spectrumParameters} управляет визуальной формой спектра. {spectrumProcessing} отвечает за подготовку аудиоданных перед отрисовкой, поэтому здесь настраиваются частотная реакция и сглаживание этого слоя.',
          '{spectrumLayer} обычно самый прямой способ показать структуру аудио, потому что он рисует проанализированные частотные диапазоны, а не декоративный эффект.',
        ],
      },
      {
        titleKey: 'threeDLayer',
        body: [
          {
            text: '{chooseVisualLayer} выводит доступные 3D-сцены отдельной категорией.',
            screenshots: [
              guideScreenshot('layers/3d-scenes.png', {
                alt: 'Категория 3D в окне выбора визуального слоя',
                caption: 'Категория 3D в окне выбора визуального слоя',
              }),
            ],
          },
          {
            text: '{threeDParameters} содержит параметры выбранной сцены - реакцию на аудио, геометрию и другие настройки конкретной сцены, ту же роль, что {effectParameters} играет для 2D-эффекта.',
            screenshots: [
              guideScreenshot('layers/3d-parameters.png', {
                alt: 'Панель Параметры 3D',
                caption: 'Панель Параметры 3D',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'shapeLayer',
        body: [
          '{shapeKind} выбирает геометрию фигуры.',
          '{shapeStyle} содержит настройки отрисовки. {shapeRenderMode} переключает {shapeFill}, {shapeStroke} и {shapeFillStroke}. {shapeFillColor}, {shapeFillOpacity}, {shapeStrokeColor}, {shapeStrokeOpacity} и {shapeStrokeWidth} задают итоговый вид. {shapeStrokeDash} переключает саму линию обводки между сплошной, пунктиром, точками и штрихпунктиром.',
          '{shapeGeometry} управляет размерами и пропорциями: {shapeWidth}, {shapeHeight}, {shapeLockAspect}, {shapeCornerRadius} и {shapeSides}, когда они применимы к выбранной фигуре.',
          '{shapeDistribution} повторяет фигуры. {shapeRepeatCount} задает количество копий, {shapeLayout} переключает {shapeGrid} и {shapeRadial}, а расстояния задаются через {shapeGapX}, {shapeGapY}, {shapeRadialRadius} и {shapeRadialStartAngle}.',
          '{shapePulseMode} управляет аудиопульсацией. {shapePulseScale} меняет размер, {shapePulseStrokeWidth} меняет толщину обводки, а {shapePulseFillOpacity} меняет прозрачность заливки. {shapePulseAmount} задает силу пульсации. Эта пульсация встроена в саму фигуру и не связана с общей пульсацией из {layerProcessorChain}.',
          'У {shapeLayer} также есть отдельный переключатель {layerSpin} прямо в его панели, рядом с настройками пульсации, - быстрый способ включить постоянное вращение, не открывая шаг {layerMotion} в цепочке обработки, который дополнительно предлагает раскачивание, смещение и панораму с зумом.',
        ],
      },
      {
        titleKey: 'textLayer',
        body: [
          '{textLayer} подходит для заголовков, подписей и статичных меток внутри визуальной композиции.',
          '{textFont}, {textSize}, {textColor} и {textAlign} управляют базовым видом текста. {textBold}, {textItalic}, {textUnderline} и {textStrikethrough} добавляют типографические стили.',
          '{textStroke} добавляет обводку вокруг букв. {textStrokeColor}, {textStrokeOpacity} и {textStrokeWidth} управляют обводкой отдельно от цвета заливки.',
        ],
      },
      {
        titleKey: 'imageLayer',
        body: [
          '{imageLayer} размещает растровое изображение в сцене. Его можно использовать как фон, логотип, текстуру, обложку или любой другой фиксированный визуальный материал.',
          '{imageFit} управляет тем, как изображение вписывается в область слоя. Для позиции и масштаба используйте {layerTransform}, а для подрезки исходного изображения - {layerCrop}.',
          '{imageClipMaskSection} позволяет использовать фигуру как маску изображения. {imageClipMaskApply} включает маску, а {imageClipPanX} и {imageClipPanY} сдвигают изображение внутри этой области.',
        ],
      },
      {
        titleKey: 'subtitleLayer',
        body: [
          {
            text: 'Блок "{subtitleCues}" перечисляет каждую реплику с собственным временем начала и конца на таймлайне. Кнопка "{subtitleAddCue}" добавляет пустую реплику на месте плейхеда, а {subtitleImport} за один раз читает реплики и текст из файла субтитров - пересекающиеся тайминги при импорте исправляются автоматически, а не отклоняются.',
            screenshots: [
              guideScreenshot('layers/subtitle-cues.png', {
                alt: 'Список реплик субтитров',
                caption: 'Список реплик субтитров',
              }),
            ],
          },
          '{subtitleKaraoke} подсвечивает каждое слово активной реплики по мере того, как до него доходит воспроизведение. Включается тумблером {subtitleKaraokeEnable}, а {subtitleKaraokeHighlightColor} задаёт цвет для уже пропетых слов - как только слово подсветилось, оно остаётся подсвеченным до конца реплики.',
          'Импорт понимает обычные SRT/VTT, а также три готовых караоке-формата: файлы WebVTT со встроенными тайм-кодами <чч:мм:сс.ммм> между словами, "расширенный" (enhanced) LRC-формат текстов песен (свой тайм-код на каждое слово) и файлы ASS/SSA с караоке-тегами \\k. Любой из них сразу даёт тайминг по словам.',
          'Если готового тайминга нет, {subtitleKaraokeWords} позволяет вручную выставить время начала каждого слова под репликой - отмечайте его по ходу воспроизведения. Кнопка {subtitleKaraokeAutoSplit} задаёт равномерное распределение длительности реплики по словам как отправную точку для ручной подстройки. Реплики вовсе без тайминга по словам всё равно подсвечиваются слово за словом - по тому же равномерному распределению автоматически.',
        ],
      },
      {
        titleKey: 'timelineMode',
        body: [
          'Когда включен {timelineMode}, у слоев могут быть собственные активные диапазоны на таймлайне.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const aiEffectsGuideCopy = {
  en: {
    sections: [
      {
        body: [
          '{addAiEffectLayer}, next to the other layer-adding buttons, creates an {effectLayer} generated from a text description instead of picked from the ready-made list. Describe the visual you want - shapes, movement, colors, mood - and send it. Attaching a reference picture is optional and only guides the style; the picture itself is not placed into the effect.',
          'Once an effect exists, the same input switches to editing it: describe a change ("faster", "smaller particles", "more contrast") and it adjusts the existing effect instead of making a new one. {aiEffectStartOver} switches back to describing a different effect from scratch.',
        ],
      },
      {
        title: 'What it can add',
        body: [
          'A generated effect can come with its own adjustable settings in {effectParameters} - sliders, toggles, colors - same as any built-in effect.',
          'If the description asks for it, it can also get a text field for on-screen text (a title, a name, a caption) or an image slot you fill in yourself afterward (a logo, cover art, a photo). Ask for these directly, e.g. "with the track title in the center" or "with room for a logo in the corner".',
        ],
      },
      {
        title: 'Recommendations',
        body: [
          'Describe what moves, what shape, and what reacts to the music and how ("bars pulse on the bass", "flash on the beat") for a closer result - a vague description produces a vaguer effect.',
        ],
      },
      {
        title: 'Credits and saving',
        body: [
          'Each generation or edit spends one credit; credits refill once a day. The current balance is shown in the account menu in the header and on the {tabProfile} page.',
          '{aiEffectSaveToLibrary} keeps a finished effect in your personal library, so it can be reused in other projects without describing it again.',
        ],
      },
      {
        title: 'Privacy',
        body: [
          'Prompts, and any attached reference image, are sent to a third-party AI provider to generate the effect and are checked by automatic content moderation before generation runs - see the Privacy Policy for details.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          '{addAiEffectLayer} рядом с другими кнопками добавления слоёв создаёт {effectLayer}, сгенерированный из текстового описания, а не выбранный из готового списка. Опишите нужную картинку - формы, движение, цвета, настроение - и отправьте запрос. Прикреплять референс-изображение не обязательно, оно только задаёт стиль - сама картинка в эффект не встраивается.',
          'После того как эффект создан, то же поле ввода переключается в режим правки: опишите, что изменить («быстрее», «частицы поменьше», «контрастнее») - и эффект будет доработан, а не создан заново. Кнопка {aiEffectStartOver} возвращает к описанию эффекта с нуля.',
        ],
      },
      {
        title: 'Что может добавить',
        body: [
          'Сгенерированный эффект может иметь собственные настраиваемые параметры в {effectParameters} - ползунки, переключатели, цвета - как у любого готового эффекта.',
          'Если это указано в описании, эффект может также получить поле для текста на экране (заголовок, имя, подпись) или место под картинку, которую вы загрузите сами позже (лого, обложка, фото). Просите об этом прямо, например «с названием трека по центру» или «с местом под лого в углу».',
        ],
      },
      {
        title: 'Рекомендации',
        body: [
          'Для более точного результата опишите, что движется, какой формы и как реагирует на музыку («столбики пульсируют на бас», «вспышка на бит») - расплывчатое описание даёт более расплывчатый эффект.',
        ],
      },
      {
        title: 'Кредиты и сохранение',
        body: [
          'Каждая генерация или правка тратит один кредит; кредиты пополняются раз в день. Текущий баланс отображается в меню аккаунта в шапке сайта и на странице {tabProfile}.',
          'Кнопка {aiEffectSaveToLibrary} сохраняет готовый эффект в личной библиотеке, чтобы использовать его в других проектах без повторного описания.',
        ],
      },
      {
        title: 'Конфиденциальность',
        body: [
          'Текст запроса и прикреплённое референс-изображение (если есть) отправляются стороннему провайдеру ИИ для генерации эффекта и проходят автоматическую модерацию контента перед началом генерации - подробности см. в Политике конфиденциальности.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

const processingGuideCopy = {
  en: {
    sections: [
      {
        body: [
          {
            text: 'The processing chain is a reorderable sequence of steps applied after a layer (or, at project scope, the whole composited scene) has already been drawn - each step redraws the picture and passes the result to the next step. Every step is optional: a fresh layer or project starts with an empty chain, and nothing runs until you add a step. The mechanic is identical at both scopes - {moduleChainAdd} opens a menu of the available step types, {moduleChainRemove} deletes a step, and any step can be dragged to change its position in the chain.',
            screenshots: [
              guideScreenshot('processing/overview.png', {
                width: 286,
                alt: 'A layer\'s processing chain with every fixed step type added',
                caption: 'A processing chain with every fixed step type added and collapsed.',
              }),
            ],
          },
          'Order matters: each step works on the result of the step before it, so the same steps in a different order can produce a different result. For example, cropping before a 3D Warp trims a straight rectangle and then tilts it, while cropping after the Warp trims the already-tilted shape along straight screen-space edges. If you use both a manual Transform and an active Motion step, the result also depends on which one runs first - a manual offset can either stay fixed while Motion rotates the rest of the picture around it, or move together with the rotation, depending on order.',
          'Five fixed step types are shared between the two scopes: {layerCrop}, {imagePulse}, {layerWarp}, {layerTransform}, and {layerMotion} (see below). Beyond those, {moduleChainOther} opens a repeatable library shared by both scopes too - built-in kinds like {layerBlur}, {layerColorGrade}, and {opacity} (see below), plus glitch/VHS/vignette-style effects and your own AI-generated ones - add as many as you want, in any order, mixed freely with the fixed steps (see {moduleChainAddAiProcessor}/{moduleChainOther} below).',
        ],
      },
      {
        title: 'Crop',
        body: [
          {
            text: 'Crop hides parts of the picture from each edge without scaling or moving the rest of it.',
            screenshots: [
              guideScreenshot('processing/crop.png', {
                width: 286,
                alt: 'Crop step with left, right, top, and bottom fields',
                caption: 'Crop trims each of the four edges independently.',
              }),
            ],
          },
          '{cropLeft}, {cropRight}, {cropTop}, and {cropBottom} each trim from 0 to 99% of that side.',
          'Crop always trims straight edges from the four sides. For a shaped mask, use an {imageLayer}\'s clip-mask controls instead (see {layers}).',
        ],
      },
      {
        titleKey: 'imagePulse',
        body: [
          {
            text: '{imagePulse} scales the whole picture in and out around a pivot point, driven by the current audio level. {pulseIntensity} is its only field - it controls how strong the scale swing is; the louder the audio, the bigger the pulse.',
            screenshots: [
              guideScreenshot('processing/pulse.png', {
                width: 286,
                alt: 'Pulse step with its Pulse Intensity field',
                caption: 'Pulse has a single field: how strong the audio-driven scale swing is.',
              }),
            ],
          },
          'The pivot is normally the center of the picture, but if a Crop step ran earlier in the chain, {imagePulse} pulses around the center of the cropped rectangle instead - keep that in mind when combining Crop and Pulse.',
          'This chain step is a general-purpose pulse, separate from the built-in audio pulse already available on shape, image, and text layers\' own generator parameters. A shape layer\'s own pulse works independently of this chain step, and the two can be combined at the same time.',
        ],
      },
      {
        titleKey: 'layerWarp',
        body: [
          {
            text: '{layerWarp} tilts or corner-pins the picture in fake 3D. {warpMode} switches between two ways of describing the deformation: {warpModeTilt} and {warpModeCorners}.',
            screenshots: [
              guideScreenshot('processing/warp.png', {
                width: 286,
                alt: '3D Warp step in Tilt mode with Yaw, Pitch, Perspective, Projection, and Mesh fields',
                caption: '3D Warp in Tilt mode.',
              }),
            ],
          },
          'In {warpModeTilt} mode, {warpYaw} and {warpPitch} rotate the plane around its vertical and horizontal axis, and {warpPerspective} controls how strong the resulting foreshortening looks - higher values exaggerate the 3D effect, 1x is a neutral amount.',
          'In {warpModeCorners} mode, each of the four corners ({warpCornerTopLeft}, {warpCornerTopRight}, {warpCornerBottomRight}, {warpCornerBottomLeft}) can be dragged independently along X and Y, letting you pin the picture to an arbitrary quadrilateral instead of a simple tilt.',
          '{warpProjection} chooses the math used to fill the deformed shape: {warpProjectionPerspective} keeps straight lines straight, like a real 3D plane, while {warpProjectionBilinear} interpolates directly between the four corners and can bend straight lines - useful for softer, less physically literal distortions. {warpMesh} sets how many subdivisions the canvas-based approximation uses; higher values follow the chosen projection more precisely at some extra render cost.',
        ],
      },
      {
        title: 'Transform',
        body: [
          {
            text: 'Transform repositions the picture as a rigid rectangle - it never bends or tilts it (use {layerWarp} for that). It is the exact same step whether it runs inside a layer ({layerTransform}) or at the project level ({projectTransform}).',
            screenshots: [
              guideScreenshot('processing/transform.png', {
                width: 286,
                alt: 'Transform step with Rotation, Scale, Scale X, Scale Y, Offset X, Offset Y, and mirror buttons',
                caption: 'Transform moves the picture as a rigid rectangle.',
              }),
            ],
          },
          '{rotation} turns the picture around its own center. {scale} resizes it uniformly, while {scaleX} and {scaleY} stretch one axis independently. {offsetX} and {offsetY} move it inside the frame. {mirrorX} and {mirrorY} flip it horizontally or vertically.',
          'Rotation and scale always happen around the picture\'s own center.',
          'With a layer selected, the arrow keys nudge {offsetX}/{offsetY} directly (hold Shift for a bigger step) - this automatically adds and enables {layerTransform} on that layer if it isn\'t there yet, the same as dragging a handle on the preview does.',
        ],
      },
      {
        titleKey: 'layerMotion',
        body: [
          {
            text: '{layerMotion} adds continuous, audio-independent animation - it keeps running the same way whether the track is loud, quiet, or paused. It packs four independent sub-behaviors that can be switched on together.',
            screenshots: [
              guideScreenshot('processing/motion.png', {
                width: 286,
                alt: 'Motion step with Spin enabled, showing its Spin speed field, and the Swing, Sway, and Pan & Zoom toggles',
                caption: 'Motion with Spin switched on - each sub-behavior reveals its own fields once enabled.',
              }),
            ],
          },
          '{layerSpin} rotates the picture at a constant rate, set by {layerSpinSpeed} in degrees per second - negative values spin the other way.',
          '{layerSwing} rocks the picture back and forth like a pendulum. {layerSwingAmplitude} sets how far it swings in each direction, {layerSwingSpeed} sets how fast the swing repeats.',
          '{layerSway} shifts the picture from side to side instead of rotating it. {layerSwayAmplitudeX} and {layerSwayAmplitudeY} set how far it moves on each axis, {layerSwaySpeed} sets the speed, and {layerSwayPhase} offsets the vertical motion from the horizontal one so the picture traces a loop instead of a straight line.',
          '{layerPanZoom} is a slow zoom with drift, similar to a documentary "Ken Burns" pan. {layerPanZoomZoomTo} sets how far in it zooms before looping back out, {layerPanZoomX} and {layerPanZoomY} bias the pan direction, and {layerPanZoomSpeed} sets how fast the whole cycle runs.',
          'All four sub-behaviors can run at once.',
        ],
      },
      {
        titleKey: 'layerBlur',
        body: [
          {
            text: '{layerBlur} softens the picture with a Gaussian-style blur, in pixels ({postFxBlur}). Found in {moduleChainOther}, alongside {layerColorGrade} and the rest of the repeatable library, not among the five fixed steps above - it can be added, reordered, and stacked with them freely, and added more than once if you want.',
            screenshots: [
              guideScreenshot('processing/blur.png', {
                width: 286,
                alt: 'Blur step with its single Blur field',
                caption: 'Blur: a single Gaussian-style blur amount.',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'layerColorGrade',
        body: [
          {
            text: '{layerColorGrade} applies a stack of simple color filters at once. {postFxBrightness}, {postFxContrast}, and {postFxSaturation} each scale their effect from 0% up - 100% is unchanged, lower values reduce it, higher values exaggerate it and can clip. {postFxHueRotate} shifts every color around the color wheel, in degrees. {postFxGrayscale}, {postFxSepia}, and {postFxInvert} each mix in their effect from 0% (off) to 100% (full). Found in {moduleChainOther} - see {layerBlur} above for where blur (once part of the same combined step) moved to.',
            screenshots: [
              guideScreenshot('processing/colorgrade.png', {
                width: 286,
                alt: 'Color Grade step with Brightness, Contrast, Saturation, Hue rotate, Grayscale, Sepia, and Invert fields',
                caption: 'Color Grade: brightness/contrast/saturation and other color/tone filters.',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'opacity',
        body: [
          {
            text: '{opacity} fades the whole picture toward transparent, from 0 to 100%. Found in {moduleChainOther}, at either scope.',
            screenshots: [
              guideScreenshot('processing/opacity.png', {
                width: 286,
                alt: 'Opacity step with its single Opacity field',
                caption: 'Opacity fades the picture toward transparent.',
              }),
            ],
          },
        ],
      },
      {
        title: 'AI processing & Other',
        body: [
          'Unlike the other step types, this one can be added as many times as you want.',
          '{moduleChainAddAiProcessor} creates a new processing step from your text description.',
          '{moduleChainOther} opens ready-made options, as well as anything you\'ve saved before.',
          'A generated AI processing step can be saved for reuse in other projects and layers. Each added step can be turned off without deleting it, the same eye toggle a layer has.',
        ],
      },
    ],
  },
  ru: {
    sections: [
      {
        body: [
          {
            text: 'Цепочка обработки - это переставляемая последовательность шагов, которая применяется после того, как слой (или, на уровне проекта, вся итоговая сцена) уже отрисован - каждый шаг перерисовывает картинку и передает результат следующему шагу. Каждый шаг опциональный: новый слой или проект начинается с пустой цепочки, и ничего не выполняется, пока вы не добавите шаг. Механизм одинаков на обоих уровнях - кнопка "{moduleChainAdd}" открывает меню доступных типов шагов, "{moduleChainRemove}" удаляет шаг, а любой шаг можно перетащить, чтобы изменить его позицию в цепочке.',
            screenshots: [
              guideScreenshot('processing/overview.png', {
                width: 286,
                alt: 'Цепочка обработки слоя со всеми фиксированными шагами',
                caption: 'Цепочка обработки со всеми фиксированными шагами, добавленными и свернутыми.',
              }),
            ],
          },
          'Порядок имеет значение: каждый шаг работает с результатом предыдущего, поэтому одни и те же шаги в разном порядке могут дать разный результат. Например, обрезка перед 3D-деформацией срезает прямой прямоугольник, а затем наклоняет его, а обрезка после деформации срезает уже наклоненную форму по прямым краям экрана. Если одновременно использовать ручной Трансформ и активное Движение, результат тоже зависит от их порядка - ручное смещение может либо оставаться на месте, пока Движение вращает остальную картинку вокруг него, либо двигаться вместе с вращением.',
          'Пять фиксированных типов шагов общие для обоих уровней: {layerCrop}, {imagePulse}, {layerWarp}, {layerTransform} и {layerMotion} (см. ниже). Помимо них, "{moduleChainOther}" открывает повторяемую библиотеку, тоже общую для обоих уровней - встроенные виды вроде {layerBlur}, {layerColorGrade} и {opacity} (см. ниже), плюс эффекты в духе glitch/VHS/виньетки и собственные, сгенерированные ИИ - можно добавить сколько угодно, в любом порядке, вперемешку с фиксированными шагами (см. {moduleChainAddAiProcessor}/"{moduleChainOther}" ниже).',
        ],
      },
      {
        title: 'Обрезка',
        body: [
          {
            text: 'Обрезка скрывает части картинки с каждого края, не масштабируя и не сдвигая остальное содержимое.',
            screenshots: [
              guideScreenshot('processing/crop.png', {
                width: 286,
                alt: 'Шаг Обрезка с полями слева, справа, сверху и снизу',
                caption: 'Обрезка независимо срезает каждую из четырех сторон.',
              }),
            ],
          },
          '{cropLeft}, {cropRight}, {cropTop} и {cropBottom} обрезают от 0 до 99% с соответствующей стороны.',
          'Обрезка всегда срезает прямые края с четырех сторон. Маска произвольной формы доступна отдельно, у слоя типа "{imageLayer}" (см. {layers}).',
        ],
      },
      {
        titleKey: 'imagePulse',
        body: [
          {
            text: '{imagePulse} масштабирует всю картинку туда-обратно вокруг точки опоры в такт аудио. {pulseIntensity} - единственное поле шага: оно задает силу качания масштаба - чем громче звук, тем сильнее пульсация.',
            screenshots: [
              guideScreenshot('processing/pulse.png', {
                width: 286,
                alt: 'Шаг Пульсация с полем Сила пульсации',
                caption: 'У Пульсации одно поле - сила аудио-качания масштаба.',
              }),
            ],
          },
          'Точка опоры обычно находится в центре картинки, но если раньше в цепочке был шаг обрезки, {imagePulse} пульсирует вокруг центра обрезанного прямоугольника - это стоит учитывать, комбинируя обрезку и пульсацию.',
          'Этот шаг цепочки - универсальная пульсация, отдельная от встроенной аудио-пульсации, которая уже есть у собственных параметров слоев фигур, изображений и текста. Собственная пульсация фигуры работает независимо от этого шага цепочки, и оба механизма можно включить одновременно.',
        ],
      },
      {
        titleKey: 'layerWarp',
        body: [
          {
            text: '{layerWarp} наклоняет или закрепляет по углам картинку в псевдо-3D. {warpMode} переключает между двумя способами описания деформации: {warpModeTilt} и {warpModeCorners}.',
            screenshots: [
              guideScreenshot('processing/warp.png', {
                width: 286,
                alt: 'Шаг 3D-деформация в режиме Наклон с полями Поворот Y, Поворот X, Перспектива, Проекция и Сетка',
                caption: '3D-деформация в режиме Наклон.',
              }),
            ],
          },
          'В режиме {warpModeTilt} поля {warpYaw} и {warpPitch} поворачивают плоскость вокруг вертикальной и горизонтальной оси, а {warpPerspective} задает силу получающегося перспективного искажения - более высокие значения усиливают эффект 3D, 1× - нейтральное значение.',
          'В режиме {warpModeCorners} каждый из четырех углов ({warpCornerTopLeft}, {warpCornerTopRight}, {warpCornerBottomRight}, {warpCornerBottomLeft}) можно независимо перетаскивать по X и Y, что позволяет закрепить картинку на произвольном четырехугольнике, а не только наклонить ее.',
          '{warpProjection} выбирает математику заливки деформированной формы: {warpProjectionPerspective} сохраняет прямые линии прямыми, как настоящая 3D-плоскость, а {warpProjectionBilinear} интерполирует напрямую между четырьмя углами и может искривлять прямые линии - это удобно для более мягких, не строго физичных искажений. {warpMesh} задает число подразделений сетки, которую использует приближение на Canvas; более высокие значения точнее следуют выбранной проекции ценой небольшой дополнительной нагрузки на рендер.',
        ],
      },
      {
        title: 'Трансформ',
        body: [
          {
            text: 'Трансформ перемещает картинку как жесткий прямоугольник - он никогда не гнет и не наклоняет ее (для этого используйте {layerWarp}). Это один и тот же шаг и внутри слоя ({layerTransform}), и на уровне проекта ({projectTransform}).',
            screenshots: [
              guideScreenshot('processing/transform.png', {
                width: 286,
                alt: 'Шаг Трансформ с полями Вращение, Масштаб, Масштаб X, Масштаб Y, Смещение X, Смещение Y и кнопками отражения',
                caption: 'Трансформ перемещает картинку как жесткий прямоугольник.',
              }),
            ],
          },
          '{rotation} поворачивает картинку вокруг ее собственного центра. {scale} меняет размер равномерно, а {scaleX} и {scaleY} растягивают одну ось отдельно. {offsetX} и {offsetY} сдвигают картинку внутри кадра. {mirrorX} и {mirrorY} отражают ее по горизонтали или вертикали.',
          'Поворот и масштаб всегда происходят вокруг собственного центра картинки.',
          'Если слой выбран, стрелки на клавиатуре сдвигают {offsetX}/{offsetY} напрямую (Shift - более крупный шаг) - при этом на слое автоматически добавляется и включается шаг {layerTransform}, если его там еще нет, точно так же, как при перетаскивании ручки на превью.',
        ],
      },
      {
        titleKey: 'layerMotion',
        body: [
          {
            text: '{layerMotion} добавляет постоянную анимацию, не зависящую от аудио - она работает одинаково независимо от того, громкий трек, тихий или на паузе. Шаг объединяет четыре независимых поведения, которые можно включать вместе.',
            screenshots: [
              guideScreenshot('processing/motion.png', {
                width: 286,
                alt: 'Шаг Движение с включенным Вращением, его полем скорости и переключателями Маятник, Покачивание и Панорама и зум',
                caption: 'Движение с включенным Вращением - каждое поведение показывает свои поля только после включения.',
              }),
            ],
          },
          '{layerSpin} вращает картинку с постоянной скоростью, заданной полем {layerSpinSpeed} в градусах в секунду - отрицательные значения вращают в другую сторону.',
          '{layerSwing} раскачивает картинку вперед-назад, как маятник. {layerSwingAmplitude} задает размах качания в каждую сторону, {layerSwingSpeed} - скорость повторения качания.',
          '{layerSway} сдвигает картинку из стороны в сторону вместо вращения. {layerSwayAmplitudeX} и {layerSwayAmplitudeY} задают размах по каждой оси, {layerSwaySpeed} - скорость, а {layerSwayPhase} сдвигает вертикальное движение относительно горизонтального, чтобы картинка описывала петлю, а не прямую линию.',
          '{layerPanZoom} - это медленный зум со сдвигом, похожий на панораму "Кен Бернс" в документалках. {layerPanZoomZoomTo} задает, насколько сильно приближение заходит перед возвратом обратно, {layerPanZoomX} и {layerPanZoomY} смещают направление панорамирования, а {layerPanZoomSpeed} задает скорость всего цикла.',
          'Все четыре поведения можно включить одновременно.',
        ],
      },
      {
        titleKey: 'layerBlur',
        body: [
          {
            text: '{layerBlur} смягчает картинку гауссовым размытием, в пикселях ({postFxBlur}). Находится в "{moduleChainOther}", рядом с {layerColorGrade} и остальной повторяемой библиотекой, а не среди пяти фиксированных шагов выше - его можно добавлять, переставлять и сочетать с ними свободно, а также добавить несколько раз, если нужно.',
            screenshots: [
              guideScreenshot('processing/blur.png', {
                width: 286,
                alt: 'Шаг Размытие с единственным полем Размытие',
                caption: 'Размытие: единственная величина гауссового размытия.',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'layerColorGrade',
        body: [
          {
            text: '{layerColorGrade} применяет сразу набор простых цветовых фильтров. {postFxBrightness}, {postFxContrast} и {postFxSaturation} масштабируют свой эффект от 0% - 100% без изменений, более низкие значения его ослабляют, более высокие - усиливают и могут обрезаться. {postFxHueRotate} сдвигает все цвета по цветовому кругу, в градусах. {postFxGrayscale}, {postFxSepia} и {postFxInvert} подмешивают свой эффект от 0% (выключено) до 100% (полностью). Находится в "{moduleChainOther}" - куда переехало размытие (см. {layerBlur} выше), раньше бывшее частью того же объединённого шага.',
            screenshots: [
              guideScreenshot('processing/colorgrade.png', {
                width: 286,
                alt: 'Шаг Цветокоррекция с полями Яркость, Контраст, Насыщенность, Сдвиг оттенка, Ч/б, Сепия и Инверсия',
                caption: 'Цветокоррекция: яркость/контраст/насыщенность и другие цветовые фильтры.',
              }),
            ],
          },
        ],
      },
      {
        titleKey: 'opacity',
        body: [
          {
            text: '{opacity} затухает всю картинку в прозрачность, от 0 до 100%. Находится в "{moduleChainOther}", на любом уровне.',
            screenshots: [
              guideScreenshot('processing/opacity.png', {
                width: 286,
                alt: 'Шаг Непрозрачность с единственным полем Непрозрачность',
                caption: 'Непрозрачность затухает картинку в прозрачность.',
              }),
            ],
          },
        ],
      },
      {
        title: 'ИИ-обработка и Прочее',
        body: [
          'В отличие от остальных типов шагов, этот можно добавлять сколько угодно раз.',
          '{moduleChainAddAiProcessor} создаёт новую обработку по вашему текстовому описанию.',
          '{moduleChainOther} открывает готовые варианты, а также то, что вы сохраняли раньше.',
          'Созданную ИИ-обработку можно сохранить для использования в других проектах и слоях. Каждый добавленный шаг можно временно отключить, не удаляя - тем же переключателем-глазом, что и у слоя.',
        ],
      },
    ],
  },
} as const satisfies Record<string, { sections: readonly ProjectGuideSection[] }>;

function formatGuideParagraph(
  paragraph: string,
  labels: Partial<Record<LabelToken, string>>,
  paletteNames: string,
): string {
  GUIDE_TOKEN_PATTERN.lastIndex = 0;
  return paragraph.replace(GUIDE_TOKEN_PATTERN, (match, token: string) => {
    if (token === 'palettes') return paletteNames;
    if (token in labels) return labels[token as LabelToken] ?? match;
    return match;
  });
}

function renderGuideText(
  text: string,
  labels: Partial<Record<LabelToken, string>>,
  paletteNames: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  GUIDE_TOKEN_PATTERN.lastIndex = 0;

  while ((match = GUIDE_TOKEN_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[1];
    if (token === 'palettes') {
      nodes.push(paletteNames);
    } else if (token in labels) {
      const label = labels[token as LabelToken];
      if (!label) {
        nodes.push(match[0]);
        lastIndex = GUIDE_TOKEN_PATTERN.lastIndex;
        continue;
      }
      nodes.push(
        <span key={`${token}-${match.index}`} className="guide-i18n-term">
          {label}
        </span>,
      );
    } else {
      nodes.push(match[0]);
    }

    lastIndex = GUIDE_TOKEN_PATTERN.lastIndex;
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

function resolveGuideVideoEmbedSrc(url: string): string | null {
  let videoId: string | null = null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'youtu.be') {
      videoId = parsed.pathname.slice(1);
    } else if (parsed.hostname.endsWith('youtube.com')) {
      videoId = parsed.pathname.startsWith('/embed/')
        ? parsed.pathname.slice('/embed/'.length)
        : parsed.searchParams.get('v');
    }
  } catch {
    return null;
  }
  if (!videoId) return null;
  return `https://www.youtube.com/embed/${videoId}`;
}

function buildGuideLabels(t: (key: TranslationKey) => string): Partial<Record<LabelToken, string>> {
  const labels: Partial<Record<LabelToken, string>> = {};
  const sectionGroups = [
    aboutGuideCopy,
    gettingStartedGuideCopy,
    headerGuideCopy,
    projectGuideCopy,
    myProjectsGuideCopy,
    myAudioGuideCopy,
    audioDataGuideCopy,
    authGuideCopy,
    layersGuideCopy,
    processingGuideCopy,
  ] as const;

  for (const group of sectionGroups) {
    for (const locale of ['en', 'ru'] as const) {
      for (const rawSection of group[locale].sections) {
        const section = rawSection as ProjectGuideSection;
        if (section.titleKey) {
          labels[section.titleKey] = t(section.titleKey);
        }

        for (const item of section.body) {
          const text = typeof item === 'string' ? item : item.text;
          GUIDE_TOKEN_PATTERN.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = GUIDE_TOKEN_PATTERN.exec(text)) !== null) {
            const token = match[1];
            if (token === 'palettes') continue;
            labels[token as LabelToken] = t(token as TranslationKey);
          }
        }
      }
    }
  }

  return labels;
}

function GuideDocContent({
  sections,
  labels,
  lang,
  paletteNames,
  t,
}: {
  sections: readonly ProjectGuideSection[];
  labels: Partial<Record<LabelToken, string>>;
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
            {sectionTitle && <h2 className="guide-project-section-title">{sectionTitle}</h2>}
            <div className="guide-project-copy">
              {section.body.map((item, paragraphIndex) => {
                const paragraph = typeof item === 'string' ? item : item.text;
                const screenshots = typeof item === 'string' ? [] : (item.screenshots ?? []);
                const video = typeof item === 'string' ? undefined : item.video;
                const videoSrc = video ? resolveGuideVideoEmbedSrc(video.url) : null;
                return (
                  <div key={`${paragraph}-${paragraphIndex}`} className="guide-doc-block">
                    <p>{renderGuideText(paragraph, labels, paletteNames)}</p>
                    {videoSrc ? (
                      <div className="guide-video">
                        <iframe
                          src={videoSrc}
                          title={video?.title ? formatGuideParagraph(video.title, labels, paletteNames) : 'Video'}
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      </div>
                    ) : null}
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

function GuideAboutTab() {
  const { lang, t } = useT();
  const text = aboutGuideCopy[lang];
  const legalTitle = t('landingLegalTitle');

  return (
    <TabContentBlock label="guideAboutTab">
      <div className="guide-about">
        <Logo className="guide-about-logo" />
        <div className="guide-about-main">
          <p>{SITE_VERSION}</p>
          <p>{text.lead}</p>
        </div>

        <div className="guide-about-legal">
          <span className="hl-footer-label">{legalTitle}</span>
          <nav className="hl-footer-nav" aria-label={legalTitle}>
            {LEGAL_LINKS.map((item) => (
              <Link key={item.to} to={item.to} className="hl-footer-link">
                {t(item.labelKey)}
              </Link>
            ))}
          </nav>
        </div>

        <div className='guide-about-footer'>
          <img className="guide-about-mini-logo" src="/miniLogo.svg" alt="Visiomuson" loading="eager" decoding="async" />
          <div>© {CURRENT_YEAR} Visiomuson</div>
        </div>

      </div>
    </TabContentBlock>
  );
}

function GuideGettingStartedTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = gettingStartedGuideCopy[lang].sections;

  return (
    <TabContentBlock label="guideGettingStartedTab">
      <div className="guide-start-links">
        <Link to="/demo-projects" className="guide-start-link">
          <FolderOpen size={16} aria-hidden />
          <span>{t('demoProjectsTitle')}</span>
        </Link>
      </div>
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideHeaderTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = headerGuideCopy[lang].sections;

  return (
    <TabContentBlock label="guideHeaderTab">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideMyProjectsTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = myProjectsGuideCopy[lang].sections;

  return (
    <TabContentBlock label="myProjects">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideMyAudioTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = myAudioGuideCopy[lang].sections;

  return (
    <TabContentBlock label="tabMyAudio">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideAudioDataTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = audioDataGuideCopy[lang].sections;

  return (
    <TabContentBlock label="guideAudioDataTab">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideAuthTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = authGuideCopy[lang].sections;

  return (
    <TabContentBlock label="guideAuthTab">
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

function GuideAiEffectsTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = aiEffectsGuideCopy[lang].sections;

  return (
    <TabContentBlock label="guideAiEffectsTab">
      <GuideDocContent sections={sections} labels={labels} lang={lang} paletteNames={paletteNames} t={t} />
    </TabContentBlock>
  );
}

function GuideProcessingTab() {
  const { lang, t } = useT();
  const paletteNames = getPaletteNames().map((name) => name.charAt(0).toUpperCase() + name.slice(1)).join(', ');
  const labels = buildGuideLabels(t);
  const sections: readonly ProjectGuideSection[] = processingGuideCopy[lang].sections;

  return (
    <TabContentBlock label="layerProcessorChain">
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
  { to: '/data-rights', labelKey: 'legalDataRights' },
  { to: '/security', labelKey: 'legalSecurity' },
  { to: '/copyright', labelKey: 'legalCopyright' },
];

function GuideFeedbackTab() {
  const { t } = useT();
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError(t('feedbackMessageRequired'));
      return;
    }
    if (!captchaToken) {
      setError(t('captchaRequired'));
      return;
    }
    setStatus('sending');
    setError(null);
    try {
      await api.feedback.submit({ message: trimmed, email: email.trim() || undefined, file, captchaToken });
      setStatus('sent');
      setMessage('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setStatus('idle');
      setError(err instanceof Error ? err.message : String(err));
      setCaptchaToken(null);
      setCaptchaKey(k => k + 1);
    }
  };

  return (
    <TabContentBlock label="guideFeedbackTab">
      <p className="tab-content-block-description">{t('feedbackIntro')}</p>
      {status === 'sent' ? (
        <div className="auth-notice">{t('feedbackSent')}</div>
      ) : (
        <form className="auth-form guide-feedback-form" onSubmit={handleSubmit}>
          <label className="auth-field-label">{t('feedbackMessageLabel')}</label>
          <textarea
            className="auth-input auth-textarea"
            rows={6}
            value={message}
            maxLength={MAX_FEEDBACK_MESSAGE_LENGTH}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('feedbackMessagePlaceholder')}
          />
          <label className="auth-field-label">{t('feedbackEmailLabel')}</label>
          <input
            className="auth-input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('feedbackEmailPlaceholder')}
          />
          <label className="auth-field-label">{t('feedbackAttachmentLabel')}</label>
          <input
            ref={fileInputRef}
            className="auth-input"
            type="file"
            accept={FEEDBACK_ACCEPT}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="auth-notice">{t('feedbackFormatsNote')}</p>
          <TurnstileWidget key={captchaKey} onToken={setCaptchaToken} />
          {error && <div className="auth-error">{error}</div>}
          <button type="submit" className="btn-full" disabled={status === 'sending' || !captchaToken}>
            {status === 'sending' ? t('loading') : t('feedbackSubmit')}
          </button>
        </form>
      )}
    </TabContentBlock>
  );
}

const GUIDE_TABS: readonly TabDef[] = [
  { id: DEFAULT_TAB_ID, labelKey: 'guideGettingStartedTab', icon: Rocket, component: GuideGettingStartedTab },
  { id: 'project', labelKey: 'sectionProject', icon: SlidersHorizontal, component: GuideProjectTab },
  { id: 'layers', labelKey: 'layers', icon: Layers, component: GuideLayersTab },
  { id: 'ai-effects', labelKey: 'guideAiEffectsTab', icon: Sparkles, component: GuideAiEffectsTab },
  { id: 'processing', labelKey: 'layerProcessorChain', icon: Boxes, component: GuideProcessingTab },
  { id: 'header', labelKey: 'guideHeaderTab', icon: PanelTop, component: GuideHeaderTab },
  { id: 'auth', labelKey: 'guideAuthTab', icon: LogIn, component: GuideAuthTab },
  { id: 'my-projects', labelKey: 'myProjects', icon: FolderOpen, component: GuideMyProjectsTab },
  { id: 'my-audio', labelKey: 'tabMyAudio', icon: Headphones, component: GuideMyAudioTab },
  { id: 'audio-data', labelKey: 'guideAudioDataTab', icon: Activity, component: GuideAudioDataTab },
  { id: 'hotkeys', labelKey: 'hotkeysTitle', icon: Keyboard, component: GuideHotkeysTab },
  { id: 'feedback', labelKey: 'guideFeedbackTab', icon: Lightbulb, component: GuideFeedbackTab },
  { id: 'about', labelKey: 'guideAboutTab', icon: Info, component: GuideAboutTab },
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
