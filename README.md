# CRNA Program Finder

Live site: https://donnyvicky.github.io/crna-finder/

US nurse anesthesia programs and their admission requirements. Check off your background. The page shows where you qualify, where you are one or two items away, and which requirement opens the most programs.

Pushes to `main` publish the site with [GitHub Actions](.github/workflows/pages.yml).

| File | What it is |
|---|---|
| `index.html` | Page |
| `style.css` | Layout |
| `logic.js` | Matching rules |
| `app.js` | Screen, saved profile, detail view |
| `data.json` | School data. This is the file you edit |
| `tests/test.js` | `node tests/test.js` |

## Edit a school in the browser

1. Open [data.json](https://github.com/donnyvicky/crna-finder/blob/main/data.json) on GitHub.
2. Click the pencil icon (**Edit this file**).
3. Find the school by `"name"` and change the value. Keep the quotes and commas.
4. Click **Commit changes** and commit directly to `main`.
5. Wait about a minute, then refresh the [live site](https://donnyvicky.github.io/crna-finder/).

Use `"not found"` for text, or `null` for numbers, when the school does not say. Unknown values never block a match.

If a commit does not show up on the site, open the **Actions** tab and confirm the Pages workflow finished. The site source is **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Fields that affect matching

| Field | Example | Meaning |
|---|---|---|
| `status` | `"Accredited (COA list Jul 2026)"` | Starts with `Closing`: never counted. Starts with `New`: counted only with Pending on. Contains `military`: counted only with Military on |
| `icu.min_months` | `12` | Minimum months of ICU. Number or `null` |
| `min_gpa`, `min_science_gpa` | `3.0` | Number or `null` |
| `gre` | `"Required"` / `"Not required"` / `"Optional"` | Only `"Required"` blocks |
| `bsn` | `"BSN required"` | Only that exact text blocks |
| `shadowing.status`, `shadowing.min_hours` | `"Required"`, `24` | Required with no hours means any shadowing |
| `certs.ACLS.status` (also CCRN, PALS, BLS, NRP) | `"Required"` | Only `"Required"` blocks. `timing` is `"By application"` or `"By program start"` |
| `prereq_groups` | `[[{"course":"statistics","level":"ug"}], [{"course":"organic_chem","level":"ug"},{"course":"biochem","level":"ug"}]]` | Each inner list is one requirement. Any course in it satisfies it. `level` is `"ug"` or `"grad"`. A graduate course also satisfies `"ug"` |
| `courses.<key>.recency_years` | `5` or `null` | Hard age limit. `null` if the page does not state one. A preferred limit stays `null` and does not block |
| `courses.<key>.recency_wording` | `"within 5 yrs of program start"` | Sentence from the program page, or `"not found"` |

Course keys: `pharm`, `patho`, `gen_chem`, `organic_chem`, `biochem`, `statistics`, `ap`, `micro`, `health_assessment`, `research`, `physics`, `math`.

Shown in the detail view only: `courses.<key>` (`status`, `level`, `lab`, `credits`, `grade`, `recency`, `timing`, `source_text`), `icu.units`, `adult_only`, `nicu`, `picu`, `er`, `recency`, `gpa_basis`, `gpa_notes`, `fees.total_tuition` (number, whole program), `fees.in_state_est`, `fees.out_of_state_est`, `fees.differs`, `fees.application_fee`, `fees.tuition_detail`, `next_deadline`, `deadline_date` (`YYYY-MM-DD`, used for sorting), `deadline`, `official_url`, `sources`, `notes`.

If you change a course requirement, update both `courses.<key>` (what is displayed) and `prereq_groups` (what is matched).

Add a school by copying a record, giving it a new `id` (lowercase, with dashes), and editing the values.

After editing, `node tests/test.js` should print `0 failed`.

Preview locally with `python3 -m http.server 8000`, then open http://localhost:8000. Opening `index.html` from disk will not load `data.json`.

## Sources

Program list: COA *List of Accredited Educational Programs* (July 8, 2026), plus programs pending accreditation. Requirements come from each program's admissions pages (`official_url` / `sources`), cross-checked with CRNA Compass and The CRNA Club. In-state and out-of-state figures are CRNA Club whole-program estimates. Requirements change. Confirm on the school's page before applying.
