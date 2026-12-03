"""No service/router may stamp a naive or hand-faked UTC timestamp (audit #2 / RH-2).

audit-261202-time-dialect-closure §2.3 B-3 / §6.1 T-BE-8 + T-BE-9.

`app.utils.iso_time.iso_utc()` is the single serialisation point for datetimes
leaving the process. This module is the ratchet that keeps it that way:

* ``test_no_forbidden_producer_form`` — the three forbidden spellings are gone
  (they were 6 call sites in 4 files before this round).
* ``test_isoformat_count_only_goes_down`` — a downward ratchet on the raw
  ``.isoformat()`` count. The remaining sites carry no UI-facing timestamp, so
  they are technical debt rather than defects; the ceiling may only go DOWN.
"""
from __future__ import annotations

import re
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / 'app'

FORBIDDEN = {
    'hand-faked Z': re.compile(r'isoformat\(\)\s*\+\s*["\']Z["\']'),
    'local wall clock': re.compile(r'datetime\.now\(\)\.isoformat\(\)'),
    'filesystem mtime': re.compile(r'fromtimestamp\([^)]*\)\.isoformat\(\)'),
}

# Downward ratchet: this number may only go DOWN. Measured 2026-12-04.
ISOFORMAT_CEILING = 51


def _py_files():
    return sorted(p for p in APP.rglob('*.py') if '__pycache__' not in p.parts)


def test_no_forbidden_producer_form():
    hits = []
    for path in _py_files():
        for no, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
            if line.lstrip().startswith('#'):
                continue
            for name, pattern in FORBIDDEN.items():
                if pattern.search(line):
                    hits.append(f'{path.relative_to(APP.parent)}:{no} [{name}] {line.strip()}')
    assert hits == [], 'use app.utils.iso_time.iso_utc():\n' + '\n'.join(hits)


def test_isoformat_count_only_goes_down():
    total = sum(
        len(re.findall(r'\.isoformat\(\)', p.read_text(encoding='utf-8'))) for p in _py_files()
    )
    assert total <= ISOFORMAT_CEILING, (
        f'{total} .isoformat() call sites, ceiling {ISOFORMAT_CEILING}. '
        'Route the new one through iso_utc() instead of raising the ceiling.'
    )
