# Oluwasemilore Odusola: Portfolio

A portfolio you can explore two ways, both fed by the same API. On tablets and desktops it opens on a 3D aquarium and lands on a Miro-style infinite canvas where every section is a frame. On phones, or if you prefer no 3D, you get a plain, fast, single-page view.

The canvas is inspired by whiteboard tools like Miro. The simple view follows the structure of the format based on Keep a Changelog and this project adheres to Semantic Versioning, with this site's own words and colours.

**Live site:** [sodusola-dev.vercel.app](https://sodusola-dev.vercel.app/)

**Author:** [Oluwasemilore Odusola](https://github.com/SODUSOLA) · [LinkedIn](https://linkedin.com/in/oluwasemilore-dev)

![Next.js 16](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-000000?logo=fastify&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)

![The canvas view: the hero in the centre, with the experience and achievements frames either side](docs/screenshots/canvas-view.png)

---

## Features

### Simple view (the no-3D page)

<img src="docs/screenshots/simple-view.png" width="320" alt="The simple view on a phone: initials in a circle, the name, headline and short bio, icon links and a Download CV button">

The default on phones, and a choice on desktops and tablets: the header's "3D view" link or the floating "Switch to canvas view" button switches between the two. A link to a changelog entry (`#v2-0-0`, `#unreleased`) also opens the simple view on desktops and tablets, after the welcome screen, so the link lands on that release. This lasts for that visit only and does not change the saved choice.

Its look follows [ouimet.info](https://ouimet.info): white and light grey bands, thin grey lines, blue links, grey tags and large light headings, with this site's own words. The colours live under `.simple-theme` in `globals.css`, so the canvas keeps its own. From the top:

- **Sticky header:** the name, links to each section, a Resume drop-down with both CVs, the colour theme control and "3D view" where the canvas is available. Below 1152px these sit behind a "Menu" button that works by keyboard and closes on Escape
- **Hero:** a round avatar of initials taken from the profile name, the name, headline, tagline, a short bio, interests, icon links (GitHub, LinkedIn, email, Medium) and a "Download CV" drop-down. Anything without real data yet (a `TODO` headline, empty interests, no Medium link) is left out
- **Projects:** a horizontal scroller of cards with previous and next buttons and arrow-key support; "See all" opens the same list into a grid
- **Experience:** a compact dated list of roles, each with its organisation and bullets
- **Skills:** grey tags grouped by category
- **Certifications:** a list with a small picture of each certificate; activating a picture opens the full image in a dialog that closes with Escape, its Close button or a click outside
- **Writing:** a bordered, striped list of posts, newest first, each with its date, a linked title, the platform it is on and, for a post about a project, that project's name
- **Follow-alongs:** a card per forked tutorial repo, with its tags, a description, a link to the original creator and one to my copy. The introduction above the cards is `FOLLOWALONGS_INTRO` in `components/simple/FollowAlongs.tsx`; it stays hidden while it is a `TODO`
- **Career Changelog:** the releases from `changelog.json`, written like release notes under a short note and the version rule, newest first, with the undated "Unreleased" entry on top. Each is a foldable block with its Added, Changed, Deprecated, Removed and Fixed lists (empty ones left out); Unreleased and the latest three start unfolded. Each heading links to its own address (`#v2-0-0`, `#unreleased`), which unfolds that entry, and "Copy link" copies it, or shows it to copy by hand where the browser will not
- **Guestbook:** the approved notes in a bordered, striped list, then the form to sign it. It is the same form as on the canvas (honeypot, Cloudflare Turnstile, notes held until approved) in a plainer dress, and its Turnstile box follows a light or dark theme chosen on the page
- **Contact:** email, LinkedIn and GitHub
- **Footer:** the copyright and name

A section with nothing to show is left out, along with its header link if it has one. The guestbook and contact sections are always there. Skills and Certifications have no header link.

CV drop-downs open on mouse hover, and on click, tap or keyboard. There is no track picker here: the page shows everything. The Kitchen is on the canvas view only.

### Canvas view (tablet and desktop)

Shown on screens at least 768px wide and 500px tall, which includes a phone asked for the desktop site.

- Zoomable, pannable board with the hero in the centre and each section as a frame around it
- Draggable frames, with "Reset layout" and "Reset view"
- Click a frame to zoom to it, click again to return to your previous view
- Minimap and a toolbar for the track filter
- A mini-browser window for outside links, with a GitHub repo preview
- Certificate thumbnails that open the full certificate on hover, focus or tap
- A Kitchen frame with the order ticket and the chef, plus two small games on the side (memory match and tic-tac-toe)
- Guestbook signing on the board

### Across both views

- **Welcome screen (tablets and larger):** every visit opens on a full-screen 3D aquarium where my name is spelled in glass tanks and my skills swim as fish. Swipe up, scroll or press Enter to go in. Phones skip it, and a 2D version takes over when WebGL is unavailable or reduced motion is on. The full details are in [docs/welcome-3d.md](docs/welcome-3d.md)
- **Track filter (canvas):** All, Backend or Data Science. It filters content, shows a per-track tagline, and dims off-track frames and flies the camera to the matching ones
- **Two resumes:** a Backend CV and a Data Science CV (PDFs in `apps/web/public/resumes/`)
- **Dark mode:** follows the system setting, with a separate canvas palette
- **Guestbook with moderation:** entries stay pending until approved
- **The Kitchen order ticket:** a visitor "cooks up" an idea (what, kind of product, stack, timeline, details, contact) and places an order. It is saved first, then a notification goes to the owner and a confirmation to the visitor through Resend. The chef, a small stickman, reacts to the form: idle, chopping while it is filled in, stirring while it is sent, and serving when the order is received

### Admin page (`/admin`)

This page is for the site owner only. Nothing on the site links to it and it asks search engines to stay away. The protection is the API, which requires an admin key (`ADMIN_KEY`) on every request. The page offers:

- **Guestbook notes:** the pending, approved and rejected lists, with Approve and Reject. A change can take about 30 seconds to show on the site
- **Orders:** the Kitchen's tickets by status (new, replied, closed). The visitor's email address opens your own mail app; the page sends nothing

---

## Tech stack

| Layer        | Choice                                                                    |
| ------------ | ------------------------------------------------------------------------- |
| Monorepo     | pnpm workspaces                                                           |
| Web          | Next.js 16, React 19, Tailwind CSS v4, React Flow (canvas)                |
| 3D welcome   | Three.js, loaded lazily as its own chunk                                  |
| API          | Node.js and TypeScript on Fastify (helmet, CORS, per-IP rate limiting)    |
| Database     | PostgreSQL with Drizzle ORM (PGlite in memory for tests)                  |
| Validation   | Zod schemas shared between web and API                                    |
| Spam control | Honeypot, per-IP rate limiting, Cloudflare Turnstile                      |
| Email        | Resend (plain `fetch`, behind an interface) for Kitchen orders            |
| Blog         | Medium RSS plus hand-kept LinkedIn, X and Reddit links                    |
| Testing      | Vitest in each package, with Testing Library and axe-core on the web side |

---

## Architecture

```mermaid
flowchart LR
  subgraph Web["apps/web (Next.js)"]
    S[Simple view]
    C[Canvas view]
  end
  subgraph API["apps/api"]
    R[Routes] --> V[Services] --> Q[Repositories]
    J[(Static JSON content)]
  end
  Shared["packages/shared (Zod schemas)"]
  DB[(PostgreSQL)]
  Mail[Resend]

  S --> R
  C --> R
  V --> J
  V --> Mail
  Q --> DB
  Web -. types .-> Shared
  API -. schemas .-> Shared
```

- **Static JSON** holds portfolio content that rarely changes: profile, projects, experience, skills, achievements, certifications, posts, the career changelog and follow-alongs. It lives in the repo, so Git keeps the history.
- **PostgreSQL** holds data that changes at runtime: the guestbook, Kitchen orders and the cached Medium feed. The schema also has `puzzles` and `puzzle_attempts` tables, reserved for the SQL Detective game (see the [roadmap](#roadmap)) and unused today.
- The API follows a strict layering rule: routes call services, and services call repositories. Routes contain no business logic.
- Content is validated against the shared Zod schemas, so a bad content file fails fast.
- Orders are saved before any email is sent. If email is not configured or fails, the order is still kept.
- The 3D welcome is a separate Three.js scene that only tablets and larger screens download. How it works is in [docs/welcome-3d.md](docs/welcome-3d.md).

---

## Repository structure

```
.
├── apps/
│   ├── api/            # Content, guestbook and orders API
│   │   └── src/
│   │       ├── routes/         # thin route handlers
│   │       ├── services/       # business logic
│   │       ├── repositories/   # Drizzle queries
│   │       ├── lib/            # email, order emails and other helpers
│   │       ├── config/         # environment validation
│   │       ├── db/             # schema, migrations, seed
│   │       └── content/        # static JSON content
│   └── web/            # Next.js app
│       ├── public/             # resume PDFs, certificate images and the glass-letter font
│       └── src/
│           ├── app/                  # pages, layout, share image, sitemap
│           ├── lib/                  # API client, form logic, games, helpers
│           └── components/
│               ├── shell/            # view switch (phones / tablets and up)
│               ├── welcome/          # full-screen welcome: aquarium, fish, swipe up
│               ├── simple/           # simple view
│               ├── mobile/           # guestbook form and CAPTCHA (used by the canvas too)
│               ├── shared/           # pieces both views use
│               ├── canvas/           # desktop canvas
│               ├── kitchen/          # order ticket and chef (canvas)
│               └── admin/            # the owner's /admin page: notes and orders
├── packages/
│   └── shared/         # Zod schemas and shared types
├── docs/
│   ├── screenshots/    # README images
│   └── welcome-3d.md   # how the 3D welcome screen works
├── legacy/             # old Vite prototype, kept for reference (not a workspace member)
└── docker-compose.yml  # local PostgreSQL only
```

---

## Try it

There is nothing to install: this is a showcase, and the licence below reserves all rights to the code. Open the [live site](https://sodusola-dev.vercel.app/) to explore it.

---

## API overview

All routes are served under `/v1`. Rate limits are per IP: 100 requests a minute overall, with tighter limits on the forms below. Request bodies are capped at 16 KB.

**Public, read-only**

- `GET /health`
- `GET /profile`, `/projects`, `/experience`, `/skills`, `/achievements`, `/certifications`, `/changelog`, `/followalongs`, `/posts`
- The content lists (everything above except `/profile` and `/posts`) accept `?track=backend|data` to filter by track. `/profile` is not filtered: it carries both resumes and taglines.
- `/changelog` is served newest version first.

**Guestbook**

- `GET /guestbook` returns approved entries only.
- `POST /guestbook` (5 an hour per IP) accepts `{ name, message, website, turnstileToken }` and returns `201` with a pending status. `website` is a honeypot and must stay empty.

**Kitchen orders**

- `POST /orders` (3 an hour per IP) accepts the order form (idea type, product kind, stack, timeline, details and contact, plus the honeypot and Turnstile token) and returns `201`. The order is saved first, then emails are attempted.

**Admin** (requires the `x-admin-key` header; responses are never cached)

- `GET /admin/guestbook` and `PATCH /admin/guestbook/:id` to list entries and approve or reject them.
- `GET /admin/orders?status=new` and `PATCH /admin/orders/:id` to list orders and set their status (`new`, `replied` or `closed`).

Errors use one shape: `{ "error": { "code": "...", "message": "..." } }`.

---

## Editing content

Content lives as JSON in `apps/api/src/content/`. Each project, experience item, certification and skill category carries a `tracks` field so the track filter knows where it belongs. Items without `tracks` appear under every track.

- **Writing:** Medium posts are fetched from its feed. Posts on LinkedIn, X and Reddit are links added by hand to `content/posts.json`, each with a `title`, `url`, `source` (`linkedin`, `x` or `reddit`) and `publishedAt` date (`YYYY-MM-DD`). Each shows a badge with its platform name. A link can also carry `relatedProject`, the slug of a project it is about, and `tracks`.
- **Changelog:** `content/changelog.json` lists releases, each with a `version` (`MAJOR.MINOR.PATCH`: major is a new role or phase, minor a project or product, patch a certificate), a `date` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`, only as precise as known), an optional `title`, and any of `added`, `changed`, `deprecated`, `removed` and `fixed`. One entry with the version `Unreleased` and no date holds what is still to come.
- **Follow-alongs:** `content/followalongs.json` lists forked tutorial repos, each with a `slug`, `title`, `description`, `tags`, the `original` creator (`author` and `url`) and my `repo`.
- **Welcome screen:** the role and tagline lines come from the optional `welcome` object in `profile.json` (`{ "role": "...", "tagline": "..." }`). A line left out is not shown. Which skills swim is covered in [docs/welcome-3d.md](docs/welcome-3d.md).
- **Files:** certificate images go in `apps/web/public/certificates/` and resume PDFs in `apps/web/public/resumes/`. The JSON files point at them by path.
- **Confidential wording:** some work may only be described in general terms. A test in `content.live.test.ts` fails if a content file contains a word listed in `apps/api/confidential-words.local.txt` (one regular expression per line). That file is never committed, so keep a private copy and recreate it on a new machine; without it the check is skipped.
- **Reloading:** content is read when the API starts, so restart the API after editing.

After editing, run the tests. The shared schemas validate the files, so a malformed entry fails immediately.

---

## Design system

All design tokens live in `apps/web/src/app/globals.css`.

- **Colours:** burnt orange accent, a few pastel paper colours, and a separate dark canvas palette with an amber accent
- **Type:** the system font stack on the canvas, Open Sans in the simple view and Anton for the welcome name
- **Open Sans** comes from the `@fontsource-variable/open-sans` package (SIL Open Font License, text in the package). Only its Latin file is served, from this site, and characters outside that range fall back to a system font. While it loads, a system face (Arial or Roboto) resized to match it stands in, so the text does not re-wrap and shift the page. The sizing is the `Open Sans Stand-in` rule in `globals.css`
- **Contrast** is checked against WCAG AA for the All, Backend and Data Science states

Brand values are also used by the share image and favicon. A test keeps those in sync with the CSS tokens, so edit the tokens, not the copies.

---

## Accessibility

- Keyboard users can tab to canvas frames, zoom, and play the games. Frame dragging is pointer-only.
- Every control in the simple view works by keyboard, and a focused one scrolls clear of the sticky header and of the floating "Switch to canvas view" button.
- Reduced-motion preferences are respected: the chef shows still poses, and the welcome screen's fish, bubbles and weed stop and rest in place.
- The welcome screen is a modal dialog: the page underneath is locked (`inert`) while it is open, focus starts inside it, and Enter, Space, the arrow keys, Page Down and Escape all enter the site, as do a swipe, a mouse drag, the mouse wheel and the "Swipe up to enter" button. The aquarium is hidden from screen readers.
- Semantic HTML carries the same content for screen readers and search engines.

---

## Quality

```bash
pnpm test          # all packages
pnpm typecheck
pnpm lint
pnpm format:check
```

Many API test files start their own in-memory Postgres (PGlite), so the API suite is slow on a busy machine. The timeouts allow for that.

- **Accessibility checks:** axe-core runs in the test suite. It was also run by hand in a browser on the canvas, the Kitchen frame (every chef state) and the certificate pop-up, with no violations found. It is not run automatically in a browser, so re-check after large visual changes.
- **Simple view guard rails:** `components/simple/rules.test.ts` fails if the page starts importing canvas, Kitchen or welcome code or a 3D or animation library, or if its components gain a colour outside the tokens or an emoji.
- **Performance:** the target is a mobile Lighthouse score of 95 or higher. On 2026-12-03, Lighthouse 13.7.0 against a production build on a local machine (simulated mobile throttling) gave a median performance score of 99 over five runs, with 100 for accessibility, best practices and SEO. A hosted copy has not been measured.

---

## Licence

Copyright © 2026 Oluwasemilore Odusola. All rights reserved.

The code, design, text, images and CVs in this repository are published so that you can look at them. You may not copy, modify, redistribute or reuse them without written permission.