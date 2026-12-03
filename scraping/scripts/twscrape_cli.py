#!/usr/bin/env python3
"""
twscrape CLI helper (called from twitter.js via subprocess).
Usage: python twscrape_cli.py <action> <arg> <limit> <json_accounts>
Actions: search, user_tweets
Output: JSON array to stdout
"""
import sys
import json
import asyncio

try:
    from twscrape import API
except ImportError:
    print(json.dumps({"error": "twscrape not installed. Run: pip install twscrape"}), file=sys.stderr)
    sys.exit(2)


def fmt(t):
    u = t.user
    return {
        "id": str(t.id),
        "type": "tweet",
        "title": "",
        "description": t.rawContent,
        "url": t.url,
        "author": {
            "id": str(u.id) if u else "",
            "name": u.displayname if u else "",
            "url": f"https://twitter.com/{u.username}" if u else "",
            "verified": bool(getattr(u, "verified", False)) if u else False,
        },
        "stats": {
            "view": getattr(t, "viewCount", 0) or 0,
            "like": t.likeCount or 0,
            "comment": t.replyCount or 0,
            "share": t.retweetCount or 0,
        },
        "duration": 0,
        "publishedAt": t.date.isoformat() if t.date else "",
        "tags": [],
        "thumbnails": [],
        "media": {},
        "raw": {"id": str(t.id)},
    }


async def main():
    action = sys.argv[1]
    arg = sys.argv[2]
    limit = int(sys.argv[3])
    accounts = json.loads(sys.argv[4]) if len(sys.argv) > 4 and sys.argv[4] else []

    api = API()
    for acc in accounts:
        try:
            await api.pool.add_account(
                acc.get("username"), acc.get("password"),
                acc.get("email", ""), acc.get("email_password", ""),
                cookies=acc.get("cookies"),
            )
        except Exception:
            pass

    await api.pool.login_all()

    out = []
    if action == "search":
        async for t in api.search(arg, limit=limit):
            out.append(fmt(t))
    elif action == "user_tweets":
        user = await api.user_by_login(arg)
        if user:
            async for t in api.user_tweets(user.id, limit=limit):
                out.append(fmt(t))

    print(json.dumps(out, ensure_ascii=False, default=str))


if __name__ == "__main__":
    asyncio.run(main())
