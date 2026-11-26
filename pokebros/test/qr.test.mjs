import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { appRoot } from '../src/paths.mjs';
const publicRoot = join(appRoot, 'public');
const context = vm.createContext({Uint8ClampedArray});
for (const file of ['vendor/qrcodegen-1.8.0.js', 'vendor/jsQR-1.4.0.js', 'portal/starter-print.js']) vm.runInContext(readFileSync(join(publicRoot, file), 'utf8'), context);

test('generated QR codes round-trip through the actual bundled camera/photo decoder', () => {
  for (const code of ['PBSTART1:0123456789abcdefghijklmn', 'PBSTART1:a_-BCDEFGH1234567890ijkl', 'PBGIFT1:0123456789abcdefghijklmn', 'PBGIFT1:a_-BCDEFGH1234567890ijkl']) {
    context.payload = code;
    const qr = vm.runInContext('qrcodegen.QrCode.encodeText(payload,qrcodegen.QrCode.Ecc.MEDIUM)', context);
    const scale = 6, size = (qr.size + 8) * scale;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y=0;y<qr.size;y++) for (let x=0;x<qr.size;x++) if (qr.getModule(x,y)) {
      for(let yy=0;yy<scale;yy++) for(let xx=0;xx<scale;xx++) {
        const i = (((y+4)*scale+yy)*size+(x+4)*scale+xx)*4;
        pixels[i]=pixels[i+1]=pixels[i+2]=0;
      }
    }
    assert.equal(context.jsQR(pixels, size, size).data, code);
    const markup = context.StarterPrint.mysteryCard({code,mode:'single',species:'piplup',name:'Piplup',num:393});
    assert.doesNotMatch(markup, /piplup|393|water|data-species|<img/i);
    assert.match(markup, /Single-use code/);
    assert.match(markup, code.startsWith('PBGIFT1:') ? /One gift per bro per code/ : /One starter per bro/);
    assert.match(markup, /shape-rendering="crispEdges"/);
    assert.match(context.StarterPrint.mysteryCard({code, mode:'reusable'}), /Reusable code/);
  }
});
test('the offline shell precaches existing local assets and never includes account APIs', () => {
  const worker = vm.createContext({self:{addEventListener(){}}});
  vm.runInContext(readFileSync(join(publicRoot,'sw.js'),'utf8') + '\nglobalThis.files=STATIC;', worker);
  for(const file of worker.files) {
    assert.ok(!file.startsWith('/api/'), file);
    assert.ok(existsSync(join(publicRoot,file === '/' ? 'index.html' : file)), file);
  }
  const manifest=JSON.parse(readFileSync(join(publicRoot,'manifest.webmanifest'),'utf8'));
  assert.equal(manifest.lang, 'en');
  assert.equal(manifest.start_url, '/party');
  for(const icon of manifest.icons) assert.ok(existsSync(join(publicRoot, icon.src)));
});
