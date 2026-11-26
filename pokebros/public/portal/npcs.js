'use strict';

(() => {
  const slots = [['front', 'Front'], ['back', 'Back'], ['avatar', 'Avatar']];
  globalThis.NpcManager = class NpcManager {
    constructor(root, helpers) {
      this.root = root;
      Object.assign(this, helpers);
      this.npcs = [];
      this.disposed = false;
      root.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.npcEdit) this.edit(button.dataset.npcEdit);
        if (button.dataset.npcRetry) void this.load();
      });
    }
    async load() {
      try {
        const result = await this.api('npcs');
        if (this.disposed) return;
        this.npcs = result.npcs;
        this.render();
      } catch (error) {
        if (!this.disposed) this.root.innerHTML = `<div class="finder-error" role="alert"><p>${this.escape(error.message)}</p><button type="button" class="button secondary" data-npc-retry="true">Try again</button></div>`;
      }
    }
    render() {
      if (this.disposed) return;
      const { escape, icon } = this;
      this.root.innerHTML = `<div class="npc-grid">${this.npcs.map(npc => `<article class="npc-card" data-npc="${npc.id}"><div class="npc-role npc-role-${npc.role}">${icon(npc.role === 'nurse' ? 'plus' : npc.role === 'gym-leader' ? 'shield' : 'user')}<span>${escape(npc.label)}</span></div><h2>${escape(npc.name)}</h2><div class="npc-artwork-previews">${slots.map(([slot, label]) => `<div><div class="npc-art-preview npc-art-${slot}">${npc.artwork[slot] ? `<img src="${escape(npc.artwork[slot].url)}" alt="${escape(npc.name)} · ${label.toLowerCase()}" loading="lazy">` : `<span aria-label="No ${label.toLowerCase()} image">${icon(slot === 'avatar' ? 'user' : 'image')}</span>`}</div><span class="npc-image-label">${label}</span></div>`).join('')}</div><div class="npc-card-footer"><span>${Object.keys(npc.artwork).length} / 3 images</span><button type="button" class="button secondary" data-npc-edit="${npc.id}" aria-label="Configure NPC: ${escape(npc.name)}">Configure NPC</button></div></article>`).join('')}</div>`;
    }
    edit(id) {
      const npc = this.npcs.find(entry => entry.id === id);
      if (!npc) return;
      this.editor?.dispose();
      const { escape } = this;
      this.openDialog(`${npc.name} · NPC`, `<p class="npc-editor-role">${escape(npc.label)}</p><form class="npc-name-form"><label class="field-label" for="npc-name">Character name</label><div class="npc-name-controls"><input id="npc-name" name="name" type="text" value="${escape(npc.name)}" minlength="1" maxlength="40" autocomplete="off" required><button type="submit" class="button">Save name</button></div><p class="npc-name-status" role="status" aria-live="polite">The role and gym number stay the same.</p></form><div id="artwork-editor"></div>`);
      const dialog = document.getElementById('dialog');
      dialog.classList.add('npc-editor');
      // Reuse the same image preparation, validation and cutout controls as bros.
      const character = { id, gamertag: npc.name, artwork: npc.artwork };
      this.editor = new TrainerArtworkEditor(dialog, {
        account: character, api: this.api, escape, icon: this.icon, apiBase: `npcs/${id}`, characterType: 'character',
        onUpdated: (slot, image) => {
          if (this.disposed) return;
          const current = this.npcs.find(entry => entry.id === id);
          if (image) current.artwork[slot] = image; else delete current.artwork[slot];
          this.render();
        },
        onClosed: () => { if (!this.disposed) this.root.querySelector(`[data-npc-edit="${id}"]`)?.focus({ preventScroll: true }); },
      });
      const form = dialog.querySelector('.npc-name-form');
      form.addEventListener('submit', async event => {
        event.preventDefault(); event.stopPropagation();
        const input = form.querySelector('input'), button = form.querySelector('button'), status = form.querySelector('[role="status"], [role="alert"]');
        if (button.disabled) return;
        const name = input.value.trim();
        button.disabled = input.disabled = true;
        form.setAttribute('aria-busy', 'true'); status.textContent = 'Saving name…'; status.classList.remove('error'); status.setAttribute('role', 'status');
        try {
          const result = await this.api(`npcs/${id}`, 'PATCH', { name });
          if (this.disposed) return;
          const current = this.npcs.find(entry => entry.id === id);
          current.name = result.npc.name; current.updated = result.npc.updated;
          character.gamertag = current.name;
          this.render();
          if (form.isConnected) {
            input.value = current.name;
            dialog.querySelector('#dialog-title').textContent = `${current.name} · NPC`;
            dialog.querySelector('.artwork-intro').textContent = `Give ${current.name} their own character look. Upload a separate image for each view.`;
            status.textContent = 'Name saved.';
          }
        } catch (error) {
          if (form.isConnected) { status.textContent = error.message; status.classList.add('error'); status.setAttribute('role', 'alert'); }
        } finally {
          button.disabled = input.disabled = false; form.removeAttribute('aria-busy');
        }
      });
    }
    deactivate() { this.editor?.dispose(); }
    dispose() { this.disposed = true; this.deactivate(); }
  };
})();
