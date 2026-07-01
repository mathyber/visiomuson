# Идеи для новых эффектов

Бэклог кандидатов на новые `effect` (`shared/effects/`, регистрируются в `EFFECT_REGISTRY`).
Не задачи в работе — просто список, чтобы не забыть. Как реализовывать — см. `docs/EFFECTS_GUIDE.md`.

## Уже есть (для справки, чтобы не дублировать)

`waveform`, `neongrid`, `hypnovortex`, `colorsmoke`, `fire`, `tunnelribbons`, `audiofields`,
`aurorabloom`, `neonorbital`, `heartpulse`, `pulsehalo`, `beatgradientmirror`, `paletteblink`,
`snow`, `randomshapes`, `laserfan`, `laserbeams`, `prismcurtain`, `mandala`, `lightning`, `clouds`,
`rain`.

## Кандидаты

1. **Shockwave / концентрические кольца** — расширяющиеся кольца от центра на бит (не свечение, как `pulsehalo`, а именно кольца-разряды).
2. **Glitch / VHS / RGB-split** — цифровой шум, сдвиг каналов, для glitch-hop/electronic.
3. **Fireworks / confetti burst** — частицы, разлетающиеся на бит, для праздничных/поп треков.
4. **Strobe / flash** — полноэкранная вспышка на дроп, "клубный" эффект.
5. **Starfield / warp** — звёзды, летящие на камеру (synthwave/ambient).
6. **Kaleidoscope** — зеркальное дробление изображения/генеративной сцены.

## Реализовано

- **Rain** (`rain`, `shared/effects/RainEffect.ts`) — косые падающие капли (слант управляется treble/energy аудио + crossing-детекторы), всплески у нижней границы слоя с разлетающимися брызгами.

> Отклонено: `GradientFlip` (переворот вертикального градиента палитры на бас-кик) — признан переломанным аналогом уже существующего "зеркального градиента" (`beatgradientmirror`), файл удалён.
