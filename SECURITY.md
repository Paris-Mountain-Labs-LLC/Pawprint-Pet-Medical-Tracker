# Reporting a security issue

[Report a vulnerability privately on GitHub](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/security/advisories/new). Avoid public issues for problems involving sign-in, access to records, backups, attachments or connector permissions.

Include your Pawprint version, installation method, expected access boundaries, actual behavior and steps to reproduce with fictional data. Remove passwords, tokens, API keys, account details, database files and personal records.

Security fixes target the latest release. Check **About Pawprint** for updates. Review the release notes and make a backup before upgrading.

## Protect your household

- Keep the app on a trusted computer. The default web address is local to that machine.
- Everyone with the shared login can change or delete the entire household’s records.
- Protect backups and exports as carefully as the live database. Original files attached to a PDF may contain extra information.
- Revoke a compromised connector grant at its provider. Rotate exposed credentials before reconnecting.

## AI assistants

Use an individual key for each client. A key covers the entire household. Anyone with the owner login can create keys, approve requests and change permissions. Restrict access to the Docker host and client configuration. The internal MCP network carries the key between the two services. Keep unrelated containers off that network.

The app records assistant changes, including summaries and pending request details. Treat this history as private. The restore helper invalidates keys and cancels pending requests. Manually replacing a SQLite file or volume can restore prior access. Review permissions before bringing a manually restored system online.
