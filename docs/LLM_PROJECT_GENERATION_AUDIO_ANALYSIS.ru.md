?# LLM Project Generation ����� ������ �����

����: 2026-04-30
������: ����������-����������� ������, ��� ����������

## 1. ���� ����

������������ ��������� ����, ������� ����������� ������ � ������ LLM ����������������� ��������: ����, ����� �����, ������, �������, ����������, �������� ������� � ����������� ���������. LLM �� ������ ���� ������ �������� ������ ������������: ������� ����, �������� �������, �������, ���������, ��������� ������������ � ��������.

�����: LLM �� ������ �������� "��������� ������" �� ������ �����. �� ������ - �������� ��� ��������/������������ ������ ��� ������������� `track_analysis.json` � �������� ������������ Visiomuson.

## 2. ��� ������ ����� �������� �� �����

��� ��������� ������� ������� �� ��� �����-�������� ������, � ��, ������� ����� ������� ���������� � ���������� �������.

### ������� ���� ������

| ������ | ����� LLM | ������ ���������� |
|---|---|---|
| `duration` | ���������� �������� | �� ��������� ���� �� ��������� ����� |
| `bpm` | ������������� ������ | pulse/rotation/zoom �� ����� |
| `beats[]` | ������ ������� | �������, �����, ����� �������� |
| `downbeats[]` | ������ ����� | ������� �������� ������ 4/8/16 ������ |
| `sections[]` | ��������� ����� | intro, verse, chorus, bridge, drop, outro |
| `energy_curve[]` | �������� | �������� ��������� �������� � �������/drop |
| `novelty/events[]` | �������� ��������� | ����� �����, �������, ���������� |
| `loudness/crest` | ������� �������� | ������ vs ������ ���������� ������� |
| `spectral_profile` | ����� | ������/������/����� ������� |
| `key/mode` | ����������� | �������� ��������, ���������� |
| `mood/genre/tags` | ���-������� | cyberpunk ��� aggressive/electronic, soft grain ��� ambient |
| `confidence` | ������� ������� | ���� ������ ������, LLM �������� ���������� ������� |

### ����������� ���� ������

�� ������ � ������ ������, ������ ��� ������� ������� �������� ��� stems � �� ���������� ����� �� ������� analysis API.

| ������ | ����� | ����� ����� |
|---|---|---|
| `stems` vocals/drums/bass/other | ������ ������� ��������� �� ������ ��������� | �������-��������, �����, ������� ������� |
| `vocal_segments` | �������� ��������� ������� | lyric/video mood sync |
| `instrument_activity` | ��������, ��� ��������/���/����� ������� | ���������� ������������ ���� |
| `note_events/MIDI` | ������������ ������� | piano/lead-reactive ������� |
| `embeddings` | ����� ��������� ����� | ������� �������, �����, ����-������������� |

## 3. ������� ����� �� �����������

���������� ����������� ��������: ������ ����� ���������� ������ ��������� ������ � LLM. ��� ���������, ��������� �����, stems � ����� ����������� �� ������������ �� ������� API. ������� ������� ������������ ����� ���� ������ LLM, �������� Grok ��� ����������� ������.

������������� ���� �� ������ ���������� � �������� �������������� audio AI API. ��� ���� ���� ����� ������� ��������� ���������� � ������� LLM-planner:

1. `All-In-One Music Structure Analyzer` ��� �������� �������� BPM, beats, downbeats � ������.
2. `librosa` ��� �������� ��������� �������� energy/spectral/onset/novelty/loudness/tonal/chroma.
3. ����������� `Essentia`, ������ ����� ����������� �������� ��������.
4. ��� stems � MVP � ��� ������������� deep-analysis ������.
5. LLM �������� ������ ��������������� `track_analysis.json`, ������� �������� � ������� ����� �������.

������������ �����: `Cyanite`, `Music.ai`, �������� stem separation � ������ audio API �� ������ � ������������� MVP, ������ ��� �������� ����������� "�� ���������� ����� ������". Mood/genre ����� ���� �������������� ������� �������� �� �����������������, ���� ���� LLM ����� ������� ����� �� user intent � ����������� ��������� ��� �������� tagging.

## 3.1 ��������������� ����������� �������

- ������� ������� API: ������ LLM.
- ��������� ������������� ��������/�� ����� backend.
- Stems �� ������ � ������ ������.
- ������ ��������� ��������� � `/new` � ������������ ������ ���� ������� �������� ������� - ����������� ���������.
- ��������� �������� ���������� �������� �������: ����, ��������, ���������� ��������� � ��������� ��������.
- ��������� �������� ��� ��; ��������� �� ������ ������� ��� �������� audio source.
- ����� ������� ������� ����� ����� confirm, ���� ������ ������� ��� ���� ���� ��� ������������� ���������.
- ����� ������������� ������� ����� ������������� ���� �� ������������.
- ��� guest/anonymous ������ ���� ���� ����������, ���� ����� ��������� ����� ������ �����, ����� �� ������� �� LLM ��� ��������.

## 4. ��������� ����������

### 4.1 All-In-One Music Structure Analyzer

��������: https://github.com/mir-aidj/all-in-one

��� ����:

- BPM.
- Beats.
- Downbeats.
- ������� ���� ������ �����.
- ������� ������.
- ����� ������: intro, verse, chorus, bridge, outro � �������.
- Frame-level activations � embeddings ��� ����������� ������.

�����:

- ����� �������� ��������� � ������� ������������� ����������� �������.
- ������ ������ ����������� ���������, � �� ������ ������������ �����.
- JSON-��������� ����� ���������� � �������� ��� LLM.
- ���� CLI � Python API.

������:

- Python/PyTorch-�����������.
- ��� Windows ����� ���� ������� ��-�� NATTEN/madmom-������������.
- ������ �� ������ ����� ���������� �����������, ����� confidence/fallback.

������ ��� ����: �������� �������� ��� `structure_analysis`.

### 4.2 librosa

��������: https://librosa.org/doc/latest/index.html

��� ����:

- Onset envelope.
- Beat tracking.
- Tempo estimate.
- Chroma/tonal descriptors.
- Spectral centroid, rolloff, flatness, contrast, MFCC.
- RMS energy.

�����:

- ������ Python-���������� ��� MIR.
- ������ �������� ��� ��������, ������� ����� �������������� �����.
- ������ ��� baseline/fallback.
- �������� ����������� ��� ������������� ��������, ��� AGPL-����.

������:

- Beat/downbeat/section �������� ���� ������������������ ������������ �������.
- Mood/genre ���� �� ���� �� ����.
- ����� ����� ������������� ��������� � confidence.

������ ��� ����: ������������ ���������� ���������� ��� �������������� ��������� � fallback.

### 4.3 Essentia

��������: https://essentia.upf.edu/documentation.html

��� ����:

- ������� ����� DSP/MIR-������������.
- High-level music descriptors.
- TensorFlow-������ � �������������� ��� ����������� ��������������� �������.
- Python, C++ � JavaScript bindings.

�����:

- ����� ������� ���������� ��� ������������ �������.
- �������� ��� ���������� ������������ ���������� �����������.
- ����� �������� ����� `librosa` � tagging pipeline.

������:

- AGPLv3 �� ���������. ��� ��������� ������������� ������� ��� ����������� ����, ���� ��� proprietary license.
- ������� � ������������, ��� `librosa`.
- ��� MVP ����� ���� ���������.

������ ��� ����: ���������� ������� �������, �� �������� ����� ��������� �� ���������� � �������.

### 4.4 madmom

��������: https://madmom.readthedocs.io/en/v0.16/modules/features/downbeats.html

��� ����:

- RNN beat/downbeat activations.
- DBN/HMM downbeat tracking.
- ������� ������������ MIR-���� ��� �����.

�����:

- ������ ��� beat/downbeat tracking.
- �� ��� ��� ����� � ��� ��������� ������ ����������������� ���������.

������:

- ������ Python-����, �������� �������� � ����������� �������� Python/NumPy.
- �� ������ mood/genre/sections �������.
- � production ����� ������������ ��� ����������� ����� ������� ���������, � �� �������� ������� ����������.

������ ��� ����: ������� ��������, �� �� ������ ������ MVP-���������. ���� ����� `allin1`, �������� �������� � `madmom` �� �����.

### 4.5 Cyanite API

��������: https://api-docs.cyanite.ai/docs/audio-analysis-v6-classifier/

������ ��� �������� �������: �� ������������ � MVP, ������ ��� ��� ������� audio API. ������ �������� ��� ��������, ����� semantic labels ������������ �������, ���� � ������� �������� �������� ����� ������ ���������.

��� ����:

- BPM.
- Key.
- Mood scores: aggressive, calm, dark, energetic, happy, sad, uplifting � �.�.
- Genre/style/instrument-like classifiers � ������ API.

�����:

- ������� ������ �������� mood/genre/key ��� ������������ ML.
- ������� ���� ��� LLM-���������.
- ���������� scores, � �� ������ ���� �����.

������:

- ������� API, ���������, privacy, ����������� �� �������.
- �� �������� ������ beats/downbeats/sections.
- ����� ����������� ��������� ����� �� �������� ���������������� ������ ������� �������.

������ ��� ����: �� �������� ��� ������� privacy/cost constraint. ����� ��������� �����, ���� �������� ��������� �������� ������������ �� �������� ����� � ��������� analysis API.

### 4.6 Music.ai

��������: https://music.ai/docs/api/reference

������ ��� �������� �������: �� ������������ � MVP, ������ ��� ��� ������� audio-processing workflow. ������ ������ ������� ������ ��������� payload ��� LLM.

��� ����:

- Workflow-based �������������� ����� API.
- Upload/job/status ������.
- ������������ ����� ������� workflow ��� stem separation, tagging, transcription � ������ ������.

�����:

- ������� ������������� ������� ML-��������� ��� ����� GPU-��������������.

������:

- ����� �������� ��������� ��������� workflow, ���� � �����.
- ���� vendor lock-in.
- ��� core-���� ����� �� ���������� ��� ��������� �� ���� �������� workflow.

������ ��� ����: �� �������� ��� ������� MVP. ����� ���� ������� ������ ��� ���������� enterprise/opt-in ������.

### 4.7 Demucs

��������: https://github.com/facebookresearch/demucs

��� ����:

- Source separation: drums, bass, vocals, other.
- � v4 ������������ Hybrid Transformer Demucs.

�����:

- ���� �� ������ open-source ��������� ��� stems.
- Stems ������ �������� �������� ��������������� ������������.
- ����� ������������� ������� �������� �� drums/bass/vocals.

������:

- ������� GPU/CPU ��������.
- ����������� Meta ������� ��� ��������� ��������������; ���� �����, �� ��� ���� ���������.
- ��� ������� ����� ��� ������ �� ������� � ��������.

������ ��� ����: �� �������� � ������ ������. ���� self-hosted Demucs �� �����, ���� ������� ������� �������� ��� stems.

### 4.8 Spleeter

��������: https://github.com/deezer/spleeter

��� ����:

- 2 stems: vocals/accompaniment.
- 4 stems: vocals/drums/bass/other.
- 5 stems: vocals/drums/bass/piano/other.

�����:

- ������� ����������.
- ������� � �����, ��� Demucs.
- MIT license.

������:

- �������� ������ ���� Demucs.
- TensorFlow-���� ����������.
- ��������� ����� ������, production-���� ����.

������ ��� ����: fallback ��� �������� stem-analysis, �� �� �������������� �����.

### 4.9 Basic Pitch

��������: https://github.com/spotify/basic-pitch

��� ����:

- Audio-to-MIDI.
- Note events.
- Pitch bends.
- �������� � ������� �������������, �� ����� �� ����� ����������� �� ���.

�����:

- ������ ��� ������������ ���������� ��������.
- ����� ���� "����" ��� pitch-reactive ����.
- ���� Python � TypeScript ��������.

������:

- ��� ������� ����� ��������� ����� ���� ������.
- �� ����� ��� ������� �������������� �������.
- ����� �������� ����� stem separation ��� �� ����-������������.

������ ��� ����: ���������� ��� ��������, �� MVP.

### 4.10 MERT / music embeddings

��������: https://huggingface.co/papers/2306.00107

��� ����:

- Self-supervised music audio embeddings.
- ���������� �������� ��� downstream-�����: tagging, similarity, classification.

�����:

- ������������ ��� ������� �������� �� ��������� ������.
- ����� ��������� ���������� recommender: "����� ����� �������� ����� ���������� �������".

������:

- �� ���� �������� beat grid � ������.
- ����� ���� �������������/������ ������ embeddings.
- ��� research/ML-��������������, �� ������� ����������� ����.

������ ��� ����: ������� �� ������� �����, ����� �������� ������� �������� ��������.

## 5. ������������� ����������� ������

### 5.1 ��������������� `track_analysis.json`

LLM ������ �������� �� ����� ����� ������ ���������, � ���� ���������� ��������.

```json
{
  "version": 1,
  "durationSec": 187.4,
  "global": {
    "bpm": 124.0,
    "bpmConfidence": 0.87,
    "key": "F minor",
    "keyConfidence": 0.72,
    "moods": {
      "energetic": 0.91,
      "dark": 0.64,
      "uplifting": 0.22
    },
    "genres": {
      "electronic": 0.83,
      "drum_and_bass": 0.58
    }
  },
  "timeline": {
    "beats": [0.42, 0.90, 1.38],
    "downbeats": [0.42, 2.34, 4.26],
    "sections": [
      { "start": 0.0, "end": 16.0, "label": "intro", "confidence": 0.76 },
      { "start": 16.0, "end": 48.0, "label": "verse", "confidence": 0.68 },
      { "start": 48.0, "end": 80.0, "label": "chorus", "confidence": 0.81 }
    ],
    "events": [
      { "time": 48.0, "type": "section_change", "strength": 0.92 },
      { "time": 63.5, "type": "impact", "strength": 0.86 }
    ]
  },
  "curves": {
    "resolutionSec": 0.5,
    "energy": [0.12, 0.14, 0.19],
    "brightness": [0.33, 0.35, 0.41],
    "novelty": [0.02, 0.03, 0.31]
  },
  "stems": {
    "available": false,
    "activity": {}
  },
  "quality": {
    "overallConfidence": 0.78,
    "warnings": []
  }
}
```

��� �� ��������� �����, � ��������. ������� - ��������� `global`, `timeline`, `curves`, `stems`, `quality`.

### 5.2 ��� ������ LLM ����� �������

LLM ����� �� ������ ������, �� � �������� ���������:

- ������ ��������� `layerType`: effect, image, text, shape.
- ������ �������� � �������� ��������, ����� ��� �������.
- ���������� ��������� ������� �������.
- ������� � ������� ������ �����.
- ����������� ������������������: ������������ ����� �����, ���������, ������������.
- ����� �������, ������� LLM ������� �������.
- ������� ������� �������� ��� few-shot ��������.

��� ����� LLM ����� ������������ ��������, �� ������������� � ���������� ����.

## 6. ������������� �������� MVP

### ���� 1. Audio Analysis Job

��� �������� ����� ��������� async job:

1. Decode audio ����� ffmpeg.
2. �������� � WAV/mono ��� stereo �� ����������� ������������.
3. ��������� `allin1` ��� BPM/beats/downbeats/sections.
4. ��������� `librosa` ��� energy/spectral/novelty curves.
5. �������� ��������� ������������ semantic hints: `brightness`, `aggressiveness`, `density`, `dynamic_range`, `tonalness`, `calmness` �� ������������.
6. ������� ��������������� `track_analysis.json` ����� � ��������.

������� audio payload �� ������������ ������. �� ������� LLM API ������ ������ ���������� ���������/JSON-��������: ��������� �������, ������� ��������, ����������� ������� � user intent.

### ���� 2. Project Planning Prompt

LLM ��������:

- `track_analysis.json`.
- `effects_catalog.json`.
- `project_schema.json`.
- product constraints.
- user intent, ���� ����: "������ cyberpunk", "��������������", "��� shorts", "����������".
- current project metadata: audio source id, duration, canvas settings, �� ��� ��������� �����.

LLM ���������� �� ��������� ��������, � JSON-���� �������.

### ���� 3. Deterministic Validator

����� ����������� ������� ����� ���������:

- ��������� �����.
- ������� ����������� �������/����.
- ���������� ���������� �����.
- ������ �������� ��������� � ���������.
- ��������� `startTime/endTime`.
- ���������, ��� ������ �� ������� audio source ����������.
- ���������� complexity score.
- ��������� ������ ��� replace operation: ������� ������ ����/��������-���������, ��������� ������� ��������� � ������� project identity ����.

LLM ������ �������� ��� ���������� ��������� truth.

### ���� 4. Preview + Regenerate

������������ ����� ��������� ������ � ����� ������:

- Regenerate full project.
- Make calmer / more intense.
- More beat-synced.
- More cinematic.
- Use fewer layers.

## 7. Production-��������

### ������� �����

����������� ��� ���� ������:

- `allin1`: structure.
- `librosa`: curves.
- local semantic hints �� �����������������.
- LLM project generation.

��������� UX: ������������ ���� ������� ������, �� ������.

### Deep Analysis �����

�� ������ � ������ ������. ���� ����� ��������� � ���� deep analysis, �� ������ ���� ��������� opt-in �������, � �� ������ ������ ��������� � `/new`.

- ��������� self-hosted Demucs ��� �������� ����� ������.
- ��������� curves �� drums/bass/vocals/other.
- Basic Pitch ��� melodic stem, ���� ���� �����.
- ����� ������ ��������� ����: drums ��������� ���������, bass ��������� ���������, vocals ��������� �������/�������.

��������� UX: async job, ��������, ����� ������� �������� � ��������� �����.

## 8. ��� LLM ������ ��������� ������������ �������

### ������ ������

- ���� `section.label = intro`, ������ ������ �����, ���� opacity, ��������� ��������.
- ���� ���������� `chorus/drop`, ��������� ����� ������� ������ ��� ������ �������.
- ���� `energy` ������ 8+ ������ ������, ����������� build-up: ���������� scale, density, brightness.
- ���� `downbeat`, ������������ ������� ���������; ���� ������� beat, ������ �������� pulse.
- ���� `mood.dark > 0.7`, �������� �������� happy-������.
- ���� `bpm > 150`, �� ������ ������� ����� ����������� ������� ��������, ����� ����� ���������� ���.
- ���� `overallConfidence < 0.6`, �������� ������� beat-reactive ���������� ��� ������� ���������.

### ������ ��� �����, ��� "����� LLM ���� ���������"

LLM ������ �������� �������������� �������, �� ����� ����������� ������ ������������� � �����. ������ �������� ������ ��������� �� ������������, � LLM ������ ������, ����� ���������� �������� �������� �� ��� ��������.

## 9. ������-�������� ��� LLM

����� ������� ��������:

- ������� ������ JSON.
- ������������ ������ ������� �� ��������.
- �� ��������� �������������� ����.
- ��� ������� � ��������.
- �� ����� N �����.
- �� ����� M �������� ����� ������������.
- ������ ���� ������ ����� �������� ����: background, rhythm, accent, texture, text, transition.
- ���� confidence ������, ������������ conservative mode.

������ ��������� ���������� ��� ����������:

```text
You are a visual project planner. Use the supplied track analysis and effect catalog.
Return a valid project JSON only. Do not invent unavailable effects or parameters.
Synchronize major visual changes to section starts and downbeats. Use beats for short accents.
Keep the project renderable under the supplied complexity budget.
```

## 10. UX ����

### ���������� � `/new`

������ `������������� ������` ��������� � `/new`. ��� ������������ ������ ��� ���������� �������:

- ������� �������� ������� - ����������� ���������;
- ����� ������� ������������ � ����� ��������� ������������;
- ������������ �����������, ���� ������ ��������� � account id;
- ������������ �� �������� ������� �����;

���� ������� �������� - ��������, system audio/display audio ��� ������ ������, ������ �� ���������� ��� ���������� disabled-��������� � ����������: \"�������� ����� �������� ����������\".

### ��������� ������

������� ��������� pipeline:

1. ��������� ������� �����.
2. ���� � ������� ��� ���� ����/������ ���������, �������� confirm: ��������� ������� ������� ������ ������ `/new`, ��������� ����������.
3. ��������� ��������� audio analysis job.
4. ��������� � LLM ������ `track_analysis.json`, ������� ��������, schema � style intent.
5. ��������������� JSON-������.
6. �������� ������� ���� � ���������� ��������� �� ���������������.
7. ��������� ������� usage ������ ����� ��������� LLM-������� ��� ����� �������� ��������� - ��� ����� ������ ��������.

������������ �� �������� ������: ������� usage ����� ��������� ������ LLM, ���� ���� validator ����� ���� repair. ���� LLM API ���� �� ������, ����� �� ���������.

### ������ ������� ����������

����� �������� ����� ���������� ����:

- "Analyze track and generate project".
- �������: decoding, structure analysis, local audio hints, generating project, validating.
- ������������� style intent: Auto, Minimal, Energetic, Cinematic, Glitch, Ambient.
- ����� ������: "�������� N ��������� �������".
- Disabled state ��� ���������� ������: "������� ����� ��������� ��������".

### ��� �������� ����� ���������

- ������� ����������: "����� 124 BPM, 7 ������, ������� energy �� 0:48 � 1:36".
- ������ ������� ������.
- Timeline markers: sections/events.
- ����������� ��������� ��� ������� ������ � ������ ������������� ������.

### Replace-���������

��������� ������� � `/new` - ��� �� merge, � replace:

- ������� ������� generated/manual layers;
- �������� timeline layer layout � ���������������� ���������;
- �������� background/canvas/effect settings, ���� ��� ������ � ����� LLM;
- ��������� audio source, project id/session id, owner, upload metadata;
- ��������� auth/storage/quota state;
- �� ������� ����������� ���� �� media storage.

�������: merge ������� � ������ ������� ������ ��������� ��������������� � ��������� ���������. ���� ����� ����� merge-�����, ��� ����� ������ ��������� �������� ���� \"�������� AI-���� ������ ��������\".

## 10.1 ������� ������


����������� ������:

- ������� ��� ���� usage � ������ `(userId, feature, date)`.
- `feature = ai_project_generation`.
- `date` ������� � UTC, ����� �� ���� ������ ����� timezone.
- ��� ������� ������� ��������� `used < dailyLimit`.
- ��������� ������ ������������� ����� ��������� LLM response.
- ��� admin ����� ����� ��������� ����� ��� bypass.

������������� ������ �� �����:

| ��� ������������ | ����� |
|---|---:|
| Guest | 0 |
| Regular/free | 3 � ���� |
| Premium | 20 � ���� |
| Admin/tester | bypass ��� ������� ����� |

API ������ ���������� �������� ������:

```json
{
  "errorCode": "AI_GENERATION_DAILY_LIMIT_EXCEEDED",
  "message": "Daily AI project generation limit exceeded",
  "limit": 3,
  "used": 3,
  "resetAt": "2026-05-01T00:00:00.000Z"
}
```

�� frontend ��� ������������ ��� disabled-������ � �������� ����� ����� � ���. �� ���� ��������� audio analysis, ���� ����� ��� ��������.

## 11. �����

### �����������

- Beat/downbeat ������ ��������� � ������ � rubato, live drums, intro ��� �������.
- Section detection ����� ����������� ������� chorus/verse.
- Mood/genre API ����� ���� ������������ ��� �������.
- Stem separation ������� � �� ������ ����������� ������� UX.
- LLM ����� ������������� ������� ������� ������ ��� ����������.

### �����������

- ���� ��������� ����� "�������", ������������ ������ �������� �������.
- ����� �����/�������, ����� LLM ����� ������ ���������� �������.
- ������������ ������ ����� ������� ����� ���������� �����������, � �� ������ regenerate.

### ����������� � privacy

- �������� ����������������� ����� �� ������� API ������� ������ ��������� � policy/terms.
- ��� copyrighted audio ������ ��������� ��� ������������ stems ��� ���� ������������ ��� ������ ��������� ���������.
- Essentia AGPLv3 ������� ��������� ����������� �������� ����� ������������ �������������� � �������� �������.

## 12. ������ ��������� MVP

| ������� | ������ | ����� | ������ | ������� |
|---|---|---|---|---|
| Minimal local | librosa only + LLM | ������, ������ | ������ ���������, ��� mood | ������ �������� |
| Structure-first | allin1 + librosa + LLM | ������� �������������, ��� stems, ����� �� ������ ������ | semantic mood ��������������� | ������������� MVP |
| Structure + local hints | allin1 + librosa + ��������� ��������� + LLM | ������� ������ ����������� � ��������� | ����� ��������� ��������� | ������������� practical MVP |
| Structure + external tags | allin1 + librosa + Cyanite + LLM | ������ mood/genre | �������� ����� �� ������� API | �� �������� ��� ������� ������� |
| Deep self-hosted | allin1 + librosa + Demucs + LLM | ������ �������� ������������ | ������/�����, stems ��� scope | �� ������ ������ |
| Vendor workflow | Music.ai/������ API + LLM | ������ ��������� | lock-in, ����, privacy | �� �������� ��� ������� ������� |

## 13. ������������� ���� ���������

### ��� 1. ������������ ������

- ������������� `track_analysis.json`.
- ������������� `effects_catalog.json` ��� LLM.
- ������������� JSON-����� �������, ������� ����� ������������ �������������.

### ��� 2. Offline prototype

- �� 20-30 ������ ������ �������� `allin1` + `librosa`.
- ������ ��������� �������� beats/sections/events.
- ��������� golden examples: track -> analysis -> generated project.

### ��� 3. LLM planner ��� UI

- ������� prompt/evaluator �������������, ���� ��� ����������.
- ���������, ��� LLM ��������� ���������� �������� ������.
- �������� deterministic repair/validation ����.

### ��� 4. Product MVP

- Async analysis job.
- ������ `������������� ������` � `/new`, ������� ������ ��� audio file source.
- Replace �������� ������� ������ `/new` � ����������� ����������.
- ������� usage limit �� ������������.
- ���������� ���������� ��� �������� ������� ����� ���������.
- Regenerate � 3-5 style intents.

### ��� 5. ��������� ����� MVP

- �������� ��������� semantic hints.
- �������� ������� ���������/undo, ���� replace �������� ������� �������.
- �������� ������� ������� ������: calmer, more energetic, fewer layers, stronger beat sync.
- ��������� � self-hosted deep analysis ������ ���� ������� ��������� �������� ��������.

## 14. �������� ������������

��� ������� ��������� ����������� ���������: `allin1` ��� ����������� ���������, `librosa` ��� ����������� �����������, ��������� semantic hints ������ �������� audio tagging � ������� LLM-planner ������ ���������������� JSON.

������ ������������ ������ ���������/JSON-�������� ��� LLM. Demucs, Basic Pitch, Cyanite � Music.ai �� ������ � ������ ������. ����� ������ ���������� ����� - �������� ����� ��������� �������� �����, ��������� ������������ ���������, �������� �������� � ������������ ��������, ������� LLM ������� �������.

## 15. ���������

- All-In-One Music Structure Analyzer: https://github.com/mir-aidj/all-in-one
- librosa documentation: https://librosa.org/doc/latest/index.html
- Essentia documentation: https://essentia.upf.edu/documentation.html
- madmom downbeat tracking documentation: https://madmom.readthedocs.io/en/v0.16/modules/features/downbeats.html
- Cyanite Audio Analysis V6 classifier docs: https://api-docs.cyanite.ai/docs/audio-analysis-v6-classifier/
- Music.ai API reference: https://music.ai/docs/api/reference
- Demucs GitHub repository: https://github.com/facebookresearch/demucs
- Spleeter GitHub repository: https://github.com/deezer/spleeter
- Basic Pitch GitHub repository: https://github.com/spotify/basic-pitch
- MERT paper page: https://huggingface.co/papers/2306.00107
