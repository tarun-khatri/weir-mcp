"""
Weir's REST API (https://docs.weirapp.io), called with the standard library only, so the plugin
installs nothing beyond dify_plugin.

Also turns the links people paste into the ids the API takes, and posts and profiles into short
text an agent can read alongside the JSON.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

API = "https://api.weirapp.io"
TIMEOUT_SECONDS = 60
USER_AGENT = "weir-dify-plugin/0.0.1 (+https://weirapp.io)"


class WeirError(Exception):
    """A refused or failed call, with Weir's error code and message. Never holds the key."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(f"{message} ({code}, HTTP {status})" if status else f"{message} ({code})")
        self.status = status
        self.code = code


def _present(value: Any) -> bool:
    return value is not None and value != "" and value != []


def call(
    api_key: str,
    method: str,
    path: str,
    *,
    query: dict[str, Any] | None = None,
    body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """One API call. Empty parameters are left out, so the API applies its own defaults."""
    if not api_key:
        raise WeirError(401, "missing_key", "Add your Weir API key in the plugin's credentials.")
    params = {name: value for name, value in (query or {}).items() if _present(value)}
    url = f"{API}{path}" + (f"?{urllib.parse.urlencode(params)}" if params else "")
    data = None
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    }
    if body is not None:
        data = json.dumps({name: value for name, value in body.items() if _present(value)}).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        try:
            detail = json.load(error).get("error", {})
        except (ValueError, AttributeError):
            detail = {}
        raise WeirError(
            error.code,
            str(detail.get("code") or "http_error"),
            str(detail.get("message") or error.reason or "The request failed."),
        ) from None
    except urllib.error.URLError as error:
        raise WeirError(0, "network_error", f"Could not reach Weir: {error.reason}") from None


# ---------------------------------------------------------------------------------- Pasted links


def x_post_id(value: str) -> str:
    """The id from a post link (https://x.com/NASA/status/123) or the id itself."""
    text = (value or "").strip()
    match = re.search(r"/status(?:es)?/(\d{1,19})", text) or re.fullmatch(r"(\d{1,19})", text)
    if not match:
        raise WeirError(400, "bad_post", "Give an X post link or its numeric id.")
    return match.group(1)


def x_user(value: str) -> str:
    """A username from @name, name, a profile link or a numeric account id."""
    text = (value or "").strip()
    match = re.search(r"(?:x|twitter)\.com/@?([A-Za-z0-9_]{1,50})", text)
    name = match.group(1) if match else text.lstrip("@")
    if not re.fullmatch(r"[A-Za-z0-9_]{1,50}", name):
        raise WeirError(400, "bad_user", "Give an X username, a profile link or a numeric id.")
    return name


def iso_instant(value: str | None) -> str | None:
    """A date-time for since/until: a bare date (2026-10-01) becomes its start in UTC."""
    text = (value or "").strip()
    if not text:
        return None
    return f"{text}T00:00:00Z" if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text) else text


def as_int(value: Any) -> int | None:
    """A whole number from a form field, which Dify may hand over as a float or a string."""
    if value is None or value == "":
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def usernames(value: str | None) -> list[str]:
    """Usernames from a comma- or space-separated list, without the @."""
    return [name.lstrip("@") for name in re.split(r"[\s,]+", value or "") if name.lstrip("@")]


# ----------------------------------------------------------------------------------------- Text


def _count(value: Any) -> str:
    return f"{value:,}" if isinstance(value, int) else "?"


def x_posts_text(posts: list[dict[str, Any]]) -> str:
    """One block per post: who, when, likes, the text and the link."""
    if not posts:
        return "No posts."
    blocks = []
    for post in posts:
        author = (post.get("author") or {}).get("username") or "?"
        when = str(post.get("createdAt") or "")[:16].replace("T", " ")
        blocks.append(
            f"@{author} · {when} UTC · {_count(post.get('likeCount'))} likes\n"
            f"{post.get('text') or ''}\n{post.get('url') or ''}"
        )
    return "\n\n".join(blocks)


def x_profiles_text(profiles: list[dict[str, Any]]) -> str:
    """One block per account: who, the counts, when it joined, the bio and the link."""
    if not profiles:
        return "No accounts."
    blocks = []
    for profile in profiles:
        joined = str(profile.get("createdAt") or "")[:10]
        facts = [
            f"{_count(profile.get('followersCount'))} followers",
            f"{_count(profile.get('followingCount'))} following",
            f"{_count(profile.get('statusesCount'))} posts",
        ]
        if joined:
            facts.append(f"joined {joined}")
        if profile.get("location"):
            facts.append(str(profile["location"]))
        lines = [f"{profile.get('name') or '?'} (@{profile.get('username') or '?'})", " · ".join(facts)]
        bio = " ".join(str(profile.get("description") or "").split())
        if bio:
            lines.append(bio)
        if profile.get("url"):
            lines.append(str(profile["url"]))
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)
