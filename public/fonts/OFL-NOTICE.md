# Bundled font licences

Roboto ships with this application in two places, and both are redistribution:
`public/fonts/` is served over HTTP for report PDFs, and `src/assets/fonts/` is
embedded into every invoice PDF. The two directories hold byte-identical files.

Everything below was read out of the font binaries themselves -- the TrueType
`name` table -- rather than taken from a website, so it describes the files
actually in this repository and not whatever the upstream project ships today.

| File | Family | Style | Version | SHA-256 (first 16) |
|---|---|---|---|---|
| `public/fonts/Roboto-Regular.ttf` | Roboto | Regular | 3.015 | `dece7c71bbe61710` |
| `public/fonts/Roboto-Bold.ttf` | Roboto | Bold | 3.015 | `35757eaa996b3359` |
| `src/assets/fonts/Roboto-Regular.ttf` | Roboto | Regular | 3.015 | `dece7c71bbe61710` |
| `src/assets/fonts/Roboto-Bold.ttf` | Roboto | Bold | 3.015 | `35757eaa996b3359` |

**Copyright**, verbatim from name ID 0 of all four files:

> Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)

**Licence**, from name ID 14 of all four files: <https://openfontlicense.org>
-- the SIL Open Font License. The binaries name the licence by URL only; they
do not state a version number, and name ID 13, which is where a font may carry
its licence text, is empty in all four.

## The licence text

[`OFL.txt`](./OFL.txt) beside this file is the SIL Open Font License, Version 1.1,
fetched from <https://openfontlicense.org> -- the address the binaries themselves give in
name ID 14. The licence body is byte-for-byte as published. The placeholder copyright
block the template carries at the top was replaced with the line above, taken from name
ID 0 of the fonts, which is what the template exists for. No Reserved Font Name is
claimed, because the binaries declare none.

One copy covers all four files: the two directories hold byte-identical fonts and ship
from the same repository.

`src/__tests__/legal/bundled-font-licence.test.ts` reads the binaries on every run and
fails if a font appears that this file does not account for, or if `OFL.txt` stops being
the real text.

## Not legal advice

The identification here is a fact read out of the files. Whether the notice as arranged
discharges the obligation in the jurisdictions Origo One sells into is a question for a
reviewer, and the licence itself is the authority, not this summary.
