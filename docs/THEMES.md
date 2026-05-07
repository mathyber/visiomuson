?# Добавление новой темы

## Как устроена система тем

Тема — это набор CSS-переменных, применяемых через атрибут `data-theme` на элементе `<html>`.
Выбранная тема сохраняется в `localStorage` под ключом `ml_theme` и восстанавливается при перезагрузке.

Ключевые файлы:

| Файл | Роль |
|---|---|
| `frontend/src/theme.ts` | Тип `Theme`, список `THEMES`, хук `useTheme()`, инициализация |
| `frontend/src/styles.css` | CSS-переменные для каждой темы (`[data-theme="..."]`) |
| `frontend/src/i18n/index.tsx` | Названия тем на EN и RU |
| `frontend/src/components/TopBar.tsx` | Выпадалка в шестерёнке — читает `THEMES`, рендерит `<option>` автоматически |

## Шаги для добавления новой темы

### 1. Зарегистрировать тему в `frontend/src/theme.ts`

```ts
export const THEMES = ['standard', 'light', 'ultra-black', 'my-theme'] as const;
```

Тип `Theme` выводится из этого массива автоматически — больше ничего менять в этом файле не нужно.

### 2. Добавить CSS-переменные в `frontend/src/styles.css`

Найди блок `[data-theme="ultra-black"]` и добавь свой блок после него:

```css
[data-theme="my-theme"] {
  --bg: #1a1a2e;
  --surface: #16213e;
  --surface2: #0f3460;
  --accent: #e94560;
  --gradient-secondary: #ff6b35;
  --gradient: linear-gradient(90deg, var(--accent), var(--gradient-secondary));
  --accent-hover: #ff6b9d;
  --accent-dim: rgba(233, 69, 96, 0.18);
  --text: #eaeaea;
  --text-dim: #8888aa;
  --danger: #ff4466;
  --border: #1e2a4a;
  --border-strong: #2e4a7a;
}
```

Переменные, которые **обязательно** нужно переопределить:

| Переменная | Что задаёт |
|---|---|
| `--bg` | Основной фон приложения |
| `--surface` | Фон панелей, дропдаунов |
| `--surface2` | Фон кнопок, инпутов, селектов |
| `--accent` | Основной акцентный цвет (рамки, иконки, слайдеры) |
| `--gradient-secondary` | Второй цвет градиента в логотипе и акцентах |
| `--gradient` | Сам градиент — обычно просто переписать шаблон |
| `--accent-hover` | Цвет при наведении на акцентные элементы |
| `--accent-dim` | Полупрозрачный акцент для фонов (hover-состояния кнопок) |
| `--text` | Основной цвет текста |
| `--text-dim` | Приглушённый текст (подписи, мета-информация) |
| `--danger` | Цвет ошибок и деструктивных действий |
| `--border` | Стандартная граница |
| `--border-strong` | Граница при hover и акцентных рамках |

Переменные `--control-h`, `--sidebar-left-w`, `--sidebar-right-w`, `--topbar-h` — размерные, тему не касаются.

### 3. Добавить переводы в `frontend/src/i18n/index.tsx`

В блок `en` (≈ строка 170) и `ru` (≈ строка 325):

```ts
// en
themeMyTheme: 'My Theme',

// ru
themeMyTheme: 'Моя тема',
```

### 4. Добавить метку в `TopBar.tsx`

В объект `themeLabels` внутри компонента `TopBar`:

```ts
const themeLabels: Record<Theme, string> = {
  'standard':    t('themeStandard'),
  'light':       t('themeLight'),
  'ultra-black': t('themeUltraBlack'),
  'my-theme':    t('themeMyTheme'),   // ← добавить
};
```

## Проверка

После добавления:

1. Выбери новую тему через шестерёнку в шапке.
2. Перезагрузи страницу — тема должна сохраниться.
3. Переключись между языками — название темы должно меняться.

## Текущие темы

| ID | Название | Характер |
|---|---|---|
| `standard` | Standard / Стандартная | Тёмно-серый фон, нeon-зелёный акцент |
| `light` | Light / Светлая | Светлый фон `#eee`, тёмный текст |
| `ultra-black` | Ultra Black / Ультра-чёрная | Чистый `#000`, высокий контраст |
