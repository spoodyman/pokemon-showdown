'use strict';

(() => {
  function qrSvg(code) {
    const qr = qrcodegen.QrCode.encodeText(code, qrcodegen.QrCode.Ecc.MEDIUM);
    const border = 4;
    const size = qr.size + border * 2;
    const cells = [];
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) {
      if (qr.getModule(x, y)) cells.push(`M${x + border},${y + border}h1v1h-1z`);
    }
    return `<svg class="mystery-qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="Mystery Pokémon QR code" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/><path d="${cells.join('')}" fill="black"/></svg>`;
  }
  function mysteryCard(card) {
    // Never put species, names, types, Pokédex numbers or artwork into this markup.
    const gift = card.code.startsWith('PBGIFT1:');
    return `<article class="mystery-card"><p class="mystery-brand">POKÉBROS</p><h2>${gift ? 'A Pokémon gift awaits.' : 'Your first partner awaits.'}</h2>${qrSvg(card.code)}<p>Open Pokébros and scan this card.</p><small>${card.mode === 'single' ? 'Single-use code' : 'Reusable code'} · ${gift ? 'One gift per bro per code' : 'One starter per bro'}</small></article>`;
  }
  function shuffle(cards) {
    const result = [...cards];
    for (let i = result.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  function print(cards) {
    const returnFocus = document.activeElement;
    const frame = document.createElement('iframe');
    frame.className = 'print-frame';
    frame.title = 'Mystery Pokémon print sheet';
    frame.src = '/starter-print.html';
    frame.addEventListener('load', () => {
      const doc = frame.contentDocument;
      doc.getElementById('cards').innerHTML = shuffle(cards).map(mysteryCard).join('');
      frame.contentWindow.addEventListener('afterprint', () => { frame.remove(); if (returnFocus?.isConnected) returnFocus.focus(); }, { once: true });
      frame.contentWindow.focus();
      frame.contentWindow.print();
    }, { once: true });
    document.querySelectorAll('.print-frame').forEach(frame => frame.remove());
    document.body.append(frame);
  }
  globalThis.StarterPrint = {
    qrSvg, mysteryCard, print,
    open(species, helpers) {
      const { api, escape, openDialog } = helpers;
      const all = species === 'all';
      openDialog(all ? 'Print the 12 starters' : 'Create gift QR', `<p>${all ? 'Choose how the starter codes can be used. Every bro can claim only one starter.' : 'Give this Pokémon to a bro when they scan the card. Each bro can receive this gift once per code.'}</p><div class="qr-mode-options"><label><input type="radio" name="qr-mode" value="single" checked><span><strong>Single-use</strong><small>Only one bro can claim each code.</small></span></label><label><input type="radio" name="qr-mode" value="reusable"><span><strong>Reusable</strong><small>${all ? 'Multiple bros can choose the same starter.' : 'Each bro can receive this gift once.'}</small></span></label></div><div id="qr-message" aria-live="polite"></div><button type="button" class="button full" id="create-starter-qr">${all ? 'Create 12 mystery cards' : 'Create gift card'}</button><p class="qr-help">Printed cards show no Pokémon names, pictures, types or numbers. Copies of the same single-use code share one claim.</p>`);
      document.getElementById('create-starter-qr').addEventListener('click', async event => {
        const button = event.currentTarget;
        const mode = document.querySelector('input[name="qr-mode"]:checked').value;
        button.disabled = true;
        try {
          const { codes } = await api(all ? 'starter-codes' : 'gift-codes', 'POST', { species, mode });
          if (!all) helpers.onCreated?.(codes[0]);
          if (!button.isConnected || !button.closest('dialog')?.open) return;
          openDialog(all ? 'Your mystery cards are ready' : `${codes[0].name} · gift QR`, `<p class="qr-screen-only">${all ? 'One card for each of the 12 starters. The print order is shuffled.' : 'The Pokémon name above is for you only and will not be printed.'}</p><div class="qr-preview">${mysteryCard(codes[0])}</div><p>${codes.length} ${codes.length === 1 ? 'card' : 'cards'} · ${mode === 'single' ? 'Single-use' : 'Reusable'}</p><div class="dialog-actions"><button type="button" class="button" id="print-starter-qr">Print ${all ? 'all 12 cards' : 'gift card'}</button><button type="button" class="button secondary" data-action="close">Close</button></div><p class="qr-help">Use A4 or Letter paper at 100% scale. Each new batch creates new codes. Print extra copies here to reuse these same codes.</p>`);
          document.getElementById('print-starter-qr').addEventListener('click', () => print(codes));
        } catch (error) {
          if (!button.isConnected || !button.closest('dialog')?.open) return;
          const message = document.getElementById('qr-message');
          if (message) message.innerHTML = `<div class="notice error" role="alert">${escape(error.message)}</div>`;
        } finally { button.disabled = false; }
      });
    },
  };
})();
