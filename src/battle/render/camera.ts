// 2D camera. World is y-down like the screen. zoom = CSS pixels per world unit.

export class Camera {
  x = 0;
  y = 0;
  zoom = 0.1;
  w = 1;
  h = 1;
  minZoom = 0.02;
  maxZoom = 6;
  private worldW = 1;
  private worldH = 1;

  setWorld(worldW: number, worldH: number): void {
    this.worldW = worldW;
    this.worldH = worldH;
    this.fit();
  }

  fit(): void {
    this.minZoom = Math.min(this.w / (this.worldW * 1.15), this.h / (this.worldH * 1.15));
    this.zoom = Math.min(this.w / this.worldW, this.h / this.worldH) * 0.98;
    this.x = this.worldW / 2;
    this.y = this.worldH / 2;
  }

  sx(wx: number): number { return (wx - this.x) * this.zoom + this.w / 2; }
  sy(wy: number): number { return (wy - this.y) * this.zoom + this.h / 2; }
  wx(sx: number): number { return (sx - this.w / 2) / this.zoom + this.x; }
  wy(sy: number): number { return (sy - this.h / 2) / this.zoom + this.y; }

  pan(dxScreen: number, dyScreen: number): void {
    this.x += dxScreen / this.zoom;
    this.y += dyScreen / this.zoom;
    this.clamp();
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const wx = this.wx(sx), wy = this.wy(sy);
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom * factor));
    this.x = wx - (sx - this.w / 2) / this.zoom;
    this.y = wy - (sy - this.h / 2) / this.zoom;
    this.clamp();
  }

  centerOn(wx: number, wy: number): void {
    this.x = wx;
    this.y = wy;
    this.clamp();
  }

  private clamp(): void {
    this.x = Math.max(0, Math.min(this.worldW, this.x));
    this.y = Math.max(0, Math.min(this.worldH, this.y));
  }
}
