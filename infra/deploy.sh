#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

mode=${1:-}
expected_account=${2:-}
if [[ ! "$mode" =~ ^(provision|publish|all)$ || ! "$expected_account" =~ ^[0-9]{12}$ ]]; then
  echo "Usage: bash deploy.sh {provision|publish|all} EXPECTED_AWS_ACCOUNT_ID" >&2
  exit 2
fi
region=${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-2}}
case "$region" in
  us-east-1|us-east-2|us-west-2) ;;
  *) echo "The configured Nova Micro inference profile does not support $region." >&2; exit 2 ;;
esac
stack=restroom-refill-finder
export AWS_PAGER=""
aws_in_region() { aws --region "$region" "$@"; }

account=$(aws_in_region sts get-caller-identity --query Account --output text)
if [[ "$account" != "$expected_account" ]]; then
  echo "Active AWS account does not match the designated hackathon account." >&2
  exit 2
fi

if [[ "$mode" != publish ]]; then
  params=()
  if ! aws_in_region cloudformation describe-stacks --stack-name "$stack"     --query 'Stacks[0].StackId' --output text >/dev/null 2>stack-check.err; then
    if ! grep -q 'does not exist' stack-check.err; then
      cat stack-check.err >&2
      exit 1
    fi
    salt=$(python3 -c 'import secrets; print(secrets.token_hex(32))')
    params=(--parameter-overrides "RateLimitSalt=$salt")
  fi
  aws_in_region cloudformation deploy --stack-name "$stack" --template-file stack.json     --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset "${params[@]}" || {
      aws_in_region cloudformation describe-stack-events --stack-name "$stack"         --query "StackEvents[?contains(ResourceStatus, 'FAILED')].[LogicalResourceId,ResourceStatusReason]"         --output table >&2 || true
      exit 1
    }
fi

output() {
  aws_in_region cloudformation describe-stacks --stack-name "$stack"     --query "Stacks[0].Outputs[?OutputKey == '$1'].OutputValue | [0]" --output text
}
site=$(output WebsiteUrl)
api=$(output ApiUrl)
printf 'Website: %s\nAPI: %s\n' "$site" "$api"

if [[ "$mode" == provision ]]; then exit 0; fi
test -f frontend/index.html
test -f frontend/app.js

python3 - "$api" <<'PY'
import json
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

root = Path("frontend")
with ZipFile("site.zip", "w", ZIP_DEFLATED) as archive:
    archive.writestr("config.js", "window.PITSTOP_API_BASE = " + json.dumps(sys.argv[1].rstrip("/")) + ";\n")
    for path in sorted(root.rglob("*")):
        if path.is_file() and path != root / "config.js":
            archive.write(path, path.relative_to(root).as_posix())
PY

app_id=$(output AppId)
deployment=$(aws_in_region amplify create-deployment --app-id "$app_id" --branch-name main)
job_id=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["jobId"])' <<<"$deployment")
upload_url=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["zipUploadUrl"])' <<<"$deployment")
curl -fsS --retry 2 --max-time 60 --upload-file site.zip "$upload_url" -o /dev/null
aws_in_region amplify start-deployment --app-id "$app_id" --branch-name main --job-id "$job_id"   --query 'jobSummary.status' --output text
for ((attempt=0; attempt<36; attempt++)); do
  status=$(aws_in_region amplify get-job --app-id "$app_id" --branch-name main --job-id "$job_id"     --query 'job.summary.status' --output text)
  case "$status" in
    SUCCEED) printf 'Live: %s\n' "$site"; exit 0 ;;
    FAILED|CANCELLED) echo "Amplify deployment $job_id ended with status $status." >&2; exit 1 ;;
  esac
  sleep 5
done
echo "Amplify job $job_id is still running. Check its status before retrying." >&2
exit 1
