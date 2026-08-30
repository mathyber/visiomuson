import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LandingAbout from '../src/components/LandingAbout.js';
import { LANGS } from '../src/i18n/index.js';

// Bakes LandingAbout's real markup into the built index.html/ru.html so crawlers that don't
// execute JS (Yandex, most AI-answer-engine bots) still see the landing copy. Safe because the
// app mounts via createRoot(...).render(...) (plain CSR, not hydrateRoot) — React just replaces
// #root's children on mount, so pre-seeded markup here causes no hydration-mismatch warnings.
// No JSX here so this can stay a plain .mts file instead of needing a .tsx extension.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');

const TARGETS: Record<typeof LANGS[number], string> = {
  en: 'index.html',
  ru: 'ru.html',
};

for (const lang of LANGS) {
  const file = path.join(distDir, TARGETS[lang]);
  if (!existsSync(file)) {
    console.warn(`[prerenderLanding] skipping missing ${file}`);
    continue;
  }

  const html = readFileSync(file, 'utf8');
  const markup = renderToStaticMarkup(createElement(LandingAbout, { lang }));
  const marker = '<div id="root"></div>';
  if (!html.includes(marker)) {
    console.warn(`[prerenderLanding] marker not found in ${file}, skipping`);
    continue;
  }

  writeFileSync(file, html.replace(marker, `<div id="root">${markup}</div>`), 'utf8');
  console.log(`[prerenderLanding] injected landing markup into ${TARGETS[lang]}`);
}
