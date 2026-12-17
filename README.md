# Pawprint Pet Health Tracker

A self-hosted care tracker for one household. Each installation has its own database, uploads and sign-in. Everyone with that sign-in can read, change, export and delete all household records. Use a separate installation for each tester. Start with fictional records.

## Try it locally

Install Docker with Compose 2.24 or newer. From this directory run

```sh
docker compose -p pawprint-test up -d --build
docker compose -p pawprint-test exec pawprint cat /data/login-password
```

Open [Pawprint](http://127.0.0.1:8082) and sign in as **owner** with the generated password. Keep it private. No GitHub, Google or Home Assistant login is needed. Set your household name and add a pet. Data persists in a project-specific Docker volume. Stop with `docker compose -p pawprint-test down`. Reuse the same project name to return to those records.

To try the fictional Pip and Miso household separately on macOS or Linux, run

```sh
DEMO=1 PAW_PORT=8083 docker compose -p pawprint-demo up -d --build
DEMO=1 PAW_PORT=8083 docker compose -p pawprint-demo exec pawprint cat /data/login-password
```

Use http://127.0.0.1:8083 in a separate browser profile. Demo data is created only on first startup. Demo mode disables outbound integrations. Use a clean checkout without private.env for demos.

## What to test

1. Add a pet, record, attachment and appointment. Restart and check persistence.
2. Enter two vaccinations with the same name and different given dates. The latest determines status. Earlier entries show as history. Review spelling and any missing dates.
3. Complete, snooze and edit reminders. Completing a recurring reminder advances its due date to the next future interval. Snooze mutes the item for seven days without changing its due date. Manual reminders remain independent of recorded treatments.
4. Log a dose or refill in Vaccines & meds. Enter the next date explicitly or leave it blank to clear it. Check History, expected and actual costs, and retiring and resuming a medication.
5. Check the dashboard on a phone and a desktop. Report bugs with synthetic examples, excluding personal records, secrets, exports and screenshots of real data.

## Privacy and operation

Use a trusted local computer. The default port binds to loopback. HTTP Basic authentication needs TLS outside localhost. Do not expose this service directly to the internet. Keep the Docker host and other containers trusted. There are no individual roles, public registration, or encrypted storage features. Closing the browser may be required to clear cached credentials. Store backups securely. Opening a map link sends that location to Google Maps.

To use a custom login, create an untracked private.env (permissions 600) with PET_TRACKER_USER and PET_TRACKER_PASSWORD, one KEY=value per line, then recreate the service. Keep this file outside any shared copy. Never commit local configuration. Set TZ in your shell before starting Compose to change the default America/New_York timezone.

## Schedule

Use the arrows to browse months or jump to a date. Select a day to see its entries and prefill dates for a visit, reminder or medical record. **Today** returns to the household date. **History** lists past visits, records, vaccinations and logged care across all months. Select a date in the list to return to that day. Overdue reminders remain due until completed.

The Schedule badge opens Due now when care is outstanding. Complete, snooze or reschedule reminders there. Adding an appointment saves it in Pawprint. Contact the clinic separately to book it.

New weight readings are converted to the pet’s profile unit. To change a pet’s default, open the pet, select **Edit**, choose **Weight unit**, review the preview and select **Save changes**. This converts that pet’s weight log and range. Notes and dates are preserved. Selecting a unit in **Add reading** only affects that entry. Use Edit record to link previously uploaded files. Pawprint no longer guesses which reports belong to a visit. Settings contains household backup options.

Run `node test_accessibility.cjs` to check form labels and pet selection. Run `python3.12 -B -m unittest` for the server tests.

The Schedule works locally with no external accounts. To run the calendar component tests with development dependencies installed, use `node test_schedule.cjs`.

## Optional integrations

Both connections default to **off**, even with credentials present. Demo mode always disables both. If you previously used sync, you must explicitly re-enable each service after upgrading.

| Setting in private.env | Google Calendar | Home Assistant |
|---|---|---|
| Off (default) | GOOGLE_CALENDAR_MODE=off | HA_MODE=off |
| Manual testing only | GOOGLE_CALENDAR_MODE=test | HA_MODE=test |
| Scheduled sync and manual testing | GOOGLE_CALENDAR_MODE=sync | HA_MODE=sync |

1. In **Integrations** select **How to connect**. On the computer running Docker use Python 3.9 or newer. For Google, download your own Desktop app OAuth client to `~/Downloads/pawprint-google.json` and run `python3 connect.py google`. The helper uses browser sign-in and creates a separate Pawprint Pet Care calendar with access limited to app-created calendars. For Home Assistant run `python3 connect.py home` and enter your trusted HTTPS URL and token at the prompt. Both helpers save credentials in `private.env` in test mode. Keep that file and the Google download private. Never include them in a shared copy.
2. Run `docker compose -p pawprint-test up -d --force-recreate` using the same project name as your installation. Open **Integrations** in the sidebar or **Optional integrations** on the welcome screen. Select the test for that service. Anyone signed into this household can run an enabled test.
3. Pawprint creates, reads, updates and deletes a sample record. Google gets a private, free event 60 days ahead with no guests. Home Assistant gets a unique temporary sensor. The test uses no pet records or notification services. Provider history may retain the change. If cleanup fails, check the displayed record name.
4. Only if you want automatic updates, change the chosen mode to `sync` and recreate the service. On startup and every 15 minutes Pawprint sends unsnoozed care titles, pet names and dates. Review your schedule first. To stop, set the mode to `off` and recreate. Previously synced records remain in the service.

### Credentials and behavior

* **Google Calendar**. Use a dedicated empty calendar and OAuth client with Calendar event write access. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN and GOOGLE_CALENDAR_ID. Use your own offline OAuth grant. Pawprint creates and updates events and removes its tracked events when they leave the schedule. It sets popup reminders 28, 14 and 7 days ahead. Timed visits reserve one hour. Preserve integration-state.json when moving an active installation to prevent duplicates. A restored backup omits this file. Reconcile or use a new empty calendar before enabling sync again.
* **Home Assistant**. Set HA_URL to your HTTPS base URL with a trusted certificate and HA_TOKEN to a dedicated user token. Display sensor.pawprint_care and its items attribute in a dashboard. Optionally set HA_NOTIFY to the service name after notify. to send alerts on days 30, 14 and 7. There is no catch-up for days the app was offline. A matching calendar alert may also fire.

## Backup and restore

Pawprint checks for changes every 15 minutes, refreshes the current daily ZIP in /data/backups and keeps 14 days. To force a fresh snapshot before copying files, run `docker compose -p pawprint-test exec pawprint python backup.py`. Copy backups off the host regularly. Each includes SQLite and linked uploads. The dashboard’s SQLite download alone excludes uploads. Login credentials and sync state are excluded. Backups are unencrypted.

```sh
docker compose -p pawprint-test cp pawprint:/data/backups ./backups
python3 backup.py backups/care-YYYY-MM-DD.zip ./restored
```

Substitute the actual date. Test a trusted archive in a new empty directory. Verify records and attachments before using the restored directory as a separate /data mount. Never overwrite a live volume.

## Development

Run `python3 -m unittest -v` and `python3 verify.py` with Python 3.12+ and Docker. The latter builds a disposable image, starts two containers with networking disabled, checks authentication and data isolation, then removes the test containers and image. No host data is mounted.

The browser bundle and third-party notices are included. To rebuild after editing JSX use `npm install --ignore-scripts` followed by `npm run build`. Docker only copies the runtime files. The Python service uses the standard library. This is a private beta. Check applicable code and artwork rights before redistribution.

## Vet record PDF

Open a pet profile and choose **Export vet records**. The current pet is selected. Check other pets to combine them in one PDF. A saved photo appears in the chooser. Including the photo in the document is a separate choice under that pet’s extra details.

**Boarding / Grooming** starts with the last completed visit and vaccinations. **Vet handoff** adds clinic contacts, active medications, allergies, visits and lab records. Review the selected sections and date range. A medical record categorized as Wellness, Exam, Dental, Illness, Surgery, Visit, Vet visit or Follow-up is treated as a completed visit through today. Confirm additional scheduled visits individually for this export. A past calendar date alone does not establish attendance. Grooming appointments do not count as vet visits.

Use the Allergy medical record type and put the allergy and reaction in the title. Test titles come from Lab, Test, Lab test, Imaging and Diagnostic records. Notes stay private unless you opt in. You can also enter reactions, contact details and care instructions for this export only. With multiple pets, removing one clears all its private selections. Changing the preset resets the section list but preserves explicit per-pet choices.

Open the preview, check all pages and download the PDF locally. The text view reflows the summary for small screens. The generated document is an owner summary, not proof of vaccination. For signed proof, select the original under that pet’s extra details. Supported originals include unlocked PDFs (up to 100 pages each), JPEG and PNG, up to 50 MB combined. Each selected file is included in full as a PDF attachment alongside a page preview. Annotations and signatures may only appear in the original. Inspect attachments in a compatible reader before sharing. They can contain private details, hidden text and metadata even when summary fields are excluded.

The browser generates the file using local application assets. Pawprint sends no PDF to an outside service and creates no public link. Protect the downloaded copy. Document text uses a Latin font. If a character cannot be rendered, generation stops to avoid silently changing medical information.

Developers can run the export acceptance tests with Node 22.12 or later and Poppler utilities installed. Run `npm run build` then `node test_vet_export.cjs`. Both bundle.js and the on-demand vet-pdf.js ship in the Docker image.
