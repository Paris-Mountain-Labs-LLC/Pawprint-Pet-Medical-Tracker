"""Optional browser test. Requires Playwright and Chromium."""
import os
import subprocess
from test_ai import demo

if __name__=="__main__":
    with demo() as url:
        subprocess.run(["node","verify_ai_ui.cjs"],check=True,env=dict(os.environ,DEMO_URL=url))
