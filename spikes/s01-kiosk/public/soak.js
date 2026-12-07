// S-01 soak page. Generates mirror-like load and posts a heartbeat to the collector every 10 s.
const HEARTBEAT_MS = 10_000;
const session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const startedAt = performance.now();

let frames = 0;
let longTasks = 0;
let errors = 0;
let errorMessages = [];

window.addEventListener('error', (e) => {
  errors++;
  errorMessages.push(e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  errors++;
  errorMessages.push(String(e.reason));
});
try {
  new PerformanceObserver((list) => (longTasks += list.getEntries().length)).observe({
    type: 'longtask',
    buffered: false,
  });
} catch {
  // longtask is Chromium-only; leave the count at 0 elsewhere.
}

// Clock: one DOM write per second.
const clock = document.getElementById('clock');
setInterval(() => (clock.textContent = new Date().toLocaleTimeString()), 1000);

// "News" rotation: rebuild 20 nodes every 15 s to exercise layout and garbage collection.
const news = document.getElementById('news');
let round = 0;
function rotateNews() {
  round++;
  news.replaceChildren(
    ...Array.from({ length: 20 }, (_, i) => {
      const li = document.createElement('li');
      li.textContent = `Headline ${round}.${i}: ${'lorem ipsum dolor sit amet '.repeat(1 + (i % 4))}`;
      li.style.animationDelay = `${(i % 10) * 0.5}s`;
      return li;
    }),
  );
}
rotateNews();
setInterval(rotateNews, 15_000);

// Canvas animation for a continuous frame load (and the FPS measurement).
const canvas = document.getElementById('orbit');
const ctx = canvas.getContext('2d');
function frame(t) {
  frames++;
  ctx.clearRect(0, 0, 400, 400);
  ctx.strokeStyle = '#444';
  ctx.beginPath();
  ctx.arc(200, 200, 150, 0, Math.PI * 2);
  ctx.stroke();
  const a = t / 2000;
  ctx.fillStyle = '#ddd';
  ctx.beginPath();
  ctx.arc(200 + Math.cos(a) * 150, 200 + Math.sin(a) * 150, 10, 0, Math.PI * 2);
  ctx.fill();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Optional looping muted YouTube video: ?youtube=VIDEO_ID
const videoId = new URLSearchParams(location.search).get('youtube');
if (videoId && /^[\w-]{6,20}$/.test(videoId)) {
  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0`;
  iframe.allow = 'autoplay; encrypted-media';
  iframe.style.cssText = 'width:100%;height:100%;border:0';
  document.getElementById('video').append(iframe);
}

// Heartbeat.
let lastBeat = performance.now();
const stats = document.getElementById('stats');
async function beat() {
  const now = performance.now();
  const fps = Math.round((frames * 1000) / (now - lastBeat));
  frames = 0;
  lastBeat = now;
  // performance.memory is non-standard but present in Chromium, the only browser we target.
  const mem = performance.memory;
  const body = {
    session,
    uptimeSec: Math.round((now - startedAt) / 1000),
    heapMb: mem ? Math.round((mem.usedJSHeapSize / 1048576) * 10) / 10 : null,
    fps,
    longTasks,
    errors,
    errorMessages,
    userAgent: navigator.userAgent,
    screen: `${screen.width}x${screen.height}@${devicePixelRatio}`,
  };
  longTasks = 0;
  errors = 0;
  errorMessages = [];
  stats.textContent = `session ${session} · up ${body.uptimeSec} s · heap ${body.heapMb ?? '?'} MB · ${fps} fps · ${body.screen}`;
  try {
    await fetch('/heartbeat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    stats.textContent += ' · collector unreachable';
  }
}
setInterval(beat, HEARTBEAT_MS);
