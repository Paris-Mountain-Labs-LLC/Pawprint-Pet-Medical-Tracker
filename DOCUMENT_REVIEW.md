# Review details from a document

When you add a document using Documents, attach a new file while saving a visit record, or upload in setup, Pawprint keeps the original and opens **Review document details**. You can close the review without changing any pet records. Use **Review details** on a saved document to reopen it.

Start with clean, printed English visit summaries, PDFs, JPEGs, and PNGs. Each filled field shows its original line and page. The editor handles clinic contacts, past visits, tests and medication line items from readable receipts, plus explicit weights, booked appointments and follow-ups. All suggestions start unchecked. Check only the ones you want to keep, verify or edit their details, and choose **Save selected**. The original stays in Documents regardless of selection. If a save can’t be verified, Pawprint stops and reports which entries were verified; it does not retry or submit the rest. A clinic suggestion adds a contact without replacing the primary vet. A follow-up does not book a visit. A receipt is evidence of a charge, not a dose given or a set of instructions. Keep a dated medication history entry, or explicitly verify dose and frequency against the prescription before creating an ongoing medication. Optional next-dose and refill dates on imported medications stay on the medication record without creating recurring reminders or external alerts. If the printed date, dosage or unit is missing or unclear, verify it against the original instead of guessing. Handwriting, arbitrary forms and degraded scans often need manual entry.

## Vet receipts in the Android preview

Open **Documents** or add the receipt during setup. The preview can read a text PDF or use on-device text recognition for a scanned page or clear photo. Check the pet, date and clinic. Pawprint shows the clinic’s contact details when it can identify them. It can draft a completed visit from the printed service date. If it only finds an invoice date, confirm or correct it before saving. A receipt does not book an appointment.

1. **Review the visit.** Add the reason if you know it. Select only the receipt lines you want to retain. Tests and treatments kept in the visit notes tell you what was listed, not the result of a lab test or proof that a vaccine was given.
2. **Choose how to save a medication.** Keep the line in the visit notes, save it as a dated one-time item in prescription history, or add an ongoing medication. For ongoing medication, confirm the prescribed dose and frequency yourself. Pawprint doesn’t infer dosing instructions from a charge on a receipt.
3. **Choose reminders if needed.** You can add a dated next-dose reminder and a dated refill reminder to Pawprint. **Add to device calendar** can open a draft in a compatible Android calendar app for you to save. This doesn’t set up repeating doses or alerts in Pawprint, and it doesn’t sync the calendar.
4. **Save selected.** All suggestions start unchecked. After you confirm, the preview shows what was saved and marks the document as reviewed in **Documents**. The original stays there even if you decide to save nothing else.

These receipt-to-visit and line-item choices are in the Android preview. In the Docker release, document review can suggest contacts, weight, explicitly booked appointments, follow-ups and prescriptions. Record completed visits and structured lab results separately and link the original.

## Local-only architecture

Docker includes Poppler (PDF embedded text and rendering) and Tesseract (printed-text OCR). After the ordinary upload succeeds, the authenticated UI sends only the saved document ID and its pet ID to the same installation. The server checks ownership, reads at most the first six PDF pages, limits page rendering and processing time, and returns recognized lines to the browser. It doesn't store OCR text or send documents to an OCR or AI provider. Closing the review drops its transient suggestions. A completed save marks the original Reviewed; possible duplicates are not written twice. Completed visits, tests, and dated medication history appear in Medical records with the original attached. For visits, the parser uses an explicit exam/service date or a clear dated line item, never the invoice or payment date by itself. This doesn't change other optional integrations or your installation's backups.

Desktop and iOS frontends can expose a local platform reader as `window.PawprintDocumentOCR.recognize(file)`; it resolves to `[{page: 1, text: "..."}]`. Windows desktop may instead implement `windows_ocr.recognize(data, mime)` in the Python runtime and use the same loopback adapter. An unavailable native reader doesn't discard the uploaded file. The shared JS parser doesn't require a model or network, and its output is untrusted draft data until a user confirms the chosen fields.

## Draft contract (version 1)

`{version:1, status, suggestions, warnings?, patient?}`. Each suggestion has a `kind`, human-readable `issues`, and a `fields` map. A present field is `{value, source:{page,text}}`; page numbers are 1-based. Omit uncertain or absent fields, never invent missing values. Types and allowed outputs:

| Kind | Fields |
| --- | --- |
| vet | name, contact, phone, email, address |
| weight | weight (number), weightUnit (kg or lb), date (ISO local calendar date) |
| appointment | title, date, time (24-hour local), place; requires explicitly booked/scheduled wording |
| reminder | title, due, detail; a relative recommendation does not provide a prefilled date |
| historicalVisit | title, date (completed service), place, reason when explicit |
| test | name, date from the dated service line; does not invent a result |
| medication, receiptMedication | name, date, dose, freq, next, refill where explicit; strength or quantity alone does not provide a dose |

Do not apply suggestions on upload, or let scanner text trigger actions. Keep the destination pet fixed in review, and require the person to confirm any mismatch instead of guessing.

## Tests

- `node test_document_review.cjs`: parser evidence, dates, units, ambiguity, booked vs. recommended.
- With Playwright and Chrome installed: `node test_document_review.cjs --browser`: disposable authenticated local server, preview/skip/select/confirm/duplicate and an interrupted save through the UI.

- `node test_receipt_review.cjs --browser`: fictional receipt to source-linked visits/tests/history, verified ongoing medication dates without alerts, persisted reviewed status, and repeated selection without duplicate writes. Set `PAWPRINT_RECEIPT_PDF` to a fictional receipt fixture if desired.

### Resume or discard a review

Closing or leaving a review keeps the selections and values you changed on this
browser or device for up to seven days. It does not keep extracted page text,
unchanged OCR suggestions, or confirmation checkboxes in the local draft.
Drafts do not move between devices. Pawprint clears the draft after a completed
save or explicit **Discard changes**, and does not reuse it when the original is
replaced or belongs to another pet. Use this device's usual privacy protections
if other people can open the app.

Use **View original** to check the file, or **Read extracted text** for locally
read text where available. Extracted text can be incomplete or wrong. If
reading fails, try **Retry reading document** or **Enter a detail manually**.
Manual entries also stay in review until you choose **Save selected**.
