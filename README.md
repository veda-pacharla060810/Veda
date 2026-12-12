# VEDA — Command Center

A private, local-first personal command center for every area of life: planning, academics, projects, finances, knowledge, goals and more. It is built to last for years and to work the way you choose.

Its permanent signature is sunlight through a window with tiny floating dust. **Pink Neo** is the default palette, and every colour can be changed.

## Privacy: where your data lives

- **No backend, no login, no cloud, no tracking.** The site is static files served by GitHub Pages.
- Records, photos and uploaded files are stored **in your browser** (IndexedDB). Small settings use localStorage.
- Data is **specific to one browser on one device**. Another browser or device starts empty.
- Clearing site data or using a private window can erase it, so **export backups regularly** (Settings → Data & backup).
- Install VEDA as an app (Safari: *Share → Add to Dock / Home Screen*; Chrome/Edge: the install icon in the address bar). Browsers, Safari especially, keep an installed app's data more reliably.
- Backups (`.veda` files) contain all of your private data. **Never commit them to this repository.** `.gitignore` already excludes `*.veda`.

## Modules

Each module can be turned on or off in Settings → Modules. Turning one off hides it and **keeps its data**.

| Module | What it does |
| --- | --- |
| Dashboard | Greeting, your own photo carousel, and widgets you can add, hide, resize and reorder |
| Calendar | Month / week / day / agenda views for any year; repeating events with edits to one, this-and-following or all; categories, colours, reminders and search |
| Planner | Daily and weekly schedules using only times you enter; copy a day, repeat entries, optional timetable overlay |
| Tasks | Priorities, categories, tags, due/start dates, subtasks, repeating tasks, completed history, saved views and shared projects |
| Goals | Short-term to lifetime goals tracked by status, percentage, count or milestones; images and archiving |
| Habits | Daily, specific-day or N-per-week habits with streaks, calendar history and monthly summaries |
| Vision Board | Boards for a year, several years, long-term, lifetime or a custom period, with image, text, goal, milestone and quote cards |
| Journal | Markdown entries with photos, tags, pins, favourites, calendar browsing and an archive |
| Sleep Log | Sleep and wake times you enter, with weekly and monthly summaries (no medical claims) |
| Period Tracker | Optional and off by default. Records you enter, estimates clearly labelled, one-click delete |
| Finance | Manual expenses in any currency, categories, monthly and category budgets, analytics |
| Academic Center | Classes, custom/rotating timetables, assignments, exams with countdowns and preparation tasks, a **Study Materials Library**, a GPA and grade calculator for any scale, and terms |
| Organization HQ | Off by default. Profile, team, projects, partners, outreach, meetings and announcements for any organization |
| Knowledge Vault | Markdown notes in nested folders, with tags, pins, favourites, attachments and an archive |
| Monthly Analytics | Monthly summaries and trends computed only from records you entered |

Press **⌘K / Ctrl K** anywhere to search everything or run a command.

## Develop locally

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (dates, recurrence, GPA, streaks, backup round-trip)
npm run build      # production build in dist/
npm run preview    # serve the production build
```

## Deploying to GitHub Pages

Deployment is automatic: every push to `main` runs `.github/workflows/deploy.yml`, which tests, builds and publishes `dist/`.

One-time setup, if the first run fails at the Pages step: open the repository's **Settings → Pages**, set **Source** to **GitHub Actions**, then re-run the workflow from the **Actions** tab.

The site will be at `https://<your-username>.github.io/<repository-name>/`. The build uses relative paths and hash URLs (`#/academic/materials`), so it works under any repository name and survives page refreshes.

## Updating VEDA

1. Change the code locally, run `npm test` and `npm run build`.
2. Commit and push to `main`. GitHub Actions redeploys within a minute or two.
3. Users' data is untouched by updates, because it lives in their browsers, not in the site.

When changing stored data shapes, add a **new** `this.version(n).stores(...)` block in `src/data/db.ts` (never edit old ones). Also bump `BACKUP_VERSION` / `SCHEMA_VERSION` in `src/data/backup.ts` and add an upgrade step in `migrate()`, so older backups still import.

## Project structure

```
src/
  app/          shell, navigation, command palette, themes, atmosphere, onboarding, module registry
  components/   UI kit: buttons, cards, drawers, forms, files/previews, charts, calendar
  data/         IndexedDB schema (Dexie), preferences, shared file store, links, backup engine
  domain/       pure logic: dates, recurrence, GPA, money, streaks, formatting
  modules/      one folder per module (dashboard, calendar, academic, …)
  styles/       design tokens, atmosphere, components, layout, module styles
tests/          unit tests (Vitest)
public/         icons, web manifest, offline service worker
```
