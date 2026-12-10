# Crossword Stats

A React dashboard for NYT crossword solve times from an `xwstats.csv` export. It runs entirely in the browser: uploaded CSVs are read locally and never sent anywhere.

## Features

- **Solve time chart**: every daily puzzle plotted by date, with a running average per weekday. Filter by weekday, and by difficulty when global stats are loaded.
- **Distribution by day**: box plots per weekday (min, Q1, median, Q3, max), with your most recent solve marked.
- **Monthly calendar**: each day shows your time, colored green or red when it's at least 20% faster or slower than your last 10 solves of that weekday. Medals mark your 1st, 2nd and 3rd fastest times so far, by weekday or by weekday + difficulty. Cheated solves (checks or reveals) get a blue star.
- **Longest streaks**: green, red and white streaks, and the longest runs without each, after a chosen start date.
- **Top 10 times** for each weekday.
- **Monthly summary**: green and red counts, medals, days not completed, and (with global stats) how often you beat the median solver, plus average difficulty.
- **Personal bests and monthly difficulty breakdown** (with global stats).
- Dark mode, and a paste box for when the file picker doesn't work (common on mobile).

## Getting started

Requires [Node.js](https://nodejs.org/) 18 or later.

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173), then upload or paste your CSV.

## CSV format

### Your solves (`xwstats.csv`)

| Column          | Description                                                   |
| --------------- | ------------------------------------------------------------- |
| `Solved`        | `True` if the puzzle was completed                            |
| `Puzzle Date`   | Puzzle date, e.g. `2024-03-15` or `3/15/2024`                 |
| `Day of Week`   | Two-letter day code: `Mo`, `Tu`, `We`, `Th`, `Fr`, `Sa`, `Su` |
| `Adjusted Time` | Solve time in seconds                                         |
| `Excluded`      | `True` to leave a row out of the stats                        |
| `Puzzle Type`   | Only `Daily` rows are used. If the column is missing, every row counts as daily |
| `Checks`, `Reveals` | Values above 0 mark a solve as cheated (optional)         |
| `Constructor`   | Puzzle constructor (optional)                                 |

### Global stats (`xwstats_global_stats.csv`, optional)

| Column                     | Description                                |
| -------------------------- | ------------------------------------------ |
| `date`                     | Puzzle date                                |
| `difficulty`               | `Very Easy`, `Easy`, `Average`, `Hard`, `Very Hard` |
| `median_solve_time`        | Median solver time, `MM:SS`                |
| `median_solver_comparison` | Free text (optional)                       |

Uploaded global stats are cached in your browser's `localStorage`, so you only need to upload them once.

To generate this file, use the scraper in `src/xwstats_scrape.py`. It needs Python with `requests` and `beautifulsoup4`. It reads `XWSTATS_API_KEY` for your xwstats API key, plus an optional `XWSTATS_CONTACT` email to include in its User-Agent:

```powershell
$env:XWSTATS_API_KEY = "<your key>"
$env:XWSTATS_CONTACT = "<your email>"
python src/xwstats_scrape.py --start 2022-05-18 --end 2026-12-09 --out data/xwstats_global_stats.csv
```

Dates the API can't answer are filled in from xwstats.com's public puzzle pages. Reruns skip dates that are already complete.

`$env:` variables only last for the current PowerShell window. To save them for your Windows user, run these once, then open a new terminal:

```powershell
[Environment]::SetEnvironmentVariable("XWSTATS_API_KEY", "<your key>", "User")
[Environment]::SetEnvironmentVariable("XWSTATS_CONTACT", "<your email>", "User")
```

To check them, run `$env:XWSTATS_API_KEY` in a new window. To remove one, set it to `$null` the same way.

## Sharing your dashboard (GitHub Pages)

The share build embeds your data, so the page opens straight to the dashboard with no upload screen.

1. Put your CSVs in `data/`: `data/xwstats.csv`, plus `data/xwstats_global_stats.csv` if you have one.
2. Run `npm run build:share`. This writes a static site to `docs/`. To check it locally, run `npx vite preview --mode share`.
3. Commit and push `docs/`.
4. On GitHub, go to **Settings → Pages**, set **Source** to *Deploy from a branch*, and pick `master` and `/docs`.

The site will be at `https://<user>.github.io/crossword-stats/`. Re-run steps 2 and 3 whenever you want to update it.

> **Note:** `docs/` contains your solve data and is public on GitHub Pages. The CSV files themselves stay git-ignored.

## Scripts

| Command                 | Description                                         |
| ----------------------- | --------------------------------------------------- |
| `npm run dev`           | Start the dev server (upload mode)                  |
| `npm run dev:share`     | Start the dev server with `data/` CSVs embedded     |
| `npm run build`         | Build the upload version to `dist/`                 |
| `npm run build:share`   | Build the shareable version with embedded data to `docs/` |
| `npm run preview`       | Preview the `dist/` build                           |
| `npm test`              | Run tests with Vitest                               |

## Tech stack

- [React](https://react.dev/) + [Vite](https://vite.dev/)
- [Recharts](https://recharts.org/) for the line chart
- [Papa Parse](https://www.papaparse.com/) for CSV parsing
- [Tailwind CSS](https://tailwindcss.com/) for styling

## Project structure

```
src/
  main.jsx                          React root; loads embedded data in share mode
  App.jsx                           App entry component
  components/CrosswordAnalysis.jsx  Parsing, stats, and all dashboard sections
  shareData.js                      Imports data/*.csv for the share build
  index.css                         Tailwind imports
tests/                              Vitest setup and tests
data/                               Your CSV files (git-ignored)
docs/                               Share build output for GitHub Pages
```
