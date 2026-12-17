
<!-- README.md is generated from README.Rmd. Please edit that file -->

# darby

**D**ata **A**nalysis with **R** in the **B**rowser.

darby is a guided tool for exploratory data analysis. You run it from
your R session, open a dataset, and get the most important facts about
it without writing code. R does the computation and the browser draws
the results, and every view shows the dplyr code that produced it. The
session log builds up a script you can run again later.

The vision for darby is introduced in the blog post [Data analysis at
the speed of thought](https://czep.net/20/speed-of-thought.html) and
further elaborated in [A Front-end for
EDA](https://czep.net/20/front-end-eda.html).

## Installation

``` r
# install.packages("pak")
pak::pak("czep/darby")
```

## Usage

``` r
library(darby)
darby()        # starts the app at http://127.0.0.1:9454 and opens a browser
darby_stop()
```

Darby only answers the browser tab it opens for you: `darby()` passes it a
secret access link for the current R session (also printed in the console),
so other web sites and other users of the machine cannot reach your data.
If a tab says it is not connected, run `darby()` again or use the printed link.

Data frames in your global environment appear in the sidebar under **R
environment**, and you can view them read-only. To edit or annotate one,
**adopt** it, which copies it into darby’s library. Use **Import** to
read csv, tsv, Excel, SPSS, Stata, SAS, RDS, JSON or parquet files from
a local path or a URL. darby never modifies a source file. It works on
an RDS copy stored under `darby_home()`, which is
`tools::R_user_dir("darby", "data")` by default and can be overridden
with `options(darby.home = ...)`.

For each dataset, darby provides these views:

- **Overview**:
  - dataset facts: duplicate rows, candidate keys, implicit sort order
    and missingness;
  - “things to know” flags, such as magic-number sentinels, numbers or
    dates stored as text, whitespace and case variants, spikes and
    outliers;
  - a table of every variable with a sparkline;
  - a minimap of the whole dataset.
- **Data**: a virtualised grid with search, filters, multi-column sort,
  random rows or random groups, and column arrangement. It can show
  either the codes or the value labels.
- **Variable**: the distribution plot (histogram, ECDF, bars or time
  counts), statistics, frequencies, value labels, an editable label and
  one-click fixes. The fixes are recode a sentinel to `NA`, convert text
  to a number or date, trim whitespace, labels to factor, and drop.
- **Analyze**: crosstabs (counts, row %, column %, total %), group
  summaries, count of counts and duplicate checks. Each result is saved
  as a derived dataset that you can browse, profile, keep or export.

## Development

darby has two parts: an R package that does all the computation and
serves a small JSON API, and a browser front end written in React 19 +
TypeScript and bundled with Vite. The front end lives in `darby-app/`.
Its production build is committed to the repository under `inst/www`, so
installing darby from GitHub or CRAN needs only R. You need the
JavaScript toolchain only if you change the front end.

### Project layout

| Path | Contents |
|----|----|
| `R/` | R package: API server, import, profiling, analyses, transforms and the code log |
| `tests/testthat/` | R tests |
| `darby-app/` | Front-end source (React, TypeScript, Vite, Tailwind) |
| `inst/www/` | Production build of the front end, served by `darby()`. Generated, do not edit |
| `inst/COPYRIGHTS` | Licenses of the bundled JavaScript libraries. Generated, do not edit |

### Prerequisites

- R 4.4 or later, plus `devtools` for development:
  `install.packages("devtools")`.
- To work on the front end: [Node.js](https://nodejs.org/) (a current
  LTS release, 22 or later) and [pnpm](https://pnpm.io/). With Node
  installed, `corepack enable pnpm` or `npm install -g pnpm` provides
  pnpm.

### Setup

``` sh
git clone https://github.com/czep/darby.git
cd darby
```

Install the R dependencies from within R, at the repository root:

``` r
devtools::install_dev_deps()
```

If you will work on the front end, install its dependencies:

``` sh
cd darby-app
pnpm install
```

### Working on the R package

The committed build in `inst/www` is enough to run the full app from
source:

``` r
devtools::load_all()
darby()
```

Run the R tests with `devtools::test()`. After changing roxygen
comments, run `devtools::document()` to update `NAMESPACE` and `man/`.

### Working on the front end

For live development, run the R API and the Vite dev server side by
side. In dev mode, R serves only the API and the Vite server serves the
front end with hot reloading, proxying `/api` requests to R on port
9454.

In R:

``` r
options(darby.dev = TRUE)
devtools::load_all(); darby(open = FALSE)
```

In a terminal:

``` sh
cd darby-app
pnpm dev          # then open the access link darby() printed
```

Check your changes with:

``` sh
pnpm lint && pnpm typecheck
```

`pnpm dev` doesn’t write any files, so the committed build is unaffected
until you run `pnpm build`.

### Building the front end

Rebuild when you want front-end changes to reach people who install
darby from GitHub, normally before pushing to `main`:

``` sh
cd darby-app
pnpm lint && pnpm typecheck
pnpm build
cd ..
git add inst/www inst/COPYRIGHTS
git commit -m "Rebuild UI"
```

`pnpm build` type-checks the code, writes the bundle to `inst/www`
(replacing the previous build) and regenerates `inst/COPYRIGHTS`. Always
build with `pnpm build` rather than running Vite directly, and always
commit `inst/www` and `inst/COPYRIGHTS` together.

Front-end source changes can be committed on their own at any time.
Commit a new build when you are ready to publish it, not after every
change: each committed build adds roughly 150 KB to the repository
history. `.gitattributes` marks `inst/www` as generated, so the minified
files are left out of diffs.

### Third-party licenses

The bundle includes code from React, TanStack Query, TanStack Virtual,
d3 and their dependencies. Their licenses require their copyright
notices to go with the code. `rollup-plugin-license`, configured in
`darby-app/vite.config.ts`, handles this on every build:

- It writes the name, version, license and full license text of every
  package in the bundle to `inst/COPYRIGHTS`.
- It fails the build if a bundled package has no license, or has a
  license outside the allowed list (MIT, ISC, 0BSD, BSD-2-Clause,
  BSD-3-Clause, Apache-2.0).

If a build fails with a `rollup-plugin-license` error after you add a
dependency, check that the new license is compatible with darby’s MIT
license before adding it to `ALLOWED_LICENSES` in `vite.config.ts`.
Copyleft licenses such as GPL and AGPL are not compatible. When adding a
major library, also name it in the comment of the bundled-libraries
`cph` entry in `DESCRIPTION`.

### Checking the package

Before a release or CRAN submission, rebuild the front end as described
above, then run the full package check:

``` r
devtools::document()
devtools::check()
```

or from the shell:

``` sh
R CMD build .
R CMD check --as-cran darby_*.tar.gz
```

`darby-app/` is excluded from the package tarball by `.Rbuildignore`, so
the package ships only the built front end and `inst/COPYRIGHTS`.

### Updating this README

`README.md` is generated from `README.Rmd`. Edit `README.Rmd`, then run
`devtools::build_readme()`.
