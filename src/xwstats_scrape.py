#!/usr/bin/env python3
"""Fetch xwstats puzzle statistics from the authenticated JSON API.

Set XWSTATS_API_KEY in the environment before running. The key is sent as
``Authorization: Token <key>``. Historical API records that omit global
numbers are completed from the corresponding public puzzle page.
"""

import argparse
import csv
import os
import re
import sys
import time
from datetime import date, timedelta
from typing import Any, Iterator, Mapping

import requests
from bs4 import BeautifulSoup

API_URL = "https://xwstats.com/api/puzzle/{date}"
PUZZLE_PAGE_URL = "https://xwstats.com/puzzles/{date}"

# Please put a real contact email here. Identifying yourself and your
# purpose is basic scraping etiquette and lets the site owner reach you
# if there's ever an issue.
USER_AGENT = (
    "xwstats-personal-stats-fetch/1.0 (personal use, contact: brianlindawson@gmail.com)"
)

FIELDNAMES = [
    "date",
    "difficulty",
    "median_solve_time",
    "median_solver_comparison",
    "pct_faster_than_own_avg",
    "pct_much_faster_than_own_avg",
    "pct_slower_than_own_avg",
    "pct_much_slower_than_own_avg",
    "weekday_puzzle_label",
    "constructor",
    "http_status",
]

ParsedValue = str | int | None
ParsedRow = dict[str, ParsedValue]

GLOBAL_STAT_FIELDS = (
    "median_solve_time",
    "median_solver_comparison",
    "pct_faster_than_own_avg",
    "pct_much_faster_than_own_avg",
    "pct_slower_than_own_avg",
    "pct_much_slower_than_own_avg",
)

WEEKDAYS = {
    "mo": "Monday",
    "mon": "Monday",
    "tu": "Tuesday",
    "tue": "Tuesday",
    "we": "Wednesday",
    "wed": "Wednesday",
    "th": "Thursday",
    "thu": "Thursday",
    "fr": "Friday",
    "fri": "Friday",
    "sa": "Saturday",
    "sat": "Saturday",
    "su": "Sunday",
    "sun": "Sunday",
}


def daterange(start: date, end: date) -> Iterator[date]:
    cur = start
    while cur <= end:
        yield cur
        cur += timedelta(days=1)


def parse_date(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except ValueError:
        month, day, year = (int(part) for part in value.split("/"))
        return date(year, month, day)


def csv_date(value: date) -> str:
    return f"{value.month}/{value.day}/{value.year}"


def has_complete_global_stats(row: Mapping[str, Any]) -> bool:
    return all(row.get(field) not in (None, "") for field in GLOBAL_STAT_FIELDS)


def load_existing_dates(out_path: str) -> set[str]:
    if not os.path.exists(out_path) or os.path.getsize(out_path) == 0:
        return set()

    complete_rows: dict[str, dict[str, str]] = {}
    with open(out_path, "r", newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            raw_date = row.get("date")
            # Drop incomplete API rows so they can be fetched again. Keying by
            # ISO date also removes duplicates left by mixed date formats.
            if not raw_date or not has_complete_global_stats(row):
                continue
            try:
                parsed_date = parse_date(raw_date)
            except ValueError:
                continue
            row["date"] = csv_date(parsed_date)
            weekday = row.get("weekday_puzzle_label", "")
            row["weekday_puzzle_label"] = WEEKDAYS.get(weekday.strip().lower(), weekday)
            complete_rows[parsed_date.isoformat()] = row

    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES)
        writer.writeheader()
        writer.writerows(complete_rows.values())

    return set(complete_rows)


def _normalized_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _find_value(data: Mapping[str, Any], *names: str) -> ParsedValue:
    wanted = {_normalized_key(name) for name in names}
    for key, value in data.items():
        if _normalized_key(str(key)) in wanted and not isinstance(value, (dict, list)):
            return value
    for value in data.values():
        children = value if isinstance(value, list) else [value]
        for child in children:
            if isinstance(child, dict):
                found = _find_value(child, *names)
                if found is not None:
                    return found
    return None


def parse_api_response(payload: Mapping[str, Any]) -> ParsedRow:
    """Map snake_case or camelCase fields at any response nesting level."""
    aliases = {
        "difficulty": ("difficulty",),
        "median_solve_time": (
            "median_solve_time",
            "median_time",
            "median_solve",
            "median",
        ),
        "median_solver_comparison": (
            "median_solver_comparison",
            "median_comparison",
            "solver_comparison",
            "comparison_to_median",
            "median_solver",
        ),
        "pct_faster_than_own_avg": (
            "pct_faster_than_own_avg",
            "percent_faster_than_own_average",
            "percent_faster",
            "pct_faster",
        ),
        "pct_much_faster_than_own_avg": (
            "pct_much_faster_than_own_avg",
            "percent_much_faster_than_own_average",
            "percent_much_faster",
            "pct_much_faster",
        ),
        "pct_slower_than_own_avg": (
            "pct_slower_than_own_avg",
            "percent_slower_than_own_average",
            "percent_slower",
            "pct_slower",
        ),
        "pct_much_slower_than_own_avg": (
            "pct_much_slower_than_own_avg",
            "percent_much_slower_than_own_average",
            "percent_much_slower",
            "pct_much_slower",
        ),
        "weekday_puzzle_label": (
            "weekday_puzzle_label",
            "day_of_week",
            "weekday",
            "dow",
        ),
        "constructor": ("constructor", "constructors", "author"),
    }
    return {field: _find_value(payload, *names) for field, names in aliases.items()}


def parse_page(html: str) -> ParsedRow:
    soup = BeautifulSoup(html, "html.parser")
    text = soup.get_text(separator="\n")
    # Collapse repeated blank lines/whitespace for easier regex matching
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text)

    result: ParsedRow = {
        "difficulty": None,
        "median_solve_time": None,
        "median_solver_comparison": None,
        "pct_faster_than_own_avg": None,
        "pct_much_faster_than_own_avg": None,
        "pct_slower_than_own_avg": None,
        "pct_much_slower_than_own_avg": None,
        "weekday_puzzle_label": None,
        "constructor": None,
    }

    # Non-greedy multi-word match so "Very Easy" / "Very Hard" aren't truncated to "Very"
    m = re.search(r"Difficulty\s*\n(.+?)\n\s*Median Solve Time", text, re.DOTALL)
    if m:
        result["difficulty"] = re.sub(r"\s+", " ", m.group(1)).strip()

    m = re.search(r"Median Solve Time\s*\n\s*([\d:]+)", text)
    if m:
        result["median_solve_time"] = m.group(1).strip()

    m = re.search(r"Median Solver\s*\n\s*([\d]+%\s*(?:faster|slower))", text)
    if m:
        result["median_solver_comparison"] = m.group(1).strip()

    m = re.search(r"(\d+)%\s*of users solved faster than their \w+ average", text)
    if m:
        result["pct_faster_than_own_avg"] = m.group(1)

    m = re.search(r"(\d+)%\s*solved much faster \(>20%\) than their \w+ average", text)
    if m:
        result["pct_much_faster_than_own_avg"] = m.group(1)

    m = re.search(r"(\d+)%\s*of users solved slower than their \w+ average", text)
    if m:
        result["pct_slower_than_own_avg"] = m.group(1)

    m = re.search(r"(\d+)%\s*solved much slower \(>20%\) than their \w+ average", text)
    if m:
        result["pct_much_slower_than_own_avg"] = m.group(1)

    m = re.search(r"A (\w+) puzzle by (.+)", text)
    if m:
        result["weekday_puzzle_label"] = m.group(1).strip()
        result["constructor"] = m.group(2).strip()

    return result


def normalize_row(row: ParsedRow) -> ParsedRow:
    median = row.get("median_solve_time")
    if isinstance(median, (int, float)) and not isinstance(median, bool):
        seconds = round(median)
        hours, remainder = divmod(seconds, 3600)
        minutes, seconds = divmod(remainder, 60)
        row["median_solve_time"] = (
            f"{hours}:{minutes:02d}:{seconds:02d}"
            if hours
            else f"{minutes}:{seconds:02d}"
        )
    weekday = row.get("weekday_puzzle_label")
    if isinstance(weekday, str):
        row["weekday_puzzle_label"] = WEEKDAYS.get(weekday.strip().lower(), weekday)
    return row


def fetch_one(session: requests.Session, d: date, timeout: float = 15.0) -> ParsedRow:
    date_str = d.isoformat()
    url = API_URL.format(date=date_str)
    row: ParsedRow = {k: None for k in FIELDNAMES}
    row["date"] = csv_date(d)

    try:
        resp = session.get(url, timeout=timeout)
        row["http_status"] = resp.status_code
        if resp.status_code == 200:
            try:
                payload = resp.json()
                if not isinstance(payload, dict):
                    raise ValueError("expected a JSON object")
                row.update(normalize_row(parse_api_response(payload)))

                # Some API responses include median time but omit comparison
                # percentages. Fill every missing global field from the public
                # page, not just responses where median time is absent.
                if not has_complete_global_stats(row):
                    page_resp = session.get(
                        PUZZLE_PAGE_URL.format(date=date_str), timeout=timeout
                    )
                    if page_resp.status_code == 200:
                        fallback = parse_page(page_resp.text)
                        for field, value in fallback.items():
                            if row.get(field) is None:
                                row[field] = value
            except (requests.exceptions.JSONDecodeError, ValueError) as e:
                row["http_status"] = f"error: invalid API response: {e}"
                print(f"  [{date_str}] invalid API response: {e}")
        elif resp.status_code == 401:
            print(f"  [{date_str}] HTTP 401: check the API key and account linkage")
        elif resp.status_code == 404:
            print(f"  [{date_str}] HTTP 404: no puzzle exists for this date")
        else:
            print(f"  [{date_str}] HTTP {resp.status_code}")
    except requests.RequestException as e:
        row["http_status"] = f"error: {e}"
        print(f"  [{date_str}] request failed: {e}")

    return row


def main():
    parser = argparse.ArgumentParser(
        description="Scrape public xwstats.com global puzzle stats"
    )
    parser.add_argument("--start", required=True, help="Start date, YYYY-MM-DD")
    parser.add_argument("--end", required=True, help="End date, YYYY-MM-DD (inclusive)")
    parser.add_argument(
        "--out", default="xwstats_global_stats.csv", help="Output CSV path"
    )
    parser.add_argument(
        "--delay", type=float, default=3.0, help="Seconds to wait between requests"
    )
    parser.add_argument(
        "--api-key",
        default=os.environ.get("XWSTATS_API_KEY"),
        help="API key (prefer the XWSTATS_API_KEY environment variable)",
    )
    args = parser.parse_args()

    if not args.api_key:
        parser.error("set XWSTATS_API_KEY or pass --api-key")

    try:
        start = date.fromisoformat(args.start)
        end = date.fromisoformat(args.end)
    except ValueError:
        print("Dates must be in YYYY-MM-DD format.")
        sys.exit(1)

    if start > end:
        print("--start must be on or before --end")
        sys.exit(1)

    already_done = load_existing_dates(args.out)
    file_exists = os.path.exists(args.out)

    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            "Authorization": f"Token {args.api_key}",
        }
    )

    total_days = (end - start).days + 1
    to_fetch = [d for d in daterange(start, end) if d.isoformat() not in already_done]
    print(
        f"{total_days} day(s) in range, {len(already_done)} already saved, {len(to_fetch)} to fetch."
    )

    with open(args.out, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES)
        if not file_exists or os.path.getsize(args.out) == 0:
            writer.writeheader()

        for i, d in enumerate(to_fetch, 1):
            print(f"[{i}/{len(to_fetch)}] Fetching {d.isoformat()}...")
            row = fetch_one(session, d)
            writer.writerow(row)
            f.flush()  # write immediately so progress survives a Ctrl+C

            if i < len(to_fetch):
                time.sleep(args.delay)

    print(f"Done. Results saved to {args.out}")


if __name__ == "__main__":
    main()
