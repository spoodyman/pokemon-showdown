'use strict';

(() => {
  const slots = [
    ['front', 'Front view', 'The full trainer, facing forward.'],
    ['back', 'Back view', 'The full trainer, seen from behind.'],
    ['avatar', 'Profile avatar', 'A square portrait works best in the roster.'],
  ];
  async function prepare(file, slot) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP image.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, (slot === 'avatar' ? 512 : 1024) / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob || blob.size > 5 * 1024 * 1024) throw new Error();
      return blob;
    } catch { throw new Error('This image could not be read. Try another PNG, JPEG or WebP image.'); }
    finally { bitmap?.close(); }
  }

  globalThis.TrainerArtworkEditor = class TrainerArtworkEditor {
    constructor(dialog, { account, api, escape, icon, onUpdated, onClosed, apiBase, characterType = 'trainer' }) {
      Object.assign(this, { dialog, account, api, escape, icon, onUpdated });
      this.apiBase = apiBase || `accounts/${account.id}`;
      this.images = { ...account.artwork };
      this.pending = new Set();
      this.previews = new Map();
      this.cutouts = new Map();
      this.disposed = false;
      dialog.classList.add('artwork-dialog');
      dialog.querySelector('#artwork-editor').innerHTML = `<p class="artwork-intro">Give ${escape(account.gamertag)} their own ${escape(characterType)} look. Upload a separate image for each view.</p><p class="artwork-help">PNG, JPEG or WebP · up to 10 MB each. Uploads save automatically. Background removal is previewed before saving.</p><div class="artwork-grid">${slots.map(([slot, title, description]) => `<section class="artwork-slot" data-artwork-slot="${slot}" aria-labelledby="artwork-title-${slot}"><div class="artwork-slot-heading"><span class="artwork-slot-icon">${icon(slot === 'avatar' ? 'user' : 'image')}</span><h3 id="artwork-title-${slot}">${title}</h3></div><div class="artwork-preview ${slot === 'avatar' ? 'artwork-avatar-preview' : ''}" data-preview></div><p class="artwork-description">${description.replace('trainer', characterType)}</p><div class="artwork-controls"><label class="button secondary artwork-upload">${icon('image')}<span data-upload-label>Upload image</span><input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" data-slot="${slot}" aria-label="Upload ${title.toLowerCase()}"></label><button type="button" class="text-button artwork-remove" data-remove="${slot}" aria-label="Remove ${title.toLowerCase()}">Remove</button></div><button type="button" class="button secondary artwork-background" data-background="${slot}">Remove purple background</button><div class="artwork-cutout" data-cutout hidden><label class="artwork-strength" for="cutout-strength-${slot}">Removal strength <output data-strength-value>50</output></label><input id="cutout-strength-${slot}" type="range" min="0" max="100" value="50" data-strength="${slot}"><p class="artwork-help">Check hair and clothing. Lower the strength if details disappear. Purple enclosed by the character may need manual cleanup.</p><button type="button" class="text-button" data-compare="${slot}" aria-pressed="false">Show original</button><div class="artwork-cutout-actions"><button type="button" class="button" data-save-cutout="${slot}">Save cutout</button><button type="button" class="text-button" data-cancel-cutout="${slot}">Cancel</button></div></div><p class="artwork-status" data-status role="status" aria-live="polite"></p></section>`).join('')}</div><p class="artwork-help">Front and back views keep the whole image. Use a close-up portrait for the avatar. Uploading a new image replaces only that view. Remove purple background works on the saved image; Save cutout replaces it with a transparent PNG. Cancel or close to keep the original.</p><div class="dialog-actions"><button type="button" class="button secondary" data-action="close">Done</button></div>`;
      this.onChange = event => {
        const file = event.target.files?.[0];
        if (file && event.target.dataset.slot) void this.upload(event.target.dataset.slot, file);
        if (event.target.dataset.strength) void this.updateCutout(event.target.dataset.strength, Number(event.target.value));
      };
      this.onInput = event => {
        if (event.target.dataset.strength) event.target.closest('[data-artwork-slot]').querySelector('[data-strength-value]').textContent = event.target.value;
      };
      this.onClick = event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.remove) void this.remove(button.dataset.remove);
        if (button.dataset.background) void this.beginCutout(button.dataset.background);
        if (button.dataset.saveCutout) void this.saveCutout(button.dataset.saveCutout);
        if (button.dataset.cancelCutout) this.cancelCutout(button.dataset.cancelCutout);
        if (button.dataset.compare) {
          const draft = this.cutouts.get(button.dataset.compare);
          if (draft) { draft.original = !draft.original; this.render(button.dataset.compare); }
        }
      };
      this.onClose = () => { if (!dialog.open) { this.dispose(); onClosed?.(); } };
      dialog.addEventListener('change', this.onChange);
      dialog.addEventListener('input', this.onInput);
      dialog.addEventListener('click', this.onClick);
      dialog.addEventListener('close', this.onClose);
      for (const [slot] of slots) this.render(slot);
    }
    render(slot, status = '', error = false) {
      if (this.disposed) return;
      const panel = this.dialog.querySelector(`[data-artwork-slot="${slot}"]`);
      const image = this.images[slot], draft = this.cutouts.get(slot), busy = this.pending.has(slot);
      const preview = draft?.original ? image?.url : this.previews.get(slot) || image?.url;
      const title = slots.find(entry => entry[0] === slot)[1];
      panel.querySelector('[data-preview]').innerHTML = preview ? `<img src="${this.escape(preview)}" alt="${this.escape(this.account.gamertag)} · ${title.toLowerCase()}">` : `<div class="artwork-empty">${this.icon(slot === 'avatar' ? 'user' : 'image')}<span>No image yet</span></div>`;
      panel.querySelector('[data-preview]').setAttribute('aria-busy', String(busy));
      panel.querySelector('[data-preview]').classList.toggle('is-cutout-preview', !!draft);
      panel.querySelector('input[type="file"]').disabled = busy || !!draft;
      panel.querySelector('.artwork-controls').hidden = !!draft;
      panel.querySelector('[data-upload-label]').textContent = busy ? 'Working…' : image ? 'Replace image' : 'Upload image';
      panel.querySelector('[data-remove]').disabled = busy || !!draft || !image;
      panel.querySelector('[data-background]').disabled = busy || !image;
      panel.querySelector('[data-background]').hidden = !!draft;
      panel.querySelector('[data-cutout]').hidden = !draft;
      panel.querySelector('[data-strength]').disabled = busy;
      panel.querySelector('[data-strength]').value = draft?.strength ?? 50;
      panel.querySelector('[data-strength-value]').textContent = draft?.strength ?? 50;
      panel.querySelector('[data-save-cutout]').disabled = busy || !draft?.blob;
      panel.querySelector('[data-cancel-cutout]').disabled = busy;
      panel.querySelector('[data-compare]').disabled = busy;
      panel.querySelector('[data-compare]').textContent = draft?.original ? 'Show cutout' : 'Show original';
      panel.querySelector('[data-compare]').setAttribute('aria-pressed', String(!!draft?.original));
      const message = panel.querySelector('[data-status]');
      message.textContent = status || (draft ? 'Preview only. Save cutout to keep this result.' : image ? `${image.width} × ${image.height} · Saved` : 'Ready for your artwork');
      message.classList.toggle('error', error);
      message.setAttribute('role', error ? 'alert' : 'status');
    }
    async upload(slot, file) {
      if (this.pending.has(slot) || this.cutouts.has(slot) || this.disposed) return;
      this.pending.add(slot); this.render(slot, 'Preparing image…');
      try {
        const blob = await prepare(file, slot);
        if (this.disposed) return;
        this.previews.set(slot, URL.createObjectURL(blob)); this.render(slot, 'Uploading…');
        const result = await this.api(`${this.apiBase}/artwork/${slot}`, 'PUT', blob);
        // Parallel slot uploads must not overwrite each other's newer metadata.
        this.images[slot] = result.artwork[slot];
        this.onUpdated(slot, result.artwork[slot]);
        this.release(slot); this.pending.delete(slot); this.render(slot);
      } catch (error) {
        this.release(slot); this.pending.delete(slot); this.render(slot, error.message, true);
      } finally {
        if (!this.disposed) this.dialog.querySelector(`[data-slot="${slot}"]`).value = '';
      }
    }
    async beginCutout(slot) {
      if (this.pending.has(slot) || this.cutouts.has(slot) || this.disposed || !this.images[slot]) return;
      this.pending.add(slot); this.render(slot, 'Reading the saved image…');
      let bitmap;
      try {
        if (!navigator.onLine) throw new Error('Connect to load the saved image, then try again.');
        const response = await fetch(this.images[slot].url, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error('Could not load this image. Reopen the artwork editor and try again.');
        bitmap = await createImageBitmap(await response.blob());
        if (this.disposed) return;
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
        this.cutouts.set(slot, { canvas, source: context.getImageData(0, 0, canvas.width, canvas.height), strength: 50, original: false });
        this.pending.delete(slot);
        await this.updateCutout(slot, 50);
        if (!this.disposed && this.cutouts.has(slot)) this.dialog.querySelector(`[data-strength="${slot}"]`).focus({ preventScroll: true });
      } catch (error) {
        this.pending.delete(slot); this.render(slot, error.message || 'Could not load this image. Please try again.', true);
      } finally { bitmap?.close(); }
    }
    async updateCutout(slot, strength) {
      const draft = this.cutouts.get(slot);
      if (!draft || this.disposed || this.pending.has(slot)) return;
      const slider = this.dialog.querySelector(`[data-strength="${slot}"]`), restoreFocus = document.activeElement === slider;
      this.pending.add(slot); draft.strength = strength; draft.original = false; draft.blob = null;
      this.render(slot, 'Removing purple background…');
      try {
        const result = PurpleBackground.remove(draft.source, strength);
        if (!result.removed) throw new Error('No purple background found at the image edges. This image may need manual cleanup.');
        const context = draft.canvas.getContext('2d');
        context.putImageData(new ImageData(result.data, draft.canvas.width, draft.canvas.height), 0, 0);
        const blob = await new Promise(resolve => draft.canvas.toBlob(resolve, 'image/png'));
        if (this.disposed || this.cutouts.get(slot) !== draft) return;
        if (!blob || blob.size > 5 * 1024 * 1024) throw new Error('Could not prepare this cutout. Try a smaller image.');
        draft.blob = blob; this.release(slot); this.previews.set(slot, URL.createObjectURL(blob));
        this.pending.delete(slot); this.render(slot);
        if (restoreFocus) slider.focus({ preventScroll: true });
      } catch (error) {
        this.release(slot); this.cutouts.delete(slot); this.pending.delete(slot); this.render(slot, error.message, true);
      }
    }
    async saveCutout(slot) {
      const draft = this.cutouts.get(slot);
      if (!draft?.blob || this.disposed || this.pending.has(slot)) return;
      this.pending.add(slot); this.render(slot, 'Saving cutout…');
      try {
        const result = await this.api(`${this.apiBase}/artwork/${slot}`, 'PUT', draft.blob);
        this.images[slot] = result.artwork[slot]; this.onUpdated(slot, result.artwork[slot]);
        this.cutouts.delete(slot); this.release(slot); this.pending.delete(slot); this.render(slot, 'Transparent cutout saved.');
        if (!this.disposed) this.dialog.querySelector(`[data-background="${slot}"]`).focus({ preventScroll: true });
      } catch (error) { this.pending.delete(slot); this.render(slot, error.message, true); }
    }
    cancelCutout(slot) {
      if (this.disposed || this.pending.has(slot)) return;
      this.cutouts.delete(slot); this.release(slot); this.render(slot, 'Original image kept.');
      this.dialog.querySelector(`[data-background="${slot}"]`).focus({ preventScroll: true });
    }
    async remove(slot) {
      if (this.pending.has(slot) || this.cutouts.has(slot) || this.disposed || !this.images[slot]) return;
      this.pending.add(slot); this.render(slot, 'Removing image…');
      try {
        await this.api(`${this.apiBase}/artwork/${slot}`, 'DELETE');
        delete this.images[slot]; this.onUpdated(slot, null);
        this.pending.delete(slot); this.render(slot, 'Image removed.');
      } catch (error) { this.pending.delete(slot); this.render(slot, error.message, true); }
    }
    release(slot) { const preview = this.previews.get(slot); if (preview) URL.revokeObjectURL(preview); this.previews.delete(slot); }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.cutouts.clear();
      for (const slot of this.previews.keys()) this.release(slot);
      this.dialog.removeEventListener('change', this.onChange);
      this.dialog.removeEventListener('input', this.onInput);
      this.dialog.removeEventListener('click', this.onClick);
      this.dialog.removeEventListener('close', this.onClose);
    }
  };
})();
