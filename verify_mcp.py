"""Exercise the MCP protocol with disposable data, including the optional Docker profile."""
import asyncio
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def check(params, chip):
    async with stdio_client(params) as streams, ClientSession(*streams) as client:
        await client.initialize()
        tools = (await client.list_tools()).tools
        assert {t.name for t in tools} == {
            "list_pets", "care_due", "medications", "vaccinations", "medical_history",
            "weight_history"} | ({"microchip"} if chip else set())
        assert all(t.annotations.readOnlyHint for t in tools)

        async def call(name, **args):
            result = await client.call_tool(name, args)
            assert not result.isError, result.content
            text = str(result.content)
            assert "PRIVATE" not in text
            return text

        assert "pip" in await call("list_pets")
        assert "Sample vaccine" in await call("vaccinations", pet_id="miso")
        assert "Sample vaccine" not in await call("vaccinations", pet_id="pip")
        assert "Checkup" in await call("care_due", pet_id="miso")
        assert "Checkup" not in await call("care_due", pet_id="miso", days=0)
        assert "Sample medication" in await call("medications", pet_id="pip")
        assert "kg" in await call("weight_history", pet_id="pip")
        history = await call("medical_history", pet_id="pip", category="allergies")
        if chip:
            assert "Tape" in history
            assert "00042" in await call("microchip", pet_id="pip")
        for name, args in [("care_due", {"pet_id":"unknown"}),
                           ("care_due", {"pet_id":"pip", "days":-1}),
                           ("medical_history", {"pet_id":"pip", "limit":101}),
                           ("delete_pet", {"pet_id":"pip"})]:
            assert (await client.call_tool(name, args)).isError
        print("PASS MCP discovery, queries, privacy, validation and pet isolation")


def docker_check():
    project = "pawcheck" + uuid.uuid4().hex[:10]
    env = dict(os.environ, DEMO="1", PAW_MCP_MICROCHIP="0")
    cmd = ["docker", "compose", "-p", project]
    try:
        subprocess.run(cmd + ["build", "pawprint", "mcp"], check=True, env=env)
        subprocess.run(cmd + ["run", "--rm", "-T", "pawprint", "python", "-c",
                              "import server; server.init_db()"], check=True, env=env)
        asyncio.run(check(StdioServerParameters(command="docker",
            args=cmd[1:] + ["run", "--rm", "--no-deps", "-T", "mcp"],
            env={"DEMO":"1","PAW_MCP_MICROCHIP":"0"}), False))
    finally:
        subprocess.run(cmd + ["--profile", "mcp", "down", "--volumes"], check=True, env=env)


def local_check():
    with tempfile.TemporaryDirectory() as root:
        os.environ.update(DATA_DIR=root, DEMO="1")
        import server
        server.init_db()
        with server.connect() as db:
            db.execute("UPDATE pets SET name='Sam',microchip='00042',bio='PRIVATE'")
            db.execute("INSERT INTO records(pet_id,type,title,note) VALUES('pip','Allergy','Tape','PRIVATE')")
            db.execute("INSERT INTO records(pet_id,type,title) VALUES('miso','Allergy','PRIVATE')")
        path = Path(root) / "pet_tracker.sqlite3"
        before = path.read_bytes()
        for chip in (False, True):
            asyncio.run(check(StdioServerParameters(command=sys.executable,
                args=["pawprint_mcp.py"], env={"DATA_DIR":root,"PAW_MCP_MICROCHIP":str(int(chip))}),chip))
        assert before == path.read_bytes()


if __name__ == "__main__":
    local_check()
    if "--docker" in sys.argv:
        docker_check()
