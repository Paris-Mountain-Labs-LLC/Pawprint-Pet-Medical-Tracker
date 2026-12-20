# Changelog

## v0.2.3 · December 20, 2026

- Scan itemized vet receipts and review the visit date, clinic, medications and billed tests before saving.
- Keep a one-time medication in the pet’s history or confirm the label instructions for an ongoing medication. Billed tests are not marked as completed and do not create lab results.
- Keep the original receipt and see which details you saved when you open it again.

## v0.2.2 · December 20, 2026

- Upload a PDF or image right after adding a pet in setup, or from Documents any time.
- Read documents locally and suggest clinic details, weights, booked appointments, follow-up reminders and medications. Compare the source text, select what to keep, and confirm before anything enters the chart.
- Keep the original in Documents even when you skip all suggestions. Continue setup without typing a confirmed appointment again.
- Existing setup checkpoints still resume. Back up your household and rebuild with the existing Compose project and volume when upgrading.

## v0.2.1 · December 19, 2026

- Guide first-time setup through a pet profile, clinic, documents and a booked appointment or reminder. Pause and continue from the dashboard.
- Let existing households open setup without creating another pet. Preview the boarding and grooming report before sharing.
- Show the selected pet photo before saving on the setup and Add Pet forms.

## v0.2.0 · December 18, 2026

- Create, pause and revoke individual assistant keys in Integrations. New keys start read-only.
- Log weights and doses, schedule appointments and record completed visits. Choose in-app review or automatic saves per assistant.
- Inspect change history and undo unchanged entries. The backup restore helper disables restored keys and cancels pending requests.
- **Upgrade required for MCP users.** Replace the old direct-volume bridge with the matching app and MCP images and configure a key. See [MCP.md](MCP.md).

## v0.1.0-beta.1 · December 17, 2026

First public beta of Pawprint Pet Medical Tracker.

- Keep a separate chart for each pet with visits, allergies, lab records, documents, weight history and diet.
- Track vaccine due dates, medication doses, refills, reminders and appointments across the household.
- Prepare boarding, grooming and vet handoff PDFs for one or more pets. Choose attachments and preview the report before sharing.
- Back up records and uploaded files. Restore into a separate directory for verification.
- Optionally sync with Google Calendar and Home Assistant or connect a local AI client through the read-only MCP server.
- Check the installed version and look for updates in About Pawprint.
- Install from source or use versioned Linux images for AMD64 and ARM64.

### Beta limitations

Household members share one sign-in. MCP supports local stdio clients. Remote access requires a separately configured gateway. Physical print and screen-reader review are pending.
