# Hygiene Report

- Generated: 2026-11-27T05:12:20-05:00
- Baseline: .claude-index/hygiene-baseline.json (present)
- Verdict: informational only — the indexer never deletes files
- Patterns: `*.tmp`, `*.temp`, `*~`, `*.bak`, `*.orig`, `*.rej`, `_patch*.json`, `_patch*.py`, `_fix_*.py`, `_rename.py`, `tmp_*.py`, `debug_*.py`, `scratch_*`, `*.log`, `*.out`, `*.dump`, `core.*`, `.DS_Store`, `Thumbs.db`, `desktop.ini`, `test_output*`, `tmp/**`, `temp/**`, `out/**`

No scratch leftovers detected at index time.
