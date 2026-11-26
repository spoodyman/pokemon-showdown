"""Build local move audio from the original Diamond script and sound data.

See README.md beside this script. No ROM or export tools are used at runtime.
Python 3.8+, Node 22+, and FFmpeg are needed only when regenerating assets.
"""
import argparse
import concurrent.futures
import hashlib
import json
import pathlib
import struct
import subprocess
import wave

APP = pathlib.Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--scripts', type=pathlib.Path, required=True)
parser.add_argument('--waves', type=pathlib.Path)
parser.add_argument('--metadata', type=pathlib.Path)
parser.add_argument('--ffmpeg')
parser.add_argument('--plan', type=pathlib.Path, help='Write sequence IDs for render.ps1, then exit')
parser.add_argument('--output', type=pathlib.Path, default=APP/'public/portal/assets/battle/diamond')
args = parser.parse_args()
# Fixed argument counts from the original Gen 4 animation command layout.
# CallFunc, SetExtraParams and AddSpriteWithFunc have counted argument lists.
ARGUMENTS = {0: 1, 1: 0, 2: 1, 3: 0, 4: 0, 5: 1, 8: 2, 9: 0, 10: 1, 11: 0, 12: 2, 13: 2, 14: 2, 15: 1, 16: 2, 17: 2, 18: 2, 19: 0, 20: 0, 21: 1, 22: 2, 23: 1, 24: 5, 25: 4, 26: 3, 29: 0, 30: 3, 31: 2, 32: 1, 33: 1, 34: 3, 35: 5, 36: 5, 44: 1, 46: 3, 47: 4, 48: 8, 49: 6, 50: 0, 51: 2, 52: 3, 53: 1, 55: 0, 56: 0, 57: 1, 58: 4, 59: 0, 60: 1, 61: 1, 62: 2, 63: 2, 64: 3, 65: 3, 66: 1, 67: 0, 68: 1, 69: 1, 70: 5, 71: 1, 72: 1, 73: 8, 74: 2, 75: 3, 76: 2, 77: 2, 78: 8, 79: 8, 80: 1, 81: 2, 82: 3, 83: 1, 84: 0, 6: 0, 7: 0, 27: 0, 28: 0, 37: 0, 38: 0, 39: 0, 40: 0, 41: 0, 42: 0, 43: 0, 54: 0}
records = {}
for path in args.scripts.glob('narc_*.bin'):
    data = path.read_bytes()
    words = struct.unpack('<' + 'i' * (len(data)//4), data)
    position, rows = 0, []
    while position < len(words):
        op = words[position]
        count = ARGUMENTS.get(op)
        if op == 45: count = 2 + words[position+2]
        if op == 55: count = 1 + words[position+1]
        if op == 78: count = 9 + words[position+9]
        if count is None or count < 0 or count > 30 or position+count >= len(words):
            raise ValueError('Invalid animation command: %s at %s' % (path, position))
        rows.append((position, op, words[position+1:position+count+1]))
        position += count+1
    records[path.stem] = rows
for number in range(1,468):
    if 'narc_%04d' % number not in records: raise ValueError('Missing script %s' % number)
if args.plan:
    ids = sorted({a[0] for n in range(1,468) for p,op,a in records['narc_%04d' % n] if op in (5,22,24,25,26,35,36)})
    args.plan.write_text(json.dumps(ids), encoding='utf-8')
    print('Sequences to render:', len(ids))
    raise SystemExit(0)
if not all((args.waves, args.metadata, args.ffmpeg)):
    parser.error('--waves, --metadata and --ffmpeg are required when building')
engine = (APP/'vendor/battle-engine.cjs').as_uri()
program = 'import e from '+json.dumps(engine)+"; console.log(JSON.stringify(e.Dex.mod('gen4').moves.all().filter(m=>m.num>0&&m.num<=467).map(m=>({id:m.id,num:m.num}))));"
moves = json.loads(subprocess.check_output(['node','--input-type=module','-e',program], text=True))

def cues(number, phase=1):
    rows = records['narc_%04d' % number]
    instructions = {p: (op, args, p+len(args)+1) for p, op, args in rows}
    pc, frame, loops, calls, result, variables = 0, 0, [], [], [], {}
    for _ in range(4096):
        op, a, following = instructions[pc]
        current = pc
        pc = following
        if op == 4: break
        if op == 0: frame += a[0]
        # Native sprite tasks/emitters are not run by the web renderer. Allow a
        # short presentation beat at their barriers; this is an adaptation, not
        # a claim to reproduce the original DS animation timing.
        elif op in (1,50,29) and result: frame += 12
        elif op == 2: loops.append([pc, a[0]])
        elif op == 3:
            loops[-1][1] -= 1
            if loops[-1][1] > 0: pc = loops[-1][0]
            else: loops.pop()
        elif op == 10: calls.append(pc); pc = current+1+a[0]
        elif op == 11: pc = calls.pop()
        elif op == 12: variables[a[0]] = a[1]
        elif op == 13: pc = current+1+phase+a[phase]
        elif op == 15: pc = current+1+a[0]
        elif op == 30 and variables.get(a[0], 0) == a[1]: pc = current+3+a[2]
        elif op == 64: pc = current+3+a[2]  # Attacker on the player's side.
        elif op == 70: pc = current+1+a[0]  # Neutral weather presentation.
        elif op == 67: variables = {}
        elif op in (5,22,24,25,26,35,36):
            count = a[3] if op == 25 else 1
            for i in range(count):
                result.append({'file': str(a[0])+'.mp3', 'at': round((frame+(a[2]*i if op==25 else a[2] if op==26 else 0))*1000/60), 'pan': a[1]/127 if op != 5 else 0})
        elif op == 44:
            for cue in result:
                if cue.get('file') == str(a[0])+'.mp3': cue['duration'] = max(120, round(frame*1000/60)-cue['at'])
        elif op == 65:
            # The DS modulates the attacking species' cry for sound-based moves.
            # Browser playback uses the existing local cry, without DS modulation.
            if not any(c.get('cry') for c in result): result.append({'cry': True, 'at': round(frame*1000/60)})
    else: raise ValueError('Animation script did not terminate: %s' % number)
    result.sort(key=lambda c:c['at'])
    if result:
        initial = result[0]['at']
        for cue in result: cue['at'] -= initial
    return result

manifest = {'moves': {}}
for move in moves:
    normal, charge = cues(move['num']), cues(move['num'], 0)
    entry = {'number': move['num'], 'cues': normal}
    if charge != normal: entry['charge'] = charge
    manifest['moves'][move['id']] = entry
metadata = json.loads(args.metadata.read_text(encoding='utf-8-sig'))
args.output.mkdir(parents=True, exist_ok=True)
def encode(sequence):
    path = args.waves/(str(sequence['id'])+'.wav')
    with wave.open(str(path)) as source:
        duration = min(6, source.getnframes()/source.getframerate())
    name = str(sequence['id'])+'.mp3'
    subprocess.run([args.ffmpeg,'-hide_banner','-loglevel','error','-y','-i',str(path),
        '-t',str(duration),'-ar','44100','-codec:a','libmp3lame','-b:a','64k','-map_metadata','-1',str(args.output/name)], check=True)
    return name, {'sequence':sequence['name'], 'duration':round(duration*1000),
        'sha256':hashlib.sha256((args.output/name).read_bytes()).hexdigest()}
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    manifest['files'] = dict(pool.map(encode, metadata))
manifest['version'] = 1
# Do not publish a manifest with a missing sound.
for entry in manifest['moves'].values():
    for cue in entry['cues'] + entry.get('charge', []):
        if cue.get('file') and cue['file'] not in manifest['files']: raise ValueError(cue['file'])
(args.output/'moves.json').write_text(json.dumps(manifest,separators=(',',':')),encoding='utf-8')
print('Built',len(manifest['moves']),'moves using',len(manifest['files']),'clips.')
