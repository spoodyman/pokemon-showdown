const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../../tmp/portal-qa/node_modules/playwright');

const output = __dirname;
const root = path.resolve(output, '../..');
const assets = path.join(root, 'pokebros/public/portal/assets');
const data = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const art = name => data(path.join(assets, name), name.endsWith('.gif') ? 'image/gif' : 'image/png');
const professor = slot => data(path.join(output, 'assets', `professor-${slot}.png`), 'image/png');
const ball = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" fill="#faf5e8" stroke="currentColor" stroke-width="4"/><path d="M5 32a27 27 0 0 1 54 0Z" fill="#d65b42"/><path d="M5 32h54" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="9" fill="#faf5e8" stroke="currentColor" stroke-width="4"/><circle cx="32" cy="32" r="3" fill="#e6c77f"/></svg>`;
const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 1 2.7 8.3L23 12l-8.3 2.7L12 23l-2.7-8.3L1 12l8.3-2.7Z" fill="currentColor"/></svg>';
const regionData = [
  { name: 'Kanto', generation: 'I', number: '01', color: '#477a61', pokemon: ['Bulbasaur', 'Charmander', 'Squirtle'] },
  { name: 'Johto', generation: 'II', number: '02', color: '#a37829', pokemon: ['Chikorita', 'Cyndaquil', 'Totodile'] },
  { name: 'Hoenn', generation: 'III', number: '03', color: '#497d89', pokemon: ['Treecko', 'Torchic', 'Mudkip'] },
  { name: 'Sinnoh', generation: 'IV', number: '04', color: '#846989', pokemon: ['Turtwig', 'Chimchar', 'Piplup'] },
];

async function build() {
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Users/Luckmager/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1.5 });
    await page.goto(pathToFileURL(path.join(output, 'assets/professor-front.png')).href);
    // Freeze the local game sprites at their first frame for repeatable printing.
    const sprite = {};
    for (const name of regionData.flatMap(region => region.pokemon)) {
      sprite[name] = await page.evaluate(async source => {
        const response = await fetch(source);
        const decoder = new ImageDecoder({ data: await response.arrayBuffer(), type: 'image/gif' });
        const { image } = await decoder.decode({ frameIndex: 0 });
        const canvas = document.createElement('canvas');
        canvas.width = image.displayWidth; canvas.height = image.displayHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        const result = canvas.toDataURL('image/png');
        image.close(); decoder.close();
        return result;
      }, art(`pokemon-idle/${name.toLowerCase()}.gif`));
    }
    const regions = regionData.map(region => `<section class="region" style="--region:${region.color}">
      <div class="region-heading"><div><span class="eyebrow">GENERATIE ${region.generation}</span><h3>${region.name}</h3></div><span class="region-number">${region.number}</span></div>
      <div class="starters">${region.pokemon.map(name => `<figure><div class="sprite"><img src="${sprite[name]}" alt="${name}"></div><figcaption>${name}</figcaption></figure>`).join('')}</div>
    </section>`).join('');
    const header = `<header class="topbar"><div class="brand">${ball}<span>POKÉBROS</span></div><span class="top-note">BROWEEKEND 2027 <b>•</b> UITNODIGING</span></header>`;
    const footer = n => `<footer><span>PROFESSOR AUK <i>／</i> EEN NIEUW AVONTUUR BEGINT</span><span>18—21 JUNI 2027 <i>／</i> 0${n}</span></footer>`;

    const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Broweekend 2027 — Uitnodiging van Professor Auk</title><meta name="author" content="Professor Auk · Pokébros"><style>
    @font-face{font-family:Rajdhani;src:url('${data(path.join(assets, 'rajdhani.ttf'), 'font/ttf')}') format('truetype');font-weight:600}
    @font-face{font-family:Segoe;src:url('${data('C:/Windows/Fonts/segoeui.ttf', 'font/ttf')}') format('truetype');font-weight:400}
    @font-face{font-family:Segoe;src:url('${data('C:/Windows/Fonts/segoeuib.ttf', 'font/ttf')}') format('truetype');font-weight:700}
    @font-face{font-family:Signature;src:url('${data('C:/Windows/Fonts/segoesc.ttf', 'font/ttf')}') format('truetype')}
    :root{--ink:#193e3d;--paper:#f7f2e7;--gold:#bc8d36;--muted:#5c6c66;--line:#d6d8c8;--red:#c25c43}
    *{box-sizing:border-box}html,body{margin:0;padding:0}body{font:13px/1.65 Segoe,sans-serif;color:var(--ink);background:#d7d8d1;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    h1,h2,h3,p,figure{margin:0}h1,h2,h3{font-family:Rajdhani,sans-serif;font-weight:600;line-height:1.05}strong{font-weight:700}svg{display:block;width:100%;height:100%}
    .sheet{width:210mm;height:297mm;position:relative;overflow:hidden;background:var(--paper);padding:13mm 15mm 12mm;break-after:page;isolation:isolate}
    .sheet:last-child{break-after:auto}.sheet:before{content:'';position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse at 85% 21%,#e1e6d5 0,transparent 45%),radial-gradient(ellipse at 3% 94%,#eddfbe66,transparent 45%)}
    .topbar{height:11mm;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:4mm}.brand{display:flex;align-items:center;gap:8px;font:600 19px/1 Rajdhani;letter-spacing:2px}.brand svg{width:25px;height:25px}.top-note{font-size:8px;letter-spacing:1.4px;font-weight:700}.top-note b{padding:0 7px;color:var(--gold)}
    .eyebrow{display:block;font-size:8.5px;line-height:1.4;font-weight:700;letter-spacing:2px}.masthead{margin-top:9mm}.masthead>.eyebrow{color:var(--red)}h1{font-size:74px;letter-spacing:-1.7px;margin-top:2mm}.edition{display:flex;align-items:center;gap:16px;margin-top:2mm}.edition .year{font:600 31px/1 Rajdhani;letter-spacing:6px;color:var(--gold)}.edition .rule{height:1px;flex:1;background:var(--line)}.edition .dates{font-size:10px;letter-spacing:1.2px;font-weight:700}
    .hero{height:129mm;position:relative;margin-top:8mm}.letter{position:relative;z-index:2;width:101mm;padding-top:2mm}.letter h2{font-size:31px;line-height:1.05;letter-spacing:-.3px;margin-bottom:7mm}.letter p{max-width:92mm;margin-top:4mm;font-size:13.4px;line-height:1.72}.letter p.greeting{font-weight:700;color:var(--red);margin-top:0}.letter .signature{font:22px/1.3 Signature,cursive;margin-top:7mm}.prof-label{display:block;font-size:8px;letter-spacing:1.4px;margin-top:1mm;color:var(--muted)}
    .professor-stage{position:absolute;right:-3mm;top:-4mm;width:82mm;height:134mm}.halo{position:absolute;width:80mm;height:80mm;top:21mm;border-radius:50%;background:#dce3d5;border:1px solid #c1cdbb}.halo:before{content:'';position:absolute;inset:5mm;border:1px dashed #aebda8;border-radius:50%}.halo:after{content:'';position:absolute;inset:16mm;border:1px solid #c0cdb7;border-radius:50%}.professor-full{position:absolute;right:8mm;bottom:0;height:132mm;width:auto;filter:drop-shadow(0 8px 7px #15353220)}.spark{position:absolute;width:6mm;height:6mm;color:var(--gold)}.spark.one{right:4mm;top:12mm}.spark.two{left:4mm;top:22mm;width:4mm;height:4mm}.spark.three{right:1mm;bottom:22mm;width:4mm;height:4mm}
    .secret{position:absolute;right:-1mm;bottom:9mm;transform:rotate(-9deg);background:var(--paper);border:2px solid var(--red);padding:2mm 4mm;color:var(--red);text-align:center;box-shadow:0 0 0 3px var(--paper);font:600 22px/1 Rajdhani;letter-spacing:1.4px;z-index:3}.secret small{display:block;font:700 6.5px/1.4 Segoe;letter-spacing:2px;margin-bottom:1mm}.pikachu{position:absolute;bottom:0;left:35mm;width:29mm;height:29mm;object-fit:contain;transform:rotate(-5deg)}
    .itinerary{position:relative;margin-top:4mm;border:1px solid var(--ink);background:#fffdf7;display:grid;grid-template-columns:1fr 1fr;min-height:35mm}.travel-block{padding:5mm 6mm}.travel-block+.travel-block{border-left:1px solid var(--line)}.travel-block .eyebrow{font-size:7.5px;letter-spacing:1.7px;color:var(--muted)}.travel-date{font:600 25px/1.2 Rajdhani;margin:1.5mm 0 .5mm}.travel-date b{font-weight:600;color:var(--red);white-space:nowrap}.travel-place{font-size:11px}.itinerary .center-ball{position:absolute;width:8mm;height:8mm;left:calc(50% - 4mm);top:calc(50% - 4mm);background:#fffdf7;border-radius:50%}
    .travel-note{display:flex;align-items:center;gap:4mm;margin-top:4mm}.route-icon{width:18mm;height:11mm;flex:none}.travel-note p{font-size:10.5px;line-height:1.55;color:var(--muted)}.travel-note strong{color:var(--ink)}
    footer{position:absolute;left:15mm;right:15mm;bottom:9mm;border-top:1px solid var(--line);padding-top:3mm;display:flex;align-items:center;justify-content:space-between;font-size:6.5px;font-weight:700;letter-spacing:1px;color:var(--muted)}footer i{font-style:normal;color:var(--gold);padding:0 5px}
    .briefing .masthead{margin-top:8mm}.briefing .masthead>.eyebrow{color:var(--gold)}.briefing h2{font-size:44px;margin-top:2mm;letter-spacing:-.6px}.prof-message{display:flex;align-items:center;gap:5mm;margin:5mm 0 6mm}.avatar-wrap{width:21mm;height:21mm;border:2px solid var(--gold);border-radius:50%;overflow:hidden;flex:none;background:#5a4b88}.avatar-wrap img{width:100%;height:100%;object-fit:cover;object-position:center 30%}.prof-message .eyebrow{font-size:7px;letter-spacing:1.5px;color:var(--red);margin-bottom:1mm}.prof-message p{font-size:12px;line-height:1.65}
    .region-grid{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.region{height:50mm;padding:4mm 5mm;background:#fffdf7;border:1px solid var(--line);position:relative;overflow:hidden}.region:before{content:'';height:2px;background:var(--region);position:absolute;left:0;right:0;top:0}.region-heading{display:flex;align-items:center;justify-content:space-between}.region-heading .eyebrow{font-size:6.5px;letter-spacing:1.7px;color:var(--region)}.region h3{font-size:29px;margin-top:.5mm}.region-number{font:600 35px/1 Rajdhani;color:var(--region);opacity:.25}.starters{display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;margin-top:1mm}.starters figure{text-align:center;min-width:0}.sprite{height:23mm;display:flex;align-items:flex-end;justify-content:center;position:relative}.sprite:before{content:'';position:absolute;bottom:1mm;width:15mm;height:3mm;border-radius:50%;background:#d7ddc9;opacity:.6}.sprite img{position:relative;max-width:23mm;max-height:23mm;width:auto;height:auto;image-rendering:pixelated;z-index:1;transform:scale(1.12);transform-origin:center bottom}.starters figcaption{font-size:8px;line-height:1.2;margin-top:2mm;color:var(--muted)}
    .dex-tip{display:flex;align-items:center;gap:2mm;margin:3mm 0 6mm;font-size:9px;color:var(--muted)}.dex-tip svg{width:3mm;height:3mm;color:var(--gold);flex:none}.kitchen{position:relative;background:var(--ink);color:var(--paper);padding:5mm 6mm 6mm;overflow:hidden}.kitchen .eyebrow{color:#e9bc6d;font-size:7.5px}.kitchen h3{font-size:28px;margin:1mm 0 2mm}.kitchen p{font-size:10.5px;line-height:1.6;max-width:137mm;color:#e6e8d9}.cook-names{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3mm;margin-top:4mm}.cook-names span{display:flex;align-items:center;gap:2mm;font:600 19px/1 Rajdhani;color:#f3ce88;padding-top:3mm;border-top:1px solid #ffffff38}.cook-names svg{width:5mm;height:5mm;color:#193e3d}.kitchen-mark{position:absolute;right:-7mm;top:4mm;width:38mm;height:38mm;opacity:.08;transform:rotate(-15deg)}
    .closing{margin-top:6mm;display:flex;align-items:center;justify-content:space-between}.closing p{font:600 24px/1.12 Rajdhani}.closing p small{display:block;font:10px/1.6 Segoe;color:var(--muted);margin-top:1.5mm}.closing .signature{font:18px/1.3 Signature;transform:rotate(-5deg);color:var(--red);padding-right:2mm}
    @page{size:A4 portrait;margin:0}@media screen{.sheet{margin:16px auto;box-shadow:0 12px 40px #0002}}@media print{html,body{width:210mm;background:var(--paper)}.sheet{margin:0;box-shadow:none}}
    </style></head><body>
    <main>
    <article class="sheet invitation" aria-label="De uitnodiging">
      ${header}
      <div class="masthead"><span class="eyebrow">PROFESSOR AUK ROEPT ZIJN TRAINERS OP</span><h1>Broweekend</h1><div class="edition"><span class="year">2027</span><span class="rule"></span><span class="dates">18—21 JUNI</span></div></div>
      <section class="hero">
        <div class="letter"><h2>Er wacht een avontuur.<br>De bestemming blijft geheim.</h2><p class="greeting">Beste trainers,</p><p>Er ligt een verzegeld dossier op mijn bureau. De bestemming? Die houd ik nog even geheim. Maar één ding kan ik al verklappen: van <strong>18 tot en met 21 juni</strong> gaan we met de bros op avontuur!</p><p>Onze expeditie begint bij <strong>Spoodyman thuis</strong>. Verzamel je team, scherp je Pokémonkennis aan en maak je klaar voor <strong>Broweekend 2027</strong>.</p><div class="signature">Professor Auk</div><span class="prof-label">JOUW GIDS NAAR HET ONBEKENDE</span></div>
        <div class="professor-stage"><div class="halo"></div><span class="spark one">${star}</span><span class="spark two">${star}</span><span class="spark three">${star}</span><img class="professor-full" src="${professor('front')}" alt="Professor Auk verwelkomt de trainers met een Pokébal in zijn hand."><div class="secret"><small>BESTEMMING</small>TOP SECRET</div></div>
        <img class="pikachu" src="${art('pikachu.png')}" alt="Pikachu">
      </section>
      <section class="itinerary" aria-label="Reisgegevens"><div class="travel-block"><span class="eyebrow">VERZAMELEN & VERTREK</span><div class="travel-date">Vr 18 juni <b>· 09:00</b></div><p class="travel-place">Bij Spoodyman thuis</p></div><div class="travel-block"><span class="eyebrow">VERTREK NAAR HUIS</span><div class="travel-date">Ma 21 juni <b>· 11:00</b></div><p class="travel-place">Dan beginnen we aan de terugreis</p></div><div class="center-ball">${ball}</div></section>
      <div class="travel-note"><svg class="route-icon" viewBox="0 0 80 40" aria-hidden="true"><circle cx="8" cy="26" r="5" fill="#c25c43"/><path d="M17 26H34C49 26 32 7 47 7H65" fill="none" stroke="#a58d57" stroke-width="2" stroke-dasharray="4 4"/><path d="m60 2 7 5-7 5" fill="none" stroke="#193e3d" stroke-width="2"/></svg><p><strong>Geen vliegtuig. Wel avontuur.</strong> De heenreis duurt <strong>minder dan 4 uur</strong>,<br>precies zoals bijna iedereen in de enquête aangaf.</p></div>
      ${footer(1)}
    </article>
    <article class="sheet briefing" aria-label="De voorbereiding">
      ${header}
      <div class="masthead"><span class="eyebrow">EEN BERICHT UIT HET LAB VAN PROFESSOR AUK</span><h2>Kennis is jouw<br>geheime voordeel.</h2></div>
      <div class="prof-message"><div class="avatar-wrap"><img src="${professor('avatar')}" alt="Avatar van Professor Auk"></div><div><span class="eyebrow">PROFESSOR AUK</span><p>“Mijn beste trainers, wie veel weet van <strong>Pokémon generatie 1 tot en met 4</strong>, heeft dit weekend een flinke voorsprong. Duik dus nog eens in je Pokédex: van Kanto tot Sinnoh komt je kennis goed van pas!”</p></div></div>
      <div class="region-grid">${regions}</div>
      <p class="dex-tip">${star}<span>Vier regio’s. Twaalf bekende starters. Hoeveel weet jij nog?</span></p>
      <section class="kitchen"><div class="kitchen-mark">${ball}</div><span class="eyebrow">DE KOOKPLOEG IS GEKOZEN</span><h3>Een avontuur op volle energie.</h3><p>“Een goede trainer vertrekt niet met een lege maag. Op basis van de enquête zijn deze drie bros gekozen als onze koks voor het weekend!”</p><div class="cook-names"><span>${ball}Dodorun</span><span>${ball}Vashtro8</span><span>${ball}Abyssaldutch</span></div></section>
      <div class="closing"><p>Tot bij Spoodyman, trainers!<small>Vrijdag 18 juni · 09:00. Het avontuur wacht op jullie.</small></p><span class="signature">Professor Auk</span></div>
      ${footer(2)}
    </article>
    </main></body></html>`;
    const htmlFile = path.join(output, 'Broweekend-2027-uitnodiging.html');
    fs.writeFileSync(htmlFile, html);
    await page.goto(pathToFileURL(htmlFile).href);
    await page.emulateMedia({ media: 'print' });
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
    const diagnostics = await page.evaluate(() => [...document.querySelectorAll('.sheet')].map(sheet => {
      const bounds = sheet.getBoundingClientRect();
      const footer = sheet.querySelector('footer').getBoundingClientRect();
      const content = [...sheet.children].filter(child => child.tagName !== 'FOOTER');
      return {
        height: bounds.height, width: bounds.width,
        contentBottom: Math.max(...content.map(child => child.getBoundingClientRect().bottom)) - bounds.top,
        footerTop: footer.top - bounds.top,
        text: sheet.innerText,
      };
    }));
    for (let index = 0; index < 2; index++) await page.locator('.sheet').nth(index).screenshot({ path: path.join(output, `preview-page-${index + 1}.png`) });
    for (const item of diagnostics) if (item.contentBottom > item.footerTop - 8) throw new Error(`Page content overlaps the footer: ${JSON.stringify(diagnostics.map(({text, ...dimensions}) => dimensions))}`);
    const pdfPath = path.join(output, 'Broweekend-2027-uitnodiging.pdf');
    await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false, tagged: true, outline: true });
    const pdf = fs.readFileSync(pdfPath).toString('latin1');
    const pages = (pdf.match(/\/Type\s*\/Page\b/g) || []).length;
    if (pages !== 2) throw new Error(`Unexpected PDF page count: ${pages}`);
    const result = { pdf: pdfPath, pages, bytes: fs.statSync(pdfPath).size, layout: diagnostics.map(({ text, ...other }) => other) };
    fs.writeFileSync(path.join(output, 'validation.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally { await browser.close(); }
}
build().catch(error => { console.error(error); process.exitCode = 1; });
