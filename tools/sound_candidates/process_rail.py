"""Railgun and Charging Station candidates (2026-12-13): the weapon pipeline of process.py with its own takes and lengths.
Run with the MOSS venv python after run_moss_railgun.ps1:
    E:/AI/audio/venvs/moss_sfx/Scripts/python.exe -B mods/overkill_weapons/tools/sound_candidates/process_rail.py
Writes temp/overkill_weapons/rail_sounds/candidates/. The hum is a run segment (1.1 s, played every second while charged)."""
from pathlib import Path

import process as p

p.ROOT = Path(__file__).resolve().parents[4] / "temp" / "overkill_weapons" / "rail_sounds"
p.RAW, p.CAND = p.ROOT / "raw", p.ROOT / "candidates"
p.CAND.mkdir(parents=True, exist_ok=True)
p.SEG, p.STEP = 1.1, 1.0
p.SPECS = {
    "R-charge": dict(job="rail_charge", kind="oneshot", maxdur=2.2, tail="fade"),
    "R-ready": dict(job="rail_ready", kind="oneshot", maxdur=0.8, tail="fade"),
    "R-hum": dict(job="rail_hum", kind="run"),
    "R-shot": dict(job="rail_shot", kind="oneshot", maxdur=1.6, tail="fade"),
    "R-cancel": dict(job="rail_cancel", kind="oneshot", maxdur=1.0, tail="natural"),
    "S-insert": dict(job="station_insert", kind="oneshot", maxdur=0.6, tail="fade"),
    "S-remove": dict(job="station_remove", kind="oneshot", maxdur=0.6, tail="fade"),
    "S-full": dict(job="station_full", kind="oneshot", maxdur=1.2, tail="fade"),
}

if __name__ == "__main__":
    p.main()
