# Contributing to Pawprint

[Open an issue](https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker/issues/new/choose) with a fictional example before starting a large change. Use [private reporting](SECURITY.md) for security issues.

1. Fork the repository, create a branch and work in a clean checkout. Use the [optional demo](README.md#optional-demo) with a separate volume.
2. Add a regression test for the behavior you changed. For a visual change, check desktop and phone widths, keyboard navigation and readable labels.
3. For frontend changes use Node 22.12 or later, run `npm install --ignore-scripts` and `npm run build`, then include updated tracked browser bundles and notices. Install Poppler for the PDF checks.
4. Run the checks below with Python 3.12 or later and Docker. For MCP changes, also run [the MCP checks](#assistant-tests).
5. Submit a pull request describing what changed, how you tested it and any migration or rollback steps. Use only fictional records in screenshots. Check your diff for private files, tokens and credentials.

```sh
python3 -m unittest
docker compose config --quiet
python3 verify.py
node test_accessibility.cjs
node test_integrations.cjs
node test_schedule.cjs
node test_vet_export.cjs
```

## Assistant tests

Run `python3 -m unittest` and, with `mcp==1.30.0` installed, `python3 verify_mcp.py`. Add `--docker` to test the Compose bridge. For the optional UI check, install the JS dependencies and Playwright Chromium (`npm install --no-save playwright`, `npx playwright install chromium`), then run `python3 verify_ai_ui.py`. The tests create temporary demo households.
