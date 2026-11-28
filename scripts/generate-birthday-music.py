"""Render the birthday page's soft music-box arrangement using only Python's standard library."""
import math
import struct
import wave
from pathlib import Path

RATE = 24000
BEAT = 0.48
PHRASES = [
    [('G4', .5), ('G4', .5), ('A4', 1), ('G4', 1), ('C5', 1), ('B4', 2)],
    [('G4', .5), ('G4', .5), ('A4', 1), ('G4', 1), ('D5', 1), ('C5', 2)],
    [('G4', .5), ('G4', .5), ('G5', 1), ('E5', 1), ('C5', 1), ('B4', 1), ('A4', 2)],
    [('F5', .5), ('F5', .5), ('E5', 1), ('C5', 1), ('D5', 1), ('C5', 2)],
]
NOTES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def frequency(note):
    midi = 12 * (int(note[-1]) + 1) + NOTES[note[0]]
    return 440 * 2 ** ((midi - 69) / 12)

events = []
cursor = .6
for phrase, chord in zip(PHRASES, [('C3', 'E3', 'G3'), ('G2', 'D3', 'G3'), ('F3', 'A3', 'C4'), ('C3', 'E3', 'G3')]):
    length = sum(beats for _, beats in phrase) * BEAT
    for note in chord:
        events.append((cursor, note, length + .8, .035))
    for note, beats in phrase:
        events.append((cursor, note, max(.9, beats * BEAT + .6), .34))
        cursor += beats * BEAT
    cursor += .45
samples = [0.] * int((cursor + 2.5) * RATE)
for start, note, duration, volume in events:
    freq = frequency(note)
    for i in range(int(duration * RATE)):
        at = int(start * RATE) + i
        if at >= len(samples):
            break
        t = i / RATE
        attack = min(1, t / .012)
        decay = math.exp(-t * 3.1 / max(duration, .8))
        release = min(1, (duration - t) / .18)
        tone = math.sin(2 * math.pi * freq * t) + .19 * math.sin(2 * math.pi * freq * 2 * t) * math.exp(-3 * t)
        samples[at] += volume * attack * decay * release * tone
# Quiet echo and a trailing silence make the loop settle before restarting.
original = samples[:]
for offset, gain in [(int(RATE * .16), .10), (int(RATE * .31), .055)]:
    for i in range(len(samples) - offset):
        samples[i + offset] += original[i] * gain
peak = max(abs(value) for value in samples) or 1
pcm = b''.join(struct.pack('<h', round(value / peak * 18000)) for value in samples)
output = Path(__file__).resolve().parents[1] / 'frontend/public/audio/birthday-music-box.wav'
output.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(output), 'wb') as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(RATE)
    audio.writeframes(pcm)
print(f'Created {output.name}: {len(samples) / RATE:.1f} seconds')
