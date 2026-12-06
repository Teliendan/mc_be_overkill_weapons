"""Cut, fade, normalise, probe and encode candidates -> candidates/*.ogg + candidates/candidates.json.
Run with the `moss` venv python (numpy, scipy, soundfile; ffmpeg on PATH) from anywhere:
    python -B mods/overkill_weapons/tools/sound_candidates/process.py
Inputs: MOSS takes from run_moss.ps1 in temp/overkill_weapons/sounds/raw/{long,short}/ (procedural raw/proc/ optional).
Accepted 2026-12-04 (commit 370e424); the shipped takes and windows are in docs/AUDIO.md."""
import json
import re
import subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[4] / "temp" / "overkill_weapons" / "sounds"  # scratch: raw/, candidates/, audition.html
RAW, CAND = ROOT / "raw", ROOT / "candidates"
CAND.mkdir(parents=True, exist_ok=True)
SR = 48000
SEG = 0.6
FADE = 0.1
STEP = 0.5
TARGET_RMS_RUN = -20.0
TARGET_RMS_ONE = -19.0
PEAK_CAP = -6.0

# kind -> (prefix, label, files group, max seconds for one-shots)
SPECS = {
    "C-start": dict(job="chainsaw_start", kind="oneshot", maxdur=1.0, tail="fade"),
    "C-run": dict(job="chainsaw_run", kind="run"),
    "C-cut": dict(job="chainsaw_cut", kind="run"),
    "C-stop": dict(job="chainsaw_stop", kind="oneshot", maxdur=1.0, tail="natural"),
    "F-start": dict(job="flame_start", kind="oneshot", maxdur=0.7, tail="fade"),
    "F-run": dict(job="flame_run", kind="run"),
    "F-stop": dict(job="flame_stop", kind="oneshot", maxdur=0.6, tail="natural"),
    "F-fizz": dict(job="fizz_water", kind="oneshot", maxdur=0.35, tail="natural"),
}


def db(x):
    return 20 * np.log10(max(x, 1e-9))


def load(p):
    x, sr = sf.read(p, dtype="float64")
    if x.ndim > 1:
        x = x.mean(axis=1)
    if sr != SR:
        x = signal.resample_poly(x, SR, sr)
    x = x - np.mean(x)
    sos = signal.butter(2, 50, btype="high", fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def fades():
    n = int(FADE * SR)
    u = np.linspace(0, 1, n)
    return np.sin(u * np.pi / 2), np.cos(u * np.pi / 2)


FIN, FOUT = fades()


def shape_segment(x):
    y = x.copy()
    n = len(FIN)
    y[:n] *= FIN
    y[-n:] *= FOUT
    return y


def ola(seg, starts, total):
    out = np.zeros(total)
    for s in starts:
        i = int(s * SR)
        m = min(len(seg), total - i)
        if m > 0:
            out[i:i + m] += seg[:m]
    return out


def frame_db(y, frame=0.025):
    n = int(frame * SR)
    k = len(y) // n
    r = np.sqrt(np.mean(y[:k * n].reshape(k, n) ** 2, axis=1))
    return 20 * np.log10(r + 1e-9)


def pump(seg, trials=6, seed=0, copies=8):
    """Overlap-add copies at 0.5 s (nominal + jittered +-50 ms); return (nominal p2p dB, worst jittered p2p dB).
    Measured on the steady middle (skip first and last copy), 25 ms frames."""
    rng = np.random.default_rng(seed)
    total = int((copies * STEP + SEG + 0.1) * SR)
    res = []
    for k in range(trials + 1):
        jit = np.zeros(copies) if k == 0 else rng.uniform(-0.05, 0.05, copies)
        starts = np.arange(copies) * STEP + jit
        starts[0] = 0
        y = ola(seg, np.clip(starts, 0, None), total)
        a, b = int((STEP + 0.15) * SR), int(((copies - 1) * STEP) * SR)
        e = frame_db(y[a:b])
        res.append(np.percentile(e, 95) - np.percentile(e, 5))
    return res[0], max(res[1:])


def best_window(x, lo=1.3, hi_margin=0.8):
    """Choose the 0.6 s window with the lowest nominal+jittered pump score; skips onset and tail."""
    n = int(SEG * SR)
    best = None
    t = lo
    while t + SEG <= len(x) / SR - hi_margin:
        i = int(t * SR)
        raw = x[i:i + n]
        seg = shape_segment(raw)
        nom, jit = pump(seg, trials=3)
        # also penalise a drifting level inside the window
        e = frame_db(raw)
        drift = np.percentile(e, 95) - np.percentile(e, 5)
        score = nom + 0.5 * jit + 0.5 * drift
        if best is None or score < best[0]:
            best = (score, t, nom, jit)
        t += 0.1
    return best


def level_to(x, target_rms_db, mask_thresh=None):
    a = np.abs(x)
    act = x[a > 10 ** ((db(a.max()) - 35) / 20)] if mask_thresh is None else x
    r = db(np.sqrt(np.mean(act ** 2)))
    g = 10 ** ((target_rms_db - r) / 20)
    y = x * g
    pk = np.max(np.abs(y))
    if db(pk) > PEAK_CAP:
        y = y * 10 ** ((PEAK_CAP - db(pk)) / 20)
    return y


def probe(x):
    pk = np.max(np.abs(x))
    a = np.abs(x)
    sil = float(np.mean(a < 10 ** (-60 / 20)))
    tail = x[-int(0.05 * SR):]
    head = x[:int(0.01 * SR)]
    return dict(
        dur=round(len(x) / SR, 3), peak_db=round(db(pk), 1), rms_db=round(db(np.sqrt(np.mean(x ** 2))), 1),
        dc=round(float(np.mean(x)), 6), clip=int(np.sum(a >= 0.999)), silence=round(sil, 3),
        tail_db=round(db(np.sqrt(np.mean(tail ** 2))), 1), head_db=round(db(np.sqrt(np.mean(head ** 2))), 1),
    )


def encode(x, name):
    wav = CAND / f"{name}.wav"
    sf.write(wav, x.astype(np.float32), SR, subtype="PCM_16")
    ogg = CAND / f"{name}.ogg"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-fflags", "+bitexact", "-flags:a", "+bitexact",
                    "-map_metadata", "-1", "-c:a", "libvorbis", "-q:a", "5", "-ac", "1", str(ogg)], check=True)
    wav.unlink()
    d, sr = sf.read(ogg, dtype="float64")
    return ogg, d


def onset_index(x, thresh_db=-35, pre=0.015):
    pk = np.max(np.abs(x))
    idx = np.nonzero(np.abs(x) > pk * 10 ** (thresh_db / 20))[0]
    return max(0, int(idx[0] - pre * SR))


def collect(job):
    out = []
    for p in sorted((RAW / "long").glob(f"{job}*.wav")) + sorted((RAW / "short").glob(f"{job}*.wav")):
        out.append(("MOSS", p))
    for p in sorted((RAW / "proc").glob(f"{job}_P*.wav")):
        out.append(("proc", p))
    return out


def seed_of(p):
    m = re.search(r"seed[_-]?(\d+)|_s(\d+)|_(\d+)\.wav$", p.name)
    return next((g for g in m.groups() if g), "?") if m else "?"


def main():
    meta = []
    for prefix, sp in SPECS.items():
        n = 0
        for src, p in collect(sp["job"]):
            x = load(p)
            n += 1
            cid = f"{prefix}-{n}"
            info = dict(id=cid, group=prefix, source=src, raw=str(p.relative_to(ROOT)).replace("\\", "/"))
            if src == "MOSS":
                info["seed"] = seed_of(p)
            if sp["kind"] == "run":
                sc, t0, nom, jit = best_window(x)
                i = int(t0 * SR)
                seg = shape_segment(x[i:i + int(SEG * SR)])
                # level first (the shape only fades), then re-measure
                seg = level_to(seg, TARGET_RMS_RUN, mask_thresh=0)
                nom, jit = pump(seg, trials=10, seed=5)
                info.update(window=f"{t0:.2f}-{t0 + SEG:.2f} s", pump_nom=round(nom, 1), pump_jit=round(jit, 1), kind="run")
                y = seg
            else:
                i0 = onset_index(x)
                mx = int(sp["maxdur"] * SR)
                pk = np.max(np.abs(x))
                idx = np.nonzero(np.abs(x) > pk * 10 ** (-45 / 20))[0]
                last = min(len(x), idx[-1] + int(0.03 * SR))
                truncated = db(np.sqrt(np.mean(x[-int(0.1 * SR):] ** 2))) - db(pk) > -35
                if sp["tail"] == "natural":
                    # last maxdur seconds ending at the sound's natural end (the sound's end matters, not its start)
                    i0 = max(i0, last - mx)
                    y = x[i0:last].copy()
                    cut = bool(truncated)
                    nin = min(int(0.02 * SR), len(y) // 4)
                    y[:nin] *= np.linspace(0, 1, nin)
                else:
                    y = x[i0:i0 + mx].copy()
                    cut = len(x) - i0 > mx
                    y = y[:min(len(y), last - i0)]
                pkw = np.max(np.abs(y))
                tail_before = db(np.sqrt(np.mean(y[-int(0.05 * SR):] ** 2))) - db(pkw)
                nf = int((0.06 if (cut and sp["tail"] == "fade") else 0.015) * SR)
                nf = min(nf, len(y) // 4)
                y[-nf:] *= np.cos(np.linspace(0, np.pi / 2, nf))
                y = level_to(y, TARGET_RMS_ONE)
                info.update(window=f"{i0 / SR:.2f}-{i0 / SR + len(y) / SR:.2f} s", cut_by_maxdur=bool(cut),
                            tail_rel_db=round(float(tail_before), 1), kind="oneshot")
            ogg, dec = encode(y, cid)
            pr = probe(dec)
            info.update(probe=pr, file=f"candidates/{cid}.ogg")
            flags = []
            if pr["clip"]:
                flags.append("clipping")
            if pr["silence"] > 0.3:
                flags.append("silence")
            if abs(pr["dc"]) > 0.002:
                flags.append("dc")
            if pr["peak_db"] > -5.0:
                flags.append("peak-off")
            if sp["kind"] == "oneshot" and info.get("tail_rel_db", -99) > -25 and sp["tail"] == "natural" and info.get("cut_by_maxdur"):
                flags.append("stop sound cut while still loud")
            info["flags"] = flags
            meta.append(info)
            print(cid, info.get("window"), pr, info.get("pump_nom"), info.get("pump_jit"), flags)
    (CAND / "candidates.json").write_text(json.dumps(meta, indent=1), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
