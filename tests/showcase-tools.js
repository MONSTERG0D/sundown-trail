/**
 * Showcase capture tools for the test pages (developer use, not loaded by the game).
 * In the browser console of a test page:  const S = await import('/tests/showcase-tools.js'); S.setup(__game, 1920, 1080)
 *   S.still('image/jpeg', 0.92)                     → data URL of the next rendered frame at the fixed size
 *   await S.record({ fps, seconds, bitrate, shot(t, frame) })  → MP4 bytes (Uint8Array), rendered offline frame by frame
 * Frames are stepped with a fixed time step, so the video is smooth even if the page itself runs slowly.
 */
import { TUNING as GAME } from '../src/core/Game.js';

let game = null, W = 1920, H = 1080, overlay = null;

/** Locks the render size and turns off dynamic resolution. */
export function setup(g, width = 1920, height = 1080) {
  game = g; W = width; H = height;
  GAME.dynamicResolution = false;
  g.renderScale = 1;
  g._applyPixelRatio = () => { g.renderer.setPixelRatio(1); g.renderer.setSize(W, H, false); g.camera.aspect = W / H; g.camera.updateProjectionMatrix(); };
  g._resize = () => g._applyPixelRatio();
  g._applyPixelRatio();
  g.pause = () => {}; g._onVisibility = () => {};
  cancelAnimationFrame(g._raf);
  overlay = Object.assign(document.createElement('canvas'), { width: W, height: H });
  return { width: W, height: H };
}

/** Advances the game by `n` frames of exactly 1/fps seconds. */
export function step(n = 1, fps = 30) {
  for (let i = 0; i < n; i++) { game._lastRender -= 1000; game._last = performance.now() - 1000 / fps; game._tick(performance.now()); }
}

/** Composes the WebGL frame plus optional text into the overlay canvas. */
function compose(text) {
  const c = overlay.getContext('2d');
  c.drawImage(game.renderer.domElement, 0, 0, W, H);
  if (text) {
    const { title, sub, alpha = 1, vignette = 0 } = text;
    if (vignette) { const g = c.createLinearGradient(0, H * 0.55, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(10,6,2,${0.6 * vignette})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.globalAlpha = alpha; c.textAlign = 'center'; c.fillStyle = '#f1e4c6';
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = H * 0.012;
    if (title) { c.font = `${Math.round(H * 0.095)}px Rye, Georgia, serif`; c.fillText(title, W / 2, H * 0.8); }
    if (sub) { c.font = `italic ${Math.round(H * 0.032)}px Georgia, serif`; c.fillText(sub, W / 2, H * 0.87); }
    c.globalAlpha = 1; c.shadowBlur = 0;
    if (text.black) { c.fillStyle = `rgba(0,0,0,${Math.min(1, text.black)})`; c.fillRect(0, 0, W, H); }
  }
  return overlay;
}

/** Data URL of the current frame (call right after step()). */
export function still(type = 'image/jpeg', quality = 0.92, text = null) { return compose(text).toDataURL(type, quality); }

/**
 * Renders a video offline with WebCodecs and muxes it to MP4 (H.264).
 * @param {{fps?, seconds, bitrate?, shot(t: number, frame: number): ({title, sub, alpha, vignette}|void)}} plan
 *   shot() positions the camera and world for time t and may return title text for that frame.
 */
export async function record({ fps = 30, seconds, bitrate = 6e6, shot, onProgress }) {
  const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm');
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory' });
  let err = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { err = e; } });
  const codec = W * H > 1280 * 720 ? 'avc1.640028' : 'avc1.64001f';
  const cfg = { codec, width: W, height: H, bitrate, framerate: fps, latencyMode: 'quality' };
  const ok = await VideoEncoder.isConfigSupported(cfg);
  if (!ok.supported) throw new Error(`encoder does not support ${codec}`);
  enc.configure(cfg);
  const frames = Math.round(seconds * fps);
  for (let f = 0; f < frames; f++) {
    if (err) throw err;
    const text = shot(f / fps, f);
    step(1, fps);
    const vf = new VideoFrame(compose(text), { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
    enc.encode(vf, { keyFrame: f % (fps * 2) === 0 });
    vf.close();
    if (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    if (f % 30 === 0) { onProgress?.(f / frames); await new Promise((r) => setTimeout(r, 0)); }
  }
  await enc.flush();
  muxer.finalize();
  return new Uint8Array(target.buffer);
}

/** Base64 of bytes (chunked so large videos don't overflow the call stack). */
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
