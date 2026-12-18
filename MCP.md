# Connect an AI assistant to Pawprint

Pawprint v0.2.0 gives each assistant its own key. A fresh installation has no assistant access. Start with the [demo household](README.md#optional-demo) and try “What care is due for Pip this month?”

## Choose a connection

| Client | Connection |
| --- | --- |
| Local MCP client, including a local Codex or Claude client with stdio support | Start the Docker command below from the client. |
| A second computer | Use a trusted SSH connection to run the same command on the Docker host. Keep the key on that host. |
| Hosted assistants such as Gemini or ChatGPT web | Use a separately managed HTTPS MCP gateway with OAuth and one dedicated Pawprint credential per assistant. |
| OpenAPI clients such as Muse | A separate authenticated adapter must map the operations to Pawprint. Keep its credentials in the client's secure store. |

This release includes the local stdio server and the app API. It does not publish a remote endpoint, configure a tunnel or install a hosted gateway. The browser address is not a remote MCP URL. Never publish the household app or its database to connect an assistant.

## Set up the connection

1. Start the [app](README.md#installation) and sign in as the household owner. Keep the app running.
2. Go to **Integrations → AI assistants**. Enter a name you will recognize in history, such as “Claude on laptop.” Select **Create key**.
3. Copy the key into your client's private environment as `PAW_AI_KEY`. Select **Hide key**. The app stores a hash and cannot display the original again. If you lose a key, revoke it and issue a new one. Never send keys in chat, include them in URLs or commit them.
4. For a source installation, build the bridge once with `docker compose -p pawprint-test build mcp`. For a matching released image installation, use `docker compose -p pawprint-test pull mcp`. Use the same project name and Compose file as the running app.
5. In your client's MCP settings, set the working directory to the Compose folder. Use `docker` as the command and supply the following arguments in order. If your client lacks a working directory setting, add `-f` and the absolute path to your Compose file after `compose`.

```json
["compose", "-p", "pawprint-test", "run", "--rm", "--no-deps", "-T", "mcp"]
```

For the demo, replace `pawprint-test` with `pawprint-demo` in every command. Keep demo and personal keys separate. The bridge has no database volume and uses the running app on the project's internal network. It exits when the client disconnects.

6. Restart the client. Ask “List my pets using Pawprint.” The demo should return Pip and Miso. Check **Last used** in Integrations. The app checks permissions on every request, even in an existing session.

### Run without Docker

In a virtual environment with Python 3.12 or newer, run `python -m pip install mcp==1.30.0`. Configure the client to run that environment's Python with the full path to `pawprint_mcp.py`. Set `PAW_AI_KEY` as above and `PAW_URL` to the app's base URL, for example `http://127.0.0.1:8083` for the demo. The default is `http://127.0.0.1:8082`. Use HTTPS beyond loopback or the internal Docker service. Redirects are refused.

## Try a change with the demo household

Start with the [source demo](README.md#optional-demo) in its own directory. Keep your existing clients and their keys unchanged. In that same directory, build the bridge.

```sh
DEMO=1 PAW_PORT=8083 docker compose -p pawprint-demo build mcp
```

Create a key on the demo site at [localhost port 8083](http://127.0.0.1:8083). Give the new client a distinct name such as **Pawprint demo**. In clients that support a command and argument array, use the following example. Replace the file path with the full path to the extracted Compose file. Supply the demo key through the client's private environment.

```json
{
  "command": "docker",
  "args": ["compose", "-f", "/absolute/path/to/compose.yaml", "-p", "pawprint-demo", "run", "--rm", "--no-deps", "-T", "mcp"]
}
```

1. Ask the assistant to list the pets. You should see **Pip** and **Miso**. Stop if you see your own household.
2. In **Integrations → AI assistants**, choose **Review first** for the demo assistant and click **Save access**.
3. Ask “Record a completed routine visit for Pip yesterday at Example Clinic.” The assistant should say it is waiting for approval.
4. In Pawprint, click **Refresh**. Check the proposed visit under **Waiting for review**. Select **Approve** and open Pip’s medical history. **Reject** would leave the record unchanged.
5. Return to Integrations. Open **Change history** and select **Undo** for the sample visit. Revoke the demo key when finished.

![Pawprint AI assistants with a demo visit for Pip waiting for approval and the Review first access setting](pawprint-assistant-review.png)

## Choose what each assistant can do

| Access | Effect |
| --- | --- |
| Off | Temporarily blocks the key. |
| Read only | New keys start here. The assistant can read records for every pet. |
| Review first | A change waits under **Integrations → AI assistants → Waiting for review**. Choose **Approve** or **Reject** from any device that can securely access your Pawprint app. |
| Automatic | Saves valid changes immediately. Anyone holding the key can perform the four writes. |

Choose a mode and select **Save access**. Changing permissions cancels pending requests from that assistant. **Revoke key** permanently disables that key. Microchip access is separate. Check **Include microchip numbers** and set `PAW_MCP_MICROCHIP=1` in that client's environment to expose the optional tool. The server enforces the checkbox even for direct API requests.

Use **Refresh** to see new requests or wait for the next 15-second update. **Change history** shows the latest 100 decisions and automatic saves. **Undo** removes an unchanged entry. Undoing a dose also restores its previous due date. Pawprint refuses to undo conflicting edits, later doses or a visit with linked attachments. A deleted entry cannot be recovered through Undo. External calendars and previously shared results may retain copies.

## Try the tools

Read tools include `list_pets`, `care_due`, `medications`, `vaccinations`, `medical_history` and `weight_history`. Medical history returns dates, types and titles, including allergy and test entries. Free-form notes, file contents and household credentials are excluded. The assistant provider can receive the results.

| Write tool | Example for the demo |
| --- | --- |
| `log_weight` | “Record Pip’s weight today as 22 lb.” Pawprint converts to the profile unit. |
| `log_dose` | “I gave Pip the sample medication today. The next dose is due tomorrow.” Use only confirmed information. |
| `add_appointment` | “Add a wellness check for Miso next Friday at 2 PM.” This records a future appointment without contacting the clinic. |
| `add_vet_visit` | “Add a completed dental visit for Pip yesterday at Example Clinic.” This adds a medical history entry. |

Have the assistant resolve pet and medication IDs first. Use household-local dates in YYYY-MM-DD format and times in HH:MM. Dose entries are limited to today and one per medication name per pet per day. Use the app for additional doses. If a scheduled dose is due or overdue, provide the next due date. Pawprint does not calculate a dosing schedule.

A pending result has `saved=false`. Only `saved=true` confirms an immediate save. Repeated entries are checked against existing data, including when approving a request. If a call times out, check Change history before retrying. If a request becomes stale, reject it and submit a corrected one.

## Upgrade from the read-only bridge

Stop older MCP clients and remove their direct database mounts. Back up the household and update **both** services. Create new keys in Integrations. Legacy tools with direct database access bypass these permissions. Existing third-party gateways need an explicit migration.

An authenticated adapter can send JSON such as `{"tool":"list_pets","args":{}}` to `POST /api/ai/tool` with `Authorization: Bearer <assistant-key>`. Keep that key separate from user sign-in. A client key cannot administer permissions, approve changes or undo records. Do not pass the owner password to an assistant.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Assistant lists tools but requests are denied | Check the key belongs to this household and the assistant is active. Tool discovery alone does not grant access. |
| Assistant can read but cannot save | Read-only is the default. Save a new permission level and try the request again. |
| No visit appears after a request | Look under **Waiting for review**. A pending request has not changed the record. |
| Pawprint reports a possible duplicate | Review the existing history or schedule before resubmitting. For more than one dose on the same date, use the app. |
| The bridge cannot reach Pawprint | Check the app is running, the Compose project matches and both services use the same version. For a direct Python connection, check the port in PAW_URL. |
| A key was lost or shared | Revoke it and create a replacement. Revocation does not erase prior conversations or copies held by the assistant provider. |
