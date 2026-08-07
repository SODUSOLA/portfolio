# Portfolio — Oluwasemilore Odusola

Personal site for a fullstack software engineer in Lagos. Single-page overview
plus a case-study page per project.

**Stack:** React 19 · TypeScript · Vite · Tailwind CSS v4 — no UI framework,
no animation library, no router dependency.

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script              | What it does                                        |
| ------------------- | --------------------------------------------------- |
| `npm run dev`       | Dev server with HMR                                  |
| `npm run build`     | Typecheck, then production build into `dist/`        |
| `npm run preview`   | Serve the built output locally                       |
| `npm run typecheck` | `tsc` only                                           |
| `npm run lint`      | oxlint over `src/`                                   |
| `npm run fonts`     | Re-download the self-hosted webfonts (needs Python)  |
| `npm run og`        | Regenerate `public/og.png` (needs Python + Pillow)   |

## Editing content

Everything that reads as content lives in two places — no need to touch
components:

- **`src/config/site.ts`** — name, role, contact details, social links, the
  canonical `url`, and `resumeUrl`.
- **`src/data/`** — `projects.ts`, `skills.ts`, `timeline.ts`.

### Adding a project

Append an entry to `projects` in `src/data/projects.ts`. It automatically gets:

- a row in the work index on the home page,
- a case study at `/work/<id>`,
- an entry in the command palette,
- a `sitemap.xml` URL at build time.

`category` values drive the filter chips. A category is only shown as a chip
once two or more projects share it, so one-off tags stay out of the UI.

### Turning on the resume button

`site.resumeUrl` is `null`, so the download button doesn't render at all —
the site never ships a link that 404s. Drop a PDF into `public/` and set:

```ts
resumeUrl: "/resume.pdf",
```

### Before deploying

Set `site.url` to the real domain. It feeds canonical URLs, Open Graph tags and
the sitemap. The absolute URLs in `index.html` (`og:url`, `og:image`,
`twitter:image`) and `public/robots.txt` need the same value.

## How it's put together

**Theming.** `src/index.css` defines one set of raw colour values per theme and
maps them into Tailwind tokens, so `[data-theme]` re-themes the site with no
`dark:` variants anywhere. An inline script in `index.html` applies the stored
or system theme before first paint, so there's no flash of the wrong theme.

**Routing.** `src/lib/router.ts` and `src/components/Router.tsx` are a ~100-line
`pushState` router: three route patterns, no data loading, no nested layouts.
`vercel.json` and `public/_redirects` provide the SPA fallback for Vercel and
Netlify respectively.

**Motion.** One entrance — `.reveal` in CSS, toggled by an IntersectionObserver
in `src/components/ui/Reveal.tsx`. Because the transition lives in CSS,
`prefers-reduced-motion` disables it without any JS branching.

**Fonts** are self-hosted in `public/fonts/` (Instrument Serif, Inter,
JetBrains Mono), so there's no render-blocking request to a third-party origin.
`scripts/fonts.py` regenerates them and `src/styles/fonts.css`; don't edit that
file by hand.

**Command palette.** `⌘K` / `Ctrl-K` — jumps to sections and projects, toggles
the theme, copies the email address.

## Accessibility

Skip link, visible focus rings on a 2px accent outline, semantic landmarks,
`aria-current` on the active nav item, accessible names on every icon-only
control, and an `aria-activedescendant` listbox in the command palette. All
foreground/background pairs meet WCAG AA (4.5:1) in both themes.
