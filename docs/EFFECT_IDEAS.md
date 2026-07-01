# Идеи для новых эффектов

Бэклог кандидатов на новые `effect` (`shared/effects/`, регистрируются в `EFFECT_REGISTRY`).
Не задачи в работе — просто список, чтобы не забыть. Как реализовывать — см. `docs/EFFECTS_GUIDE.md`.

## Уже есть (для справки, чтобы не дублировать)

`waveform`, `neongrid`, `hypnovortex`, `colorsmoke`, `fire`, `tunnelribbons`, `audiofields`,
`aurorabloom`, `neonorbital`, `heartpulse`, `pulsehalo`, `beatgradientmirror`, `paletteblink`,
`snow`, `randomshapes`, `laserfan`, `laserbeams`, `prismcurtain`, `mandala`, `lightning`, `clouds`,
`rain`, `shockwave`, `glitch`, `starfield`, `flyingribbons`, `fireworks`.

## Кандидаты

1. **Kaleidoscope** — зеркальное дробление изображения/генеративной сцены.

## Реализовано

- **Rain** (`rain`, `shared/effects/RainEffect.ts`) — косые падающие капли (слант управляется treble/energy аудио + crossing-детекторы), всплески у нижней границы слоя с разлетающимися брызгами.
- **Shockwave** (`shockwave`, `shared/effects/ShockwaveEffect.ts`) — концентрические кольца-разряды, расходящиеся от центра на каждый rising-edge crossing-детектора (несколько колец со сдвигом по времени `staggerSec`), плюс короткая вспышка в центре.
- **Glitch / VHS** (`glitch`, `shared/effects/GlitchEffect.ts`) — рваные цветные полосы с хроматической аберрацией (красный/голубой фринж по краям), сканлайны и мерцающий чёрно-белый статик-шум; полосы фонового уровня спавнятся постоянно + резкий всплеск на crossing-хитах. Задуман как оверлейный слой (сверху композиции с blend mode типа `screen`/`difference`), а не самостоятельная сцена.
- **Starfield / Warp** (`starfield`, `shared/effects/StarfieldEffect.ts`) — звёзды летят из центра камеры наружу (псевдо-3D проекция по глубине `z`), крейсерская скорость реагирует на `energySmoothed`, "прыжок в гиперпространство" (кратковременный скачок скорости + удлинение шлейфов) на rising-edge crossing-детектора.
- **Infinite Ribbons** (бывш. Flying Ribbons; `flyingribbons`, `shared/effects/FlyingRibbonsEffect.ts`) — направление и цвет каждой ленты фиксированы, геометрия сэмплится каждый кадр по всему диапазону глубины от камеры (`Z_NEAR`) до точки схода (`Z_MAX`, лог-развёртка) — сама лента визуально бесконечна и никогда не спавнится/не сбрасывается. "Полёт" — это бегущий по длине ленты импульс яркости (`scrollPhase`, зациклен по модулю 1), скорость которого реагирует на `audioSpeedBoost`. Параметры `pulseSpeed`/`pulseOnHits`/`pulseBoost` (crossing-триггер, скачок яркости/скорости на удар) убраны — эффект от них был визуально незаметен на фоне перспективного затемнения дальней части ленты, только зря захламляли UI.
- **Fireworks** (`fireworks`, `shared/effects/FireworksEffect.ts`) — на rising-edge crossing-детектора запускается залп частиц из случайной точки в верхней части кадра: искры (`shape=0`, яркие, быстро гаснущие, с трейлом и `glow`) летят радиально с гравитацией и торможением, конфетти (`shape=1`, доля задаётся `confettiRatio`) — вращающиеся прямоугольники, падают медленнее и раскачиваются в стороны. `spreadDeg` управляет углом разлёта (360° = сферический взрыв, меньше — направленный фонтан вверх).

> Отклонено: `GradientFlip` (переворот вертикального градиента палитры на бас-кик) — признан переломанным аналогом уже существующего "зеркального градиента" (`beatgradientmirror`), файл удалён.
> Отклонено: "Strobe / flash" — уже существует как `paletteblink` ("Цветовое мигание"): полноэкранная вспышка на crossing-хит с настраиваемым стилем (solid/bars/checker/radial/gradient), длительностью (`holdMs`) и сменой цвета (`cycleColors`).
