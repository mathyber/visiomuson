# Adding Built-in Fonts

Built-in fonts are served from `/public/fonts/` and loaded via the `FontFace` API.
They work in both the main thread (display canvas) and the recording worker (OffscreenCanvas), so video exports use the correct font.

## Currently configured built-in fonts

| Font | File |
|------|------|
| Bebas Neue | `BebasNeue-Regular.woff2` |
| Oswald | `Oswald-Regular.woff2` |
| Montserrat | `Montserrat-Regular.woff2` |

> **Note:** font files are not included in the repo. Download them (see links below) and place them in `frontend/public/fonts/`.

## Download links

- **Bebas Neue** вЂ” https://fonts.google.com/specimen/Bebas+Neue в†’ Download family в†’ extract `BebasNeue-Regular.ttf`, convert to woff2 (or find a pre-built woff2)
- **Oswald** вЂ” https://fonts.google.com/specimen/Oswald в†’ Download family в†’ `Oswald-Regular.ttf`
- **Montserrat** вЂ” https://fonts.google.com/specimen/Montserrat в†’ Download family в†’ `Montserrat-Regular.ttf`

### TTF в†’ WOFF2 conversion

```bash
# Option 1: fonttools (Python)
pip install fonttools brotli
fonttools convert MyFont-Regular.ttf --output MyFont-Regular.woff2

# Option 2: online tools
# https://cloudconvert.com/ttf-to-woff2
```

## Adding a new built-in font

1. Add an entry to the `FONTS` array in `frontend/src/visualizer/fonts.ts`:

```typescript
{ label: 'My Font', family: 'My Font', source: 'builtin', builtinFile: 'MyFont-Regular.woff2' },
```

2. Place `MyFont-Regular.woff2` in `frontend/public/fonts/`.

That's it. The font will appear in the **Built-in** group of the font selector and will work correctly in both live preview and video export.
