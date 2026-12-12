"""Publish the one Vault Worker without making account-wide API calls."""
import base64
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
WORKER = "green-bat-prompt-vault"
LIVE = "https://green-bat-prompt-vault.mvolkert84.workers.dev"
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")


def receive(method, url, authorization=None, data=None, status_only=False):
    options = ["curl", "--silent", "--show-error", "--proto", "=https",
               "--connect-timeout", "8", "--max-time", "30", "--request", method,
               "--write-out", "\n%{http_code}", "--header", "Accept: application/json",
               "--config", "-"]
    if status_only:
        options += ["--output", "/dev/null"]
    config = "url = " + json.dumps(url) + "\n"
    if authorization:
        config += "header = " + json.dumps("Authorization: Bearer " + authorization) + "\n"
    with tempfile.TemporaryDirectory() as tmp:
        if data is not None:
            body = Path(tmp)/"request.json"
            body.write_text(json.dumps(data))
            options += ["--header","Content-Type: application/json","--data-binary","@"+str(body)]
        result = subprocess.run(options, input=config, text=True, capture_output=True)
    if result.returncode != 0:
        return 0, {}
    body, _, status = result.stdout.rpartition("\n")
    try:
        payload = json.loads(body) if body and not status_only else {}
    except ValueError:
        payload = {}
    return int(status), payload


def public_read(path):
    return receive("GET",LIVE+path,status_only=path!="/health")


def active(legacy_path, api):
    versions = api("GET", legacy_path + "/deployments")["deployments"][0]["versions"]
    if len(versions) != 1 or versions[0]["percentage"] != 100:
        raise RuntimeError("The Vault has a split deployment; no changes made.")
    return version_id(versions[0]["version_id"])


def version_id(value):
    if not isinstance(value, str) or UUID.fullmatch(value) is None:
        raise RuntimeError("Cloudflare did not return a valid Worker version ID.")
    return value


def bundle():
    drafts = Path("draft-cloud.js").read_text()
    worker = Path("worker/src/index.js").read_text()
    expected = "import {validateCloudDrafts, MAX_DRAFT_SYNC_BYTES} from '../../draft-cloud.js';"
    first, _, body = worker.partition("\n")
    if first != expected or "rememberDevice:true" not in body:
        raise RuntimeError("The expected remembered sign-in Worker source was not found.")
    module = re.sub(r"^export (?=const |function |async function )", "", drafts, flags=re.M) + "\n" + body
    with tempfile.TemporaryDirectory() as tmp:
        js = Path(tmp) / "index.mjs"
        js.write_text(module)
        subprocess.run(["node", "--check", str(js)], check=True)
    return module.encode()


def binding_types(version):
    rows = version.get("bindings", [])
    return {row["name"]: row["type"] for row in rows}


def deployment(api, path, version):
    return api("POST", path + "/deployments", {
        "strategy": "percentage", "versions": [{"version_id":version,"percentage":100}]
    })


def main():
    if "--validate-bundle" in sys.argv:
        print(f"Validated bundled Vault Worker ({len(bundle())} bytes).")
        return
    status, health = public_read("/health")
    draft_status = public_read("/admin/drafts")[0]
    if status != 200 or health.get("ok") is not True or draft_status != 401:
        raise RuntimeError(f"Existing live health or draft privacy could not be verified ({status}/{draft_status}); no changes made.")
    if health.get("rememberDevice") is True:
        print("The new Worker is already live; not creating a duplicate deployment.")
        return
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or re.fullmatch(r"[0-9a-fA-F]{32}", account) is None:
        raise RuntimeError("Both Cloudflare Actions secrets are required.")
    prefix = "https://api.cloudflare.com/client/v4/accounts/" + account
    legacy = "/workers/scripts/" + WORKER
    version = "/workers/workers/" + WORKER + "/versions"

    def api(method, path, data=None):
        status, result = receive(method,prefix+path,authorization=token,data=data)
        if status != 200 and status != 201:
            error_codes = [entry["code"] for entry in result.get("errors",[]) if isinstance(entry.get("code"),int)]
            suffix = "/versions" if path.startswith(version) else "/deployments"
            raise RuntimeError(f"Worker {method} {suffix} returned {status}, Cloudflare codes {error_codes}.")
        if result.get("success") is not True:
            raise RuntimeError("Cloudflare did not confirm the Worker operation.")
        return result["result"]

    prior = active(legacy, api)
    prior_config = api("GET", version+"/"+prior)
    binding_map = binding_types(prior_config)
    if binding_map.get("ADMIN_TOKEN") != "secret_text" or binding_map.get("MUSIC_BUCKET") != "r2_bucket":
        raise RuntimeError("The active Worker does not show the expected secret and R2 binding; no changes made.")
    if prior_config.get("assets") or prior_config.get("containers"):
        raise RuntimeError("The active Worker has unexpected attached resources; no changes made.")
    payload = {
        "annotations": {"workers/message": "Scoped, expiring remembered sign-in for the Vault"},
        "main_module": "index.js",
        "modules": [{"name":"index.js","content_type":"application/javascript+module",
                    "content_base64":base64.b64encode(bundle()).decode()}],
        "bindings": [{"name":name,"type":"inherit","version_id":prior} for name in binding_map],
    }
    for field in ("compatibility_date","compatibility_flags","usage_model","placement","limits","cache_options"):
        if prior_config.get(field) is not None:
            payload[field] = prior_config[field]
    staged = version_id(api("POST", version, payload)["id"])
    staged_config = api("GET", version+"/"+staged)
    if binding_types(staged_config) != binding_map:
        raise RuntimeError("New version did not preserve the live binding types; not deploying.")
    if active(legacy, api) != prior:
        raise RuntimeError("The live version changed during preparation; not deploying.")
    deployment(api, legacy, staged)
    if active(legacy, api) != staged:
        raise RuntimeError("Cloudflare did not confirm that the uploaded version is active.")
    for _ in range(8):
        status, health = public_read("/health")
        if (status == 200 and health.get("ok") is True and health.get("rememberDevice") is True
                and public_read("/admin/drafts")[0] == 401 and public_read("/library")[0] == 200):
            print("Verified remembered sign-in is live, the catalog is reachable, and private drafts require authorization.")
            return
        time.sleep(5)
    if active(legacy, api) == staged:
        deployment(api, legacy, prior)
        if active(legacy, api) == prior:
            raise RuntimeError("Live verification did not pass. Restored the previous Vault Worker version.")
    raise RuntimeError("Live verification did not pass; check the current deployment before retrying.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, KeyError, IndexError, TypeError, subprocess.CalledProcessError) as e:
        sys.exit(str(e) if isinstance(e, RuntimeError) else f"Deployment stopped: {type(e).__name__}.")
