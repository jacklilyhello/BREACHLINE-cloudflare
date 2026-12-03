"""Render the original Breachline sound atlas with Python's standard library."""
from array import array
import json
import math
from pathlib import Path
import random
import sys
import wave

OUT = Path(__file__).resolve().parents[2] / 'dist' / 'audio'
RATE = 24000
TAU = 2 * math.pi


class Noise:
    """Return three correlated noise bands from a single white-noise stream."""
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.dark = self.mid = 0.0

    def frame(self):
        white = self.rng.uniform(-1, 1)
        self.dark += .047 * (white - self.dark)
        self.mid += .38 * (white - self.mid)
        return self.dark * 3.5, (self.mid - self.dark) * 1.65, white - self.mid


def bump(t, attack, decay):
    return 0 if t < 0 else (1 - math.exp(-t / attack)) * math.exp(-t / decay)


def sweep(t, start, end, duration):
    return math.sin(TAU * (start * t + (end - start) * t * t / (2 * duration)))


def tone(hz, t):
    return math.sin(TAU * hz * t)


# Impact pitch, impact decay, granular grain count, broadband rustle.
FLOORS = {
    'depot': (109, .042, 3, .26),
    'rainforest': (64, .045, 13, .82),
    'desert': (75, .027, 9, 1.08),
    'island': (131, .059, 5, .60),
    'snow': (61, .030, 19, .85)
}
# Attack weight and material timing vary between pushing off and landing.
CONTACTS = {
    'step': (.30, .00, .059, .042, .58, .55),
    'jump': (.27, .025, .016, .083, .38, .90),
    'land': (.43, .00, .088, .031, 1.00, .68)
}


def ground(surface, motion, variant):
    pitch, damping, grains, rough = FLOORS[surface]
    duration, onset, toe, brush, weight, scrape = CONTACTS[motion]
    seed = 908 + 37*variant + 89*list(FLOORS).index(surface) + 173*list(CONTACTS).index(motion)
    rand, noise = random.Random(seed), Noise(seed)
    pitch *= rand.uniform(.90, 1.08)
    toe *= rand.uniform(.83, 1.18)
    grains = [(rand.uniform(brush, duration*.70), rand.uniform(.002, .010), rand.uniform(.15, .58)) for _ in range(grains)]
    pitch_shift = 1.0 if motion == 'step' else 1.16 if motion == 'jump' else .77
    pitch *= pitch_shift
    result = []
    for i in range(int(RATE*duration)):
        t = i/RATE
        low, mid, high = noise.frame()
        heel = bump(t-onset, .003, damping*(1.42 if motion == 'land' else 1))
        roll = bump(t-toe, .007, .054)
        skin = bump(t-brush, .014, .078)
        grit = sum(a*bump(t-at, .0007, tail) for at, tail, a in grains)
        step = weight * heel * (tone(pitch,t) + .9*low) + roll*(.31*tone(pitch*.71,t) + .47*mid)
        step += scrape*rough*skin*(.67*mid+.59*high)
        if surface == 'depot':
            # Hollow corrugated decking.
            step += heel*(.31*tone(748,t) + .17*tone(1297,t)) + .16*grit*high
        elif surface == 'rainforest':
            # Dry leaves at first contact, a softer layer underneath.
            step += grit*(.87*high+.43*mid) + .33*skin*low
        elif surface == 'desert':
            # Loose sand spreads in a longer, continuous scrape.
            step += scrape*bump(t-toe, .018, .105)*(.29*mid+.94*high) + .28*grit*high
        elif surface == 'island':
            # Resonant boards and small wet footfalls.
            step += heel*(.25*tone(276,t)+.12*tone(420,t))
            step += grit*(.52*mid+.23*high)+.34*roll*sweep(t,390,153,.16)
        else:
            # Compressing snow squeaks under load before its brighter crunch.
            step += .10*roll*sweep(t,843,1240,.24) + .83*grit*high + .42*skin*mid*(.6+.4*tone(51,t))
        result.append(step)
    return result


# Tones have onset, duration, start/end pitch, amplitude and decay.
# Noise layers have onset, duration, attack, decay and low/mid/high weights.
SHOTS = {
    'rifle': (.25, [(0,.13,384,87,.76,.046),(.022,.095,638,212,.24,.030)],
              [(0,.105,.0006,.018,.60,1.48,.75),(.032,.15,.001,.029,.5,.80,.25)]),
    'sniper': (.57, [(0,.30,164,44,1.25,.12),(.019,.24,1005,220,.30,.08),(.137,.32,214,83,.37,.14)],
               [(0,.138,.0008,.039,1.0,1.38,.55),(.077,.24,.012,.067,.86,.60,.24),(.20,.32,.023,.09,.50,.23,.12)]),
    'pistol': (.175, [(0,.097,1033,240,.43,.029),(.008,.110,270,100,.54,.042)],
               [(0,.080,.0006,.013,.23,.78,1.50),(.027,.059,.001,.012,.12,.48,.63)])
}
EFFECTS = {
    'throw': (.31, [(.002,.08,620,750,.20,.035)], [(.013,.26,.043,.095,.3,1,.8)]),
    'explosion': (.69, [(0,.55,113,31,1.0,.20),(.036,.30,350,85,.16,.13)],
                  [(0,.6,.006,.17,1.6,1.25,.55),(.13,.42,.03,.14,1,.4,.16)]),
    'slash': (.29, [(.13,.095,1070,620,.15,.026)], [(0,.27,.043,.055,.18,.7,1.4)]),
    'heal': (.52, [(0,.22,460,535,.55,.12),(.13,.24,590,665,.67,.14),(.29,.2,810,880,.52,.10)], []),
    'hit': (.12, [(0,.095,550,920,.66,.042)], []),
    'kill': (.27, [(0,.12,500,720,.50,.065),(.075,.18,825,1130,.57,.081)], []),
    'damage': (.22, [(0,.20,150,58,.74,.093)], [(0,.10,.002,.025,.6,.5,.18)]),
    'death': (.43, [(0,.4,295,58,.48,.20),(.04,.32,148,50,.4,.17)], []),
    'respawn': (.36, [(0,.16,330,505,.46,.086),(.12,.23,570,780,.52,.12)], [])
}


def effect(spec, seed, pitch=1):
    length, tones, layers = spec
    noise, frames = Noise(seed), []
    for i in range(int(length*RATE)):
        t = i/RATE
        low, mid, high = noise.frame()
        sample = 0
        for start, duration, f0, f1, amp, decay in tones:
            at = t - start
            if 0 <= at < duration:
                sample += amp*bump(at,.0015,decay)*sweep(at,f0*pitch,f1*pitch,duration)*min(1,(duration-at)/.008)
        for start, duration, attack, decay, bass, body, air in layers:
            at = t - start
            if 0 <= at < duration:
                sample += bump(at,attack,decay)*(bass*low+body*mid+air*high)*min(1,(duration-at)/.009)
        frames.append(sample)
    return frames


def handling(slot, action):
    # Individual mechanical, cloth and synthetic material gestures.
    base = [348, 222, 611, 862, 1280, 448][slot-1]
    body = [(.7,.8,.35),(.9,.63,.24),(.35,.72,.87),(.22,.58,1.0),(.20,.35,1.12),(.46,.88,.36)][slot-1]
    if action == 'equip':
        clicks = [[0,.10], [0,.095,.16], [0,.067], [.014,.10,.13], [.03], [.02,.115]][slot-1]
        duration = .26
    elif action == 'reload':
        clicks = [[.01,.16], [.01,.12,.27], [.01,.11]][slot-1]
        duration = .39
    else:
        clicks = [[.005,.038], [.005,.105], [.005]][slot-1]
        duration = .24
    tones, layers = [], []
    for j, at in enumerate(clicks):
        hz = base*(1+.14*j)
        tones.append((at,.083,hz,hz*.56,.37,.023))
        layers.append((at,.082,.0012,.018,*body))
    brush = .045 if action == 'equip' else .027
    layers.append((brush,duration-brush,.013,.063,.18,.43,.45))
    if slot == 5:
        tones.append((.038,.17,1450,820,.22,.056))
    return effect((duration,tones,layers),4451+slot*37+len(action))


def ambience(surface):
    """Loop a low-key map bed; match the end of the generated stream to its head."""
    duration, overlap = 4.8, .24
    noise = Noise(721+list(FLOORS).index(surface))
    source = []
    for i in range(int((duration+overlap)*RATE)+1):
        t = i/RATE
        low, mid, high = noise.frame()
        if surface == 'depot':
            s = .12*tone(56,t)+.047*tone(112,t)+(.16+.035*tone(.42,t))*low+.045*mid
        elif surface == 'rainforest':
            insects = (.5+.5*tone(5.1,t))**4*(.6+.4*tone(.39,t))
            s = .14*low+.13*mid + insects*(.049*tone(2825,t)+.039*tone(2970,t))
        elif surface == 'desert':
            breeze = .61+.29*tone(.28,t)+.1*tone(.64,t)
            s = breeze*(.30*low+.095*mid)+.045*breeze*tone(307+1.2*tone(.46,t),t)
        elif surface == 'island':
            surf = (.5+.5*tone(.26,t))**1.75
            s = .17*low + surf*(.26*low+.16*mid+.06*high)
        else:
            wind = .70+.22*tone(.33,t)+.08*tone(.94,t)
            s = wind*(.19*low+.16*mid)+.018*tone(695,t)*wind
        source.append(s)
    size, edge = int(duration*RATE), int(overlap*RATE)
    for i in range(edge):
        progress = (1-math.cos(math.pi*i/edge))*.5
        source[i] = source[size+i]*(1-progress) + source[i]*progress
    return source[:size]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    samples, clips = array('h'), {}

    def append(name, frames, loop=False):
        start = len(samples)
        gain = .84/max(abs(x) for x in frames)
        for i, sample in enumerate(frames):
            tail = 1 if loop else min(1,(len(frames)-1-i)/(RATE*.010))
            samples.append(round(sample*gain*tail*32767))
        clips[name] = [start,len(frames)]
        samples.extend([0]*240)

    for surface in FLOORS:
        for motion in CONTACTS:
            for variant in range(4 if motion == 'step' else 2):
                append(f'{surface}-{motion}-{variant}', ground(surface,motion,variant))
        append(f'{surface}-bed', ambience(surface), loop=True)
    for j, (name, spec) in enumerate(SHOTS.items()):
        for take in range(3):
            append(f'{name}-{take}',effect(spec,600+j*37+take,1+(take-1)*.033))
    for slot in range(1,7):
        for action in (['equip','reload','reloaded'] if slot <= 3 else ['equip']):
            append(f'{action}-{slot}',handling(slot,action))
    for i, (name, spec) in enumerate(EFFECTS.items()):
        append(name,effect(spec,3020+i))
    if sys.byteorder == 'big':
        samples.byteswap()
    with wave.open(str(OUT/'arena.wav'),'wb') as bank:
        bank.setparams((1,2,RATE,0,'NONE','not compressed'))
        bank.writeframes(samples.tobytes())
    (OUT/'arena.json').write_text(json.dumps({'rate':RATE,'clips':clips}, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    main()
