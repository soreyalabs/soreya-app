/** GLSL for the die scene. One program draws the wafer disc and every die; lights are rectangular softboxes. */

export const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;  // box: corner sign xy + ring 0..2 · disc: world position
layout(location=1) in vec3 aN;
layout(location=2) in vec4 iA;  // x, y, z0, height
layout(location=3) in vec4 iB;  // half x, half y, tone, wipe
layout(location=4) in vec4 iC;  // seam, hover, bevel, kind
uniform mat4 uVP;
uniform int uDisc;
out vec3 vW;
out vec3 vN;
out vec2 vUV;
out float vRel;
out float vRelTop;
flat out vec4 vB;
flat out vec4 vC;
void main() {
  if (uDisc == 1) {
    vW = aP; vN = aN; vUV = vec2(0.0); vRel = 0.0; vRelTop = 1.0; vB = vec4(0.0); vC = vec4(0.0, 0.0, 0.0, 2.0);
  } else {
    float up = step(0.5, aP.z), inner = step(1.5, aP.z);
    float bev = min(iC.z, iA.w * 0.5);
    vec2 he = iB.xy - inner * bev;
    vW = vec3(iA.xy + aP.xy * he, iA.z + up * iA.w - (up - inner) * bev);
    vN = aN;
    vUV = (aP.xy * he / iB.xy) * 0.5 + 0.5;
    vRel = up;
    vRelTop = (1.0 - up) * iA.w;
    vB = iB; vC = iC;
  }
  gl_Position = uVP * vec4(vW, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 vW;
in vec3 vN;
in vec2 vUV;
in float vRel;
in float vRelTop;
flat in vec4 vB;
flat in vec4 vC;
uniform vec3 uEye;
uniform vec2 uFocus;
uniform vec4 uFog;      // near, far, strength, vignette
uniform vec4 uBox;      // bounds of raised cells (min xy, max xy)
uniform float uRaised;
uniform float uMaxH;
uniform vec2 uRes;
uniform vec3 uKeyC;     // key softbox centre
uniform vec2 uKeyH;     // key softbox half size
uniform float uKeyI;
uniform sampler2D uDie;
uniform sampler2D uCells; // r height/2, gba emitted tint
out vec4 outC;

const vec3 MINT = vec3(0.079, 0.760, 0.352);
const vec3 AMBER = vec3(0.800, 0.430, 0.098);

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec4 cell(ivec2 c) { return (c.x < 0 || c.y < 0 || c.x > 15 || c.y > 15) ? vec4(0.0) : texelFetch(uCells, c, 0); }

// Reflection of a rectangular light: intersect the mirror ray with the light's plane, soften by roughness.
float softbox(vec3 p, vec3 r, vec3 c, vec3 ux, vec3 uy, vec2 h, float rough) {
  vec3 n = normalize(cross(ux, uy));
  float dn = dot(r, n);
  if (abs(dn) < 1e-4) return 0.0;
  float t = dot(c - p, n) / dn;
  if (t <= 0.0) return 0.0;
  vec3 q = p + r * t - c;
  vec2 uv = abs(vec2(dot(q, ux), dot(q, uy)));
  float b = rough * t * 0.9 + 0.12;
  vec2 e = 1.0 - smoothstep(h - min(h, vec2(b)), h + b, uv);
  return e.x * e.y * (h.x * h.y) / ((h.x + b * 0.5) * (h.y + b * 0.5));
}

// Contact-accurate shadow: march the die height field toward the light.
float shadow(vec3 p, vec3 L, float jit) {
  if (uRaised < 0.5) return 1.0;
  if (p.x < uBox.x - 4.0 || p.y < uBox.y - 4.0 || p.x > uBox.z + 4.0 || p.y > uBox.w + 4.0) return 1.0;
  float len = max(length(L.xy), 1e-3);
  vec2 dir = L.xy / len;
  float slope = L.z / len, occ = 0.0;
  for (int i = 0; i < 22; i++) {
    float s = 0.05 + (float(i) + jit) * 0.13;
    float z = p.z + s * slope;
    if (z > uMaxH) break;
    vec2 q = p.xy + dir * s;
    vec2 f = abs(fract(q) - 0.5);
    if (max(f.x, f.y) > 0.455) continue;
    float h = cell(ivec2(floor(q)) + 8).r * 2.0;
    occ = max(occ, smoothstep(0.0, 0.03 + s * 0.16, h - z));
  }
  return 1.0 - occ;
}

vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vW);
  float n0 = hash(gl_FragCoord.xy);
  float top = smoothstep(0.85, 0.95, N.z);
  bool disc = vC.w > 1.5;
  bool slab = vC.w > 0.5 && !disc;

  vec3 alb = vec3(0.016), F0 = vec3(0.05), emit = vec3(0.0);
  float rough = 0.34;

  if (disc) {
    float r = length(vW.xy);
    vec2 g = abs(fract(vW.xy) - 0.5);
    float fw = fwidth(vW.x) + fwidth(vW.y);
    float line = smoothstep(0.45 - fw, 0.45 + fw, max(g.x, g.y));
    float live = step(r, 8.62);
    alb = mix(vec3(0.006), vec3(0.003), line * live);
    F0 = vec3(0.075);
    rough = mix(0.13, 0.30, line);
    if (N.z < 0.95) { F0 = vec3(0.34); rough = 0.16; }
  } else if (slab) {
    alb = vec3(0.013); F0 = vec3(0.055); rough = 0.36;
    vec2 g = abs(fract(vW.xy) - 0.5);
    float fw = fwidth(vW.x) + fwidth(vW.y);
    float pad = step(0.95, top) * (smoothstep(0.462 - fw, 0.462 + fw, max(g.x, g.y)));
    alb = mix(alb, vec3(0.004), pad);
  } else {
    vec4 t = texture(uDie, vUV);
    float e = 1.0 / 512.0;
    if (top > 0.5) {
      float hx = texture(uDie, vUV + vec2(e * 2.0, 0.0)).b - texture(uDie, vUV - vec2(e * 2.0, 0.0)).b;
      float hy = texture(uDie, vUV + vec2(0.0, e * 2.0)).b - texture(uDie, vUV - vec2(0.0, e * 2.0)).b;
      N = normalize(vec3(-hx * 0.8, -hy * 0.8, 1.0));
    }
    float lift = smoothstep(0.02, 0.22, vW.z);
    float wipe = smoothstep(-0.12, 0.12, vB.w * 1.25 - (vUV.x + vUV.y) * 0.5);
    vec3 silicon = mix(vec3(0.006), vec3(0.036), t.r * t.r * 1.3);
    float pat = mix(0.22, 1.0, smoothstep(0.22, 0.82, t.r));

    vec3 tint = vec3(0.46, 0.47, 0.465);
    float lit = 0.0;
    if (vB.z > 0.5 && vB.z < 1.5) { tint = MINT; lit = 1.0; }
    else if (vB.z > 2.5) { tint = AMBER; lit = 0.5; }
    vec3 coat = mix(vec3(0.20), tint, wipe);
    float on = step(0.5, vB.z);

    if (top > 0.5) {
      alb = mix(silicon, coat * pat * 0.40, on);
      F0 = mix(vec3(0.10 + t.r * 0.22), mix(vec3(0.20), coat * 0.50, 0.85) * (0.45 + 0.55 * pat), on);
      rough = mix(0.07 + t.g * 0.30, 0.16 + t.g * 0.26, on);
      emit = coat * pat * lit * wipe * 0.17 * on;
      emit += coat * t.a * lit * wipe * 0.10 * on;
      alb *= 1.0 - t.a * 0.55 * on;
    } else if (N.z > 0.3) {
      alb = mix(vec3(0.05), coat * 0.75, on);
      F0 = mix(vec3(0.30), mix(vec3(0.5), coat, 0.55), on);
      rough = 0.14;
      emit = coat * lit * wipe * 0.26 * on;
    } else {
      // cut face: a dark substrate column, a fine metal stack, the coated active layer on top
      float z = vW.z;
      float fw = fwidth(z) * 34.0;
      float s = abs(fract(z * 34.0) - 0.5) * 2.0;
      float ln = mix(smoothstep(0.55, 0.9, s), 0.2, clamp(fw * 1.4, 0.0, 1.0));
      float stack = smoothstep(0.30, 1.0, vRel);
      float cap = smoothstep(0.055 + fw * 0.02, 0.05, vRelTop);
      float run = hash(vec2(floor((vW.x + vW.y) * 46.0), 3.0));
      alb = mix(vec3(0.010), vec3(0.030), run * 0.6) + coat * on * (0.022 + 0.16 * stack * stack * ln);
      alb = mix(alb, coat * 0.55, cap * on);
      F0 = mix(vec3(0.11), coat * 0.42, cap * on) + coat * on * 0.10 * stack * ln;
      rough = mix(0.13, 0.24, ln);
      emit = coat * lit * wipe * on * (0.26 * cap + 0.085 * stack * stack * ln + 0.006);
    }
    // scribe seam: the cut that frees a die before it rises
    float b = max(abs(vUV.x - 0.5), abs(vUV.y - 0.5)) * 2.0;
    float edge = smoothstep(0.90, 0.985, b) * top;
    emit += MINT * vC.x * (edge * 0.9 + (1.0 - top) * 0.25);
    emit += vec3(0.55, 0.57, 0.56) * vC.y * edge * 0.55;
    emit += coat * vC.y * lit * 0.07;
  }

  vec3 R = reflect(-V, N);
  float ndv = max(dot(N, V), 0.0);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);

  // key: a long overhead softbox behind the subject
  vec3 keyX = vec3(1.0, 0.0, 0.0);
  vec3 keyY = normalize(vec3(0.0, 0.80, -0.60));
  vec3 Lk = normalize(uKeyC - vW);
  float sh = shadow(vW + N * 0.03, normalize(uKeyC - vec3(uFocus, 0.0)), n0);
  float ks = softbox(vW, R, uKeyC, keyX, keyY, uKeyH, rough);
  float kd = max(dot(N, Lk) * 0.85 + 0.15, 0.0);
  // rim: a narrow strip low on the far left; fill: a dim card near the lens
  float rs = softbox(vW, R, vec3(-15.0, 9.0, 4.6), normalize(vec3(0.55, 0.83, 0.0)), vec3(0.0, 0.0, 1.0), vec2(6.5, 1.5), rough);
  float rd = max(dot(N, normalize(vec3(-15.0, 9.0, 5.0) - vW)), 0.0);
  float fd = max(dot(N, normalize(vec3(7.0, -12.0, 7.0))), 0.0);

  if (!slab && vB.z < 0.5 && top > 0.5) F *= 1.0 + 0.16 * vec3(-0.55, 0.35, 0.12) * sin(ndv * 9.0 + vW.x * 0.22 - vW.y * 0.31);

  float ao = 1.0;
  vec3 bounce = vec3(0.0);
  if (uRaised > 0.5 && vW.x > uBox.x - 2.0 && vW.y > uBox.y - 2.0 && vW.x < uBox.z + 2.0 && vW.y < uBox.w + 2.0) {
    ivec2 c0 = ivec2(floor(vW.xy)) + 8;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      ivec2 ci = c0 + ivec2(i, j);
      vec4 c = cell(ci);
      float over = c.r * 2.0 - vW.z;
      if (over < 0.03) continue;
      vec2 ctr = vec2(ci - 8) + 0.5;
      float d = length(max(abs(vW.xy - ctr) - 0.45, 0.0));
      if (d < 0.002) continue;
      float k = clamp(over * 1.6, 0.0, 1.0);
      ao *= 1.0 - 0.62 * k * exp(-d * 3.6);
      bounce += c.gba * k * exp(-d * 2.9);
    }
  }

  vec3 key = vec3(1.0, 0.99, 0.975) * uKeyI;
  vec3 col = alb * key * kd * 1.25 * mix(0.25, 1.0, sh) * ao;
  col += F * key * ks * 2.3 * mix(0.30, 1.0, sh) * ao;
  col += alb * rd * vec3(0.62, 0.68, 0.70) * ao + F * rs * vec3(0.86, 0.92, 0.95) * 1.15 * ao;
  col += alb * fd * 0.24 * ao;
  col += F * mix(0.010, 0.045, smoothstep(-0.1, 0.9, R.z)) * ao + alb * 0.055 * ao;
  col += bounce * (alb * 2.2 + F * 0.16) * 0.8;
  col += emit;

  col = pow(aces(col * 1.08), vec3(1.0 / 2.2));
  float fog = smoothstep(uFog.x, uFog.y, length(vW.xy - uFocus)) * uFog.z;
  vec2 sc = gl_FragCoord.xy / uRes - 0.5;
  float vg = smoothstep(0.42, 0.86, length(sc * vec2(1.0, 0.92))) * uFog.w;
  vec3 bg = vec3(8.0 / 255.0);
  col = mix(col, bg, clamp(fog + vg, 0.0, 1.0));
  col += (n0 - 0.5) * (2.2 / 255.0);
  outC = vec4(col, 1.0);
}`;
