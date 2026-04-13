# Encoding Rules (UTF-8)

Updated: 2026-04-13

To avoid broken Russian text (`Р...` / `Pu...`) in UI:

1. Repository text files must be UTF-8.
2. Do not recode files through legacy code pages (CP1251/Windows-1252).
3. Prefer `apply_patch` for edits.
4. If using PowerShell file write operations, always set UTF-8 explicitly:
   - `Set-Content -Encoding utf8`
   - `Out-File -Encoding utf8`
5. Keep translations in `frontend/src/i18n/index.tsx` in UTF-8 only.

Project guardrail:
- `.editorconfig` enforces `charset = utf-8` for source/docs files.
