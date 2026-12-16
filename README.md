# Pawprint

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

## Optional integrations

Leave all integration fields absent for local-only use. Only configure your own accounts. Recreate the service after editing private.env. Every 15 minutes, enabled integrations receive unsnoozed care titles, pet names and dates. Review imported dates first. The integrations are optional and experimental.

* **Google Calendar**. Use a dedicated empty calendar and OAuth client with Calendar event write access. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN and GOOGLE_CALENDAR_ID. Use your own offline OAuth grant. Pawprint creates and updates events and removes its tracked events when they leave the schedule. It sets popup reminders 30, 14 and 7 days ahead. Timed visits reserve one hour. Preserve integration-state.json when moving an active installation to prevent duplicates. A restored backup omits this file. Reconcile or use a new empty calendar before enabling sync again.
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
