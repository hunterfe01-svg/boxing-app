'use strict';
/* ---------- Spotify: music that follows your rounds ----------
   Uses Spotify Connect through the Web API: the Spotify app on the phone (or any
   device) plays the music, and Corner tells it what to do when rounds start and end.
   Auth is the PKCE flow, so no secret is stored anywhere. Needs Spotify Premium.

   Hooks the timers call: Music.phase(kind) with 'prep' | 'work' | 'rest',
   Music.pause(isPaused, kind) and Music.end(). All are fire-and-forget and never throw. */
(function () {
  const CFG_KEY = 'corner.spotify.v1';
  const TOK_KEY = 'corner.spotify.token.v1';
  const PKCE_KEY = 'corner.spotify.pkce';
  const API = 'https://api.spotify.com/v1';
  const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative';
  const REDIRECT = location.origin + location.pathname;

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const cfg = Object.assign({ clientId: '', enabled: true, playlist: '', playlistName: '', onStart: 'play', onRest: 'duck', duckTo: 30, onDone: 'pause', shuffle: true }, load(CFG_KEY, {}));
  let tok = load(TOK_KEY, null);
  const saveCfg = () => localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  const saveTok = () => tok ? localStorage.setItem(TOK_KEY, JSON.stringify(tok)) : localStorage.removeItem(TOK_KEY);

  // Per-workout state.
  const run = { active: false, deviceId: null, volume: null, ducked: false, paused: false, canVolume: true, warned: false, seq: 0 };

  /* ----- Auth (PKCE) ----- */
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function randomString(n = 64) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const v = crypto.getRandomValues(new Uint8Array(n));
    return [...v].map(x => chars[x % chars.length]).join('');
  }
  async function connect() {
    if (!cfg.clientId) { toast('Paste your Spotify Client ID first'); return; }
    const verifier = randomString(64), state = randomString(16);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    localStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));
    const q = new URLSearchParams({ client_id: cfg.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge, state });
    location.href = 'https://accounts.spotify.com/authorize?' + q;
  }
  async function tokenRequest(body) {
    const res = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cfg.clientId, ...body }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'token'); e.code = data.error; throw e; }
    tok = { access: data.access_token, refresh: data.refresh_token || tok?.refresh, exp: Date.now() + (data.expires_in - 60) * 1000 };
    saveTok();
  }
  async function handleRedirect() {
    const p = new URLSearchParams(location.search);
    if (!p.has('code') && !p.has('error')) return;
    const saved = load(PKCE_KEY, null);
    localStorage.removeItem(PKCE_KEY);
    history.replaceState(null, '', REDIRECT + location.hash);
    if (p.get('error')) { toast(p.get('error') === 'access_denied' ? 'Spotify not connected' : 'Spotify said no: ' + p.get('error')); return; }
    if (!saved || saved.state !== p.get('state')) { toast('Spotify sign-in expired. Try again.'); return; }
    try {
      await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: REDIRECT, code_verifier: saved.verifier });
      toast('Spotify connected');
      await loadPlaylists();
      openDialog();
    } catch { toast('Could not finish connecting Spotify'); }
  }
  async function accessToken() {
    if (!tok) return null;
    if (Date.now() < tok.exp) return tok.access;
    try { await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh }); return tok.access; }
    catch (e) {
      if (e.code === 'invalid_grant') { tok = null; saveTok(); toast('Spotify sign-in expired. Reconnect in Music.'); renderDialog(); }
      return null;
    }
  }
  const connected = () => !!tok;

  /* ----- API ----- */
  async function api(method, path, body) {
    const t = await accessToken();
    if (!t) return { ok: false, status: 401 };
    try {
      const res = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const text = await res.text();
      let data = null; try { data = text ? JSON.parse(text) : null; } catch { }
      return { ok: res.ok, status: res.status, data };
    } catch { return { ok: false, status: 0 }; }
  }
  function explain(r) {
    if (r.status === 0) return 'No connection to Spotify';
    if (r.status === 403) return 'Spotify Premium is needed to control music';
    if (r.status === 404) return 'Open Spotify on your phone, play any song, then come back';
    if (r.status === 429) return 'Spotify is busy. Music control paused for a bit.';
    return 'Spotify did not respond';
  }
  function warnOnce(r) { if (run.warned || r.ok) return; run.warned = true; toast(explain(r)); }

  async function pickDevice() {
    const r = await api('GET', '/me/player/devices');
    const list = (r.ok && r.data && r.data.devices) || [];
    const d = list.find(x => x.is_active) || list.find(x => x.type === 'Smartphone') || list[0];
    return d || null;
  }

  /* ----- Workout control ----- */
  const live = () => cfg.enabled && connected();
  const q = id => id ? `?device_id=${encodeURIComponent(id)}` : '';

  async function startRun() {
    Object.assign(run, { active: true, deviceId: null, volume: null, ducked: false, paused: false, canVolume: true, warned: false });
    const state = await api('GET', '/me/player');
    let dev = state.ok && state.data && state.data.device;
    if (!dev) dev = await pickDevice();
    if (!dev) { warnOnce({ ok: false, status: 404 }); run.active = false; return; }
    run.deviceId = dev.id;
    run.canVolume = dev.supports_volume !== false;
    run.volume = dev.volume_percent ?? null;
    const playing = state.ok && state.data && state.data.is_playing;
    if (cfg.onStart === 'play' && cfg.playlist) {
      if (cfg.shuffle) await api('PUT', `/me/player/shuffle?state=true&device_id=${encodeURIComponent(dev.id)}`);
      warnOnce(await api('PUT', '/me/player/play' + q(dev.id), { context_uri: cfg.playlist }));
    } else if (!playing && cfg.onStart !== 'leave') {
      warnOnce(await api('PUT', '/me/player/play' + q(dev.id)));
    }
    refreshNowPlaying(1500);
  }
  async function quiet() {
    if (cfg.onRest === 'keep') return;
    if (cfg.onRest === 'duck' && run.canVolume && run.volume != null) {
      if (run.ducked) return;
      const r = await api('PUT', `/me/player/volume?volume_percent=${Math.round(run.volume * cfg.duckTo / 100)}${run.deviceId ? '&device_id=' + encodeURIComponent(run.deviceId) : ''}`);
      if (r.ok) { run.ducked = true; return; }
      run.canVolume = false; // e.g. VOLUME_CONTROL_DISALLOW on some phones: fall back to pausing
    }
    if (!run.paused) { const r = await api('PUT', '/me/player/pause' + q(run.deviceId)); if (r.ok) run.paused = true; }
  }
  async function loud() {
    if (run.ducked) {
      const r = await api('PUT', `/me/player/volume?volume_percent=${run.volume}${run.deviceId ? '&device_id=' + encodeURIComponent(run.deviceId) : ''}`);
      if (r.ok) run.ducked = false;
    }
    if (run.paused) { const r = await api('PUT', '/me/player/play' + q(run.deviceId)); if (r.ok) run.paused = false; }
  }
  // Calls are serialized so a quick skip never lands out of order.
  let chain = Promise.resolve();
  const queue = fn => { chain = chain.then(fn).catch(() => { }); return chain; };

  const Music = {
    phase(kind) {
      if (!live()) return;
      queue(async () => {
        if (!run.active) await startRun();
        if (!run.active) return;
        if (kind === 'rest' || kind === 'switch') await quiet();
        else await loud();
        if (kind === 'work') refreshNowPlaying(800);
      });
    },
    pause(isPaused, kind) {
      if (!live() || !run.active) return;
      queue(() => isPaused ? quiet() : (kind === 'rest' || kind === 'switch' ? quiet() : loud()));
    },
    end() {
      if (!run.active) return;
      queue(async () => {
        if (run.ducked) await api('PUT', `/me/player/volume?volume_percent=${run.volume}${run.deviceId ? '&device_id=' + encodeURIComponent(run.deviceId) : ''}`);
        if (cfg.onDone === 'pause') { if (!run.paused) await api('PUT', '/me/player/pause' + q(run.deviceId)); }
        else if (run.paused) await api('PUT', '/me/player/play' + q(run.deviceId));
        run.active = false; run.ducked = false; run.paused = false;
        setStrip(null);
      });
    },
    next() {
      if (!live()) return;
      queue(async () => { warnOnce(await api('POST', '/me/player/next' + q(run.deviceId))); refreshNowPlaying(700); });
    },
  };
  window.Music = Music;

  /* ----- Now-playing strip (timer and workout player) ----- */
  let npTimer = 0;
  function refreshNowPlaying(delay = 0) {
    clearTimeout(npTimer);
    npTimer = setTimeout(async () => {
      if (!run.active) return;
      const r = await api('GET', '/me/player/currently-playing');
      const item = r.ok && r.data && r.data.item;
      setStrip(item ? `${item.name} · ${(item.artists || []).map(a => a.name).join(', ') || item.show?.name || ''}` : null);
    }, delay);
  }
  function setStrip(text) {
    document.querySelectorAll('.music-strip').forEach(el => {
      el.classList.toggle('hidden', !text);
      const t = el.querySelector('.ms-title'); if (t) t.textContent = text || '';
    });
  }
  document.querySelectorAll('.music-strip .ms-next').forEach(b => b.addEventListener('click', () => Music.next()));

  /* ----- Settings dialog ----- */
  const $id = id => document.getElementById(id);
  let playlists = [];
  async function loadPlaylists() {
    playlists = [];
    for (let off = 0; off < 200; off += 50) {
      const r = await api('GET', `/me/playlists?limit=50&offset=${off}`);
      if (!r.ok) { if (r.status === 403) toast('Spotify said no. Check you are on the app\'s user list.'); break; }
      playlists.push(...(r.data.items || []).filter(Boolean).map(p => ({ uri: p.uri, name: p.name })));
      if (!r.data.next) break;
    }
    renderDialog();
  }
  function renderDialog() {
    const on = connected();
    $id('sp-setup').classList.toggle('hidden', on);
    $id('sp-connected').classList.toggle('hidden', !on);
    $id('sp-client').value = cfg.clientId;
    $id('sp-redirect').textContent = REDIRECT;
    $id('sp-enabled').checked = cfg.enabled;
    const sel = $id('sp-playlist');
    const opts = playlists.length ? playlists : (cfg.playlist ? [{ uri: cfg.playlist, name: cfg.playlistName || 'Saved playlist' }] : []);
    sel.innerHTML = `<option value="">Keep whatever is playing</option>` + opts.map(p => `<option value="${esc(p.uri)}">${esc(p.name)}</option>`).join('');
    sel.value = cfg.playlist;
    $id('sp-rest').value = cfg.onRest;
    $id('sp-duck').value = String(cfg.duckTo);
    $id('sp-duck-row').classList.toggle('hidden', cfg.onRest !== 'duck');
    $id('sp-done').value = cfg.onDone;
    $id('sp-shuffle').checked = cfg.shuffle;
    document.getElementById('music-btn').classList.toggle('on', on && cfg.enabled);
  }
  function openDialog() {
    renderDialog();
    if (connected() && !playlists.length) loadPlaylists();
    $id('music-dialog').showModal();
  }
  $id('music-btn').addEventListener('click', openDialog);
  $id('sp-client').addEventListener('change', e => { cfg.clientId = e.target.value.trim(); saveCfg(); });
  $id('sp-connect').addEventListener('click', () => { cfg.clientId = $id('sp-client').value.trim(); saveCfg(); connect(); });
  $id('sp-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(REDIRECT); toast('Copied'); } catch { toast(REDIRECT); } });
  $id('sp-enabled').addEventListener('change', e => { cfg.enabled = e.target.checked; saveCfg(); renderDialog(); });
  $id('sp-playlist').addEventListener('change', e => {
    cfg.playlist = e.target.value;
    cfg.playlistName = e.target.selectedOptions[0]?.textContent || '';
    cfg.onStart = cfg.playlist ? 'play' : 'resume';
    saveCfg();
  });
  $id('sp-rest').addEventListener('change', e => { cfg.onRest = e.target.value; saveCfg(); renderDialog(); });
  $id('sp-duck').addEventListener('change', e => { cfg.duckTo = +e.target.value; saveCfg(); });
  $id('sp-done').addEventListener('change', e => { cfg.onDone = e.target.value; saveCfg(); });
  $id('sp-shuffle').addEventListener('change', e => { cfg.shuffle = e.target.checked; saveCfg(); });
  $id('sp-test').addEventListener('click', async () => {
    const dev = await pickDevice();
    toast(dev ? `Found ${dev.name}. You're set.` : explain({ status: 404 }));
  });
  $id('sp-disconnect').addEventListener('click', () => { tok = null; saveTok(); playlists = []; renderDialog(); toast('Spotify disconnected'); });

  renderDialog();
  handleRedirect();
})();
