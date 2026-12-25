# SPDX-License-Identifier: GPL-3.0-or-later
"""Regression coverage for fork issue #400 — Updates Manager compatibility.

KOReader's Updates Manager plugin (advokatb/updatesmanager.koplugin) reads the
``version`` field from a plugin's ``_meta.lua`` and compares it against the
GitHub release tag of the configured repository. Two invariants make our
cwngsync plugin distributable through it:

* ``_meta.lua`` MUST declare a ``version`` field. Without it Updates Manager
  shows the installed version as "unknown" and flags a (false) update on every
  check, even when the user already runs the latest build.
* The ``_meta.lua`` version and the ``main.lua`` version (shown in the
  plugin's own About dialog) must stay in lockstep — two version strings that
  drift produce contradictory answers to "what version am I running?".

The release-tag anchor itself is pinned by ``EXPECTED_PLUGIN_VERSION`` in
``test_kosync_plugin_no_book_handling.py``. Dedicated-repository publishing is
handled by ``scripts/publish-cwngsync-plugin.sh`` so an unchanged plugin no
longer appears as a new update on every CWNG application release.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

# CI selects with -m "smoke or unit". Without this marker every test in this
# file is collected and then silently deselected, so the guards below have never
# gated a pull request — an unmarked guard is decoration.
pytestmark = pytest.mark.unit

REPO_ROOT = Path(__file__).resolve().parents[2]
PLUGIN_DIR = REPO_ROOT / "koreader" / "plugins" / "cwngsync.koplugin"
META_LUA = PLUGIN_DIR / "_meta.lua"
MAIN_LUA = PLUGIN_DIR / "main.lua"



VERSION_RE = re.compile(r'version\s*=\s*"([^"]+)"')


def _meta_version() -> str | None:
    match = VERSION_RE.search(META_LUA.read_text())
    return match.group(1) if match else None


def _main_version() -> str | None:
    match = VERSION_RE.search(MAIN_LUA.read_text())
    return match.group(1) if match else None


def test_meta_lua_declares_version():
    assert _meta_version() is not None, (
        "_meta.lua must declare a `version = \"...\"` field — Updates Manager "
        "reads the installed version from _meta.lua, and without it every "
        "update check reports 'unknown' plus a false update notification"
    )


def test_meta_and_main_versions_match():
    assert _meta_version() == _main_version(), (
        f"_meta.lua version ({_meta_version()}) and main.lua version "
        f"({_main_version()}) must stay in lockstep — bump both when a "
        "release touches the plugin directory"
    )


def test_version_is_release_tag_shaped():
    version = _meta_version()
    assert version and re.fullmatch(r"\d+\.\d+\.\d+", version), (
        f"plugin version {version!r} must be the CWNG release tag without the "
        "leading 'v' (e.g. 4.0.162) so Updates Manager's semantic-version "
        "comparison against release tags works"
    )


def test_update_manager_repository_is_documented_where_users_look():
    """fork #1253: an update path documented only in an issue thread is undocumented.

    The reporter's complaint was literally "there's no documentation for setting
    up Updates Manager with Calibre-Web NextGen". The dedicated repository was
    named only in comments on fork #400, while README sends users to /kosync for
    install instructions and that page described nothing but the manual
    download-and-copy route.
    """
    kosync_page = REPO_ROOT / "cps" / "templates" / "kosync_plugin.html"
    readme = REPO_ROOT / "README.md"
    for surface in (kosync_page, readme):
        text = surface.read_text()
        assert "new-usemame/cwngsync.koplugin" in text, (
            f"{surface.name} must name the plugin's own repository — an update "
            "manager pointed at the application repository only sees releases "
            "that happened to carry an asset"
        )
        assert "Updates Manager" in text or "updatesmanager" in text, (
            f"{surface.name} must name the update manager the instructions are for"
        )


