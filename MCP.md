# Pawprint Pet Medical Tracker for MCP

Use a local AI client that can start an MCP server over standard input and output (stdio). The optional server reads your household’s current records each time you ask a question. The regular installation leaves it off.

## Set up the connection

1. Follow the [installation guide](README.md#installation). Start Pawprint and add a pet. Leave Docker running.
2. In the same folder as `compose.yaml`, build the optional server once. Repeat the build after updating Pawprint.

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
