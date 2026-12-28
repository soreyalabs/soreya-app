import { FRAG, VERT } from "./shaders";

export type Vec3 = [number, number, number];
export type Camera = { eye: Vec3; at: Vec3; fov: number; shift: [number, number]; fog: [number, number, number, number] };
/** tone: 0 blank silicon · 1 mint · 2 bare metal · 3 amber */
export type DieTarget = { height: number; tone: 0 | 1 | 2 | 3; group: number };
export type Light = { x: number; y: number; z: number; hx: number; hy: number; i: number };

const FLUSH = 0.035;
const HALF = 0.45;

/** The 200 dies that fit whole inside a circle of radius 8.55 pitches, in an outward square spiral. */
export const WAFER_CELLS: [number, number][] = (() => {
  const fit: [number, number][] = [];
  for (let i = -9; i < 9; i++) for (let j = -9; j < 9; j++) if (Math.hypot(Math.abs(i + 0.5) + 0.5, Math.abs(j + 0.5) + 0.5) < 8.56) fit.push([i + 0.5, j + 0.5]);
  const key = ([x, y]: [number, number]) => Math.max(Math.abs(x), Math.abs(y));
  const ang = ([x, y]: [number, number]) => (Math.atan2(y, x) - Math.PI / 4 + Math.PI * 4.0001) % (Math.PI * 2);
  return fit.sort((a, b) => key(a) - key(b) || ang(a) - ang(b));
})();

/** One die's engraved floorplan, drawn once and mip-mapped. r albedo · g roughness · b relief · a mark. */
function dieTexture(): Uint8Array | null {
  const S = 512;
  const mk = () => Object.assign(document.createElement("canvas"), { width: S, height: S });
  const pat = mk(), mark = mk();
  const c = pat.getContext("2d", { willReadFrequently: true }), m = mark.getContext("2d", { willReadFrequently: true });
  if (!c || !m) return null;
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rgb = (r: number, g: number, b: number) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  c.fillStyle = rgb(0.34, 0.5, 0.4);
  c.fillRect(0, 0, S, S);
  const block = (x: number, y: number, w: number, h: number, a: number, gl: number) => {
    c.fillStyle = rgb(a, gl, 0.62);
    c.fillRect(x, y, w, h);
  };
  // bond pads around the edge
  for (let i = 0; i < 26; i++) {
    const t = 34 + i * 17.4;
    for (const [x, y] of [[t, 16], [t, S - 26], [16, t], [S - 26, t]]) block(x, y, 10, 10, 0.86, 0.2);
  }
  // core array, left
  for (let r = 0; r < 4; r++)
    for (let q = 0; q < 3; q++) {
      const x = 54 + q * 78, y = 54 + r * 76;
      block(x, y, 68, 66, 0.52, 0.34);
      for (let k = 0; k < 7; k++) {
        c.fillStyle = rgb(0.64 + rnd() * 0.2, 0.28, 0.78);
        c.fillRect(x + 6, y + 6 + k * 8, 24 + rnd() * 30, 4);
      }
      c.fillStyle = rgb(0.3, 0.6, 0.45);
      c.fillRect(x + 48, y + 34, 14, 26);
    }
  // memory banks, right
  for (let b = 0; b < 3; b++) {
    const x = 298, y = 54 + b * 78;
    block(x, y, 160, 68, 0.42, 0.42);
    for (let i = 0; i < 38; i++) {
      c.fillStyle = rgb(0.5, 0.3, 0.72);
      c.fillRect(x + 5 + i * 4, y + 5, 2, 58);
    }
    c.fillStyle = rgb(0.2, 0.6, 0.3);
    c.fillRect(x + 78, y, 4, 68);
  }
  block(298, 292, 160, 62, 0.58, 0.3);
  for (let i = 0; i < 46; i++) {
    c.fillStyle = rgb(0.4 + rnd() * 0.4, 0.35, 0.5 + rnd() * 0.35);
    c.fillRect(302 + rnd() * 140, 296 + rnd() * 46, 4 + rnd() * 14, 3 + rnd() * 9);
  }
  // routing channels
  c.fillStyle = rgb(0.72, 0.22, 0.7);
  for (let i = 0; i < 5; i++) c.fillRect(54, 364 + i * 5, 404, 2);
  for (let i = 0; i < 4; i++) c.fillRect(284 + i * 3, 54, 1.4, 304);
  block(54, 396, 258, 62, 0.46, 0.36);
  for (let i = 0; i < 60; i++) {
    c.fillStyle = rgb(0.3 + rnd() * 0.45, 0.4, 0.45 + rnd() * 0.4);
    c.fillRect(58 + rnd() * 236, 400 + rnd() * 44, 3 + rnd() * 12, 3 + rnd() * 8);
  }
  block(326, 396, 132, 62, 0.28, 0.55);
  // SOREYA slash, etched
  m.fillStyle = "#fff";
  m.beginPath();
  m.moveTo(372, 448); m.lineTo(396, 406); m.lineTo(424, 406); m.lineTo(400, 448);
  m.closePath();
  m.fill();
  const A = c.getImageData(0, 0, S, S), B = m.getImageData(0, 0, S, S);
  for (let i = 0; i < A.data.length; i += 4) A.data[i + 3] = B.data[i + 3];
  return new Uint8Array(A.data.buffer);
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function basis(cam: Camera) {
  const f = norm(sub(cam.at, cam.eye));
  const r = norm(cross(f, [0, 0, 1]));
  return { f, r, u: cross(r, f) };
}

function viewProj(cam: Camera, aspect: number): Float32Array {
  const { f, r, u } = basis(cam);
  const t = 1 / Math.tan((cam.fov * Math.PI) / 360);
  const n = 0.4, fr = 70;
  const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, -cam.shift[0], -cam.shift[1], (fr + n) / (n - fr), -1, 0, 0, (2 * fr * n) / (n - fr), 0];
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, cam.eye), -dot(u, cam.eye), dot(f, cam.eye), 1];
  const m = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) m[i * 4 + j] += P[k * 4 + j] * V[i * 4 + k];
  return m;
}

export function mixCamera(a: Camera, b: Camera, t: number): Camera {
  const l = (x: number, y: number) => x + (y - x) * t;
  const v = (x: Vec3, y: Vec3): Vec3 => [l(x[0], y[0]), l(x[1], y[1]), l(x[2], y[2])];
  return { eye: v(a.eye, b.eye), at: v(a.at, b.at), fov: l(a.fov, b.fov), shift: [l(a.shift[0], b.shift[0]), l(a.shift[1], b.shift[1])], fog: a.fog.map((x, i) => l(x, b.fog[i])) as Camera["fog"] };
}

type Die = { x: number; y: number; h: number; v: number; th: number; tone: number; next: number; wipe: number; seam: number; hover: number; group: number; at: number };

type SceneOptions = { cells: [number, number][]; disc?: number; slab?: [number, number] };
const live = new WeakMap<HTMLCanvasElement, DieScene>();

/** Minimal WebGL2 renderer for dies on a wafer or a slab. No dependency; about 6 kB of code. */
export class DieScene {
  private gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private box!: { vao: WebGLVertexArrayObject; n: number };
  private disc?: { vao: WebGLVertexArrayObject; n: number };
  private inst: WebGLBuffer;
  private cellTex: WebGLTexture;
  private cellPx = new Uint8Array(16 * 16 * 4);
  private data: Float32Array;
  private dies: Die[];
  private slab: [number, number] | null;
  private linked = false;
  private started = 0;
  hoverGroup = -1;
  light: Light = { x: 2, y: 15, z: 10, hx: 11, hy: 3.2, i: 1 };

  /** One scene per canvas, so a remount reuses its WebGL context. Null when WebGL2 is unavailable. */
  static create(canvas: HTMLCanvasElement, opt: SceneOptions) {
    const had = live.get(canvas);
    if (had) return had;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    try {
      const s = new DieScene(gl, opt);
      live.set(canvas, s);
      return s;
    } catch {
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext, opt: SceneOptions) {
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog); // status is polled in ready() so the driver can compile off the main thread
    this.prog = prog;
    this.slab = opt.slab ?? null;
    this.dies = opt.cells.map(([x, y]) => ({ x, y, h: FLUSH, v: 0, th: FLUSH, tone: 0, next: 0, wipe: 0, seam: 0, hover: 0, group: -1, at: 0 }));
    this.data = new Float32Array((this.dies.length + 1) * 12);
    this.inst = gl.createBuffer()!;
    this.buildBox();
    if (opt.disc) this.buildDisc(opt.disc);

    const tex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const raw = dieTexture() ?? new Uint8Array(512 * 512 * 4).fill(110);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));

    this.cellTex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(8 / 255, 8 / 255, 8 / 255, 1);
  }

  /** False while the driver is still compiling. Throws if the shader cannot be used. */
  ready(): boolean {
    if (this.linked) return true;
    const gl = this.gl;
    const par = gl.getExtension("KHR_parallel_shader_compile");
    if (par && !gl.getProgramParameter(this.prog, par.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.prog) ?? "link failed");
    for (const n of ["uVP", "uDisc", "uEye", "uFocus", "uFog", "uBox", "uRaised", "uMaxH", "uRes", "uKeyC", "uKeyH", "uKeyI", "uDie", "uCells"]) this.u[n] = gl.getUniformLocation(this.prog, n);
    this.linked = true;
    return true;
  }

  private buildBox() {
    const gl = this.gl;
    const v: number[] = [];
    const quad = (n: Vec3, p: Vec3[]) => [0, 1, 2, 0, 2, 3].forEach((i) => v.push(...p[i], ...n));
    const s = Math.SQRT1_2;
    const sides: [Vec3, [number, number], [number, number]][] = [
      [[0, -1, 0], [-1, -1], [1, -1]],
      [[1, 0, 0], [1, -1], [1, 1]],
      [[0, 1, 0], [1, 1], [-1, 1]],
      [[-1, 0, 0], [-1, 1], [-1, -1]],
    ];
    for (const [n, a, b] of sides) {
      quad(n, [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], 1], [a[0], a[1], 1]]);
      quad([n[0] * s, n[1] * s, s], [[a[0], a[1], 1], [b[0], b[1], 1], [b[0], b[1], 2], [a[0], a[1], 2]]);
    }
    quad([0, 0, 1], [[-1, -1, 2], [1, -1, 2], [1, 1, 2], [-1, 1, 2]]);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    this.box = { vao, n: v.length / 6 };
  }

  private buildDisc(R: number) {
    const gl = this.gl;
    const seg = 192;
    const v: number[] = [];
    const ring = (r: number, z: number, i: number): Vec3 => {
      const a = (i / seg) * Math.PI * 2;
      // orientation notch at the near edge
      const d = Math.abs(((a - Math.PI * 1.5 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const cut = d < 0.03 ? (1 - d / 0.03) * 0.28 : 0;
      return [Math.cos(a) * (r - cut), Math.sin(a) * (r - cut), z];
    };
    const nrm = (i: number, up: number): Vec3 => {
      const a = (i / seg) * Math.PI * 2;
      return norm([Math.cos(a), Math.sin(a), up]);
    };
    const push = (p: Vec3, n: Vec3) => v.push(...p, ...n);
    for (let i = 0; i < seg; i++) {
      push([0, 0, 0], [0, 0, 1]); push(ring(R - 0.09, 0, i), [0, 0, 1]); push(ring(R - 0.09, 0, i + 1), [0, 0, 1]);
      const band = (r0: number, z0: number, u0: number, r1: number, z1: number, u1: number) => {
        const a = ring(r0, z0, i), b = ring(r0, z0, i + 1), c = ring(r1, z1, i + 1), d = ring(r1, z1, i);
        push(a, nrm(i, u0)); push(d, nrm(i, u1)); push(c, nrm(i + 1, u1));
        push(a, nrm(i, u0)); push(c, nrm(i + 1, u1)); push(b, nrm(i + 1, u0));
      };
      band(R - 0.09, 0, 2.2, R, -0.09, 0.35);
      band(R, -0.09, 0.35, R, -0.42, -0.1);
    }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.disc = { vao, n: v.length / 6 };
  }

  /** Set what each die should be. Changed dies emerge (or sink) one after another. */
  set(targets: DieTarget[], stagger: number, now: number) {
    let k = 0;
    this.dies.forEach((d, i) => {
      const t = targets[i];
      const th = t ? FLUSH + t.height : FLUSH, tone = t ? t.tone : 0;
      d.group = t ? t.group : -1;
      if (Math.abs(th - d.th) < 1e-4 && tone === d.next) return;
      const rising = d.th <= FLUSH + 1e-4 && th > FLUSH;
      d.th = th;
      d.next = tone;
      d.at = now + (rising ? k++ * stagger : 0);
      if (rising) d.seam = 1e-3;
    });
  }

  /** Jump to the final state (reduced motion). */
  settle() {
    for (const d of this.dies) {
      d.h = d.th; d.v = 0; d.tone = d.next; d.wipe = d.next ? 1 : 0; d.seam = 0; d.at = 0;
    }
  }

  /** Advance; returns true while anything is still moving. */
  step(now: number, dt: number): boolean {
    let busy = false;
    if (!this.started) this.started = now;
    for (const d of this.dies) {
      const hv = d.group >= 0 && d.group === this.hoverGroup ? 1 : 0;
      if (Math.abs(hv - d.hover) > 0.004) { d.hover += (hv - d.hover) * Math.min(1, dt * 9); busy = true; }
      if (now < d.at) { busy = true; continue; }
      const age = now - d.at;
      // stage 1: the scribe seam is cut · stage 2: the block rises · stage 3: the coating develops across its face
      if (d.seam > 0) {
        d.seam = age < 340 ? age / 340 : Math.max(0, 1 - (age - 340) / 900);
        busy = true;
        if (age < 300) continue;
      }
      const dh = d.th - d.h;
      if (Math.abs(dh) > 4e-4 || Math.abs(d.v) > 2e-3) {
        d.v += (dh * 38 - d.v * 9.2) * dt;
        d.h = Math.max(FLUSH * 0.8, d.h + d.v * dt);
        busy = true;
      } else d.h = d.th;
      if (d.next !== d.tone) {
        if (d.tone !== 0 && d.next !== 0) { d.tone = d.next; d.wipe = 0; }
        else if (d.next === 0) { d.wipe -= dt * 2.4; if (d.wipe <= 0) { d.wipe = 0; if (Math.abs(dh) < 0.05) d.tone = 0; } }
        else d.tone = d.next;
        busy = true;
      }
      if (d.next && d.wipe < 1 && (d.seam === 0 || age > 620)) { d.wipe = Math.min(1, d.wipe + dt * 1.15); busy = true; }
    }
    return busy;
  }

  resize(w: number, h: number) {
    const c = this.gl.canvas as HTMLCanvasElement;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  draw(cam: Camera) {
    const gl = this.gl;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const D = this.data;
    const tint: Record<number, Vec3> = { 1: [0.079, 0.76, 0.352], 2: [0.02, 0.021, 0.02], 3: [0.5, 0.27, 0.06] };
    this.cellPx.fill(0);
    let n = 0, raised = 0, maxH = 0;
    const bx = [99, 99, -99, -99];
    const put = (x: number, y: number, z0: number, h: number, hx: number, hy: number, tone: number, wipe: number, seam: number, hover: number, bev: number, kind: number) => D.set([x, y, z0, h, hx, hy, tone, wipe, seam, hover, bev, kind], n++ * 12);
    if (this.slab) put(0, 0.5, -0.5, 0.5, this.slab[0], this.slab[1], 0, 0, 0, 0, 0.05, 1);
    for (const d of this.dies) {
      put(d.x, d.y, 0, d.h, HALF, HALF, d.tone, Math.max(0, d.wipe), d.seam, d.hover, d.h > 0.1 ? 0.026 : 0.012, 0);
      const cx = Math.floor(d.x) + 8, cy = Math.floor(d.y) + 8, o = (cy * 16 + cx) * 4;
      if (cx < 0 || cy < 0 || cx > 15 || cy > 15) continue;
      this.cellPx[o] = Math.round(Math.min(1, d.h / 2) * 255);
      if (d.h > FLUSH + 0.02) {
        raised++;
        maxH = Math.max(maxH, d.h);
        bx[0] = Math.min(bx[0], d.x - 0.5); bx[1] = Math.min(bx[1], d.y - 0.5); bx[2] = Math.max(bx[2], d.x + 0.5); bx[3] = Math.max(bx[3], d.y + 0.5);
        const t = tint[d.tone];
        if (t) for (let i = 0; i < 3; i++) this.cellPx[o + 1 + i] = Math.round(t[i] * Math.max(0, d.wipe) * 255);
      }
    }
    gl.viewport(0, 0, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const u = this.u;
    gl.uniformMatrix4fv(u.uVP, false, viewProj(cam, W / H));
    gl.uniform3fv(u.uEye, cam.eye);
    gl.uniform2f(u.uFocus, cam.at[0], cam.at[1]);
    gl.uniform4fv(u.uFog, cam.fog);
    gl.uniform4fv(u.uBox, bx);
    gl.uniform1f(u.uRaised, raised);
    gl.uniform1f(u.uMaxH, maxH + 0.02);
    gl.uniform2f(u.uRes, W, H);
    const L = this.light;
    gl.uniform3f(u.uKeyC, L.x, L.y, L.z);
    gl.uniform2f(u.uKeyH, L.hx, L.hy);
    gl.uniform1f(u.uKeyI, L.i);
    gl.uniform1i(u.uDie, 0);
    gl.uniform1i(u.uCells, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.cellPx);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D.subarray(0, n * 12));
    gl.uniform1i(u.uDisc, 0);
    gl.bindVertexArray(this.box.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.box.n, n);
    if (this.disc) {
      gl.uniform1i(u.uDisc, 1);
      gl.bindVertexArray(this.disc.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.disc.n);
    }
  }

  /** Which die group is under a point (normalised device coordinates)? Tests raised blocks first. */
  pick(cam: Camera, nx: number, ny: number, aspect: number): { group: number; x: number; y: number; h: number } | null {
    const { f, r, u } = basis(cam);
    const t = Math.tan((cam.fov * Math.PI) / 360);
    const a = (nx - cam.shift[0]) * t * aspect, b = (ny - cam.shift[1]) * t;
    const dir = norm([f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]);
    let best: { group: number; x: number; y: number; h: number } | null = null, bt = Infinity;
    for (const d of this.dies) {
      if (d.group < 0) continue;
      const lo = [d.x - HALF, d.y - HALF, 0], hi = [d.x + HALF, d.y + HALF, d.h];
      let t0 = 0, t1 = 1e9;
      for (let i = 0; i < 3; i++) {
        const inv = 1 / (dir[i] || 1e-9);
        const p = (lo[i] - cam.eye[i]) * inv, q = (hi[i] - cam.eye[i]) * inv;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 <= t1 && t0 < bt) { bt = t0; best = { group: d.group, x: d.x, y: d.y, h: d.h }; }
    }
    return best;
  }

  /** Screen position (0..1) of a world point. */
  project(cam: Camera, p: Vec3, aspect: number): [number, number] {
    const m = viewProj(cam, aspect);
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) * 0.5];
  }
}
