# Restroom & Refill Finder

Find a restroom, a water bottle refill, or a potential quiet spot near downtown Las Vegas. Choose walking or driving directions to the selected stop. Access and price are shown for the selected amenity. “Free, no purchase” requires both public access and a confirmed lack of a fee.

## Run locally

```sh
python3 backend/server.py
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). The default sample search works with no GPS or internet connection. The live search uses OpenStreetMap amenities and Valhalla for walking and driving routes. Current location is optional and stays out of report submissions. An opted-in location is sent to the map and routing providers to perform the search.

The server loads the ignored `backend/.env.local` file. Set `AWS_REGION` to `us-east-2` and `BEDROCK_MODEL_ID` to `us.amazon.nova-micro-v1:0` for the Ohio workshop setup. Paste the local Bedrock key after `AWS_BEARER_TOKEN_BEDROCK=`. Reviews share a local SQLite database across browser sessions. To run with a separate test database and the factual recommendation fallback, use:

```sh
python3 backend/server.py --port 8001 --disable-bedrock --db .local/finder-test.sqlite3
```

## Deploy to the workshop

Build an upload bundle from project source:

```sh
python3 infra/bundle.py
```

Upload `.aws-build/finder-deploy.zip` to AWS CloudShell in the designated account. The AWS profile can also be used on a Mac with an authenticated AWS CLI.

```sh
mkdir -p finder-workshop
unzip -o finder-deploy.zip -d finder-workshop
AWS_REGION=us-east-2 bash finder-workshop/deploy.sh all EXPECTED_AWS_ACCOUNT_ID
```

The script checks the active AWS account before provisioning. It creates a CloudFormation stack with Amplify Hosting, a Lambda API, and a DynamoDB table. The Lambda execution role invokes only the specified Nova Micro inference profile and its model in the profile’s supported regions. The bundle excludes the local environment file and SQLite database. The deployment prints the public URL.

Install the project’s AWS Toolkit skills with:

```sh
npx skills add aws/agent-toolkit-for-aws/skills --skill aws-amplify amazon-bedrock aws-serverless aws-auth aws-deployment --agent codex --copy -y
```

## 30-second demo

“I’m downtown and want a free place to refill. Here’s Fremont Coffee in sample mode. I switch to **Restroom** and choose **Free, no purchase**. The café drops out because its restroom is customers only. I switch to **Water Refill** and it appears because the bottle filler is public and free. The map card shows a one-minute walk and says no purchase is needed. I tap **Walk here** to see the turns. Now I’ll share a restroom rating and open a second browser to show the same ratings and timestamp.”
