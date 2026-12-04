"""Package only deployable source files for CloudShell."""

import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parent.parent
STATIC_EXTENSIONS = {".html", ".css", ".js", ".json", ".svg", ".png", ".webp", ".woff2"}

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path, nargs="?", default=ROOT / ".aws-build/finder-deploy.zip")
parser.add_argument("--stack-only", action="store_true", help="Prepare provisioning files while the frontend is in development.")
args = parser.parse_args()
args.output.parent.mkdir(parents=True, exist_ok=True)

template = json.loads((ROOT / "infra/stack.json").read_text())
template["Resources"]["Api"]["Properties"]["Code"]["ZipFile"] = (
    ROOT / "backend/lambda_function.py"
).read_text()
stack = json.dumps(template, separators=(",", ":"))
if len(stack.encode()) > 51_200:
    raise SystemExit("CloudFormation template exceeds the inline 51,200-byte limit.")

with ZipFile(args.output, "w", ZIP_DEFLATED) as archive:
    archive.writestr("stack.json", stack)
    archive.write(ROOT / "infra/deploy.sh", "deploy.sh")
    if not args.stack_only:
        frontend = ROOT / "frontend"
        for source in sorted(frontend.rglob("*")):
            relative = source.relative_to(frontend)
            if (
                source.is_file()
                and not source.is_symlink()
                and source.suffix in STATIC_EXTENSIONS
                and relative.as_posix() != "config.js"
                and not any(part.startswith(".") or part in {"dist", "node_modules"} for part in relative.parts)
            ):
                archive.write(source, "frontend/" + relative.as_posix())

print(args.output.resolve())
