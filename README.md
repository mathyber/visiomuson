# visiomuson

## Email Verification Requirement

- While `emailVerified = false`, a regular user is limited to profile and account actions (including resend verification email).
- Admin users (`role = admin`) are not blocked by unverified email status.
- Enforcement is done on backend via `requireVerifiedEmail` and mirrored on frontend via route/tab guards.

## Storage Quota Policy

- Per-user media quota includes:
  - project media (`audio`, uploaded images, project thumbnails)
  - custom fonts uploaded by the user (private, per-user font library)
- Quota is configured by admin in `Admin -> Storage Policy` (API: `GET/PUT/POST rollback /api/admin/storage-policy`).
- ENV cap for maximum value: `MAX_STORAGE_BYTES_PER_USER`.
- User-facing visibility:
  - profile storage block (`/app?tab=profile`) with usage breakdown
  - top warning banner when usage is near/exceeds configured threshold

## Demo Projects (Admin-curated)

- Legacy public demo route `/projects/demo` is removed.
- Public demo catalog is available at `/demo-projects`.
- Admin can publish/unpublish any project to this catalog from editor top bar (`D+` / `D-`).
- Any user (including guest) can open demo project via `/demo-projects/:demoProjectId` and edit it.
- Save behavior:
  - non-admin: save creates personal copy (same UX as former demo flow),
  - admin: save updates the source demo project directly.