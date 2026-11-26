'use strict';

// A local color key for these trainer portraits. Only purple connected to the
// canvas edges is removed, keeping similarly colored clothing inside outlines.
(() => {
  function remove({ data, width, height }, strength = 50) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 1024 * 1024 || data.length !== width * height * 4) throw new Error('Invalid image size.');
    const output = new Uint8ClampedArray(data), count = width * height;
    const purple = i => data[i + 2] - data[i] >= 6 && data[i + 2] - data[i + 1] >= 9 && data[i] - data[i + 1] >= -10;
    const border = [];
    for (let x = 0; x < width; x++) { border.push(x); if (height > 1) border.push((height - 1) * width + x); }
    for (let y = 1; y < height - 1; y++) { border.push(y * width); if (width > 1) border.push(y * width + width - 1); }
    const samples = border.filter(pixel => data[pixel * 4 + 3] > 128 && purple(pixel * 4));
    if (samples.length < Math.min(4, border.length)) return { data: output, removed: 0 };
    const median = channel => samples.map(pixel => data[pixel * 4 + channel]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
    const color = [median(0), median(1), median(2)];
    const limit = 18 + Math.max(0, Math.min(100, Number(strength) || 0)) * .62;
    const distance = i => Math.hypot(data[i] - color[0], data[i + 1] - color[1], data[i + 2] - color[2]);
    const seen = new Uint8Array(count), background = new Uint8Array(count), queue = new Uint32Array(count);
    let head = 0, tail = 0, removed = 0;
    function visit(pixel) {
      if (seen[pixel]) return;
      seen[pixel] = 1;
      const i = pixel * 4;
      if (data[i + 3] && (!purple(i) || distance(i) > limit)) return;
      background[pixel] = 1; queue[tail++] = pixel;
      if (data[i + 3]) removed++;
      output[i + 3] = 0;
    }
    for (const pixel of border) visit(pixel);
    while (head < tail) {
      const pixel = queue[head++], x = pixel % width;
      if (x) visit(pixel - 1);
      if (x < width - 1) visit(pixel + 1);
      if (pixel >= width) visit(pixel - width);
      if (pixel < count - width) visit(pixel + width);
    }
    // Feather just the immediate boundary, without blurring the trainer or
    // changing RGB values. Existing transparency is never made more opaque.
    for (let pixel = 0; pixel < count; pixel++) {
      const i = pixel * 4, x = pixel % width;
      if (background[pixel] || !data[i + 3] || !purple(i)) continue;
      if (!(x && background[pixel - 1] || x < width - 1 && background[pixel + 1] || pixel >= width && background[pixel - width] || pixel < count - width && background[pixel + width])) continue;
      const alpha = Math.max(0, Math.min(1, (distance(i) - limit) / 12));
      output[i + 3] = Math.round(data[i + 3] * alpha);
    }
    return { data: output, removed };
  }
  globalThis.PurpleBackground = { remove };
})();
