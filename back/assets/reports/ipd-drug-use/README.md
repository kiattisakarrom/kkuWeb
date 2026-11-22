# IPD Drug Use native report assets

Source: `Interface/Report/Sendmix/crpIPDDrugUse.rpt`.

- `layout.json`: Crystal report section/object bounds in twips (20 twips = 1 PDF point), group/sort definitions, labels and totals.
- `header.png`: first 127 points of a synthetic native export at 3x resolution, containing the original embedded hospital logo and English report header. No patient data is included.

The new PDF renderer uses that native header once, repeats the patient/table header on each A4 page, and embeds Sarabun for readable Thai text on Linux. It keeps native type/code groups and ED/NED/other amounts. The native Windows type ordering is fixed explicitly because ICU sorts the Thai type labels differently.

To regenerate reference metadata/PDFs on a machine with Crystal Runtime, run `tools/export-ipd-drug-use-template.ps1` against the native Interface directory. This uses only synthetic DataTable rows and `NoPrinter`; it does not log on to a database or print. Render/crop the native sample's top 127 points with PDFium/Poppler to regenerate the header. Reference PDFs stay in `tmp/pdfs/`, outside shipped runtime assets.
