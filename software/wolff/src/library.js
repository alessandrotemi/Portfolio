// Finished versions are kept without asking: in this browser, and, where the page runs as an artifact, also in the person's
// own private space there, so that they are found again on another device. A version is its numbers and a small picture (meta),
// the seed it can be rebuilt from (some tens of kilobytes) and, only in this browser and only for the latest ones, the heavy
// data of the 3D views, so that they open at once.
import { zipSync, unzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';

const PIECE = 180000, VIEWS = 6, done = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
// A cupboard with named drawers. In a private window, or where storage is blocked, it lasts as long as the page
class Drawers {
  constructor(db) { this.db = db; this.ram = { meta: new Map(), seed: new Map(), view: new Map(), gone: new Map() }; }
  static async open() { try { const q = indexedDB.open('wolff', 1); q.onupgradeneeded = () => { for (const k of ['meta', 'seed', 'view', 'gone']) q.result.createObjectStore(k, { keyPath: 'id' }); }; const db = await Promise.race([done(q), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); return new Drawers(db); } catch { return new Drawers(null); } }
  at(k, mode, f) { return done(f(this.db.transaction(k, mode).objectStore(k))); }
  all(k) { return this.db ? this.at(k, 'readonly', s => s.getAll()) : Promise.resolve([...this.ram[k].values()]); }
  get(k, id) { return this.db ? this.at(k, 'readonly', s => s.get(id)) : Promise.resolve(this.ram[k].get(id)); }
  put(k, v) { return this.db ? this.at(k, 'readwrite', s => s.put(v)) : Promise.resolve(this.ram[k].set(v.id, v)); }
  del(k, id) { return this.db ? this.at(k, 'readwrite', s => s.delete(id)) : Promise.resolve(this.ram[k].delete(id)); }
}
const to64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const join = L => { const o = new Uint8Array(L.reduce((n, a) => n + a.length, 0)); let i = 0; for (const a of L) { o.set(a, i); i += a.length; } return o; };
// words that come from a file or from another device are plain text
export const clean = o => typeof o === 'string' ? (o.startsWith('data:image/') ? o : o.replace(/[<>"`]/g, '')) : Array.isArray(o) ? (typeof o[0] === 'number' ? o : o.map(clean)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [clean(k), clean(v)])) : o;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export class Library {
  // change(): the list or its state is different. where: 'browser', 'cloud', 'full' or 'page' (nothing outlasts the page)
  constructor(change) { this.change = change; this.list = []; this.where = 'browser'; this.box = null; this.space = null; this.line = Promise.resolve(); this.ready = this.open(); }
  async open() { this.box = await Drawers.open(); if (!this.box.db) this.where = 'page'; try { this.list = (await this.box.all('meta')).concat(this.list); } catch { this.where = 'page'; } this.sort(); this.change(); }
  sort() { const seen = new Set(); this.list = this.list.filter(m => !seen.has(m.id) && seen.add(m.id)).sort((a, b) => b.made - a.made); }
  get(id) { return this.list.find(m => m.id === id) || null; }
  // meta: plain data; seed: bytes; view: what the 3D views need
  async add(meta, seed, view = null) {
    meta = { ...meta, made: meta.made || Date.now(), touched: Date.now(), size: seed.length, synced: false }; this.list.push(meta); this.sort(); this.change(); await this.ready;
    try { await this.box.put('seed', { id: meta.id, seed }); await this.box.put('meta', meta); } catch (e) { console.warn('save', e); this.box = new Drawers(null); for (const m of this.list) this.box.put('meta', m); this.box.put('seed', { id: meta.id, seed }); this.where = 'page'; }
    if (view) this.keepView(meta.id, view); this.change(); this.send(meta.id); return meta;
  }
  async keepView(id, view) { if (!this.box?.db) return; try { await this.box.put('view', { id, at: Date.now(), ...view }); const all = await done(this.box.db.transaction('view').objectStore('view').getAllKeys()); if (all.length > VIEWS) { const old = []; for (const k of all) { const q = this.get(k); old.push([q ? this.seen?.[k] || q.made : 0, k]); } old.sort((a, b) => a[0] - b[0]); for (const [, k] of old.slice(0, all.length - VIEWS)) await this.box.del('view', k); } } catch (e) { console.warn('view', e); } }
  async view(id) { (this.seen ||= {})[id] = Date.now(); try { return await this.box.get('view', id) || null; } catch { return null; } }
  async seed(id) {
    await this.ready; const own = await this.box.get('seed', id).catch(() => null); if (own) return own.seed; const m = this.get(id); if (!m || !this.space) throw new Error('away');
    const got = await this.space.doc(id).collection('parts').get(), L = got.docs.map(d => d.data()).filter(d => d.set === m.set).sort((a, b) => a.n - b.n); if (!L.length || L.length !== m.parts) throw new Error('away'); const seed = join(L.map(d => from64(d.d))); this.box.put('seed', { id, seed }).catch(() => {}); return seed;
  }
  async edit(id, more) { const m = this.get(id); if (!m) return; Object.assign(m, more, { touched: Date.now(), synced: false }); this.change(); await this.box.put('meta', { ...m }).catch(() => {}); this.send(id, true); }
  async remove(id) { const m = this.get(id); if (!m) return; this.list = this.list.filter(q => q !== m); this.change(); await this.ready; for (const k of ['meta', 'seed', 'view']) await this.box.del(k, id).catch(() => {}); if (m.parts || m.synced || this.space) { await this.box.put('gone', { id, parts: m.parts || 0 }).catch(() => {}); this.queue(() => this.erase(id, m.parts || 0)); } }

  /* the private space of the person in the artifact */
  // db: the store of the artifact; uid: the person
  async join(db, uid) {
    await this.ready; const space = db.collection(`data/users/${uid}`), got = await space.get(); this.space = space; if (this.where !== 'full') this.where = 'cloud'; const there = new Map(got.docs.map(d => [d.id, clean(d.data())])), sure = got.metadata?.fromCache === false, gone = new Map((await this.box.all('gone').catch(() => [])).map(g => [g.id, g]));
    for (const m of this.list.slice()) { const f = there.get(m.id); if (f) { if (f.touched > m.touched) { Object.assign(m, f, { synced: true }); this.box.put('meta', { ...m }).catch(() => {}); } else if (f.touched < m.touched) this.send(m.id, true); } else if (m.synced && sure) { this.list = this.list.filter(q => q !== m); for (const k of ['meta', 'seed', 'view']) this.box.del(k, m.id).catch(() => {}); } else this.send(m.id); }
    for (const [id, f] of there) { if (gone.has(id)) this.queue(() => this.erase(id, f.parts)); else if (!this.get(id) && f.parts && f.result) { const m = { ...f, id, synced: true }; this.list.push(m); this.box.put('meta', m).catch(() => {}); } } this.sort(); this.change();
  }
  queue(f) { this.line = this.line.then(f).catch(e => { console.warn('cloud', e?.code || e); if (e?.code === 'quota_exceeded') this.where = 'full'; else if (['revoked', 'not_granted', 'capability_disabled', 'invalid_argument'].includes(e?.code)) { this.space = null; this.where = this.box?.db ? 'browser' : 'page'; } this.change(); }); return this.line; }
  send(id, light = false) { if (this.space) this.queue(() => this.write(id, light)); }
  async write(id, light) {
    let m = this.get(id); if (!m || !this.space || this.where === 'full') return; const d = this.space.doc(id), stamp = m.touched, twice = async f => { try { return await f(); } catch (e) { if (e?.code !== 'unavailable' && e?.code !== 'resource_exhausted') throw e; await new Promise(r => setTimeout(r, 1500 + 1500 * Math.random())); return f(); } };
    if (!light || !m.parts) { const seed = (await this.box.get('seed', id))?.seed; if (!seed) return; const n = Math.ceil(seed.length / PIECE), set = newId(); for (let i = 0; i < n; i++) await twice(() => d.collection('parts').doc(String(i)).set({ n: i, set, d: to64(seed.subarray(i * PIECE, (i + 1) * PIECE)) })); m = this.get(id); if (!m) return this.erase(id, n); Object.assign(m, { parts: n, set }); }
    const { synced, ...body } = m; await twice(() => d.set(JSON.parse(JSON.stringify(body)))); m = this.get(id); if (!m) return this.erase(id, body.parts); if (m.touched === stamp) m.synced = true; await this.box.put('meta', { ...m }).catch(() => {}); this.change();
  }
  async erase(id, parts) { if (!this.space) return; const d = this.space.doc(id); await d.delete(); for (let i = 0; i < parts; i++) await d.collection('parts').doc(String(i)).delete(); await this.box.del('gone', id).catch(() => {}); }

  /* one file with any number of versions */
  async pack(ids) { const F = {}; for (const id of ids) { const m = this.get(id), { synced, parts, set, ...meta } = m; F[`${id}/meta.json`] = strToU8(JSON.stringify(meta)); F[`${id}/design.bin`] = [await this.seed(id), { level: 0 }]; } return zipSync(F); }
  async unpack(bytes) { // returns the ids of the versions in the file; those already here are left alone
    const F = unzipSync(bytes), ids = []; for (const k of Object.keys(F)) { const [id, name] = k.split('/'); if (name !== 'meta.json' || !/^[a-z0-9]{6,40}$/.test(id) || !F[`${id}/design.bin`]) continue; const m = JSON.parse(strFromU8(F[k])); if (!m || typeof m !== 'object' || !m.result || !m.ui) continue; ids.push(id); if (!this.get(id)) await this.add({ ...clean(m), id }, F[`${id}/design.bin`]); } if (!ids.length) throw new Error('unreadable'); return ids;
  }
}
