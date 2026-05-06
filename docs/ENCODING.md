?# Encoding Rules (UTF-8)

Updated: 2026-04-17

To avoid broken Russian text (`�...` / `????`) in UI:

1. Repository text files must be UTF-8.
2. Do not recode files through legacy code pages (CP1251/Windows-1252).
3. Prefer `apply_patch` for edits.
4. If using PowerShell file write operations, always set UTF-8 explicitly:
   - `Set-Content -Encoding utf8`
   - `Out-File -Encoding utf8`
5. Keep translations in `frontend/src/i18n/index.tsx` in UTF-8 only.
6. Add Russian strings as normal readable Cyrillic text.
7. NEVER encode Russian translations as `\uXXXX` escapes unless the user explicitly asks for that format.

Project guardrail:
- `.editorconfig` enforces `charset = utf-8` for source/docs files.

## i18n Edit Checklist (RU)

When editing `frontend/src/i18n/index.tsx`:

1. Edit RU values directly in Cyrillic.
2. Do not run conversions through CP1251 or other legacy encodings.
3. Do not use replacement scripts that rewrite full file encoding unless strictly necessary.
4. If PowerShell write is required, force UTF-8 explicitly.
5. After edit, verify the new RU keys are readable in-file (not `????` and not mojibake).
6. Build frontend (`npm --prefix frontend run build`) to catch accidental syntax damage.
