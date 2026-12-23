// GLSL for the four passes: starfield, ships, weapon fire, explosions.
// Ship silhouettes are signed-distance shapes picked by class id, so a new hull
// class only needs one more branch in shape().

export const BG_VS = `#version 300 es
layout(location=0) in vec2 a_corner;
void main() { gl_Position = vec4(a_corner, 0.0, 1.0); }`;

export const BG_FS = `#version 300 es
precision highp float;
uniform vec2 u_cam;
uniform float u_zoom;
uniform vec2 u_res;
out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 stars(vec2 p, float scale, float bright) {
  vec2 g = p / scale; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash(id);
  if (h < 0.9) return vec3(0.0);
  vec2 off = (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.7;
  float s = smoothstep(1.1 + 0.9 * hash(id + 5.0), 0.0, length(f - off) * scale);
  return s * bright * mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.9, 0.75), hash(id + 3.0)) * (0.4 + 0.6 * hash(id + 9.0));
}
void main() {
  vec2 p = gl_FragCoord.xy - u_res * 0.5;
  p.y = -p.y;
  vec2 drift = u_cam * u_zoom;
  vec3 col = vec3(0.010, 0.014, 0.028);
  vec2 q = (p + drift * 0.06) / u_res.y;
  float n = noise(q * 1.6 + 3.0) * 0.6 + noise(q * 3.7 - 5.0) * 0.3 + noise(q * 8.0) * 0.1;
  col += vec3(0.05, 0.03, 0.10) * smoothstep(0.45, 0.9, n);
  col += vec3(0.0, 0.035, 0.05) * smoothstep(0.5, 0.95, noise(q * 2.3 + 11.0));
  col += stars(p + drift * 0.03, 34.0, 0.5);
  col += stars(p + drift * 0.07, 61.0, 0.8);
  col += stars(p + drift * 0.14, 113.0, 1.0);
  o = vec4(col, 1.0);
}`;

export const SHIP_VS = `#version 300 es
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_i0;   // x, y, heading, radius
layout(location=2) in vec4 a_i1;   // class, team, flash, selected
uniform vec2 u_cam;
uniform vec2 u_scale;
uniform float u_zoomPx;
uniform float u_dpr;
out vec2 v_uv;
flat out vec4 v_info;
flat out float v_px;
void main() {
  float r = a_i0.w;
  float minPx = (0.9 + log2(r) * 0.62) * u_dpr;
  float px = max(r * u_zoomPx, minPx);
  float rw = px / u_zoomPx;
  float c = cos(a_i0.z), s = sin(a_i0.z);
  vec2 l = a_corner * rw;
  vec2 wp = a_i0.xy + vec2(l.x * c - l.y * s, l.x * s + l.y * c);
  gl_Position = vec4((wp - u_cam) * u_scale, 0.0, 1.0);
  v_uv = a_corner;
  v_info = a_i1;
  v_px = px;
}`;

export const SHIP_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
flat in vec4 v_info;
flat in float v_px;
uniform vec3 u_team0;
uniform vec3 u_team1;
out vec4 o;

float hullW(float x, float wr, float wm, float mx, float wn) {
  return x < mx ? mix(wr, wm, (x + 1.0) / (mx + 1.0)) : mix(wm, wn, (x - mx) / (1.0 - mx));
}
// Tapered hull: half-width wr at the stern, wm at x = mx, wn at the bow.
float sdHull(vec2 p, float wr, float wm, float mx, float wn) {
  float w = hullW(clamp(p.x, -1.0, 1.0), wr, wm, mx, wn);
  return max(abs(p.x) - 0.96, p.y - w);
}
float sdBox(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return max(d.x, d.y); }

float shape(vec2 p, int c) {
  p.y = abs(p.y);
  if (c == 0) return sdHull(p, 0.75, 0.45, -0.3, 0.0);
  if (c == 1) return sdHull(p, 0.34, 0.46, -0.35, 0.04);
  if (c == 2) return min(sdHull(p, 0.22, 0.34, 0.0, 0.06), sdBox(p, vec2(-0.45, 0.0), vec2(0.2, 0.54)));
  if (c == 3) return sdHull(p, 0.3, 0.44, 0.15, 0.16);
  if (c == 4) return min(sdHull(p, 0.3, 0.4, -0.1, 0.12), sdBox(p, vec2(-0.2, 0.0), vec2(0.32, 0.6)));
  if (c == 5) return min(sdHull(p, 0.5, 0.56, 0.0, 0.3), sdBox(p, vec2(0.64, 0.0), vec2(0.2, 0.74)));
  if (c == 6) {
    float d = min(sdHull(p, 0.3, 0.5, -0.25, 0.2), sdBox(p, vec2(-0.5, 0.0), vec2(0.18, 0.8)));
    return max(d, -sdBox(p, vec2(0.75, 0.0), vec2(0.3, 0.07)));
  }
  if (c == 7) return max(sdBox(p, vec2(0.0), vec2(0.94, 0.44)), -sdBox(p, vec2(0.78, 0.0), vec2(0.24, 0.15)));
  if (c == 9) return min(sdBox(p, vec2(0.0), vec2(0.92, 0.22)), sdBox(p, vec2(-0.05, 0.0), vec2(0.26, 0.72)));
  float l = length(p);
  return min(abs(l - 0.72) - 0.16, l - 0.3);
}

void main() {
  vec3 team = v_info.y < 0.5 ? u_team0 : u_team1;
  float flash = v_info.z;
  float sel = v_info.w;
  vec3 col; float a;
  if (v_px < 3.5) {
    a = smoothstep(1.0, 0.45, length(v_uv));
    col = team * (1.0 + 0.5 * sel);
  } else {
    int c = int(v_info.x + 0.5);
    float sd = shape(v_uv, c);
    float aa = 1.5 / v_px;
    a = smoothstep(aa, -aa, sd);
    float edge = smoothstep(-0.16 - aa, -0.03, sd);
    col = mix(team * 0.3 + 0.03, team * 1.15, edge);
    col += team * 0.3 * smoothstep(0.09, 0.0, abs(v_uv.y)) * step(-0.6, v_uv.x) * (1.0 - edge);
    float glow = smoothstep(-0.7, -0.98, v_uv.x) * smoothstep(0.45, 0.0, abs(v_uv.y));
    col += vec3(1.0, 0.8, 0.55) * glow * 0.8;
    col = mix(col, vec3(1.0), edge * 0.7 * sel);
  }
  col = mix(col, vec3(0.85, 0.95, 1.0), flash * 0.65);
  o = vec4(col * a, a);
}`;

export const SHOT_VS = `#version 300 es
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_seg;  // x0, y0, x1, y1
layout(location=2) in vec4 a_tc;   // t0, duration, width, kind (0 bolt, 1 beam, 2 missile)
layout(location=3) in vec3 a_col;
uniform vec2 u_cam;
uniform vec2 u_scale;
uniform float u_time;
uniform float u_pxWorld;
out vec3 v_col;
out vec2 v_uv;
void main() {
  float age = (u_time - a_tc.x) / a_tc.y;
  if (!(age >= 0.0 && age <= 1.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 d = a_seg.zw - a_seg.xy;
  float len = max(length(d), 0.001);
  vec2 dir = d / len;
  vec2 nrm = vec2(-dir.y, dir.x);
  float kind = a_tc.w;
  float s0 = 0.0, s1 = len, alpha = 1.0;
  if (kind > 0.5 && kind < 1.5) {
    alpha = (1.0 - age) * (1.0 - age);
  } else {
    float tail = min(len, (kind > 1.5 ? 16.0 : 44.0) * a_tc.z);
    s1 = age * len;
    s0 = max(0.0, s1 - tail);
  }
  float halfW = max(a_tc.z, 0.7 * u_pxWorld);
  alpha *= clamp(a_tc.z / halfW, 0.3, 1.0);
  float t = a_corner.x * 0.5 + 0.5;
  vec2 wp = a_seg.xy + dir * mix(s0, s1, t) + nrm * a_corner.y * halfW;
  gl_Position = vec4((wp - u_cam) * u_scale, 0.0, 1.0);
  v_col = a_col * alpha;
  v_uv = vec2(kind > 0.5 && kind < 1.5 ? 1.0 : t, a_corner.y);
}`;

export const SHOT_FS = `#version 300 es
precision highp float;
in vec3 v_col;
in vec2 v_uv;
out vec4 o;
void main() {
  float f = (1.0 - abs(v_uv.y)) * (0.25 + 0.75 * v_uv.x * v_uv.x);
  o = vec4(v_col * f * 1.3, 0.0);
}`;

export const BOOM_VS = `#version 300 es
layout(location=0) in vec2 a_corner;
layout(location=1) in vec4 a_b0;   // x, y, t0, duration
layout(location=2) in vec4 a_b1;   // size, r, g, b
uniform vec2 u_cam;
uniform vec2 u_scale;
uniform float u_time;
uniform float u_pxWorld;
out vec2 v_uv;
out vec3 v_col;
out float v_age;
void main() {
  float age = (u_time - a_b0.z) / a_b0.w;
  if (!(age >= 0.0 && age <= 1.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float r = max(a_b1.x * (0.35 + 0.65 * sqrt(age)), 1.5 * u_pxWorld);
  vec2 wp = a_b0.xy + a_corner * r;
  gl_Position = vec4((wp - u_cam) * u_scale, 0.0, 1.0);
  v_uv = a_corner;
  v_col = a_b1.yzw;
  v_age = age;
}`;

export const BOOM_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec3 v_col;
in float v_age;
out vec4 o;
void main() {
  float d = length(v_uv);
  float fade = 1.0 - v_age;
  float core = fade * fade * smoothstep(0.75, 0.0, d);
  float ring = fade * smoothstep(0.14, 0.0, abs(d - 0.84)) * 0.55;
  o = vec4(v_col * (core * 1.6 + ring) + vec3(1.0) * core * core * 0.6, 0.0);
}`;
