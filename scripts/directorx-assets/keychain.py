"""Configure the local macOS DirectorX cloud library in Keychain (standard library only)."""
import base64
from getpass import getpass
import json
import subprocess
import sys

BUCKET = "oss-ali-sh-directorx-prod-01"
SERVICE = "studio.skillslab.directorx.cinemap-oss"

if __name__ == "__main__":
    if sys.platform != "darwin":
        sys.exit("On Windows or Linux, set the DIRECTORX_OSS environment variables before starting SkillsLab Studio.")
    access = getpass("OSS read-only access key ID: ").strip()
    secret = getpass("OSS secret: ").strip()
    if not access or not secret:
        sys.exit("Both fields are required.")
    credential = json.dumps({"accessKeyId": access, "accessKeySecret": secret}).encode()
    value = base64.b64encode(credential).decode()
    # security -i reads the value through stdin. It never appears in the process arguments.
    command = f"add-generic-password -U -s {SERVICE} -a {BUCKET} -w {value}\n"
    subprocess.run(["/usr/bin/security", "-i"], input=command, text=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    saved = subprocess.check_output(["/usr/bin/security", "find-generic-password", "-s", SERVICE, "-a", BUCKET, "-w"])
    if saved.decode().strip() != value:
        sys.exit("The Keychain item was not saved.")
    print("DirectorX OSS credential saved to your login Keychain.")
