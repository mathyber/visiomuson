# Идеи для новых эффектов

Бэклог кандидатов на новые `effect` (`shared/effects/`, регистрируются в `EFFECT_REGISTRY`).
Не задачи в работе — просто список, чтобы не забыть. Как реализовывать — см. `docs/EFFECTS_GUIDE.md`.

## Уже есть (для справки, чтобы не дублировать)

`waveform`, `neongrid`, `hypnovortex`, `colorsmoke`, `fire`, `tunnelribbons`, `audiofields`,
`aurorabloom`, `neonorbital`, `heartpulse`, `pulsehalo`, `beatgradientmirror`, `paletteblink`,
`snow`, `randomshapes`, `laserfan`, `laserbeams`, `prismcurtain`, `mandala`, `lightning`, `clouds`,
`rain`, `shockwave`.

## Кандидаты

1. **Glitch / VHS / RGB-split** — цифровой шум, сдвиг каналов, для glitch-hop/electronic.
2. **Fireworks / confetti burst** — частицы, разлетающиеся на бит, для праздничных/поп треков.
3. **Strobe / flash** — полноэкранная вспышка на дроп, "клубный" эффект.
4. **Starfield / warp** — звёзды, летящие на камеру (synthwave/ambient).
5. **Kaleidoscope** — зеркальное дробление изображения/генеративной сцены.

## Реализовано

- **Rain** (`rain`, `shared/effects/RainEffect.ts`) — косые падающие капли (слант управляется treble/energy аудио + crossing-детекторы), всплески у нижней границы слоя с разлетающимися брызгами.
- **Shockwave** (`shockwave`, `shared/effects/ShockwaveEffect.ts`) — концентрические кольца-разряды, расходящиеся от центра на каждый rising-edge crossing-детектора (несколько колец со сдвигом по времени `staggerSec`), плюс короткая вспышка в центре.

> Отклонено: `GradientFlip` (переворот вертикального градиента палитры на бас-кик) — признан переломанным аналогом уже существующего "зеркального градиента" (`beatgradientmirror`), файл удалён.
