"""Railgun and Charging Station sounds: original synthesis (docs/AUDIO.md).

    python -I mods/overkill_weapons/tools/make_rail_sounds.py --audition   every take + the audition page
                                                                           (temp/overkill_weapons/rail_sounds/)
    python -I mods/overkill_weapons/tools/make_rail_sounds.py              the picked takes into overkill_weapons_rp/sounds/okw/
    python -I mods/overkill_weapons/tools/make_rail_sounds.py --check      rebuild in scratch, exit 1 if a shipped file differs

Owner 2026-12-13, round 2: the MOSS takes had "too much static", sounded "more like an error than a gun", and the actions
did not belong together. So the gun's sounds come from ONE voice, the coil of the gun:
  - the coil hum: a low tone (root f0 84 Hz, a multiple of 4 Hz so it and its sub-octave repeat every 0.5 s) with a few
    harmonics, a quiet sub-octave and a soft whine partial, slowly pulsing; a brighter, higher version while charging
  - the coil's metal: a struck steel body (a handful of inharmonic modes), for the shot's ring and the power-down relay
  - almost no noise: only millisecond transients (the shot's snap and air thud)
Round 3 (owner, same day): of three palettes (warm, electric, heavy) the heavy one ("I prefer the heavy"), the metallic
shot liked; the ready sound "too metallic: it should be announced by the gun more than a mechanical sound"; putting the
gun in and taking it out get their own palette: "simple put in / take out sounds of an item inserted into the machine".
  charge   the hum spinning up: pitch rises an octave and a half to 2 f0, the whine and the brightness open up (2 s,
           played as four 0.6 s segments every 0.5 s, so an early release leaves at most half a second of it)
  ready    takes 1-3, no metal: the gun announces it with tones from its own voice, then the hum settles to the deeper
           charged tone (0.6 s): 1 a rising three-note chord, 2 a surge dropping into the hum with one clear tone,
           3 two short bright pulses
  hum      the charged hum: deep, steady, pulsing slowly (0.6 s segment every 0.5 s while held)
  shot     a sharp snap, a falling discharge zap, a deep boom with a short low air thud, the coils ringing out while
           the whine drains away
  cancel   power-down: the hum falls in pitch and dies (0.5 s)
  insert / remove   takes 1-3, each a pair (remove mirrors insert), plain mechanics with no hum and no ringing metal:
           1 slot (slide, thunk, click), 2 clamp (slide, thunk, two clacks), 3 socket (short slide, muffled chunk / pop)
  full     the station's soft "done": the charged hum swelling with two whine notes (a rising third)

Deterministic: fixed seeds, ffmpeg with bitexact flags (docs/local-audio.md), so a rerun gives the same bytes. Mono 48 kHz.
"""
import argparse
import base64
import html
import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
WORKSPACE = Path(__file__).resolve().parents[3]
MOD = WORKSPACE / 'mods' / 'overkill_weapons'
TARGET = MOD / 'overkill_weapons_rp' / 'sounds' / 'okw'
AUDITION = WORKSPACE / 'temp' / 'overkill_weapons' / 'rail_sounds'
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


def ready(p, take):
    """The gun announces the charge with its own voice (no metal), then settles into the hum (crossfades with the last
    charge clip at the start and with the first hum clip at the end)."""
    t = t_axis(SEG)
    f0 = p['f0']
    body = fades(hum_body(SEG, p) * np.minimum(1.0, 0.6 + t / 0.25), FADE, FADE)
    if take == 1:    # a rising three-note chord: root x8, x10, x12 (a major triad over the hum)
        call = sum(tone(t, 0.06 * k, f0 * r, 0.09 if k < 2 else 0.2, GAIN * 0.85) for k, r in enumerate((8, 10, 12)))
    elif take == 2:  # a surge: the voice bright at twice the root dropping into the hum, one clear tone on top
        x = np.minimum(t / 0.15, 1)
        surge = GAIN * 1.2 * voice(f0 * (2 - x), 1 - 0.5 * x, p) * np.exp(-t / 0.12)
        call = surge + tone(t, 0.02, f0 * 12, 0.16, GAIN * 0.8)
    else:            # two short bright pulses of the voice at four times the root
        call = np.zeros_like(t)
        for at in (0.0, 0.11):
            on = (t >= at) & (t < at + 0.07)
            tt = t[on] - at
            call[on] = GAIN * 1.4 * np.sin(np.pi * tt / 0.07) * voice(np.full_like(tt, 4.0 * f0), np.full_like(tt, 0.9), p)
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


# The station's in/out palette: plain mechanics, no hum and no ringing (owner: "simple put in / take out sounds of an item
# inserted into the machine"). Building blocks:
def slide(t, rng, at, dur, rising, level=0.22):
    """The gun's friction along the slot: band-limited noise brightening (in) or dulling (out)."""
    out = np.zeros_like(t)
    a, n = int(at * SR), int(dur * SR)
    lo = bandnoise(rng, n, 300, 900)
    hi = bandnoise(rng, n, 900, 2200)
    x = np.linspace(0, 1, n) if rising else np.linspace(1, 0, n)
    out[a:a + n] = level * np.sin(np.pi * np.arange(n) / n) * (lo + (0.3 + 0.5 * x) * hi)
    return out


def thunk(t, rng, at, f, level, decay=0.04, f_end=None):
    """A dull seated knock: a damped low body (pitch can glide to f_end) under a 3 ms tap, no ring."""
    out = np.zeros_like(t)
    on = t >= at
    tt = t[on] - at
    freq = f if f_end is None else f_end + (f - f_end) * np.exp(-tt / 0.02)
    ph = 2 * np.pi * np.cumsum(np.full_like(tt, 1.0) * freq) / SR
    out[on] = (np.sin(ph) + 0.35 * np.sin(2 * ph)) * np.exp(-tt / decay)
    n = int(0.003 * SR)
    a = int(at * SR)
    out[a:a + n] += 0.6 * bandnoise(rng, n, 400, 3000) * np.linspace(1, 0, n)
    return level * out


def click(t, rng, at, centre, level):
    """A short latch click: 6 ms of noise around `centre` Hz."""
    out = np.zeros_like(t)
    a, n = int(at * SR), int(0.006 * SR)
    out[a:a + n] = level * bandnoise(rng, n, centre * 0.6, centre * 1.6) * np.exp(-np.arange(n) / (0.0015 * SR))
    return out


def insert(rng, take):
    t = t_axis(0.45)
    if take == 1:    # slot: slide in, seat, click
        x = slide(t, rng, 0.0, 0.14, True) + thunk(t, rng, 0.13, 170, 0.9) + click(t, rng, 0.19, 2500, 0.5)
    elif take == 2:  # clamp: slide in, seat, two clacks of the clamp
        x = (slide(t, rng, 0.0, 0.11, True) + thunk(t, rng, 0.10, 140, 0.9)
             + click(t, rng, 0.18, 1800, 0.55) + click(t, rng, 0.23, 1600, 0.45))
    else:            # socket: a short push and a muffled chunk
        x = slide(t, rng, 0.0, 0.08, True, 0.18) + thunk(t, rng, 0.07, 165, 1.0, decay=0.06)
        chunk = np.zeros_like(t)
        a, n = int(0.07 * SR), int(0.05 * SR)
        chunk[a:a + n] = lowpass(bandnoise(rng, n, 200, 1800), 1100) * np.exp(-np.arange(n) / (0.012 * SR))
        x = x + 1.5 * chunk
    return fades(x, 0.002, 0.03)


def remove(rng, take):
    t = t_axis(0.45)
    if take == 1:    # slot: click, unseat, slide out
        x = click(t, rng, 0.0, 2300, 0.5) + thunk(t, rng, 0.05, 190, 0.55, decay=0.03) + slide(t, rng, 0.07, 0.15, False)
    elif take == 2:  # clamp: two clacks open, unseat, slide out
        x = (click(t, rng, 0.0, 1600, 0.45) + click(t, rng, 0.05, 1800, 0.55)
             + thunk(t, rng, 0.11, 150, 0.6, decay=0.03) + slide(t, rng, 0.13, 0.12, False))
    else:            # socket: a pop (rising) and a short pull
        x = thunk(t, rng, 0.0, 140, 0.9, decay=0.05, f_end=280) + slide(t, rng, 0.04, 0.12, False, 0.18)
    return fades(x, 0.002, 0.03)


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
# Sound files per group. Levels: the gun's sounds keep the voice's absolute level (they play over one another); the shot
# and the station sounds are peak-normalised.
GROUPS = ['charge', 'ready', 'hum', 'shot', 'cancel', 'insert', 'remove', 'full']
TAKES = {'ready': [1, 2, 3], 'insert': [1, 2, 3], 'remove': [1, 2, 3]}  # groups still open; the others have one take
PEAK = {'shot': -3.0, 'insert': -6.0, 'remove': -6.0, 'full': -8.0}
FILES = {  # group -> shipped file stems (charge: one per segment)
    'charge': [f'railgun_charge_{k}' for k in range(CHARGE_SEGMENTS)], 'ready': ['railgun_ready'], 'hum': ['railgun_hum'],
    'shot': ['railgun_shot'], 'cancel': ['railgun_cancel'], 'insert': ['station_insert'], 'remove': ['station_remove'],
    'full': ['station_full'],
}
# Take per group. PROVISIONAL (2026-12-13): take 1 of ready and of the station pair until the owner's pick.
PICKS = {g: 1 for g in GROUPS}


def build(group, take=1):
    # seeds of take 1 = the round 2 heavy palette's (1000 x 3 + group index): the auditioned shot is unchanged
    rng = np.random.default_rng(3000 + GROUPS.index(group) + 100 * (take - 1))
    make = {'charge': lambda: charge_segments(P), 'ready': lambda: ready(P, take), 'hum': lambda: hum(P),
            'shot': lambda: shot(P, rng), 'cancel': lambda: cancel(P), 'insert': lambda: insert(rng, take),
            'remove': lambda: remove(rng, take), 'full': lambda: full(P)}[group]
    out = make()
    segs = out if isinstance(out, list) else [out]
    if group in PEAK:
        segs = [s / (np.max(np.abs(s)) + 1e-12) * 10 ** (PEAK[group] / 20) for s in segs]
    for s in segs:
        assert np.max(np.abs(s)) < 0.99, (group, take, 'clips')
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


def audition():
    shutil.rmtree(AUDITION, ignore_errors=True)
    AUDITION.mkdir(parents=True)
    meta = []
    for group in GROUPS:
        for take in TAKES.get(group, [1]):
            segs = build(group, take)
            files = []
            for k, s in enumerate(segs):
                name = f'{group}_{take}' + (f'_{k}' if len(segs) > 1 else '') + '.ogg'
                write_ogg(AUDITION / name, s)
                files.append(name)
            preview = files[0]
            if group == 'charge':  # the whole spin-up as one file for the list
                preview = 'charge_whole.ogg'
                write_ogg(AUDITION / preview, charge_sweep(P))
            joined = np.concatenate(segs)
            meta.append({'group': group, 'take': take, 'files': files, 'preview': preview,
                         'dur': round(sum(len(s) for s in segs) / SR - (len(segs) - 1) * FADE, 2),
                         'peak': db(np.max(np.abs(joined))), 'rms': db(np.sqrt(np.mean(joined ** 2)))})
    page(meta)
    print(AUDITION / 'audition.html')


LABELS = {
    'charge': 'charge: the hum spins up while you hold (2 s, four segments)',
    'ready': 'ready: the gun announces the charge, the hum drops to the charged tone (PICK ONE)',
    'hum': 'hum: charged, every 0.5 s while you keep holding',
    'shot': 'shot: on release when charged',
    'cancel': 'cancel: power-down (released early, slot switched)',
    'insert': 'station: gun put in (PICK ONE PAIR with "taken out")',
    'remove': 'station: gun taken out',
    'full': 'station: gun fully charged',
}
TAKE_NAMES = {'ready': {1: 'chord', 2: 'surge', 3: 'pulses'}, 'insert': {1: 'slot', 2: 'clamp', 3: 'socket'},
              'remove': {1: 'slot', 2: 'clamp', 3: 'socket'}}


def page(meta):
    audio = {}
    for m in meta:
        for f in m['files'] + [m['preview']]:
            audio[f] = base64.b64encode((AUDITION / f).read_bytes()).decode()
    rows = []
    for group in GROUPS:
        rows.append(f'<h3>{html.escape(LABELS[group])}</h3>')
        for m in (m for m in meta if m['group'] == group):
            name = TAKE_NAMES.get(group, {}).get(m['take'], 'heavy')
            rows.append(f'<div class="row"><span class="id">{group} {m["take"]}</span> <span class="pal">{name}</span> '
                        f'<button onclick="one(\'{m["preview"]}\')">play</button> '
                        f'<span class="meta">{m["dur"]} s, peak {m["peak"]} dBFS, rms {m["rms"]} dBFS</span></div>')
    sel = ''.join(f'<label>{g} <select id="p_{g}">' + ''.join(f'<option value="{k}">{k} {TAKE_NAMES[g][k]}</option>'
                                                               for k in TAKES[g]) + '</select></label> '
                  for g in ('ready', 'insert'))
    files = {f'{m["group"]}_{m["take"]}': m['files'] for m in meta}
    doc = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Railgun: sound audition (round 3)</title>
<style>body{{font:15px/1.4 system-ui,sans-serif;max-width:62em;margin:1em auto;padding:0 1em;background:#1b1b1f;color:#ddd}}
h3{{margin:1.2em 0 .3em;color:#9cf}} .row{{margin:.35em 0;padding:.35em .6em;background:#25252b;border-radius:4px}}
.id{{display:inline-block;width:7em;font-weight:bold;color:#fc6}} .pal{{display:inline-block;width:5.5em;color:#aaa}}
.meta{{font-size:12px;color:#888;margin-left:.6em}} .seq{{background:#2a2a40;padding:.6em;border-radius:4px;margin:.6em 0;position:sticky;top:0;z-index:2}}
button,select,input{{font:inherit}} label{{white-space:nowrap;margin-right:.4em}}</style></head><body>
<h1>Railgun and Charging Station: sound audition, round 3</h1>
<p>The heavy palette for the gun. Two choices are open: the <b>ready</b> sound (three takes, all announced by the gun's
own voice, no metal) and the <b>station in/out</b> pair (three takes in their own plain mechanical palette; "taken out"
mirrors "put in").</p>
<div class="seq"><b>Game simulation</b> {sel} volume <input type="range" id="vol" min="0" max="1" step="0.05" value="0.8"><br>
hold <input id="hold" type="number" value="4" step="0.5" min="2" style="width:3.5em"> s
<button onclick="cycle(0)">charge and fire</button> <button onclick="cycle(1)">release early (1.2 s)</button>
<button onclick="station()">station: put in, full, take out</button> <button onclick="stopAll()">stop</button></div>
{chr(10).join(rows)}
<script>
const AUDIO = {json.dumps(audio)};
const FILES = {json.dumps(files)};
let ctx = null, master = null, bufs = {{}}, live = [];
async function init() {{
  if (!ctx) {{ ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination); }}
  if (ctx.state === 'suspended') await ctx.resume();
  master.gain.value = document.getElementById('vol').value;
}}
document.getElementById('vol').oninput = e => {{ if (master) master.gain.value = e.target.value; }};
async function buf(f) {{
  if (!bufs[f]) {{ const b = atob(AUDIO[f]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    bufs[f] = await ctx.decodeAudioData(u.buffer); }}
  return bufs[f];
}}
function at(b, t) {{ const s = ctx.createBufferSource(); s.buffer = b; s.connect(master); s.start(t); live.push(s); }}
function stopAll() {{ live.forEach(s => {{ try {{ s.stop(); }} catch (e) {{}} }}); live = []; }}
const sel = g => document.getElementById('p_' + g);
const pick = g => FILES[g + '_' + (g === 'ready' ? sel('ready').value : g === 'insert' || g === 'remove' ? sel('insert').value : 1)];
async function one(f) {{ await init(); stopAll(); at(await buf(f), ctx.currentTime + 0.05); }}
async function cycle(early) {{
  await init(); stopAll();
  const t0 = ctx.currentTime + 0.15, charge = pick('charge');
  // the game: a charge segment every 0.5 s while charging, ready at 2 s, a hum segment every 0.5 s from 2.5 s
  for (let k = 0; k < charge.length; k++) {{
    if (early && k * 0.5 > 1.2) break;
    at(await buf(charge[k]), t0 + k * 0.5);
  }}
  if (early) {{ at(await buf(pick('cancel')[0]), t0 + 1.2); return; }}
  const hold = Math.max(2, parseFloat(document.getElementById('hold').value));
  at(await buf(pick('ready')[0]), t0 + 2);
  for (let t = 2.5; t < hold; t += 0.5) at(await buf(pick('hum')[0]), t0 + t);
  at(await buf(pick('shot')[0]), t0 + hold);
}}
async function station() {{
  await init(); stopAll();
  const t0 = ctx.currentTime + 0.15;
  at(await buf(pick('insert')[0]), t0);
  at(await buf(pick('full')[0]), t0 + 2);
  at(await buf(pick('remove')[0]), t0 + 4);
}}
</script></body></html>
"""
    (AUDITION / 'audition.html').write_text(doc, encoding='utf-8', newline='\n')


def ship(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for group, take in PICKS.items():
        for stem, s in zip(FILES[group], build(group, take)):
            write_ogg(directory / f'{stem}.ogg', s)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('--audition', action='store_true')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    if args.audition:
        audition()
        return 0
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
