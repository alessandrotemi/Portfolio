// Thin wrapper around the WebAssembly FEM core (engine/fem.c).
import { WASM_BASE64 } from './fem-wasm.js';

let modulePromise = null, ids = 0;
function loadModule() {
  if (!modulePromise) {
    const bin = atob(WASM_BASE64), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    modulePromise = WebAssembly.compile(buf);
  }
  return modulePromise;
}

export class Fem {
  static async create() {
    const f = new Fem();
    f.x = (await WebAssembly.instantiate(await loadModule(), {})).exports;
    return f;
  }
  view(T, ptr, n) { return new T(this.x.memory.buffer, ptr >>> 0, n); }
  alloc(T, n) {
    const p = this.x.alloc(n * T.BYTES_PER_ELEMENT) >>> 0;
    if (!p) throw new Error('memory');
    return p;
  }
  // active: Uint8Array of nx*ny*nz; dimensions divisible by 2^(levels-1)
  setup(nx, ny, nz, levels, active) {
    this.id = ++ids; this.grid = [nx, ny, nz, levels, active]; this.version = this.tables = 0;
    const p = this.alloc(Uint8Array, active.length);
    this.view(Uint8Array, p, active.length).set(active);
    this.ne = this.x.setup(nx, ny, nz, levels, 0, p);
    this.nn = this.x.get_nn(); this.n = 3 * this.nn;
    this.en = this.view(Int32Array, this.x.p_en(), 8 * this.ne).slice();
    this.eg = this.view(Int32Array, this.x.p_eg(), this.ne).slice();
    this.ng = this.view(Int32Array, this.x.p_ng(), this.nn).slice();
    this.emap = this.view(Int32Array, this.x.p_emap(), nx * ny * nz).slice();
    this.pStrain = this.alloc(Float32Array, 6 * this.ne);
    this.pLoc = this.alloc(Float32Array, 3 * this.ne);
    const m = this.x.heap_mark(); this.alloc(Float32Array, (nx + 24) * (ny + 20) * (nz + 20) + 8 * this.n); this.x.heap_release(m); // room for scratch work: later calls do not move the memory
    this.x.reset_tables();
    this.ptab = 0; this.ntab = 0;
    return this.ne;
  }
  vec() { return this.alloc(Float64Array, this.n); }
  f64(p, n = this.n) { return this.view(Float64Array, p, n); }
  setTables(K) {
    const n = K.length / 576;
    if (n > this.ntab) { this.ptab = this.alloc(Float64Array, K.length); this.ntab = n; }
    this.K = K; this.tables++; this.view(Float64Array, this.ptab, K.length).set(K);
    this.x.set_tables(n, this.ptab);
  }
  setElements(tabA, coA, tabB, coB) {
    this.elements = [tabA, coA, tabB, coB]; this.version++; // kept for the helper threads, see crew.js
    this.view(Int32Array, this.x.p_tabA(), this.ne).set(tabA);
    this.view(Float32Array, this.x.p_coA(), this.ne).set(coA);
    this.view(Int32Array, this.x.p_tabB(), this.ne).set(tabB);
    this.view(Float32Array, this.x.p_coB(), this.ne).set(coB);
  }
  setFixed(mask) { this.fix = mask; this.view(Uint8Array, this.x.p_fix(), this.n).set(mask); }
  assemble() { this.x.assemble(); }
  solve(pb, px, tol = 1e-5, maxit = 200) { return this.x.solve(pb, px, tol, maxit); }
  // per-element energies u'Kv with the unit element of table t
  energy(pu, pv, t = 0) { this.x.energy(pu, pv, t, this.pStrain); return this.view(Float32Array, this.pStrain, this.ne).slice(); }
  energyTab(pu, pv, tab) { this.pTab ||= this.alloc(Int32Array, this.ne); this.view(Int32Array, this.pTab, this.ne).set(tab); this.x.energy_tab(pu, pv, this.pTab, this.pStrain); return this.view(Float32Array, this.pStrain, this.ne).slice(); }
  strainT(s6, h, pout, loc) { this.view(Float32Array, this.pStrain, 6 * this.ne).set(s6); if (loc) this.view(Float32Array, this.pLoc, 3 * this.ne).set(loc); this.x.strain_t(this.pStrain, loc ? this.pLoc : 0, h, pout); }
  // convolution kernel: list of [di, dj, dk, weight]
  kernel(list) {
    const k = { n: list.length, off: this.alloc(Int32Array, 3 * list.length), w: this.alloc(Float32Array, list.length) };
    this.view(Int32Array, k.off, 3 * k.n).set(list.flatMap(q => q.slice(0, 3))); this.view(Float32Array, k.w, k.n).set(list.map(q => q[3]));
    this.pIn ||= this.alloc(Float32Array, this.ne); return k;
  }
  conv(v, k, out = new Float32Array(this.ne)) {
    this.view(Float32Array, this.pIn, this.ne).set(v); this.x.conv(this.pIn, this.pStrain, k.n, k.off, k.w);
    out.set(this.view(Float32Array, this.pStrain, this.ne)); return out;
  }
  strain(px, h, loc) {
    if (loc) this.view(Float32Array, this.pLoc, 3 * this.ne).set(loc);
    this.x.strain(px, loc ? this.pLoc : 0, h, this.pStrain);
    return this.view(Float32Array, this.pStrain, 6 * this.ne).slice();
  }
}
