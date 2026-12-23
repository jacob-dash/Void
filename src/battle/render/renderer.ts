// WebGL2 renderer. Every ship is one instanced quad; weapon fire and explosions
// are instanced from the sim's immutable effect ring buffers (only newly written
// entries are uploaded each frame, the shaders animate them by time).

import { D, TEAM_COLORS } from '../sim/defs.ts';
import { BOOM_CAP, BOOM_STRIDE, SHOT_CAP, SHOT_STRIDE, type World } from '../sim/world.ts';
import type { Camera } from './camera.ts';
import { BG_FS, BG_VS, BOOM_FS, BOOM_VS, SHIP_FS, SHIP_VS, SHOT_FS, SHOT_VS } from './shaders.ts';

const SHIP_STRIDE = 8;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`shader compile failed: ${gl.getShaderInfoLog(s)}\n${src}`);
  }
  return s;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program link failed: ${gl.getProgramInfoLog(p)}`);
  return p;
}

interface Pass {
  prog: WebGLProgram;
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer | null;
  u: Record<string, WebGLUniformLocation | null>;
}

export class Renderer {
  private gl: WebGL2RenderingContext;
  private quad: WebGLBuffer;
  private bg: Pass;
  private ships: Pass;
  private shots: Pass;
  private booms: Pass;
  private shipData = new Float32Array(0);
  private shotUploaded = 0;
  private boomUploaded = 0;
  private dpr = 1;
  /** Ships drawn last frame (after view culling). */
  drawn = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.bg = this.makePass(BG_VS, BG_FS, ['u_cam', 'u_zoom', 'u_res'], 0, []);
    this.ships = this.makePass(SHIP_VS, SHIP_FS, ['u_cam', 'u_scale', 'u_zoomPx', 'u_dpr', 'u_team0', 'u_team1'], SHIP_STRIDE, [4, 4]);
    this.shots = this.makePass(SHOT_VS, SHOT_FS, ['u_cam', 'u_scale', 'u_time', 'u_pxWorld'], SHOT_STRIDE, [4, 4, 3]);
    this.booms = this.makePass(BOOM_VS, BOOM_FS, ['u_cam', 'u_scale', 'u_time', 'u_pxWorld'], BOOM_STRIDE, [4, 4]);
  }

  /** Build a program + VAO: attribute 0 is the shared quad, the rest are per-instance. */
  private makePass(vs: string, fs: string, uniforms: string[], stride: number, attribs: number[]): Pass {
    const gl = this.gl;
    const prog = program(gl, vs, fs);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let buf: WebGLBuffer | null = null;
    if (attribs.length) {
      buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let offset = 0;
      attribs.forEach((size, k) => {
        gl.enableVertexAttribArray(k + 1);
        gl.vertexAttribPointer(k + 1, size, gl.FLOAT, false, stride * 4, offset * 4);
        gl.vertexAttribDivisor(k + 1, 1);
        offset += size;
      });
    }
    gl.bindVertexArray(null);
    const u: Pass['u'] = {};
    for (const name of uniforms) u[name] = gl.getUniformLocation(prog, name);
    return { prog, vao, buf, u };
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    this.dpr = dpr;
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Call when a new battle starts: sizes the instance array and resets effect uploads. */
  setWorld(world: World): void {
    const gl = this.gl;
    this.shipData = new Float32Array(world.cap * SHIP_STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shots.buf);
    gl.bufferData(gl.ARRAY_BUFFER, world.shots, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.booms.buf);
    gl.bufferData(gl.ARRAY_BUFFER, world.booms, gl.DYNAMIC_DRAW);
    this.shotUploaded = world.shotHead;
    this.boomUploaded = world.boomHead;
  }

  private uploadRing(buf: WebGLBuffer, data: Float32Array, stride: number, cap: number, from: number, to: number): void {
    if (to === from) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (to - from >= cap) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); return; }
    const a = from % cap, b = to % cap;
    if (a < b) {
      gl.bufferSubData(gl.ARRAY_BUFFER, a * stride * 4, data, a * stride, (b - a) * stride);
    } else {
      gl.bufferSubData(gl.ARRAY_BUFFER, a * stride * 4, data, a * stride, (cap - a) * stride);
      if (b > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, b * stride);
    }
  }

  /** alpha in [0,1] interpolates ship positions between the last two sim ticks. */
  draw(world: World, cam: Camera, alpha: number): void {
    const gl = this.gl;
    const W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST);

    const scaleX = (cam.zoom * 2) / cam.w, scaleY = (-cam.zoom * 2) / cam.h;
    const zoomPx = cam.zoom * this.dpr;
    const time = world.time - (1 - alpha) * (1 / 30);

    // Starfield
    gl.disable(gl.BLEND);
    gl.useProgram(this.bg.prog);
    gl.bindVertexArray(this.bg.vao);
    gl.uniform2f(this.bg.u.u_cam, cam.x, cam.y);
    gl.uniform1f(this.bg.u.u_zoom, zoomPx);
    gl.uniform2f(this.bg.u.u_res, W, H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Ships: build the instance array, culling to the view.
    const { alive, x, y, px, py, heading, cls, team, flash, squad } = world;
    const squads = world.squads;
    const data = this.shipData;
    const margin = 140;
    const vx0 = cam.wx(0) - margin, vx1 = cam.wx(cam.w) + margin;
    const vy0 = cam.wy(0) - margin, vy1 = cam.wy(cam.h) + margin;
    let o = 0;
    for (let i = 0, n = world.n; i < n; i++) {
      if (!alive[i]) continue;
      const ix = px[i] + (x[i] - px[i]) * alpha;
      const iy = py[i] + (y[i] - py[i]) * alpha;
      if (ix < vx0 || ix > vx1 || iy < vy0 || iy > vy1) continue;
      const c = cls[i];
      const sq = squad[i];
      const fl = 1 - (time - flash[i]) * 4;
      data[o] = ix; data[o + 1] = iy; data[o + 2] = heading[i]; data[o + 3] = D.radius[c];
      data[o + 4] = c; data[o + 5] = team[i]; data[o + 6] = fl > 0 ? fl : 0;
      data[o + 7] = sq >= 0 && squads[sq].selected ? 1 : 0;
      o += SHIP_STRIDE;
    }
    const count = o / SHIP_STRIDE;
    this.drawn = count;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.ships.prog);
    gl.bindVertexArray(this.ships.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ships.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, o), gl.DYNAMIC_DRAW);
    gl.uniform2f(this.ships.u.u_cam, cam.x, cam.y);
    gl.uniform2f(this.ships.u.u_scale, scaleX, scaleY);
    gl.uniform1f(this.ships.u.u_zoomPx, zoomPx);
    gl.uniform1f(this.ships.u.u_dpr, this.dpr);
    gl.uniform3fv(this.ships.u.u_team0, TEAM_COLORS[0]);
    gl.uniform3fv(this.ships.u.u_team1, TEAM_COLORS[1]);
    if (count > 0) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

    // Weapon fire + explosions, additive.
    gl.blendFunc(gl.ONE, gl.ONE);
    this.uploadRing(this.shots.buf!, world.shots, SHOT_STRIDE, SHOT_CAP, this.shotUploaded, world.shotHead);
    this.shotUploaded = world.shotHead;
    gl.useProgram(this.shots.prog);
    gl.bindVertexArray(this.shots.vao);
    gl.uniform2f(this.shots.u.u_cam, cam.x, cam.y);
    gl.uniform2f(this.shots.u.u_scale, scaleX, scaleY);
    gl.uniform1f(this.shots.u.u_time, time);
    gl.uniform1f(this.shots.u.u_pxWorld, 1 / zoomPx);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(world.shotHead, SHOT_CAP));

    this.uploadRing(this.booms.buf!, world.booms, BOOM_STRIDE, BOOM_CAP, this.boomUploaded, world.boomHead);
    this.boomUploaded = world.boomHead;
    gl.useProgram(this.booms.prog);
    gl.bindVertexArray(this.booms.vao);
    gl.uniform2f(this.booms.u.u_cam, cam.x, cam.y);
    gl.uniform2f(this.booms.u.u_scale, scaleX, scaleY);
    gl.uniform1f(this.booms.u.u_time, time);
    gl.uniform1f(this.booms.u.u_pxWorld, 1 / zoomPx);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(world.boomHead, BOOM_CAP));

    gl.bindVertexArray(null);
  }
}
