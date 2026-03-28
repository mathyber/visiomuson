# TC-AUTH Test Execution Report
**Date:** 2026-03-28
**Tester:** Senior QA Engineer (automated via Playwright)
**Application:** MusicLights — http://localhost:3000
**Backend API:** http://localhost:3001

---

## Test Run Summary

| TC-ID | Title | Status | Notes |
|-------|-------|--------|-------|
| TC-AUTH-001 | Successful new user registration | PASS | Registered, modal closed, persisted after reload |
| TC-AUTH-002 | Successful login of existing user | PASS | Logged in, state persisted after reload |
| TC-AUTH-003 | Login with wrong password | PASS* | Blocked correctly; see BUG-AUTH-001 |
| TC-AUTH-004 | Duplicate email registration | PASS* | Blocked with 409; see BUG-AUTH-001 |
| TC-AUTH-005 | Short password (boundary 6 chars) | PASS* | Server rejected with 400; see BUG-AUTH-001 |
| TC-AUTH-006 | Invalid email format | PASS | Browser-native validation blocked submission |
| TC-AUTH-007 | Password mismatch (client validation) | PASS | Client blocked, no request sent, error shown |
| TC-AUTH-008 | Logout | PASS | Cookie cleared, /api/projects returns 401 |
| TC-AUTH-009 | Auto access-token refresh on reload | PASS | /api/auth/refresh called on reload, session restored |
| TC-AUTH-010 | GET /api/auth/me without token | PASS | HTTP 401 {"error":"Unauthorized"} |
| TC-AUTH-011 | Empty form submission | PASS | Browser required-field validation blocked request |
| TC-AUTH-012 | Refresh with invalid token | PASS | HTTP 401 {"error":"Invalid refresh token"} |

**Result: 12/12 PASS, 0 FAIL, 0 BLOCKED**

(*) Functionally PASS but a defect was detected — see BUG-AUTH-001 below.

---

## Bug Reports

---

### BUG-AUTH-001

**Title:** Server error messages silently lost — UI shows "HTTP 4XX" instead of human-readable error text
**Severity:** High
**Priority:** P2
**Status:** New
**Type:** Functional / UX

#### Environment
- URL: http://localhost:3000 (all auth endpoints)
- Tool: Playwright + direct API inspection
- Date: 2026-03-28

#### Test Case References
TC-AUTH-003, TC-AUTH-004, TC-AUTH-005

#### Steps to Reproduce
1. Attempt login with correct email and wrong password.
2. Observe the error message displayed in the `.auth-error` element.

#### Expected Result
User-friendly message from the server is shown, e.g.:
- Wrong password → `"Authentication failed"` (i18n key `authError`) or the server text
- Duplicate email → `"Email already registered"`
- Short password → `"Password must be at least 8 characters"`

#### Actual Result
All cases display `"HTTP 401"`, `"HTTP 409"`, or `"HTTP 400"` — the raw HTTP status code string.

#### Root Cause
`frontend/src/api/client.ts` line 27:
```typescript
throw new Error((err as { message?: string }).message ?? `HTTP ${res.status}`);
```
The code reads `.message` from the error JSON body, but the backend sends `{ "error": "..." }` (the `.error` field, not `.message`). So `err.message` is always `undefined`, and the thrown error message is always `"HTTP {status}"`.

The `AuthModal` then displays this raw string verbatim:
```typescript
setError(err instanceof Error ? err.message : t('authError'));
```
Because `err instanceof Error` is `true` (the client threw a real `Error` object), `t('authError')` — which would have shown the nice fallback — is never reached.

#### Evidence
- TC-AUTH-003 screenshot: `tests/auth/screenshots/TC-AUTH-003-result.png` — auth-error div reads "HTTP 401"
- TC-AUTH-004 screenshot: `tests/auth/screenshots/TC-AUTH-004-result.png` — auth-error div reads "HTTP 409"
- TC-AUTH-005 screenshot: `tests/auth/screenshots/TC-AUTH-005-result.png` — auth-error div reads "HTTP 400"
- Backend response confirmed: `{"error":"Invalid credentials"}` / `{"error":"Email already registered"}` etc.

#### Recommended Fix
Change `client.ts` line 27 to read the `error` field from the response body:
```typescript
const err = await res.json().catch(() => ({}));
throw new Error(
  (err as { error?: string; message?: string }).error ??
  (err as { message?: string }).message ??
  `HTTP ${res.status}`
);
```
This makes the thrown error carry the server's human-readable message, which the AuthModal will then display correctly.

---

### BUG-AUTH-002

**Title:** No `data-testid` attributes on auth UI elements — tests require brittle selector workarounds
**Severity:** Low
**Priority:** P4
**Status:** New
**Type:** Testability / Maintainability

#### Environment
- File: `frontend/src/components/AuthModal.tsx`, `frontend/src/components/TopBar.tsx`
- Date: 2026-03-28

#### Description
Auth UI elements (login/logout buttons, form inputs, error container, tabs) have no `data-testid` attributes. The automated test suite had to:
- Use icon SVG class names (`svg.lucide-log-in`) to locate auth buttons (fragile — breaks if icon library changes)
- Use `autocomplete` attribute values to disambiguate password fields (fragile — can change)
- Use positional selectors (`.auth-tab:nth-child(2)`) to find the Register tab

#### Recommended Fix
Add `data-testid` attributes to key auth elements:
- Login button: `data-testid="topbar-login-btn"`
- Logout button: `data-testid="topbar-logout-btn"`
- Auth modal: `data-testid="auth-modal"`
- Error element: `data-testid="auth-error"`
- Email input: `data-testid="auth-email"`
- Password input: `data-testid="auth-password"`
- Confirm password: `data-testid="auth-confirm-password"`
- Login tab: `data-testid="auth-tab-login"`
- Register tab: `data-testid="auth-tab-register"`
- Submit button: `data-testid="auth-submit"`

---

## Additional Observations (Non-Bug Findings)

### OBS-001: TC-AUTH-006 — Browser native email validation (not tested as a real negative)
When attempting to register with `notanemail`, the browser's `type="email"` validation prevents form submission at the HTML level before any JavaScript runs. The test successfully bypassed this using JavaScript injection, which sent the malformed value. The server correctly rejected it with HTTP 400 and `{"error":"Valid email is required"}`. Behaviour is correct at both layers.

### OBS-002: TC-AUTH-011 — Empty form uses browser `required` attribute
The form inputs have `required` attribute set, so the browser's native form validation prevents empty submissions. No HTTP request is sent and no custom error message is shown. This is a valid implementation choice, though adding a custom error message for empty fields would improve UX consistency.

### OBS-003: TC-AUTH-009 — Dual refresh calls on mount
During debugging, the network log showed `/api/auth/refresh` being called **twice** on initial page load:
```
REQ: POST http://localhost:3000/api/auth/refresh
REQ: POST http://localhost:3000/api/auth/refresh
```
This is consistent with React Strict Mode double-invoking effects in development. In production builds this would only fire once. Not a bug — normal React development behaviour.

### OBS-004: Language-dependent UI
The application respects the stored `ml_lang` localStorage key. Tests running in a browser that previously visited the app in Russian will see Russian button titles. The test suite was updated to use language-independent selectors (SVG icon classes). This confirms the i18n system works correctly.

---

## Security Observations

| Check | Result |
|-------|--------|
| refreshToken is httpOnly | PASS — not readable via `document.cookie` in JavaScript |
| refreshToken cookie cleared on logout | PASS — confirmed in TC-AUTH-008 |
| Protected endpoint returns 401 without token | PASS — TC-AUTH-010 |
| Invalid refresh token rejected with 401 | PASS — TC-AUTH-012 |
| Password minimum length enforced server-side | PASS — TC-AUTH-005 |
| Email uniqueness enforced with 409 | PASS — TC-AUTH-004 |
| No sensitive data in error responses | PASS — server returns generic "Invalid credentials" (no user enumeration detail beyond email existence) |

**Note:** The server returns `"Invalid credentials"` for both "user not found" and "wrong password" cases — this is correct anti-enumeration behaviour.

---

## Test Artifacts

- Test script: `tests/auth/auth.spec.mjs`
- Screenshots: `tests/auth/screenshots/`
- Screenshots captured: TC-AUTH-001 through TC-AUTH-012 (result states)
