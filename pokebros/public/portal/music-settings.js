'use strict';
(() => {
  globalThis.MusicSettingsPanel = class MusicSettingsPanel {
    constructor(root, helpers) {
      Object.assign(this, helpers); this.root=root; this.active=true;
      this.pending = new Map();
      root.addEventListener('change', event => {
        if (event.target.matches('[data-music-select]')) {
          this.pending.set(event.target.dataset.musicSelect,event.target.value); this.stop();
          this.root.querySelectorAll('[data-music-preview]').forEach(button => { button.textContent = 'Preview'; });
        }
      });
      root.addEventListener('click', event => {
        const button=event.target.closest('button'); if(!button||button.disabled) return;
        if(button.dataset.musicSave) void this.save(button.dataset.musicSave);
        if(button.dataset.musicPreview) this.preview(button.dataset.musicPreview);
        if(button.hasAttribute('data-music-refresh')) void this.load();
      });
      this.visibility=()=>{if(document.hidden)this.stop();}; document.addEventListener('visibilitychange',this.visibility);
    }
    async load() {
      if(this.busy||this.loading)return;
      this.loading=true;this.stop();
      try { this.data=await this.api('music'); this.message=''; }
      catch(error){this.message=error.message;}
      this.loading=false;
      if(!this.disposed&&this.active)this.render();
    }
    async save(scene) {
      if(this.busy||this.loading)return;
      this.busy=scene;this.message='';this.stop();this.render();
      try {
        this.data=await this.api('music','PATCH',{scene,track:this.pending.get(scene)||this.data.scenes.find(s=>s.id===scene).track,expectedAccount:this.account.id});
        this.pending.delete(scene);this.message='Music saved. It will play from the next battle, chapter or evolution.';
      }catch(error){this.message=error.message;}
      finally{this.busy=null;if(!this.disposed&&this.active)this.render();}
    }
    preview(scene) {
      const track=this.pending.get(scene)||this.data.scenes.find(s=>s.id===scene).track;
      if(this.previewScene===scene){this.stop();this.render();return;}
      this.stop();if(track==='none')return;
      const song=this.data.tracks.find(t=>t.id===track);
      if(!song){this.message='This song is no longer available. Refresh songs and choose another.';this.render();return;}
      this.audio=new Audio(song.url);this.audio.volume=.3;this.audio.loop=true;this.previewScene=scene;
      const audio=this.audio;
      audio.play().catch(()=>{if(this.audio===audio){this.stop();this.message='Could not play this preview. Try again.';if(this.active)this.render();}});
      this.render();
    }
    stop(){if(this.audio){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();this.audio=null;}this.previewScene=null;}
    render(){
      if(!this.data){this.root.innerHTML=`<p class="notice">${this.escape(this.message||'Loading music…')}</p><button class="button secondary" data-music-refresh>Refresh</button>`;return;}
      this.root.innerHTML=`<div class="music-catalog-toolbar"><p class="music-settings-note">${this.data.tracks.length} songs available. Refresh songs after adding audio files.</p><button class="button secondary" data-music-refresh ${this.busy||this.loading?'disabled':''}>Refresh songs</button></div><p class="music-settings-note">Preview and save a song for each mission, chapter and evolution phase. Changes apply on the next start; Reset adventure keeps these settings.</p>${this.message?`<p class="notice" role="status">${this.escape(this.message)}</p>`:''}<div class="music-scene-grid">${this.data.scenes.map((scene,index)=>{
        const value=this.pending.get(scene.id)||scene.track;
        return `<article class="music-scene"><h2>${this.escape(scene.name)}</h2>${scene.missingTrack?`<p class="music-settings-note">Unavailable: ${this.escape(scene.missingTrack)}. Using the default until it returns or you save another song.</p>`:''}<label for="scene-music-${index}">Song</label><select id="scene-music-${index}" data-music-select="${scene.id}" ${this.busy?'disabled':''}>${(scene.id.startsWith('chapter:') || scene.id.startsWith('evolution:'))?`<option value="none" ${value==='none'?'selected':''}>No music</option>`:''}${!this.data.tracks.some(t=>t.id===value)&&value!=='none'?`<option value="${this.escape(value)}" selected disabled>Unavailable song</option>`:''}${['Battle folder','FX folder'].map(folder=>`<optgroup label="${folder}">${this.data.tracks.filter(t=>t.folder===folder).map(t=>`<option value="${this.escape(t.id)}" ${t.id===value?'selected':''}>${this.escape(t.name)}</option>`).join('')}</optgroup>`).join('')}</select><div><button class="button secondary" data-music-preview="${scene.id}" ${this.busy?'disabled':''}>${this.previewScene===scene.id?'Stop preview':'Preview'}</button><button class="button" data-music-save="${scene.id}" ${this.busy?'disabled':''}>${this.busy===scene.id?'Saving…':'Save song'}</button></div></article>`;
      }).join('')}</div>`;
    }
    activate(){this.active=true;}
    deactivate(){this.active=false;this.stop();}
    dispose(){this.disposed=true;this.deactivate();document.removeEventListener('visibilitychange',this.visibility);}
  };
})();
