/*
Canvas-overlay mode: hides the real <video> (opacity: 0) but keeps it playing,
and renders frames to a <canvas> on top.

This is the only practical way to avoid seeing a 1-frame white flash, because you can
compute inversion for the current frame and draw that same frame already inverted.

Key ideas:
- video stays running (audio, buffering, timing).
- video is invisible (opacity: 0), but still clickable.
- canvas is visible and has pointer-events: none (so YouTube controls still work).
- per decoded frame:
    1) sample tiny 64x36 for brightness
    2) decide invert
    3) draw the same frame to the big canvas

Drop this as your content.js.




// The end of the script. Keep it simple, keep it last.
// See https://chatgpt.com/c/696dbb4b-1c44-8322-8908-6b8cabd8a025

*/

let isVideoInverted = true;
let thresholdBrightness = 450; // 0..765 (avg SumRGB)
let currentZoomPercentage = 100;

let video = null;
let player = null;
let overlay = null;          // visible canvas
let overlayCtx = null;

let sampleCanvas = null;     // tiny sampling canvas
let sampleCtx = null;

const SAMPLE_W = 64;
const SAMPLE_H = 36;

let vfcHandle = 0;
let rafHandle = 0;

const perf = {
  frames: 0,
  draws: 0,
  lastAvg: null,
  lastInvert: null,
  avgMs: 0,
  errors: 0,
  lastError: null,
};

function findVideo() {
  return document.querySelector('.html5-video-player video') || document.querySelector('video');
}

function findPlayerRoot() {
  // YouTube player wrapper that is positioned; good place to append overlay
  return document.querySelector('.html5-video-player');
}

function ensureCanvases() {
  if (!sampleCanvas) {
    sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = SAMPLE_W;
    sampleCanvas.height = SAMPLE_H;
    sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  }

  if (!overlay) {
    overlay = document.createElement('canvas');
    overlay.style.position = 'absolute';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100%';
    overlay.style.height = '100%';
    overlay.style.pointerEvents = 'none';
    overlay.style.transformOrigin = 'center center';
    overlay.style.zIndex = '2';

    overlayCtx = overlay.getContext('2d', { alpha: false, desynchronized: true });
  }
}

function attachOverlay() {
  if (!player) return;
  if (overlay && overlay.parentElement === player) return;

  // Ensure player is positioned so absolute overlay works.
  const cs = getComputedStyle(player);
  if (cs.position === 'static') {
    player.style.position = 'relative';
  }

  player.appendChild(overlay);
}

function resizeOverlayToPlayer() {
  if (!player || !overlay || !overlayCtx) return;

  const rect = player.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));

  const targetW = Math.max(1, Math.round(w * dpr));
  const targetH = Math.max(1, Math.round(h * dpr));

  if (overlay.width !== targetW || overlay.height !== targetH) {
    overlay.width = targetW;
    overlay.height = targetH;
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0); // draw in CSS pixels
  }

  // Apply zoom to the overlay (video is hidden)
  overlay.style.transform = `scale(${currentZoomPercentage / 100})`;
}

function hideRealVideo() {
  if (!video) return;
  // Keep it playing, just invisible. Don't use display:none.
  video.style.opacity = '0';
  video.style.filter = 'none';
}

function unhideRealVideo() {
  if (!video) return;
  video.style.opacity = '';
}

function computeMetricsFromTiny() {
  const data = sampleCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
  const pixels = data.length / 4;

  let rSum = 0, gSum = 0, bSum = 0;
  let maxSum = 0;

  const VERY_BRIGHT_SUM = 720;
  let brightCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    rSum += r;
    gSum += g;
    bSum += b;

    const sum = r + g + b;
    if (sum > maxSum) maxSum = sum;
    if (sum >= VERY_BRIGHT_SUM) brightCount++;
  }

  const rAvg = Math.round(rSum / pixels);
  const gAvg = Math.round(gSum / pixels);
  const bAvg = Math.round(bSum / pixels);

  return {
    avgSum: rAvg + gAvg + bAvg,
    maxSum,
    brightRatio: brightCount / pixels,
  };
}

function shouldInvert(metrics) {
  // Hysteresis + peak/ratio triggers
  const OFF_HYST = 30;

  const peakOn = Math.min(765, thresholdBrightness + 220);
  const peakOff = Math.max(0, peakOn - 40);

  const ratioOn = 0.08;
  const ratioOff = 0.04;

  const currentlyOn = perf.lastInvert === true;

  if (!currentlyOn) {
    return (
      metrics.avgSum > thresholdBrightness ||
      metrics.maxSum > peakOn ||
      metrics.brightRatio > ratioOn
    );
  }

  const offAvg = metrics.avgSum < (thresholdBrightness - OFF_HYST);
  const offPeak = metrics.maxSum < peakOff;
  const offRatio = metrics.brightRatio < ratioOff;

  return !(offAvg && offPeak && offRatio);
}

function drawFrame(now) {
  try {
    init();
    if (!video || !overlayCtx || video.paused || video.ended) return;

    resizeOverlayToPlayer();

    const t0 = performance.now();

    // 1) sample tiny
    sampleCtx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
    const metrics = computeMetricsFromTiny();

    const invertNow = isVideoInverted ? shouldInvert(metrics) : false;

    // 2) set canvas inversion BEFORE drawing the big frame
    // Using CSS filter on the overlay is simplest.
    overlay.style.filter = invertNow ? 'invert(100%)' : 'invert(0%)';

    // 3) draw full frame
    // Draw in CSS pixels: overlayCtx transform already maps correctly.
    const rect = player.getBoundingClientRect();
    overlayCtx.clearRect(0, 0, rect.width, rect.height);
    overlayCtx.drawImage(video, 0, 0, rect.width, rect.height);

    const t1 = performance.now();

    const dt = t1 - t0;
    perf.avgMs = perf.avgMs === 0 ? dt : (perf.avgMs * 0.9 + dt * 0.1);

    perf.frames++;
    perf.draws++;
    perf.lastAvg = metrics.avgSum;
    perf.lastInvert = invertNow;

  } catch (err) {
    perf.errors++;
    perf.lastError = String(err?.message || err);
    console.warn('[overlay-invert] drawFrame failed:', err);
  }
}

function onVideoFrame(now, meta) {
  drawFrame(now);
  if (video && typeof video.requestVideoFrameCallback === 'function') {
    vfcHandle = video.requestVideoFrameCallback(onVideoFrame);
  }
}

function start() {
  stop();
  init();
  if (!video) return;

  if (typeof video.requestVideoFrameCallback === 'function') {
    vfcHandle = video.requestVideoFrameCallback(onVideoFrame);
    console.log('[overlay-invert] using requestVideoFrameCallback');
  } else {
    const loop = (t) => {
      rafHandle = requestAnimationFrame(loop);
      drawFrame(t);
    };
    rafHandle = requestAnimationFrame(loop);
    console.log('[overlay-invert] using requestAnimationFrame');
  }
}

function stop() {
  if (rafHandle) {
    cancelAnimationFrame(rafHandle);
    rafHandle = 0;
  }
  if (vfcHandle && video && typeof video.cancelVideoFrameCallback === 'function') {
    try { video.cancelVideoFrameCallback(vfcHandle); } catch (_) {}
  }
  vfcHandle = 0;
}

function init() {
  const newPlayer = findPlayerRoot();
  const newVideo = findVideo();

  if (!newPlayer || !newVideo) return;

  const changed = (newVideo !== video) || (newPlayer !== player);

  player = newPlayer;
  video = newVideo;

  ensureCanvases();
  attachOverlay();
  hideRealVideo();

  if (changed) {
    // Re-size on any swap
    resizeOverlayToPlayer();

    // Keep it robust to YouTube replacing elements
    video.addEventListener('play', () => start(), { passive: true });
    video.addEventListener('pause', () => drawFrame(performance.now()), { passive: true });
    video.addEventListener('ended', () => stop(), { passive: true });
  }
}

// ---- Chrome messaging ----
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.zoom !== undefined) {
    currentZoomPercentage = message.zoom;
    resizeOverlayToPlayer();
  }

  if (message.invert !== undefined) {
    isVideoInverted = message.invert;
    // If user disables invert, remove filter immediately
    if (overlay) overlay.style.filter = 'invert(0%)';
  }

  if (message.brightness !== undefined) {
    thresholdBrightness = parseInt(message.brightness, 10);
    console.log('[overlay-invert] thresholdBrightness:', thresholdBrightness);
  }

  if (message.getPerformanceStats !== undefined) {
    sendResponse({
      performanceStats: perf,
      systemActive: Boolean(video && overlay),
      thresholdBrightness,
      zoom: currentZoomPercentage,
    });
  }

  return true;
});

// ---- Boot + YouTube SPA navigation ----
(function boot() {
  // Start quickly
  const poll = setInterval(() => {
    init();
    if (video && player) {
      clearInterval(poll);
      start();
    }
  }, 250);

  // Re-hook after navigation
  document.addEventListener('yt-navigate-finish', () => {
    stop();
    // Let DOM settle a bit
    setTimeout(() => {
      // If you want to restore normal video for some reason, call unhideRealVideo()
      init();
      start();
    }, 200);
  });

  // Resize handling
  window.addEventListener('resize', () => resizeOverlayToPlayer(), { passive: true });
})();



// The end of the script. Keep it simple, keep it last.
// See https://chatgpt.com/c/696dbb4b-1c44-8322-8908-6b8cabd8a025
