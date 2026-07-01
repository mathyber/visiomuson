# Идеи для новых эффектов

Бэклог кандидатов на новые `effect` (`shared/effects/`, регистрируются в `EFFECT_REGISTRY`).
Не задачи в работе — просто список, чтобы не забыть. Как реализовывать — см. `docs/EFFECTS_GUIDE.md`.

## Уже есть (для справки, чтобы не дублировать)

`waveform`, `neongrid`, `hypnovortex`, `colorsmoke`, `fire`, `tunnelribbons`, `audiofields`,
`aurorabloom`, `neonorbital`, `heartpulse`, `pulsehalo`, `beatgradientmirror`, `paletteblink`,
`snow`, `randomshapes`, `laserfan`, `laserbeams`, `prismcurtain`, `mandala`, `lightning`, `clouds`,
`rain`, `shockwave`, `glitch`, `starfield`, `flyingribbons`.

## Кандидаты

1. **Fireworks / confetti burst** — частицы, разлетающиеся на бит, для праздничных/поп треков.
2. **Strobe / flash** — полноэкранная вспышка на дроп, "клубный" эффект.
3. **Kaleidoscope** — зеркальное дробление изображения/генеративной сцены.

## Реализовано

- **Rain** (`rain`, `shared/effects/RainEffect.ts`) — косые падающие капли (слант управляется treble/energy аудио + crossing-детекторы), всплески у нижней границы слоя с разлетающимися брызгами.
- **Shockwave** (`shockwave`, `shared/effects/ShockwaveEffect.ts`) — концентрические кольца-разряды, расходящиеся от центра на каждый rising-edge crossing-детектора (несколько колец со сдвигом по времени `staggerSec`), плюс короткая вспышка в центре.
- **Glitch / VHS** (`glitch`, `shared/effects/GlitchEffect.ts`) — рваные цветные полосы с хроматической аберрацией (красный/голубой фринж по краям), сканлайны и мерцающий чёрно-белый статик-шум; полосы фонового уровня спавнятся постоянно + резкий всплеск на crossing-хитах. Задуман как оверлейный слой (сверху композиции с blend mode типа `screen`/`difference`), а не самостоятельная сцена.
- **Starfield / Warp** (`starfield`, `shared/effects/StarfieldEffect.ts`) — звёзды летят из центра камеры наружу (псевдо-3D проекция по глубине `z`), крейсерская скорость реагирует на `energySmoothed`, "прыжок в гиперпространство" (кратковременный скачок скорости + удлинение шлейфов) на rising-edge crossing-детектора.
- **Infinite Ribbons** (бывш. Flying Ribbons; `flyingribbons`, `shared/effects/FlyingRibbonsEffect.ts`) — направление и цвет каждой ленты фиксированы, геометрия сэмплится каждый кадр по всему диапазону глубины от камеры (`Z_NEAR`) до точки схода (`Z_MAX`, лог-развёртка) — сама лента визуально бесконечна и никогда не спавнится/не сбрасывается. "Полёт" — это бегущий по длине ленты импульс яркости (`scrollPhase`, зациклен по модулю 1), скорость которого реагирует на `audioSpeedBoost`. Параметры `pulseSpeed`/`pulseOnHits`/`pulseBoost` (crossing-триггер, скачок яркости/скорости на удар) убраны — эффект от них был визуально незаметен на фоне перспективного затемнения дальней части ленты, только зря захламляли UI.

> Отклонено: `GradientFlip` (переворот вертикального градиента палитры на бас-кик) — признан переломанным аналогом уже существующего "зеркального градиента" (`beatgradientmirror`), файл удалён.
