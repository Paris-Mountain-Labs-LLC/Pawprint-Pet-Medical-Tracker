"""Exercise the MCP protocol with disposable data, including the optional Docker profile."""
import asyncio
import os
from datetime import date, timedelta
import subprocess
import sys
import uuid

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def check(params, chip, url=None):
    async with stdio_client(params) as streams, ClientSession(*streams) as client:
        await client.initialize()
        tools = (await client.list_tools()).tools
        writes={"log_dose","log_weight","add_appointment","add_vet_visit"}
        assert {t.name for t in tools} == writes | {
            "list_pets", "care_due", "medications", "vaccinations", "medical_history",
            "weight_history"} | ({"microchip"} if chip else set())
        assert all(t.annotations.readOnlyHint==(t.name not in writes) for t in tools)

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
        today=date.today()
        later=str(today+timedelta(days=15))
        meds=await client.call_tool("medications",{"pet_id":"pip"})
        mid=meds.structuredContent["active"][0]["id"]
        for name,fields in [
            ("log_weight",dict(weight=9.75,unit="kg",day=str(today))),
            ("log_dose",dict(medication_id=mid,day=str(today),next_due=later)),
            ("add_appointment",dict(title="Annual exam",time="13:00",day=later)),
            ("add_vet_visit",dict(title="Completed visit",day=str(today)))]:
            args=dict(pet_id="pip",**fields)
            result=await client.call_tool(name,args)
            assert not result.isError and result.structuredContent["saved"], result.content
            assert (await client.call_tool(name,args)).isError
        assert "9.75" in await call("weight_history",pet_id="pip")
        assert later in await call("medications",pet_id="pip")
        assert "Annual exam" in await call("care_due",pet_id="pip")
        assert "Completed visit" in await call("medical_history",pet_id="pip",category="visits")
        if url:
            from test_ai import api
            def mode(value):
                api(url,dict(action="update",id=1,mode=value,chip=chip))
            mode("read")
            args = dict(day=str(today),pet_id="pip",weight=8.25,unit="kg")
            assert (await client.call_tool("log_weight",args)).isError
            mode("review")
            pending = (await client.call_tool("log_weight",args)).structuredContent
            assert pending["status"]=="pending" and not pending["saved"]
            assert "8.25" not in await call("weight_history",pet_id="pip")
            api(url,dict(action="approve",id=pending["id"]))
            assert "8.25" in await call("weight_history",pet_id="pip")
            api(url,dict(action="undo",id=pending["id"]))
            assert "8.25" not in await call("weight_history",pet_id="pip")
            api(url,dict(action="revoke",id=1))
            assert (await client.call_tool("list_pets",{})).isError
            print("PASS live MCP mode switch, review, undo and immediate revocation")
        print("PASS MCP discovery, privacy, validation, pet isolation, four writes and readback")


def docker_check():
    project = "pawcheck" + uuid.uuid4().hex[:10]
    env = dict(os.environ, DEMO="1", PAW_MCP_MICROCHIP="0")
    cmd = ["docker", "compose", "-p", project]
    cid=None
    try:
        subprocess.run(cmd + ["build", "pawprint", "mcp"], check=True, env=env)
        cid=subprocess.check_output(cmd+["run","--no-deps","--use-aliases","-d","pawprint"],
                                    text=True,env=env).strip()
        # Run only inside this disposable demo container. Never print the key.
        setup = """
import server,ai,time
for _ in range(60):
    if server.DB_PATH.exists():
        with server.connect() as db:
            if db.execute("SELECT 1 FROM sqlite_master WHERE name='ai_clients'").fetchone():
                break
    time.sleep(.25)
with server.connect() as db:
    print(ai.manage(db,dict(action="create",name="Fixture"),server.weight_value)["token"])
with server.connect() as db:
    ai.manage(db,dict(action="update",id=1,mode="auto",chip=False),server.weight_value)
"""
        token=subprocess.check_output(["docker","exec",cid,"python","-c",setup],text=True).strip()
        asyncio.run(check(StdioServerParameters(command="docker",
            args=cmd[1:] + ["run","--rm","--no-deps","-T","mcp"],
            env={"DEMO":"1","PAW_AI_KEY":token,"PAW_MCP_MICROCHIP":"0"}),False))
    finally:
        if cid:
            subprocess.run(["docker","rm","-f",cid],check=False)
        subprocess.run(cmd+["--profile","mcp","down","--remove-orphans","--volumes"],check=True,env=env)


def local_check():
    from test_ai import demo, api, server
    for chip in (False, True):
        with demo() as url:
            with server.connect() as db:
                db.execute("UPDATE pets SET name='Sam',microchip='00042',bio='PRIVATE'")
                db.execute("INSERT INTO records(pet_id,type,title,note) VALUES('pip','Allergy','Tape','PRIVATE')")
                db.execute("INSERT INTO records(pet_id,type,title) VALUES('miso','Allergy','PRIVATE')")
            key=api(url,dict(action="create",name="Test client"))["token"]
            api(url,dict(action="update",id=1,mode="auto",chip=chip))
            asyncio.run(check(StdioServerParameters(command=sys.executable,
                args=["-B","pawprint_mcp.py"],env={"PAW_URL":url,"PAW_AI_KEY":key,
                "PAW_MCP_MICROCHIP":str(int(chip))}),chip,url))
            assert len(api(url)["changes"])==5


if __name__ == "__main__":
    local_check()
    if "--docker" in sys.argv:
        docker_check()
