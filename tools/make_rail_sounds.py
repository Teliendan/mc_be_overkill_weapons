"""Railgun and Charging Station sounds: original synthesis (docs/AUDIO.md).

    python -I mods/overkill_weapons/tools/make_rail_sounds.py           write them into overkill_weapons_rp/sounds/teliendan/overkill_weapons/
    python -I mods/overkill_weapons/tools/make_rail_sounds.py --check   rebuild in scratch, exit 1 if a shipped file differs

Owner 2026-12-13, round 2: the MOSS takes had "too much static", sounded "more like an error than a gun", and the actions
did not belong together. So the gun's sounds come from ONE voice, the coil of the gun:
  - the coil hum: a low tone (root f0 84 Hz, a multiple of 4 Hz so it and its sub-octave repeat every 0.5 s) with a few
    harmonics, a quiet sub-octave and a soft whine partial, slowly pulsing; a brighter, higher version while charging
  - the coil's metal: a struck steel body (a handful of inharmonic modes), for the shot's ring and the power-down relay
  - almost no noise: only millisecond transients (the shot's snap and air thud)
Picks (owner, 2026-12-13): the heavy palette of three (warm and electric dropped), the metallic shot; the ready sound
first "too metallic", then of three takes from the gun's own voice "chord is good". Putting the gun in and taking it
out use the vanilla item frame sounds (our takes "sound like some tube sound"), not generated here.
  charge   the hum spinning up: pitch rises an octave and a half to 2 f0, the whine and the brightness open up (2 s,
           played as four 0.6 s segments every 0.5 s, so an early release leaves at most half a second of it)
  ready    no metal: the gun announces it with a rising three-note chord in its register, then the hum settles to the
           deeper charged tone (0.6 s)
  hum      the charged hum: deep, steady, pulsing slowly (0.6 s segment every 0.5 s while held)
  shot     a sharp snap, a falling discharge zap, a deep boom with a short low air thud, the coils ringing out while
           the whine drains away
  cancel   power-down: the hum falls in pitch and dies (0.5 s)
  full     the station's soft "done": the charged hum swelling with two whine notes (a rising third)

Deterministic: fixed seeds, ffmpeg with bitexact flags (docs/local-audio.md), so a rerun gives the same bytes. Mono 48 kHz.
"""
import argparse
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
WORKSPACE = Path(__file__).resolve().parents[3]
MOD = WORKSPACE / 'mods' / 'overkill_weapons'
TARGET = MOD / 'overkill_weapons_rp' / 'sounds' / 'teliendan' / 'overkill_weapons'
SCRATCH = WORKSPACE / 'temp' / 'overkill_weapons' / 'rail_sound_build'

STEP = 0.5   # s between charge and hum segments (rail_rules.js CHARGE_STEP, HUM_EVERY: 10 ticks)
SEG = 0.6    # s per segment: STEP plus a 0.1 s linear crossfade with the next copy
FADE = SEG - STEP
CHARGE = 2.0  # s (rail_rules.js CHARGE_TICKS)
CHARGE_SEGMENTS = round(CHARGE / STEP)

# The heavy palette (owner's pick 2026-12-13): root f0, saw-shaped tone, whine partial and level, pulse Hz and depth, steel
# modes (Hz, level, decay s). Warm (112 Hz, soft tone) and electric (112 Hz, square tone) were dropped.
P = dict(name='heavy', f0=84, shape='saw', whine=10, whine_level=0.045, pulse=2, depth=0.10,
         modes=[(131, 1.0, 0.38), (318, 0.7, 0.26), (592, 0.45, 0.17), (961, 0.3, 0.11)])
GAIN = 0.16  # the voice's level: the charged hum sits near -22 dBFS RMS
# The root sits at 84-112 Hz, not lower: a weak device's speaker (the target, AGENTS.md) plays nothing near 50 Hz. Root a
# little down, harmonics 2-4 a little up.
ROOT_LEVEL = 0.8
LOW_BOOST = 1.3
SUB = 0.35  # a sub-octave under the root: weight on good speakers, nothing lost on small ones


def t_axis(dur):
    return np.arange(int(round(dur * SR))) / SR


def phase_of(freq):
    return np.cumsum(freq) / SR


def voice(freq, bright, p, whine_level=None):
    """The coil: harmonics of `freq` (array, Hz) shaped by the palette, `bright` (array 0..1) opening the upper ones,
    plus the whine partial following the pitch."""
    ph = phase_of(freq)
    out = np.zeros_like(freq)
    for k in range(1, 17):
        if p['shape'] == 'soft':
            base = [1, 0.6, 0.45, 0.3, 0.18, 0.1][k - 1] if k <= 6 else 0
        elif p['shape'] == 'square':
            base = 1 / k if k % 2 else 0
        else:
            base = 1 / k
        if not base:
            continue
        roll = np.exp(-(k - 1) * (1.25 - 1.05 * bright))
        if k == 1:
            base *= ROOT_LEVEL
        elif k <= 4:
            base *= LOW_BOOST
        alias = (k * freq < SR / 2 - 2000).astype(float)
        out += base * roll * alias * np.sin(2 * np.pi * k * ph)
    out += SUB * np.sin(np.pi * ph)  # half the root's phase: the sub-octave
    w = p['whine_level'] if whine_level is None else whine_level
    out += w * (0.4 + 0.6 * bright) * 3 * np.sin(2 * np.pi * p['whine'] * ph)
    return out


def pulse(t, p, depth=None):
    d = p['depth'] if depth is None else depth
    return 1 - d * (0.5 - 0.5 * np.cos(2 * np.pi * p['pulse'] * t))


def strike(t, p, at, level, scale=1.0, decay=1.0, rng=None):
    """The steel body struck at time `at`: decaying modes, a 2 ms click to start them."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    for f, lv, dec in p['modes']:
        out[on] += lv * np.exp(-tt / (dec * decay)) * np.sin(2 * np.pi * f * scale * tt)
    click = np.exp(-tt / 0.002) * np.sin(2 * np.pi * 3200 * scale * tt)
    out[on] += 0.5 * click
    return level * out


def thump(t, at, f_from, f_to, level, decay=0.12):
    """A falling low thud; its 2nd and 3rd harmonics carry it on small speakers (a tablet cannot play 50 Hz)."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    freq = f_to + (f_from - f_to) * np.exp(-tt / 0.04)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    out[on] = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.25 * np.sin(3 * ph)) * np.exp(-tt / decay)
    return level * out


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, s in enumerate(x):
        acc = (1 - a) * s + a * acc
        y[i] = acc
    return y


def bandnoise(rng, n, lo, hi):
    x = rng.standard_normal(n)
    return lowpass(x, hi) - lowpass(x, lo)


def fades(x, fade_in, fade_out):
    """Linear fades in seconds (linear: two identical copies crossfading sum to the signal)."""
    x = x.copy()
    a, b = int(round(fade_in * SR)), int(round(fade_out * SR))
    if a:
        x[:a] *= np.linspace(0, 1, a, endpoint=False)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


# ------------------------------------------------------------------------------------------------------------ sounds
def hum_body(dur, p):
    t = t_axis(dur)
    f = np.full_like(t, float(p['f0']))
    return GAIN * voice(f, np.full_like(t, 0.8), p) * pulse(t, p)


def charge_sweep(p):
    """The whole 2 s spin-up plus the crossfade tail (cut into segments by `charge_segments`)."""
    t = t_axis(CHARGE + FADE)
    x = np.minimum(t / CHARGE, 1.0)
    f = p['f0'] * 0.7 * (2 / 0.7) ** (x ** 0.85)
    bright = 0.15 + 0.85 * x ** 1.3
    level = 0.45 + 0.55 * x
    rate = 3 + 13 * x  # the flutter speeds up as it spins up
    flutter = 1 - 0.12 * (0.5 - 0.5 * np.cos(2 * np.pi * np.cumsum(rate) / SR))
    sweep = GAIN * level * flutter * voice(f, bright, p, whine_level=p['whine_level'] * 1.4)
    return fades(sweep, 0.03, FADE)


def charge_segments(p):
    sweep = charge_sweep(p)
    segs = []
    n_step, n_fade = int(STEP * SR), int(FADE * SR)
    for k in range(CHARGE_SEGMENTS):
        seg = sweep[k * n_step:k * n_step + n_step + n_fade].copy()
        if k:
            seg[:n_fade] *= np.linspace(0, 1, n_fade, endpoint=False)
        if k < CHARGE_SEGMENTS - 1:
            seg[-n_fade:] *= np.linspace(1, 0, n_fade)
        segs.append(seg)
    return segs


def tone(t, at, f, dur, level):
    """One clear electronic tone in the coil's register: sine with a little 2nd and 3rd harmonic, 6 ms attack."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    env = np.minimum(1, tt / 0.006) * np.exp(-tt / dur)
    ph = 2 * np.pi * f * tt
    out[on] = level * env * (np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.1 * np.sin(3 * ph))
    return out


def ready(p):
    """The gun announces the charge with a rising three-note chord (root x8, x10, x12: a major triad over the hum), then
    settles into the hum (crossfades with the last charge clip at the start and with the first hum clip at the end)."""
    t = t_axis(SEG)
    f0 = p['f0']
    body = fades(hum_body(SEG, p) * np.minimum(1.0, 0.6 + t / 0.25), FADE, FADE)
    call = sum(tone(t, 0.06 * k, f0 * r, 0.09 if k < 2 else 0.2, GAIN * 0.85) for k, r in enumerate((8, 10, 12)))
    return body + call


def hum(p):
    return fades(hum_body(SEG, p), FADE, FADE)


def shot(p, rng):
    t = t_axis(1.5)
    snap = np.zeros_like(t)
    n = int(0.012 * SR)
    snap[:n] = bandnoise(rng, n, 1800, 7000) * np.exp(-t[:n] / 0.003)
    zf = 120 + 1700 * np.exp(-t / 0.035)  # the discharge zap falling
    zap = voice(zf, np.full_like(t, 0.9), p, whine_level=0) * np.exp(-t / 0.07)
    boom = thump(t, 0.0, 1.25 * p['f0'], 0.4 * p['f0'], 1.0, decay=0.35)
    ring = strike(t, p, 0.005, 0.45, scale=1.0, decay=1.2)
    n_air = int(0.35 * SR)
    air = np.zeros_like(t)
    air[:n_air] = bandnoise(rng, n_air, 150, 1200) * np.exp(-t[:n_air] / 0.07)  # the air pushed out: a short low thud
    drain_f = p['whine'] * p['f0'] * (0.35 + 0.65 * np.exp(-t / 0.25))
    drain = 0.12 * np.sin(2 * np.pi * np.cumsum(drain_f) / SR) * np.exp(-t / 0.3)
    mix = 0.9 * snap + 0.6 * zap + 1.0 * boom + 0.5 * air + ring + drain
    return fades(mix, 0.0, 0.2)


def cancel(p):
    t = t_axis(0.5)
    x = t / 0.5
    f = p['f0'] * 1.6 * (0.35 / 1.6) ** (x ** 0.7)
    body = GAIN * 1.1 * voice(f, 0.7 * (1 - x), p) * (1 - x) ** 1.5
    relay = strike(t, p, 0.0, GAIN * 0.35, scale=2.0, decay=0.25)
    return fades(body + relay, 0.01, 0.05)


def full(p):
    t = t_axis(1.0)
    swell = hum_body(1.0, p) / GAIN * np.sin(np.pi * np.minimum(t / 1.0, 1.0)) * 0.9
    notes = np.zeros_like(t)
    for at, ratio in ((0.05, 1.0), (0.3, 1.25)):  # a rising major third on the whine
        on = t >= at
        tt = t[on] - at
        f = p['whine'] * p['f0'] * ratio
        notes[on] += 0.35 * np.minimum(1, tt / 0.008) * np.exp(-tt / 0.25) * (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt))
    return fades(swell + notes, 0.01, 0.1)


# ------------------------------------------------------------------------------------------------------------- files
# Levels: the gun's sounds keep the voice's absolute level (they play over one another); the shot and the station's
# full sound are peak-normalised.
GROUPS = ['charge', 'ready', 'hum', 'shot', 'cancel', 'full']
PEAK = {'shot': -3.0, 'full': -8.0}
FILES = {  # group -> shipped file stems (charge: one per segment)
    'charge': [f'railgun_charge_{k}' for k in range(CHARGE_SEGMENTS)], 'ready': ['railgun_ready'], 'hum': ['railgun_hum'],
    'shot': ['railgun_shot'], 'cancel': ['railgun_cancel'], 'full': ['station_full'],
}
SHOT_SEED = 3003  # the seed the owner's auditioned shot was made with


def build(group):
    rng = np.random.default_rng(SHOT_SEED)
    make = {'charge': lambda: charge_segments(P), 'ready': lambda: ready(P), 'hum': lambda: hum(P),
            'shot': lambda: shot(P, rng), 'cancel': lambda: cancel(P), 'full': lambda: full(P)}[group]
    out = make()
    segs = out if isinstance(out, list) else [out]
    if group in PEAK:
        segs = [s / (np.max(np.abs(s)) + 1e-12) * 10 ** (PEAK[group] / 20) for s in segs]
    for s in segs:
        assert np.max(np.abs(s)) < 0.99, (group, 'clips')
    return segs


def write_ogg(path, signal):
    wav = path.with_suffix('.wav')
    with wave.open(str(wav), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(np.round(np.clip(signal, -1, 1) * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav), '-fflags', '+bitexact',
                    '-flags:a', '+bitexact', '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', '5', '-ac', '1',
                    str(path)], check=True)
    wav.unlink()


def db(x):
    return round(20 * np.log10(max(x, 1e-9)), 1)


def ship(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for group in GROUPS:
        for stem, s in zip(FILES[group], build(group)):
            write_ogg(directory / f'{stem}.ogg', s)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    shutil.rmtree(SCRATCH, ignore_errors=True)
    try:
        ship(SCRATCH)
        stems = [s for g in GROUPS for s in FILES[g]]
        if args.check:
            bad = [s for s in stems if not (TARGET / f'{s}.ogg').is_file()
                   or (TARGET / f'{s}.ogg').read_bytes() != (SCRATCH / f'{s}.ogg').read_bytes()]
            for s in bad:
                print(f'DIFFERS: {s}.ogg')
            return 1 if bad else 0
        TARGET.mkdir(parents=True, exist_ok=True)
        for s in stems:
            shutil.copyfile(SCRATCH / f'{s}.ogg', TARGET / f'{s}.ogg')
        print(f'{len(stems)} files written to {TARGET}')
        return 0
    finally:
        shutil.rmtree(SCRATCH, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
