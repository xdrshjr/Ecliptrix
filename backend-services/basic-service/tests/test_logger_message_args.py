"""Guard: no logger call passes a dict as the printf-args tuple.

`logger.info(f"…", {...})` treats the dict as `%`-interpolation args and raises
`ValueError: unsupported format character` whenever the message contains a literal
`%` (or `TypeError: not all arguments converted` otherwise) - the 2026-12-17
audio pre-processing traceback flood. Structured fields belong in `extra=`.
"""
from __future__ import annotations

import ast
from pathlib import Path
from typing import List

APP_ROOT = Path(__file__).resolve().parents[1] / "app"
LOGGER_LEVELS = {"info", "error", "warning", "debug", "exception", "critical"}


def _offenders() -> List[str]:
    found: List[str] = []
    for path in sorted(APP_ROOT.rglob("*.py")):
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"))
        except SyntaxError:
            continue
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr in LOGGER_LEVELS
                and len(node.args) == 2
                and isinstance(node.args[0], ast.JoinedStr)
                and isinstance(node.args[1], ast.Dict)
            ):
                found.append(
                    f"{path.relative_to(APP_ROOT)}:{node.lineno} "
                    f"passes a dict as positional args - use extra={{...}}"
                )
    return found


def test_no_logger_call_passes_a_dict_as_printf_args():
    assert _offenders() == []


def test_dict_goes_into_extra_and_never_breaks_formatting(caplog):
    import logging

    logger = logging.getLogger("test_logger_message_args")
    logger.setLevel(logging.INFO)
    with caplog.at_level(logging.INFO, logger="test_logger_message_args"):
        # The exact shape that raised ValueError in error.log: a literal % in the message.
        logger.info(f"BGM {15}% fade (15% + fade)", extra={"volume": 15})
    assert any("fade" in record.getMessage() for record in caplog.records)
