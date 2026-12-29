/* Saves lists in cookies. A cookie holds about 4 KB, so a long list is split
   over several: fa_list_<id>_0, fa_list_<id>_1, ... */
const Storage = (() => {
  const CONSENT = "fa_consent";
  const PREFIX = "fa_list_";
  const CHUNK = 3500;
  const MAX_TOTAL = 30000; // Vercel rejects requests with more than 32 KB of cookies
  const YEAR = 60 * 60 * 24 * 365;

  function all() {
    const jar = {};
    for (const part of document.cookie.split("; ")) {
      const at = part.indexOf("=");
      if (at > 0) jar[part.slice(0, at)] = part.slice(at + 1);
    }
    return jar;
  }
  const set = (key, value) => {
    document.cookie = `${key}=${value}; path=/; max-age=${YEAR}; SameSite=Lax`;
  };
  const drop = (key) => { document.cookie = `${key}=; path=/; max-age=0; SameSite=Lax`; };

  function encode(value) {
    let binary = "";
    for (const byte of new TextEncoder().encode(JSON.stringify(value))) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }
  function decode(text) {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  }

  const allowed = () => all()[CONSENT] === "yes";

  function remove(id) {
    for (const key of Object.keys(all())) {
      if (key.startsWith(`${PREFIX}${id}_`)) drop(key);
    }
  }

  /* Returns true if the list was stored. A failed save leaves the old copy alone. */
  function save(list) {
    if (!allowed()) return false;
    const jar = all();
    const mine = `${PREFIX}${list.id}_`;
    const text = encode(list);
    const others = Object.entries(jar)
      .filter(([key]) => !key.startsWith(mine))
      .reduce((sum, [key, value]) => sum + key.length + value.length + 3, 0);
    if (others + text.length > MAX_TOTAL) return false;

    const count = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < count; i++) set(mine + i, text.slice(i * CHUNK, (i + 1) * CHUNK));
    for (const key of Object.keys(jar)) {
      if (key.startsWith(mine) && Number(key.slice(mine.length)) >= count) drop(key);
    }
    const saved = all();
    let stored = "";
    for (let i = 0; i < count; i++) stored += saved[mine + i] ?? "";
    return stored === text;
  }

  function load() {
    const jar = all();
    const lists = [];
    for (const key of Object.keys(jar)) {
      const match = key.match(/^fa_list_([a-z0-9]+)_0$/);
      if (!match) continue;
      let text = "";
      for (let i = 0; `${PREFIX}${match[1]}_${i}` in jar; i++) text += jar[`${PREFIX}${match[1]}_${i}`];
      try {
        const list = decode(text);
        if (list.id === match[1] && Array.isArray(list.platoons)) lists.push(list);
      } catch { /* damaged cookie: skip it */ }
    }
    return lists;
  }

  const saveTheme = (theme) => { if (allowed()) set("fa_theme", theme); };

  /* Withdraw consent: delete every cookie the site has set. */
  function forget() {
    for (const key of Object.keys(all())) if (key.startsWith("fa_")) drop(key);
  }

  return { allowed, forget, allow: () => { set(CONSENT, "yes"); return allowed(); }, saveTheme, save, load, remove };
})();
