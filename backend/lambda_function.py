"""HTTP API shared by the local Pitstop server and AWS Lambda."""

import base64
import hashlib
import hmac
import json
import logging
import math
import os
import re
import time
from datetime import datetime, timezone
from functools import lru_cache
from urllib.parse import parse_qs, quote
from urllib.request import Request, urlopen
from uuid import uuid4

LOGGER = logging.getLogger(__name__)
CATEGORIES = {"restroom", "refill", "quiet"}
CONDITIONS = {"refill": {"working", "out-of-order"}, "quiet": {"quiet", "busy"}}
REPORT_LIFETIME = {"refill": 4 * 3600, "quiet": 2 * 3600}
PLACE_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}")
REPORT_LIMIT = 25
REQUEST_LIMIT = 4096
DEFAULT_MODEL = "amazon.nova-micro-v1:0"


class ApiError(Exception):
    def __init__(self, status, message, retry_after=None):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


def timestamp(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def body_object(body):
    if len(body) > REQUEST_LIMIT:
        raise ApiError(413, "Request body is too large.")
    try:
        payload = json.loads(body)
    except (ValueError, UnicodeError):
        raise ApiError(400, "Request body must be valid JSON.") from None
    if not isinstance(payload, dict):
        raise ApiError(400, "Request body must be an object.")
    return payload


def parse_report(payload, now):
    allowed = {"placeId", "category", "cleanliness", "safety", "condition"}
    if payload.keys() - allowed:
        raise ApiError(400, "Use only the supported report fields.")
    place = payload.get("placeId")
    if not isinstance(place, str) or not PLACE_ID.fullmatch(place):
        raise ApiError(400, "A valid place ID is required.")
    category = category_value(payload.get("category"))
    cleanliness, safety = payload.get("cleanliness"), payload.get("safety")
    condition = payload.get("condition")
    if category == "restroom":
        if any(type(rating) is not int or not 1 <= rating <= 5 for rating in (cleanliness, safety)):
            raise ApiError(400, "Cleanliness and felt-safety ratings must be whole numbers from 1 to 5.")
        if condition is not None:
            raise ApiError(400, "Restroom reports use ratings.")
    else:
        if cleanliness is not None or safety is not None:
            raise ApiError(400, "This category uses a condition report.")
        if not isinstance(condition, str) or condition not in CONDITIONS[category]:
            raise ApiError(400, "Choose a valid condition for this category.")
    duration = REPORT_LIFETIME.get(category)
    expiry = math.ceil(now + duration) if duration else None
    return {
        "id": uuid4().hex,
        "placeId": place,
        "category": category,
        "cleanliness": cleanliness,
        "safety": safety,
        "condition": condition,
        "createdAt": timestamp(now),
        "expiresAt": timestamp(expiry) if expiry else None,
    }, expiry


def category_value(value):
    if not isinstance(value, str) or value not in CATEGORIES:
        raise ApiError(400, "Choose a supported place category.")
    return value


def number_value(value, label, minimum, maximum):
    if type(value) not in (int, float) or not minimum <= value <= maximum:
        raise ApiError(400, f"{label} is outside the accepted range.")
    return value


def known_text(value, label):
    if value is not None and (not isinstance(value, str) or len(value) > 80):
        raise ApiError(400, f"{label} must be a short text value.")
    return (value or "").strip().casefold()


def recommendation_facts(payload):
    category = category_value(payload.get("category"))
    route = payload.get("route")
    summary = payload.get("summary")
    if not isinstance(route, dict) or not isinstance(summary, dict):
        raise ApiError(400, "The route and report summary are required.")
    distance = round(number_value(route.get("distanceMeters"), "Route distance", 0, 100000))
    distance_text = f"{distance:,} m" if distance < 1000 else f"{distance / 1000:.1f} km"
    kind = route.get("kind")
    travel_mode = route.get("travelMode", "drive" if kind == "driving" else "walk")
    if travel_mode not in ("walk", "drive"):
        raise ApiError(400, "Choose walking or driving directions.")
    mode_label = "driving" if travel_mode == "drive" else "walking"
    if kind == mode_label:
        minutes = max(1, round(number_value(route.get("durationMinutes"), "Route duration", 0, 1440)))
        route_fact = f"the {mode_label} route is about {minutes} min ({distance_text})"
    elif kind == "straight-line":
        route_fact = f"the stop is about {distance_text} away in a straight line with {mode_label} time unavailable"
    else:
        raise ApiError(400, "Choose a supported route estimate.")
    access = known_text(payload.get("access"), "Access")
    fee = known_text(payload.get("fee"), "Fee")
    access_fact = {
        "yes": "public access",
        "public": "public access",
        "customers": "customers-only access",
        "customers only": "customers-only access",
        "private": "private access",
        "no": "no public access",
        "restricted": "restricted access",
        "permissive": "permissive access",
    }.get(access, "unconfirmed access")
    if fee in {"no", "free", "no fee"}:
        fee_fact = "no fee" if access in {"yes", "public"} else "no separate fee"
    elif fee in {"yes", "fee", "paid"}:
        fee_fact = "a fee"
    else:
        fee_fact = "an unconfirmed fee"
    count = summary.get("count")
    if type(count) is not int or not 0 <= count <= 100000:
        raise ApiError(400, "The report count must be a nonnegative whole number.")
    if not count:
        report_fact = "there are no recent visitor reports"
    elif category == "restroom":
        cleanliness = number_value(summary.get("cleanliness"), "Average cleanliness", 1, 5)
        safety = number_value(summary.get("safety"), "Average felt safety", 1, 5)
        ratings = "rating" if count == 1 else "ratings"
        report_fact = f"{count} recent visitor {ratings} averaged {cleanliness:.1f}/5 for cleanliness and {safety:.1f}/5 for felt safety"
    else:
        condition = summary.get("condition")
        if not isinstance(condition, str) or condition not in CONDITIONS[category]:
            raise ApiError(400, "The latest condition must match the place category.")
        condition = condition.replace("-", " ")
        report_fact = f"the latest visitor report marked the spot as {condition}"
    return {"route": route_fact, "access": f"the listing shows {access_fact} and {fee_fact}", "reports": report_fact}


def explain_facts(facts, order):
    first, second, third = (facts[key] for key in order)
    return f"{first[0].upper()}{first[1:]}, {second}, and {third}."


@lru_cache(maxsize=1)
def bedrock_client():
    import boto3
    from botocore.config import Config

    return boto3.client(
        "bedrock-runtime",
        region_name=bedrock_region(),
        config=Config(connect_timeout=2, read_timeout=4, retries={"total_max_attempts": 1}),
    )


def bedrock_region():
    return os.getenv("BEDROCK_REGION") or os.getenv("AWS_REGION") or "us-east-1"


def converse_local(model_id, request_body):
    token = os.getenv("AWS_BEARER_TOKEN_BEDROCK")
    if not token:
        return None
    url = f"https://bedrock-runtime.{bedrock_region()}.amazonaws.com/model/{quote(model_id, safe=':')}/converse"
    request = Request(url, data=json.dumps(request_body).encode(), headers={
        "Content-Type": "application/json",
        "Authorization": f"Bearer {token}",
    })
    with urlopen(request, timeout=4) as response:
        return json.loads(response.read(65536))


def model_order(facts, category, mode):
    if mode == "disabled":
        return None
    request_body = {
        "messages": [{"role": "user", "content": [{
            "text": (
                "Decide the most helpful order for presenting these three verified facts to a person "
                f"considering this {category} as a nearby stop. You may prioritize recent visitor "
                "conditions or access restrictions when relevant. Reply with only these three "
                "labels once each in your preferred order, separated by spaces: route access reports.\n"
                + json.dumps(facts)
            ),
        }]}],
        "inferenceConfig": {"maxTokens": 64, "temperature": 0},
    }
    model_id = os.getenv("BEDROCK_MODEL_ID") or DEFAULT_MODEL
    try:
        result = (
            bedrock_client().converse(modelId=model_id, **request_body)
            if mode == "aws"
            else converse_local(model_id, request_body)
        )
        if result is None:
            return None
        content = result["output"]["message"]["content"]
        answer = "".join(block.get("text", "") for block in content).strip()
        order = re.findall(r"\b(?:route|access|reports)\b", answer.casefold())
        if len(order) == len(facts) and set(order) == set(facts):
            return order
        LOGGER.warning("Bedrock returned an unexpected choice of facts")
    except Exception as error:
        # Never log credentials or request payloads.
        LOGGER.warning("Bedrock unavailable (%s)", type(error).__name__)
    return None


def rate_key(ip, scope, window, salt):
    digest = hmac.new(salt.encode(), ip.encode(), hashlib.sha256).hexdigest()
    return f"rate#{scope}#{window}#{digest}"


def summarize_restroom_ratings(reports):
    count = cleanliness = safety = 0
    recent = []
    for report in reports:
        count += 1
        cleanliness += report["cleanliness"]
        safety += report["safety"]
        if len(recent) < 5:
            recent.append(report)
    return {
        "count": count,
        "average": (cleanliness + safety) / (2 * count) if count else None,
        "cleanliness": cleanliness / count if count else None,
        "safety": safety / count if count else None,
        "reviews": recent,
    }


def dispatch(method, path, query, body, client_ip, store, salt, model_mode):
    now = time.time()
    if path == "/api/restroom-ratings" and method == "GET":
        place_ids = parse_qs(query, keep_blank_values=True).get("placeId", [])
        if len(place_ids) != 1 or not PLACE_ID.fullmatch(place_ids[0]):
            raise ApiError(400, "Provide one valid place ID.")
        return 200, summarize_restroom_ratings(store.restroom_reviews(place_ids[0]))
    if path == "/api/reports" and method == "GET":
        place_ids = parse_qs(query, keep_blank_values=True).get("placeId", [])
        if len(place_ids) > 50 or any(not PLACE_ID.fullmatch(place) for place in place_ids):
            raise ApiError(400, "Provide up to 50 valid place IDs.")
        return 200, {"reports": store.reports(dict.fromkeys(place_ids), int(now))}
    if path == "/api/reports" and method == "POST":
        report, expiry = parse_report(body_object(body), now)
        window_seconds = 900
        window = int(now) // window_seconds
        reset = (window + 1) * window_seconds
        key = rate_key(client_ip, "report", window, salt)
        if not store.reserve(key, 5, reset):
            raise ApiError(429, "Too many reports. Please try again in a few minutes.", reset - int(now))
        store.write_report(report, expiry)
        return 201, {"report": report}
    if path == "/api/recommendation" and method == "POST":
        payload = body_object(body)
        facts = recommendation_facts(payload)
        order = None
        if model_mode != "disabled":
            window = int(now) // 60
            key = rate_key(client_ip, "recommendation", window, salt)
            if store.reserve(key, 12, (window + 1) * 60):
                order = model_order(facts, payload["category"], model_mode)
        return 200, {
            "explanation": explain_facts(facts, order or facts),
            "source": "bedrock" if order else "fallback",
        }
    if path in {"/api/reports", "/api/restroom-ratings", "/api/recommendation"}:
        raise ApiError(405, "Method not allowed.")
    raise ApiError(404, "Endpoint not found.")


class DynamoStore:
    def __init__(self, table):
        self.table = table

    def reports(self, place_ids, now):
        from boto3.dynamodb.conditions import Attr, Key

        def read_place(place_id):
            items = []
            request = {
                "KeyConditionExpression": Key("pk").eq(f"place#{place_id}") & Key("sk").begins_with("report#"),
                "FilterExpression": Attr("ttl").not_exists() | Attr("ttl").gt(now),
                "ScanIndexForward": False,
                "ConsistentRead": True,
            }
            while len(items) < REPORT_LIMIT:
                page = self.table.query(**request, Limit=REPORT_LIMIT - len(items))
                items.extend(page["Items"])
                if "LastEvaluatedKey" not in page:
                    break
                request["ExclusiveStartKey"] = page["LastEvaluatedKey"]
            return [self.report_item(item["report"]) for item in items]

        return [report for place in place_ids for report in read_place(place)]

    def restroom_reviews(self, place_id):
        from boto3.dynamodb.conditions import Attr, Key

        request = {
            "KeyConditionExpression": Key("pk").eq(f"place#{place_id}") & Key("sk").begins_with("report#"),
            "FilterExpression": Attr("report.category").eq("restroom"),
            "ProjectionExpression": "#report",
            "ExpressionAttributeNames": {"#report": "report"},
            "ScanIndexForward": False,
            "ConsistentRead": True,
        }
        while True:
            page = self.table.query(**request)
            for item in page["Items"]:
                yield self.report_item(item["report"])
            if "LastEvaluatedKey" not in page:
                return
            request["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    @staticmethod
    def report_item(report):
        for field in ("cleanliness", "safety"):
            if report[field] is not None:
                report[field] = int(report[field])
        return report

    def write_report(self, report, expiry):
        item = {
            "pk": f"place#{report['placeId']}",
            "sk": f"report#{report['createdAt']}#{report['id']}",
            "report": report,
        }
        if expiry:
            item["ttl"] = expiry
        self.table.put_item(Item=item)

    def reserve(self, key, limit, expiry):
        from botocore.exceptions import ClientError

        try:
            self.table.update_item(
                Key={"pk": key, "sk": "bucket"},
                UpdateExpression="SET #ttl = :expiry ADD #count :one",
                ConditionExpression="attribute_not_exists(#count) OR #count < :limit",
                ExpressionAttributeNames={"#ttl": "ttl", "#count": "count"},
                ExpressionAttributeValues={":expiry": expiry, ":one": 1, ":limit": limit},
            )
        except ClientError as error:
            if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
                return False
            raise
        return True


@lru_cache(maxsize=1)
def aws_store():
    import boto3

    return DynamoStore(boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"]))


def lambda_response(status, payload, request_origin, retry_after=None):
    headers = {"Content-Type": "application/json", "Cache-Control": "no-store"}
    origin = os.getenv("CORS_ORIGIN")
    if origin and origin in {"*", request_origin}:
        headers.update({
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
            "Vary": "Origin",
        })
    if retry_after is not None:
        headers["Retry-After"] = str(retry_after)
    return {"statusCode": status, "headers": headers, "body": json.dumps(payload) if payload is not None else ""}


def lambda_handler(event, context):
    http = event.get("requestContext", {}).get("http", {})
    method = http.get("method", "GET")
    path = event.get("rawPath", "")
    origin = (event.get("headers") or {}).get("origin")
    if method == "OPTIONS":
        return lambda_response(204, None, origin)
    try:
        body = event.get("body") or ""
        if len(body) > REQUEST_LIMIT * 2:
            raise ApiError(413, "Request body is too large.")
        if event.get("isBase64Encoded"):
            try:
                body = base64.b64decode(body, validate=True)
            except ValueError:
                raise ApiError(400, "Invalid request body encoding.") from None
        status, payload = dispatch(
            method, path, event.get("rawQueryString", ""), body,
            http.get("sourceIp", "unknown"), aws_store(), os.environ["RATE_LIMIT_SALT"],
            "disabled" if os.getenv("PITSTOP_DISABLE_BEDROCK") == "1" else "aws",
        )
    except ApiError as error:
        return lambda_response(error.status, {"error": str(error)}, origin, error.retry_after)
    except Exception as error:
        LOGGER.error("API request failed (%s)", type(error).__name__)
        return lambda_response(503, {"error": "The service is temporarily unavailable."}, origin)
    return lambda_response(status, payload, origin)
