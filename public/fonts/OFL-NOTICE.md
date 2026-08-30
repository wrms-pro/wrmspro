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

## Outstanding before release

The SIL Open Font License requires that the licence text accompany the font
wherever the font is redistributed. **That text is not in this repository**,
and the fonts do not carry it internally, so this obligation is currently
unmet. It is a release blocker, not a paperwork detail: the fonts are served
publicly and embedded in documents sent to customers.

Closing it means putting the verbatim licence published at
<https://openfontlicense.org> into `public/fonts/OFL.txt`. It has deliberately
not been written from memory -- a licence reproduced approximately is not the
licence, and this is the one file in the repository where being close is worth
nothing.

`src/__tests__/legal/bundled-font-licence.test.ts` reads the binaries on every
run and fails if a font appears that this file does not account for, or if an
`OFL.txt` appears that is not the real text.
