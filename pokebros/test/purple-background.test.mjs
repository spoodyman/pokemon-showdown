import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const context = {};
runInNewContext(readFileSync(new URL('../public/portal/purple-background.js', import.meta.url), 'utf8'), context);
const remove = context.PurpleBackground.remove;
function portrait(width = 60, height = 80, color = [52, 49, 79, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(color, i);
  return { data, width, height };
}
function paint(image, x, y, rgba) { image.data.set(rgba, (y * image.width + x) * 4); }
function alpha(image, x, y) { return image.data[(y * 60 + x) * 4 + 3]; }

test('removes edge-connected purple while preserving outlined purple clothing and skin', () => {
  const image = portrait();
  for (let y = 15; y < 65; y++) for (let x = 15; x < 45; x++) paint(image, x, y, x === 15 || x === 44 || y === 15 || y === 64 ? [12, 10, 16, 255] : [52, 49, 79, 255]);
  paint(image, 25, 25, [231, 154, 97, 255]);
  const original = image.data.slice(), result = remove(image);
  assert.equal(alpha(result, 0, 0), 0); assert.equal(alpha(result, 59, 79), 0);
  assert.equal(alpha(result, 15, 30), 255); assert.equal(alpha(result, 30, 40), 255); assert.equal(alpha(result, 25, 25), 255);
  assert.deepEqual(image.data, original, 'preview never mutates the original');
  assert.equal(result.data.length, original.length);
});

test('handles a purple gradient and lets strength remove darker purple shadows', () => {
  const image = portrait();
  for (let y = 0; y < 80; y++) for (let x = 0; x < 60; x++) paint(image, x, y, [46 + x / 6, 43 + x / 6, 73 + x / 6, 255]);
  for (let y = 50; y < 70; y++) for (let x = 10; x < 50; x++) paint(image, x, y, [25, 23, 43, 255]);
  assert.equal(alpha(remove(image, 0), 20, 60), 255);
  assert.equal(alpha(remove(image, 80), 20, 60), 0);
  assert.equal(alpha(remove(image), 59, 40), 0);
});

test('leaves non-purple backgrounds and already transparent portraits alone', () => {
  for (const color of [[40, 130, 70, 255], [255, 255, 255, 255], [52, 49, 79, 0]]) {
    const image = portrait(60, 80, color); paint(image, 30, 30, [15, 12, 18, 160]);
    const result = remove(image);
    assert.equal(result.removed, 0); assert.deepEqual([...result.data], [...image.data]);
  }
});

test('preserves existing alpha and opaque non-purple pixels even at maximum strength', () => {
  const image = portrait();
  paint(image, 0, 0, [0, 0, 0, 0]); paint(image, 20, 20, [100, 60, 30, 127]); paint(image, 21, 20, [20, 20, 20, 255]);
  const result = remove(image, 100);
  assert.equal(alpha(result, 0, 0), 0); assert.equal(alpha(result, 20, 20), 127); assert.equal(alpha(result, 21, 20), 255);
});

test('handles narrow images and rejects invalid or oversized pixel buffers', () => {
  assert.equal(remove(portrait(1, 80)).removed, 80);
  assert.equal(remove(portrait(60, 1)).removed, 60);
  for (const value of [{ data: [], width: 0, height: 1 }, { data: [], width: 2048, height: 2048 }, { data: [0], width: 1, height: 1 }]) assert.throws(() => remove(value), /Invalid image size/);
});
