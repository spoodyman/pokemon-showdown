'use strict';
// Original synthesized Pokébros cues; no sampled or copied game soundtrack.
const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const root = resolve(__dirname, '../pokebros/public/portal/assets/battle/fx');
mkdirSync(root, { recursive: true });
const rate = 22050, tau = 2 * Math.PI;
const note = midi => 440 * 2 ** ((midi - 69) / 12);
function wav(name, duration, sample) {
  const count = Math.floor(duration * rate), bytes = Buffer.alloc(44 + count * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample(i / rate))) * 27000), 44 + i * 2);
  writeFileSync(resolve(root, name), bytes);
}
wav('evolution.wav', 9, t => {
  const chords = [[60,64,67,72],[62,65,69,74],[64,67,71,76],[65,69,72,77]];
  const chord = chords[Math.floor(t / 2.25)], phase = t % .1875;
  const pitch = note(chord[Math.floor(t / .1875) % 4] + (Math.floor(t / .75) % 2 ? 12 : 0));
  const envelope = Math.min(1, t / .25, (9 - t) / .35);
  return envelope * (.23 * Math.sin(tau * pitch * t) * Math.exp(-phase * 14)
    + chord.slice(0,3).reduce((n,key) => n + .045 * Math.sin(tau * note(key - 12) * t), 0));
});
wav('evolution-complete.wav', 4.2, t => {
  const melody = [72,76,79,84,83,79,81,84], index = Math.floor(t / .22);
  const lead = index < melody.length ? .23 * Math.sin(tau * note(melody[index]) * t) * Math.exp(-(t % .22) * 8) : 0;
  const chord = t > 1.76 ? [60,64,67,72,84].reduce((n,key) => n + .055 * Math.sin(tau * note(key) * t), 0) * Math.exp(-(t - 1.76) * 1.6) : 0;
  return (lead + chord) * Math.min(1, t / .02, (4.2 - t) / .3);
});
console.log('Created original evolution theme and congratulations fanfare.');
