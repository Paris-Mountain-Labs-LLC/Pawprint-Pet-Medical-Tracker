# Review details from a document

When you add a document using Documents, attach a new file while saving a visit record, or upload in setup, Pawprint keeps the original and opens **Review document details**. You can close the review without changing any pet records. Use **Review details** on a saved document to reopen it.

Start with clean, printed English visit summaries, PDFs, JPEGs, and PNGs. Each filled field shows its original line and page. The editor handles vet contact, measured weight, booked appointment, follow-up reminder, and medication suggestions. All suggestions start unchecked. Check only the ones you want to keep, verify or edit their details, and choose **Save selected**. The original stays in Documents regardless of selection. If a save can’t be verified, Pawprint stops and reports which entries were verified; it does not retry or submit the rest. A clinic suggestion adds a contact without replacing the primary vet. A follow-up does not book a visit. A medication suggestion neither prescribes doses nor schedules them. If the printed date, dosage or unit is missing or unclear, verify it against the original instead of guessing. Handwriting, arbitrary forms and degraded scans often need manual entry.

## Local-only architecture

Docker includes Poppler (PDF embedded text and rendering) and Tesseract (printed-text OCR). After the ordinary upload succeeds, the authenticated UI sends only the saved document ID and its pet ID to the same installation. The server checks ownership, reads at most the first six PDF pages, limits page rendering and processing time, and returns recognized lines to the browser. It doesn't store OCR text or send documents to an OCR or AI provider. Closing the review drops its transient suggestions. This doesn't change other optional integrations or your installation's backups.

Desktop and iOS frontends can expose a local platform reader as `window.PawprintDocumentOCR.recognize(file)`; it resolves to `[{page: 1, text: "..."}]`. Windows desktop may instead implement `windows_ocr.recognize(data, mime)` in the Python runtime and use the same loopback adapter. An unavailable native reader doesn't discard the uploaded file. The shared JS parser doesn't require a model or network, and its output is untrusted draft data until a user confirms the chosen fields.

## Draft contract (version 1)

`{version:1, status, suggestions, warnings?, patient?}`. Each suggestion has a `kind`, human-readable `issues`, and a `fields` map. A present field is `{value, source:{page,text}}`; page numbers are 1-based. Omit uncertain or absent fields, never invent missing values. Types and allowed outputs:

| Kind | Fields |
| --- | --- |
| vet | name, contact, phone, email, address |
| weight | weight (number), weightUnit (kg or lb), date (ISO local calendar date) |
| appointment | title, date, time (24-hour local), place; requires explicitly booked/scheduled wording |
| reminder | title, due, detail; a relative recommendation does not provide a prefilled date |
| medication | name, dose, freq; strength alone does not provide a dose |

Do not apply suggestions on upload, or let scanner text trigger actions. Keep the destination pet fixed in review, and require the person to confirm any mismatch instead of guessing.

## Tests

- `node test_document_review.cjs`: parser evidence, dates, units, ambiguity, booked vs. recommended.
- With Playwright and Chrome installed: `node test_document_review.cjs --browser`: disposable authenticated local server, preview/skip/select/confirm/duplicate and an interrupted save through the UI.
