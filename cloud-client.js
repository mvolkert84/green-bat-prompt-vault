(() => {
  'use strict';
  const KEY = 'green-bat-cloud-admin-session';
  const DEVICE_KEY = 'gbm-vault-remembered-session-v1';
  const validSession = value => value && /^gbms1_[a-f0-9]{64}$/.test(value.token) &&
    Number.isSafeInteger(value.expiresAt) && value.expiresAt > Date.now();
  const loadSession = endpoint => {
    try {
      const value = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null');
      return validSession(value) && value.endpoint === endpoint ? value : null;
    } catch { return null; }
  };
  const dropSession = token => {
    try {
      const value = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null');
      if (value?.token === token) localStorage.removeItem(DEVICE_KEY);
    } catch { /* No persistent storage available. */ }
  };
  const empty = () => ({version: 1, updatedAt: '', tracks: [], albums: []});

  class CloudMusicClient {
    constructor(endpoint) {
      this.endpoint = typeof endpoint === 'string' && /^https:\/\/[^\s/]+/i.test(endpoint) ?
        endpoint.replace(/\/+$/, '') : '';
      this.enabled = Boolean(this.endpoint);
      this.token = '';
      if (this.enabled) {
        this.token = loadSession(this.endpoint)?.token || '';
        try { this.token ||= sessionStorage.getItem(KEY) || ''; } catch { /* Tab storage restricted. */ }
      }
      this.admin = false;
      this.library = empty();
      this.ready = false;
      this.error = '';
      this.onChange = null;
      this.refreshing = null;
    }
    url(path) { return this.endpoint + path; }
    async request(path, options = {}, admin = false) {
      if (!this.enabled) throw new Error('The cloud library is not configured');
      const headers = new Headers(options.headers || {});
      if (admin) {
        if (!this.token) throw new Error('Administrator sign-in required');
        headers.set('Authorization', 'Bearer ' + this.token);
      }
      const sentToken = admin ? this.token : '';
      const response = await fetch(this.url(path), {...options, headers, cache: 'no-store', credentials: 'omit', redirect: 'error'});
      if (!response.ok) {
        if (response.status === 401 && sentToken && sentToken === this.token) {
          this.admin = false;
          this.token = '';
          dropSession(sentToken);
          try { sessionStorage.removeItem(KEY); } catch { /* Tab storage restricted. */ }
          this.onChange?.();
        }
        const payload = await response.json().catch(() => ({}));
        const error = new Error(payload.error || 'Cloud request failed (' + response.status + ')');
        error.status = response.status;
        throw error;
      }
      return response;
    }
    async canRemember() {
      try { return (await (await this.request('/health')).json()).rememberDevice === true; }
      catch { return false; }
    }
    async signIn(token, remember = false) {
      const candidate = String(token || '').trim();
      if (!candidate) throw new Error('Enter your administrator key');
      this.token = candidate;
      try {
        await this.request('/admin/session', {}, true);
        if (remember) {
          const response = await this.request('/admin/session', {method:'POST'}, true);
          const deviceSession = await response.json();
          if (!validSession(deviceSession)) throw new Error('The Vault could not remember your sign-in');
          try {
            localStorage.setItem(DEVICE_KEY, JSON.stringify({...deviceSession,endpoint:this.endpoint}));
          } catch {
            await this.request('/admin/session',{method:'DELETE',headers:{Authorization:'Bearer ' + deviceSession.token}}).catch(()=>{});
            throw new Error('This device is not allowing the Vault to remember your sign-in');
          }
          this.token = deviceSession.token;
          try { sessionStorage.removeItem(KEY); } catch { /* Tab storage restricted. */ }
        } else {
          try { sessionStorage.setItem(KEY, candidate); } catch { /* In-memory sign-in still works. */ }
        }
        this.admin = true;
      } catch (error) {
        this.token = '';
        this.admin = false;
        try { sessionStorage.removeItem(KEY); } catch { /* Tab storage restricted. */ }
        throw error;
      }
    }
    async restore() {
      if (!this.token || this.admin || this.restoring) return;
      const current = this.token;
      this.restoring = true;
      try {
        await this.request('/admin/session', {}, true);
        if (current === this.token) {
          this.admin = true;
          this.onChange?.();
        }
      } catch { /* Offline restoration can retry when the device reconnects. */ }
      finally { this.restoring = false; }
    }
    signOut() {
      const token = this.token;
      this.admin = false;
      this.token = '';
      dropSession(token);
      if (/^gbms1_[a-f0-9]{64}$/.test(token)) {
        this.request('/admin/session',{method:'DELETE',headers:{Authorization:'Bearer ' + token}}).catch(()=>{});
      }
      try { sessionStorage.removeItem(KEY); } catch { /* Tab storage restricted. */ }
      this.onChange?.();
    }
    async sync() {
      if (!this.enabled) return;
      if (this.refreshing) return this.refreshing;
      this.refreshing = (async () => {
        try {
          const response = await this.request('/library');
          const next = await response.json();
          if (!Array.isArray(next.tracks) || !Array.isArray(next.albums)) {
            throw new Error('The cloud catalog format is invalid');
          }
          const tracks = next.tracks.filter(item => item && typeof item.id === 'string' &&
            typeof item.groupId === 'string').map(item => ({
              ...item, remote: true, audioUrl: this.url('/audio/' + encodeURIComponent(item.id))
            }));
          const albums = next.albums.filter(item => item && typeof item.id === 'string' &&
            typeof item.groupId === 'string').map(item => ({...item, remote: true}));
          const wasChanged = !this.ready || next.updatedAt !== this.library.updatedAt;
          this.library = {version: 1, updatedAt: next.updatedAt || '', tracks, albums};
          this.ready = true;
          this.error = '';
          if (wasChanged && this.onChange) this.onChange();
        } catch (error) {
          this.error = error.message || 'Unable to reach the cloud';
          if (!this.ready && this.onChange) this.onChange();
        }
      })().finally(() => { this.refreshing = null; });
      return this.refreshing;
    }
    start(onChange) {
      this.onChange = onChange;
      if (!this.enabled) return;
      this.sync();
      this.restore();
      window.setInterval(() => this.sync(), 90000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { this.sync(); this.restore(); }
      });
      window.addEventListener('online', () => {this.sync(); this.restore();});
    }
    async readDrafts() {
      const response = await this.request('/admin/drafts', {}, true);
      const data = await response.json();
      const etag = response.headers.get('ETag');
      if (data.version !== 1 || !Array.isArray(data.drafts)) throw new Error('Draft sync server returned invalid data');
      return {drafts:data.drafts, etag};
    }
    async writeDrafts(drafts, etag) {
      return this.request('/admin/drafts', {
        method:'PUT',
        headers:{'Content-Type':'application/json', ...(etag ? {'If-Match':etag} : {'If-None-Match':'*'})},
        body:JSON.stringify({version:1, drafts})
      }, true);
    }
    async upload(file, metadata) {
      const body = new FormData();
      body.append('file', file, file.name);
      for (const [key, value] of Object.entries(metadata)) body.append(key, String(value ?? ''));
      const response = await this.request('/admin/tracks', {method: 'POST', body}, true);
      await this.sync();
      return response.json();
    }
    async saveAlbum(album) {
      await this.request('/admin/albums', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(album)
      }, true);
      await this.sync();
    }
    async saveTrack(track) {
      await this.request('/admin/tracks/' + encodeURIComponent(track.id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify(track)
      }, true);
      await this.sync();
    }
    async deleteAlbum(id) {
      await this.request('/admin/albums/' + encodeURIComponent(id), {method: 'DELETE'}, true);
      await this.sync();
    }
    async deleteTrack(id) {
      await this.request('/admin/tracks/' + encodeURIComponent(id), {method: 'DELETE'}, true);
      await this.sync();
    }
  }

  window.GreenBatCloudClient = {
    create: () => new CloudMusicClient(window.GREEN_BAT_CLOUD_CONFIG?.endpoint || '')
  };
})();
