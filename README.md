# Visiomuson

A browser-based editor for audio-reactive music videos. Load a track, stack visual layers
(spectrums, effects, 3D scenes, text, images, shapes, subtitles) that react to the music, and
export a video. All rendering and export happen client-side in the browser.

> **Status: archived.** The hosted service has been shut down and the project is no longer
> maintained. The code is published as-is under the MIT license. Issues and pull requests are
> not being monitored.

![Editor](frontend/public/screenshots/guide/en/project/project.png)

## Features

- **Layers.** Spectrum, effect, 3D (three.js), text, image/GIF, shape and subtitle layers. Each
  layer has its own transform, blend mode, timeline segments and processing chain (crop, pulse,
  warp, motion, post-FX).
- **Audio analysis.** FFT bands, octave bands, beat detection and BPM, spectral descriptors and
  crossing detectors drive the visuals in real time.
- **Audio sources.** File upload, microphone, or tab/system audio capture.
- **Export.** Offline video render with WebCodecs in a Web Worker (MP4/WebM), plus live
  recording.
- **Accounts and projects.** Projects, audio library, custom fonts, layer templates, demo
  project catalog and an admin panel.
- **AI effects.** Generates custom effect code with an LLM (OpenAI, Anthropic,
  DeepSeek or xAI) and runs it in a QuickJS sandbox.
- **UI.** English and Russian, light and dark themes, built-in guide page.

## Stack

| Part     | Technology                                                    |
|----------|---------------------------------------------------------------|
| Frontend | React 19, TypeScript, Vite, Canvas 2D, three.js, WebCodecs, Meyda |
| Backend  | Node.js, Fastify, SQLite (better-sqlite3 + Drizzle ORM)       |

## Running locally

Requires Node.js 24.

```bash
npm install
npm --prefix frontend install
npm --prefix backend install

cp backend/.env.example backend/.env

npm run dev:all
```

The frontend runs at <http://localhost:43117> and the API at <http://localhost:43119>. Vite
proxies `/api/*` to the backend. Database migrations run automatically when the backend starts.
The SQLite database and uploads are stored in `backend/data/`.

**Production build:**

```bash
npm run build:all
NODE_ENV=production npm start
```

In production the backend also serves the built frontend.

## Configuration

Backend settings live in `backend/.env`; see [`backend/.env.example`](backend/.env.example) for
the full list. Without the optional settings, the app still works with these limits:

| Setting                         | Without it                                                    |
|---------------------------------|---------------------------------------------------------------|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Generated at startup in dev. **Required** in production. |
| `SMTP_*`                        | In dev, emails (verification, password reset) are printed to the backend console. In production, sending fails. |
| `TURNSTILE_SECRET_KEY` / `VITE_TURNSTILE_SITE_KEY` | Cloudflare's always-pass test keys are used in dev. Real keys are required in production. |
| AI provider keys                | AI effects are disabled. Keys can also be set later in the admin panel. |

The legal pages show placeholder operator details. To fill them in, set
`VITE_LEGAL_OPERATOR_NAME`, `VITE_LEGAL_CONTACT_EMAIL`, `VITE_LEGAL_SECURITY_EMAIL` and
`VITE_CREDITS_CONTACT_EMAIL` when building the frontend.

**Admin access.** There is no bootstrap for the first admin. Register an account, then promote it
in the database:

```bash
sqlite3 backend/data/db.sqlite "UPDATE users SET role = 'admin' WHERE email = 'you@example.com';"
```

## Documentation

- [docs/ONBOARDING.md](docs/ONBOARDING.md): architecture and the two rendering paths (live
  preview vs. offline export)
- [docs/CURRENT_FUNCTIONALITY.md](docs/CURRENT_FUNCTIONALITY.md): full feature and API reference
- [docs/EFFECTS_GUIDE.md](docs/EFFECTS_GUIDE.md): how effects and spectrums are built and
  registered
- [docs/LAYERS_CONCEPT.ru.md](docs/LAYERS_CONCEPT.ru.md): the layer model
- [CLAUDE.md](CLAUDE.md): implementation notes for adding layer fields and effects

Most documentation is in Russian.

## Demo audio

[`frontend/public/demo.mp3`](frontend/public/demo.mp3) is an original, unreleased track composed
by the project author, **Laritovski**. All rights to the track are reserved, and it is **not**
covered by the MIT license. It may be used only as demo audio inside Visiomuson and its forks.
Extracting it, or using or redistributing it separately from the project, is not permitted.

## License

[MIT](LICENSE)
