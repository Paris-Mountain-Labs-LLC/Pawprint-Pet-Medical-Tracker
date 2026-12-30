# Pawprint Pet Medical Tracker

[![Install with Docker](https://img.shields.io/badge/Install-Docker-1261A0?logo=docker&logoColor=white)](#installation)
[![MIT license](https://img.shields.io/badge/License-MIT-176951)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker?include_prereleases&label=release)](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/releases)
[![Clean installation](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/actions/workflows/clean.yml/badge.svg?branch=main)](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/actions/workflows/clean.yml)

[Website](https://pawprintpethealth.com/) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Pawprint keeps a complete medical record for each pet in your household. Save visit notes and lab reports, track medication doses and vaccination dates, and prepare a PDF for a new vet or groomer. The app runs on your computer and stores your household’s records in a Docker volume.

[Installation](#installation) · [Using Pawprint](#using-pawprint) · [Scan vet documents](#scan-vet-documents) · [Vet reports](#vet-record-pdf) · [Connect an AI assistant](MCP.md) · [Backups](#backup-and-restore) · [Optional demo](#optional-demo)

## Installation

### Install v0.2.5 with Docker

This release is available as source. The JavaScript is included, so you only need Docker and Compose. Follow [Build from source](#build-from-source) below for v0.2.5. For a first look with fictional pets, see the [optional demo](#optional-demo). AI access stays off until you create a key.

Receipt review now keeps unfinished selections and edits on the same browser, while preserving the original file. You can view the source, read extracted text, retry or add details manually. Nothing goes into the chart until you choose to save. Pawprint also supports light, dark and system appearance and stronger field outlines. In v0.2.5, vaccination dates stay labeled on phones, keyboard navigation returns focus correctly, missing profile information is explicit, and report and select controls are easier to use on small screens.

The older [v0.2.0 release](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/releases/tag/v0.2.0) still has a public prebuilt-image template. For v0.2.5, use the source install below.

### First-time setup

Add a pet, then upload a vet document to review suggested entries. Choose or add a clinic and enter an appointment or reminder only if the details are still missing. You can skip steps and resume later. Existing households can open **Start guided setup** from the dashboard; their records are not replaced. The last screen lets you preview a boarding report privately.

### Updating from v0.2.0 through v0.2.4

Back up the household, including uploads, before changing the deployment. If you already build from source, update to the v0.2.5 source and rebuild using the same project name, environment and volume. If you use the older prebuilt images, first test v0.2.5 in a separate project. To upgrade, keep your existing private environment, project name, ports and volume settings. In your Compose file, replace the `pawprint` image reference with `build: .` and, if you use MCP, replace its image reference with the `build` block from the new source `compose.yaml`. The build context must be the v0.2.5 source folder. Then run `docker compose up -d --build`; include `--profile mcp` before `up` if you use MCP. Don't remove your existing volume.

### Moving from v0.1.0 to v0.2.0

Test in a separate demo project first. Back up the current household before switching versions. The app creates its assistant tables on startup. Older assistants that mount the database directly bypass the new controls. [Replace them with the API bridge](MCP.md#upgrade-from-the-read-only-bridge) before relying on these permissions. If a rollback is necessary, use the previous version and a separate restore of the pre-upgrade backup. Keep the newer volume intact so you can reconcile any later changes.

### Check for updates

Choose **About Pawprint → Check for updates**. The server contacts GitHub only when you request a check. GitHub receives the network request without any household records. Beta installations include newer betas. No update is installed automatically.

[Back up your records and uploads](#backup-and-restore) before upgrading. Keep the same Compose project name, environment settings and volume. Follow [Updating from v0.2.0 through v0.2.4](#updating-from-v020-through-v024) to build this release.

### Build from source

#### 1. Get the app

Install and start Docker Desktop, or use Docker Engine with Docker Compose 2.24 or newer. Download the [v0.2.5 source ZIP](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/archive/refs/tags/v0.2.5.zip), extract the archive and open Terminal or PowerShell in the folder containing `compose.yaml`. If you have Git, you can instead run these commands.

```sh
git clone --branch v0.2.5 https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker.git
cd Pawprint-Pet-Medical-Tracker
```

#### 2. Start Pawprint

```sh
docker compose -p pawprint-test up -d --build
```

Keep using the same project name for all commands. Despite its name, `pawprint-test` starts an empty household for your own records. Changing the project name points Pawprint at a different volume.

#### 3. Find your password

The first time Pawprint starts, it generates a password and saves it **inside the container’s data volume**. Run this command in the same terminal, from the same folder.

```sh
docker compose -p pawprint-test exec pawprint cat /data/login-password
```

The line printed below the command is your password. Copy just that line and save it in a password manager. You can repeat the command to retrieve the same password. If startup is still in progress, run `docker compose -p pawprint-test ps` and retry once the service is running.

#### 4. Sign in

Open [Pawprint on this computer](http://127.0.0.1:8082). At the browser prompt, enter **owner** as the username and paste the password from step 3. You do not need a Google or GitHub login to use the app.

Everyone with this sign-in can view, edit, export and delete all household records. Keep it private.

## Using Pawprint

### Set up your household

1. Set the household name on the welcome screen and choose **Add a pet**. Enter the pet’s name, species and weight unit.
2. Open **Vet contacts** to save the clinic’s details. Open the pet and select **Edit** to add the microchip number, license and other profile details.
3. Use **Add a pet** again for each animal. Select a pet to see its chart. The **Dashboard** and **Schedule** cover the whole household.

### Scan vet documents

Build a pet’s history with less typing. Upload a vet receipt, printed visit summary, PDF, or clear photo right after adding a pet. You can also open **Documents → Upload document** at any time.

1. **Upload the original.** The file stays in the pet’s **Documents**, whether you keep any suggested details or skip review.
2. **Review the suggestions.** Pawprint looks for details such as a clinic, measured weight, booked appointment, follow-up reminder, or prescription. It shows the source text beside each suggestion. Check the pet and verify dates, units, doses, and instructions.
3. **Choose what to keep.** Nothing is selected by default. Edit the details you want and choose **Save selected**. You can reopen the review later. If a suggestion is missing, add it manually.

On a device, the document reader runs on that device; in Docker, it runs in your own Pawprint installation. It does not send documents to a cloud OCR or AI provider. Start with clean, printed documents. An unreadable field stays blank, and an old prescription or medication already given shouldn’t become an active medication. Follow-up suggestions do not book appointments. Add the completed visit under **Medical records** when you need a separate timeline entry, and link the original there.

In the separate Android preview, a readable receipt can also draft a completed visit. Pick which tests or treatments to keep as visit notes, or add selected medications to prescription history or ongoing care. The preview can save an optional dated next-dose or refill reminder. It does not turn the printed dosing frequency into recurring alerts.

See [how document review works and what each version supports](DOCUMENT_REVIEW.md).

### Record a visit, a lab result or an allergy

1. Open a pet and choose **Medical records → Add record**. Select the record type, enter the date and title, and add the clinic, notes and costs as appropriate.
2. For an allergy, choose **Allergy** and name both the trigger and reaction in the title. For example, use “Adhesive tape caused redness.” This makes the reaction visible in the vet report even when notes are excluded.
3. Upload the clinic’s file under **Documents** for that pet. Edit the record to link the uploaded file. Check the date and pet before saving.
4. Use the filters above the timeline to find a previous test or visit. Search by pet, record title or document name when you don’t know the date.

![Pip’s medical history with exam, lab and allergy records](pawprint-records.png)

### Track vaccines, doses and refills

1. Choose **Vaccines & meds → Add vaccine**. Record the vaccine name, date given and next due date. Use the same name for each booster so earlier doses appear in history.
2. Choose **Add medication** for a prescription or preventive. Record the dose, frequency and next dose or refill date from your vet’s instructions.
3. Check **History** before giving a dose. Choose **Log dose** after giving it, or **Refill** when you pick it up. Enter the next date explicitly. Leaving it blank clears that due date.
4. Use **Retire** when a medication ends. Its history remains available.

![Pip’s vaccine due dates and the Log dose, Refill and Retire buttons](pawprint-medications.png)

### Track weight and food

Open **Weight → Add reading** and enter the date, amount and unit. Compare the chart with earlier readings. Use **Food & diet** to keep the current food and feeding routine with the pet’s chart.

New weight readings are converted to the pet’s profile unit. To change a pet’s default, open the pet, select **Edit**, choose **Weight unit**, review the preview and select **Save changes**. This converts that pet’s weight log and range. Notes and dates are preserved. Selecting a unit in **Add reading** only affects that entry.

### Plan follow-up care

Use **Schedule** to add a reminder for the day you should call the clinic. Once the clinic confirms a time, select that date and add the appointment. Pawprint does not book it for you.

Open **Due now** to complete, snooze or reschedule reminders. Completing a recurring reminder advances it to the next future interval. Snoozing hides it for seven days without changing the due date. Logging a treatment does not complete a separate manual reminder.

## Vet record PDF

Open a pet profile and choose **Export vet records**. The current pet is selected. Check other pets to combine them in one PDF. A saved photo appears in the chooser. Including the photo in the document is a separate choice under that pet’s extra details.

**Boarding / Grooming** starts with the last completed visit and vaccinations. **Vet handoff** adds clinic contacts, active medications, allergies, visits and lab records. Review the selected sections and date range. A medical record categorized as Wellness, Exam, Dental, Illness, Surgery, Visit, Vet visit or Follow-up is treated as a completed visit through today. Confirm additional scheduled visits individually for this export. A past calendar date alone does not establish attendance. Grooming appointments do not count as vet visits.

Use the Allergy medical record type and put the allergy and reaction in the title. Test titles come from Lab, Test, Lab test, Imaging and Diagnostic records. Notes stay private unless you opt in. You can also enter reactions, contact details and care instructions for this export only. With multiple pets, removing one clears all its private selections. Changing the preset resets the section list but preserves explicit per-pet choices.

Open the preview, check all pages and download the PDF locally. The text view reflows the summary for small screens. The generated document is an owner summary, not proof of vaccination. For signed proof, select the original under that pet’s extra details. Supported originals include unlocked PDFs (up to 100 pages each), JPEG and PNG, up to 50 MB combined. Each selected file is included in full as a PDF attachment alongside a page preview. Annotations and signatures may only appear in the original. Inspect attachments in a compatible reader before sharing. They can contain private details, hidden text and metadata even when summary fields are excluded.

The browser generates the file using local application assets. Pawprint sends no PDF to an outside service and creates no public link. Protect the downloaded copy. Document text uses a Latin font. If a character cannot be rendered, generation stops to avoid silently changing medical information.

### Connect a local AI assistant

See [connection options for local clients, ChatGPT, Gemini and OpenAPI](MCP.md#choose-a-connection). The [optional MCP server](MCP.md) lets a compatible client look up medications, doses, reminders, appointments, vaccinations, weight trends and medical history. Version 0.2.0 also lets you log weights and medication doses, add appointments and record completed vet visits. Access starts off. In **Integrations → AI assistants**, create a separate read-only key for each client. Choose **Review first** to approve each change in Pawprint or **Automatic** to save immediately. Review, undo or revoke access from the same screen. Follow the [MCP setup and upgrade guide](MCP.md) before replacing an older bridge.

For a first test, use **Review first** in the demo. Ask the assistant to add a completed visit for Pip. Check the pet, date and clinic under **Waiting for review** before you approve. Open **Change history** to undo the test entry. [See the walkthrough](MCP.md#try-a-change-with-the-demo-household).

![Pawprint AI assistants with a demo visit for Pip waiting for approval and the Review first access setting](pawprint-assistant-review.png)

### Use a report with an AI assistant

Review the PDF and its attachments before uploading it to ChatGPT, Claude or Gemini. Try asking “List each vaccine and its recorded due date. Flag missing dates.” Check the answer against the original records. Uploading sends the file to your chosen provider. For direct local access, follow the [MCP setup guide](MCP.md).

## Stop and restart

Run `docker compose -p pawprint-test stop` to stop Pawprint and `docker compose -p pawprint-test start` to restart it. Keep the volume. Removing it deletes the household data and generated password.

## Backup and restore

Pawprint checks for changes every 15 minutes, refreshes the current daily ZIP in /data/backups and keeps 14 days. To force a fresh snapshot before copying files, run `docker compose -p pawprint-test exec pawprint python backup.py`. Copy backups off the host regularly. Each includes SQLite and linked uploads. The dashboard’s SQLite download alone excludes uploads. Login credentials and sync state are excluded. Backups are unencrypted.

```sh
docker compose -p pawprint-test cp pawprint:/data/backups ./backups
python3 backup.py backups/care-YYYY-MM-DD.zip ./restored
```

Substitute the actual date. Test a trusted archive in a new empty directory. Verify records and attachments before using the restored directory as a separate /data mount. Never overwrite a live volume.

The v0.2.0 restore helper disables old assistant keys and cancels pending requests. Create fresh keys after verifying the restore. The archive contains assistant key hashes and activity history. Restoring a raw database manually can bring revoked keys back into use.

## Privacy and operation

Use a trusted local computer. The default port binds to loopback. HTTP Basic authentication needs TLS outside localhost. Do not expose this service directly to the internet. Keep the Docker host and other containers trusted. There are no individual roles, public registration, or encrypted storage features. Closing the browser may be required to clear cached credentials. Store backups securely. Opening a map link sends that location to Google Maps.

To use a custom login, create an untracked private.env (permissions 600) with PET_TRACKER_USER and PET_TRACKER_PASSWORD, one KEY=value per line, then recreate the service. Keep this file outside any shared copy. Never commit local configuration. Set TZ in your shell before starting Compose to change the default America/New_York timezone.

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

## Optional demo

To try the fictional Pip and Miso household separately on macOS or Linux, run

```sh
DEMO=1 PAW_PORT=8083 docker compose -p pawprint-demo up -d --build
DEMO=1 PAW_PORT=8083 docker compose -p pawprint-demo exec pawprint cat /data/login-password
```

Use http://127.0.0.1:8083 in a separate browser profile. Demo data is created only on first startup. Demo mode disables outbound integrations. Use a clean checkout without private.env for demos.

Sign in as **owner** with the password printed by the second demo command. Stop the demo with `docker compose -p pawprint-demo down`.

## Development

Run `python3 -m unittest -v` and `python3 verify.py` with Python 3.12+ and Docker. The latter builds a disposable image, starts two containers with networking disabled, checks authentication and data isolation, then removes the test containers and image. No host data is mounted.

The browser bundle and third-party notices are included. To rebuild after editing JSX use `npm install --ignore-scripts` followed by `npm run build`. Docker only copies the runtime files. The Python service uses the standard library. Pawprint is in beta.

## License

Original Pawprint code is available under the [MIT License](LICENSE). Third-party components retain their own licenses. See [NOTICE.txt](NOTICE.txt). Artwork and screenshots are excluded from this code license.

Developers can run the export acceptance tests with Node 22.12 or later and Poppler utilities installed. Run `npm run build` then `node test_vet_export.cjs`. Both bundle.js and the on-demand vet-pdf.js ship in the Docker image.

Run `node test_accessibility.cjs` to check form labels and pet selection. Run `python3.12 -B -m unittest` for the server tests.

The Schedule works locally with no external accounts. To run the calendar component tests with development dependencies installed, use `node test_schedule.cjs`.

### Manual checks for contributors

1. Add a pet, record, attachment and appointment. Restart and check persistence.
2. Enter two vaccinations with the same name and different given dates. The latest determines status. Earlier entries show as history. Review spelling and any missing dates.
3. Complete, snooze and edit reminders. Completing a recurring reminder advances its due date to the next future interval. Snooze mutes the item for seven days without changing its due date. Manual reminders remain independent of recorded treatments.
4. Log a dose or refill in Vaccines & meds. Enter the next date explicitly or leave it blank to clear it. Check History, expected and actual costs, and retiring and resuming a medication.
5. Check the dashboard on a phone and a desktop. Report bugs with synthetic examples, excluding personal records, secrets, exports and screenshots of real data.
