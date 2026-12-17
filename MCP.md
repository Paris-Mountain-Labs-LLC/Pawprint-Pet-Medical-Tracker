# Pawprint Pet Medical Tracker for MCP

Use a local AI client that can start an MCP server over standard input and output (stdio). The optional server reads your household’s current records each time you ask a question. The regular installation leaves it off.

## Choose a connection

| Where your assistant runs | What to configure |
| --- | --- |
| ChatGPT Work Mode with local Codex MCP support, Claude Code or another local client | Use the **stdio** command below. There is no URL, port or API key. |
| A local client on a second computer | Use a trusted SSH connection that runs the same stdio command on the Docker host. |
| ChatGPT custom apps or Gemini web apps | Use a separate **Streamable HTTP** gateway with HTTPS and OAuth. Enter its MCP URL in the assistant. |
| A client that imports an OpenAPI document, such as a custom Muse connector | Use an authenticated OpenAPI adapter that explicitly maps the read tools to HTTP operations. An MCP URL is not an OpenAPI document. |

The app address at `http://127.0.0.1:8082` is for the browser. Do not enter it as an MCP URL. Only the local stdio server ships with this release. Your pet records never come from the project website.

## Set up the connection

1. Follow the [installation guide](README.md#installation). Start Pawprint and add a pet. Leave Docker running.
2. In the same folder as `compose.yaml`, run the command for your installation. Repeat after an update.

**Prebuilt image**

```sh
docker compose -p pawprint-test pull mcp
```

**Source checkout**

```sh
docker compose -p pawprint-test build mcp
```

3. In your local client’s MCP settings, add the following entry to its existing server list. Replace the example path with the absolute path to your own Compose file. Use the same project name and time zone as your app. On Windows use forward slashes in the path. If the client cannot find Docker, specify the absolute path to the Docker executable.

```json
{
  "mcpServers": {
    "pawprint": {
      "command": "docker",
      "args": ["compose", "-f", "/absolute/path/to/pawprint/compose.yaml", "-p", "pawprint-test", "run", "--rm", "--no-deps", "-T", "mcp"]
    }
  }
}
```

4. Restart the client, enable Pawprint and ask “Which pets are in Pawprint?” If you see the wrong household, disconnect and check the project name and DEMO setting. For the separate sample household, build with `-p pawprint-demo`, use that project in the client and set `DEMO=1` in the client’s server environment.
5. To disconnect, remove the entry and restart your client. This leaves your household records intact.

### Local Codex setup

Run this from the Pawprint folder after building the optional service. This example uses a macOS or Linux shell and the default project name.

```sh
codex mcp add pawprint -- docker compose -f "$PWD/compose.yaml" -p pawprint-test run --rm --no-deps -T mcp
codex mcp get pawprint
```

Start a new session and ask for the pet list. To disconnect, run `codex mcp remove pawprint`. Registering a local server does not install a cloud app in ChatGPT.

### Another computer over SSH

If you already have a trusted SSH connection, configure your client to launch `ssh` with these arguments, replacing the host alias and path. Verify the host key first. Use a dedicated, restricted key that permits only this command. Do not grant a new account unrestricted Docker access.

```text
-T -o BatchMode=yes pawprint-host docker compose -f /srv/pawprint/compose.yaml -p pawprint-test run --rm --no-deps -T mcp
```

### ChatGPT and Gemini over HTTPS

1. On the host, configure an MCP gateway that can start the stdio command above or register the same six read tools. Limit access to your account. Use a separate OAuth client grant for each assistant.
2. Publish only the protected gateway through a reverse proxy or outbound tunnel with TLS. A typical URL is `https://pets.example.com/mcp`. This is an example, not a hosted Pawprint service. A tunnel alone does not authenticate the assistant.
3. Configure OAuth discovery, registered callback URLs, PKCE, token audience validation and revocation. Keep each client’s callbacks and permissions separate. Test that unauthenticated requests get HTTP 401 and cannot retrieve records.
4. In ChatGPT’s custom app setup or Gemini’s custom app settings, enter the complete HTTPS MCP URL. Sign in as the owner, review the requested access and approve it. Refresh the tool list after updating a gateway. If the client cannot discover tools, check the OAuth resource URL, proxy routing and callback registration.
5. Test with a sample household first. Look for the six tools below, check one known date and verify that write operations and chip lookup are unavailable. Disconnect in the client and revoke the gateway grant when finished.

Do not expose the app port, a database share or the Docker socket. Never paste your Pawprint owner password into an assistant. Avoid reusing a food or budget connector token for pet records.

### OpenAPI clients

Use an adapter with a dedicated credential and a narrow route allowlist. Publish its OpenAPI schema and configure the connector to send its credential as an authorization header. Validate requests and responses with sample records before enabling household access. Keep the adapter separate from any endpoints that approve or save changes.

## What you can ask

| Example | Tool |
| --- | --- |
| Which pets are in my household? | `list_pets` |
| What’s overdue for Pip, and what’s due in the next 14 days? | `care_due` |
| When did I last log a dose or refill for Pip? | `medications` |
| Show Miso’s vaccination history, including earlier doses. | `vaccinations` |
| Which allergies and reactions are recorded for Pip? | `medical_history` |
| How has Pip’s weight changed over the last six months? | `weight_history` |

Use the pet ID from `list_pets` for each query. Check the selected pet when names match. For long histories, request additional pages with limit and offset. Care due excludes snoozed items unless requested. A scheduled date does not confirm treatment. Use the app to review reports, open attachments or make changes.

## Privacy and access

The client can query **every pet in this household**. Connect only clients you trust. The MCP container has no network access or listening port. It mounts the household volume read-only, including private files, and opens SQLite in read-only mode. The tools return selected fields only. Titles, medication names and other returned text can contain personal information. Your AI client may send tool results to its provider.

No tool exposes uploaded files, private note fields, login credentials or costs. Microchip lookup is disabled by default. To enable it, add `"env": {"PAW_MCP_MICROCHIP": "1"}` beside `"command"` in the client entry and restart the client. This permits the client to retrieve full chip numbers for all pets. Remove that setting to disable it.

This version runs locally. A cloud client that asks for an HTTPS URL needs a separate authenticated bridge. Do not expose the Pawprint web app or Docker socket to the internet. You can also [share a reviewed report](README.md#use-a-report-with-an-ai-assistant) with an assistant of your choice.

## Verification for contributors

In a clean checkout with Python 3.12 or newer, create a virtual environment and install `mcp==1.30.0`. Run `python verify_mcp.py` to exercise the official SDK client against disposable records. Add `--docker` to verify the Compose service using a temporary demo project and volume. The check removes only that temporary project and its volume.
