# Security policy

## Reporting a vulnerability

Please **do not report security problems in public issues.**

Report them privately through GitHub instead:
[Report a vulnerability](https://github.com/czep/darby/security/advisories/new)
(Security tab → "Report a vulnerability").

Please include:

- the Darby version (`packageVersion("darby")`), R version, operating system and browser
- what an attacker can do, and what they need to do it (for example, "the
  user opens a web page", "the user imports this file")
- steps or a proof of concept to reproduce it

You should get an acknowledgement within a week. Once the problem is
confirmed, a fix will be released as soon as practical, and the advisory
published with credit to you unless you prefer otherwise.

## Supported versions

Only the latest release on GitHub (and CRAN, once published) receives
security fixes.

## Security model

Darby runs a web server inside your R session and opens a browser interface
to it. Because that server can read files with your permissions, it is
designed to answer only the browser tab Darby opened for you:

- It listens on `127.0.0.1` only, unless you explicitly opt in with
  `options(darby.allow_remote = TRUE)`.
- Every API request must carry a secret token, generated for each R session
  and handed to the browser through the link `darby()` opens. It is stored
  in an `HttpOnly`, `SameSite=Strict` cookie.
- Requests must name Darby's own address in the `Host` header, which blocks
  DNS rebinding attacks.
- Pages cannot be embedded in frames on other sites.
- R code that Darby generates for the session log quotes every name taken
  from your data, so a crafted file cannot inject code into scripts you
  later run.

The following are in scope and worth reporting:

- a web page, another user on the same machine, or another device on the
  network reaching Darby's API or your data
- a data file (CSV, Excel, SPSS, Stata, SAS, JSON, Parquet) that runs code,
  or that injects code into the R code Darby generates
- cross-site scripting in the Darby interface

The following are expected behaviour, not vulnerabilities:

- **R data files (`.rds`, `.RData`) can run code when loaded.** This is how
  R works; Darby warns about it on import. Only import these from sources
  you trust.
- Anything that requires you to run code yourself in the R session, or to
  share your access link.
- Running Darby with `darby.allow_remote = TRUE` on an untrusted network:
  traffic is unencrypted HTTP.
- Bugs in the file readers Darby uses (readr, readxl, haven, jsonlite,
  nanoparquet, arrow) should be reported to those projects; please let us
  know too if Darby makes them reachable in a new way.
