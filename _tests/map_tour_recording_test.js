const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('series resources and the timeline are colocated with the page', () => {
  const dir = path.join(__dirname, '../series/lich-su-viet-nam');
  const timeline = JSON.parse(fs.readFileSync(path.join(dir, 'tour.json'), 'utf8'));
  for (const name of ['index.md', 'cover.jpg', 'lich-su-viet-nam.mp3']) {
    assert.ok(fs.statSync(path.join(dir, name)).size > 0);
  }
  assert.equal(timeline.cues[0].start, 0);
  assert.equal(timeline.alignment, 'estimated');
  const stops = timeline.cues.filter((cue) => cue.type === 'stop');
  assert.equal(stops.length, 9);
  assert.equal(new Set(stops.map((cue) => cue.post)).size, 9);
  timeline.cues.forEach((cue, i) => {
    assert.ok(cue.start >= 0 && cue.start < timeline.duration);
    if (i) assert.ok(cue.start > timeline.cues[i - 1].start);
  });
});

function setup(overrides = {}) {
  function element() {
    return {
      hidden: false, dataset: {}, textContent: '', innerHTML: '', title: '', handlers: {},
      setAttribute() {},
      addEventListener(name, fn) { this.handlers[name] = fn; }
    };
  }
  const controls = new Map();
  const bar = element();
  bar.querySelector = (selector) => {
    if (!controls.has(selector)) controls.set(selector, element());
    return controls.get(selector);
  };
  const button = element();
  const timers = new Map();
  let timerId = 0;
  const audio = [];
  const opened = [];
  class Audio {
    constructor() { this.paused = true; this.currentTime = 0; audio.push(this); }
    play() { this.paused = false; if (this.onplaying) this.onplaying(); return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const sandbox = {
    Audio, console, AbortController,
    document: {
      getElementById: (id) => id === 'map-play-btn' ? button : bar,
      addEventListener() {}
    },
    navigator: {},
    L: { DomEvent: { disableClickPropagation() {} }, latLngBounds: (points) => points },
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearInterval: (id) => timers.delete(id)
  };
  sandbox.window = { addEventListener() {}, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/map-tour.js'), 'utf8'), sandbox);
  const seq = ['/post/one/', '/post/two/'].map((id) => ({
    d: { id, title: id }, marker: { getLatLng: () => [0, 0] }
  }));
  const config = {
    lang: 'vi', recordedTour: { audio: '/blog/assets/audio/history.mp3', timeline: {
      series: 'Lịch sử Việt Nam', lang: 'vi', duration: 30,
      cues: [
        { start: 0, type: 'intro', title: 'Intro' },
        { start: 5, type: 'stop', post: '/post/one/' },
        { start: 15, type: 'stop', post: '/post/two/' },
        { start: 25, type: 'outro', title: 'Outro' }
      ]
    } }
  };
  const controller = sandbox.window.MapTour.init({
    map: { removeLayer() {}, fitBounds() {}, flyToBounds() {}, setView() {}, flyTo() {}, getZoom: () => 6 },
    entries: seq, openQuickview: (d) => opened.push(d.id),
    tx: (key) => key, licon: (key) => key,
    seriesName: () => 'Lịch sử Việt Nam', cfg: config,
    reducedMotion: true, store: { get: (_, fallback) => fallback, set() {} },
    ...overrides
  });
  function click(act) {
    const btn = bar.querySelector(`[data-act="${act}"]`);
    btn.dataset.act = act;
    bar.handlers.click({ target: { closest: () => btn } });
  }
  return { controller, audio, opened, timers, click, controls, config, sandbox };
}

test('loads the colocated timeline before starting the recording', async () => {
  const h = setup();
  const timeline = h.config.recordedTour.timeline;
  Object.assign(h.config.recordedTour, {
    timelineUrl: '/blog/series/lich-su-viet-nam/tour.json',
    series: timeline.series, lang: timeline.lang
  });
  delete h.config.recordedTour.timeline;
  h.sandbox.fetch = async (url) => {
    assert.equal(url, '/blog/series/lich-su-viet-nam/tour.json');
    return { ok: true, json: async () => timeline };
  };
  h.controller.start();
  await new Promise(setImmediate);
  assert.equal(h.audio.length, 1);
  h.controller.stop();
  assert.equal(h.timers.size, 0);
});

test('stopping while the timeline loads never starts stale audio', async () => {
  const h = setup();
  const timeline = h.config.recordedTour.timeline;
  Object.assign(h.config.recordedTour, { timelineUrl: '/tour.json', series: timeline.series, lang: timeline.lang });
  delete h.config.recordedTour.timeline;
  let respond;
  h.sandbox.fetch = () => new Promise((resolve) => { respond = resolve; });
  h.controller.start();
  h.controller.stop();
  respond({ ok: true, json: async () => timeline });
  await new Promise(setImmediate);
  assert.equal(h.audio.length, 0);
  assert.equal(h.timers.size, 0);
});

test('plays one continuous recording, syncs pins, and ends with the audio', async () => {
  const h = setup();
  h.controller.start();
  assert.equal(h.audio.length, 1);
  const a = h.audio[0];
  assert.equal(a.src, '/blog/assets/audio/history.mp3');
  assert.deepEqual(h.opened, []);
  a.currentTime = 6; a.ontimeupdate();
  a.currentTime = 10; a.ontimeupdate();
  a.currentTime = 16; a.ontimeupdate();
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  a.onended();
  await Promise.resolve();
  assert.equal(h.controller.isOn(), false);
  assert.equal(h.timers.size, 0);
});

test('next seeks within the recording; pause and mute do not end it', () => {
  const h = setup();
  h.controller.start();
  const a = h.audio[0];
  h.click('next');
  assert.equal(a.currentTime, 5);
  h.click('pause');
  assert.equal(a.paused, true);
  h.click('mute');
  assert.equal(a.muted, true);
  assert.equal(h.controller.isOn(), true);
  assert.equal(typeof a.ontimeupdate, 'function');
  h.click('next');
  assert.equal(a.currentTime, 15);
  assert.equal(a.paused, true);
  h.click('pause');
  assert.equal(a.paused, false);
  h.controller.stop();
  assert.equal(h.timers.size, 0);
});

test('rapid stop/start cannot let the old tour stop the new recording', async () => {
  const h = setup();
  h.controller.start();
  h.controller.stop();
  h.controller.start();
  await Promise.resolve();
  assert.equal(h.controller.isOn(), true);
  assert.equal(h.audio[0].paused, false);
  h.controller.stop();
});

test('English pages and explicitly selected TTS do not use Vietnamese recording', () => {
  for (const overrides of [
    { cfg: { lang: 'en' } },
    { store: { get: (key, fallback) => key === 'map-voice' ? 'tts' : fallback, set() {} } }
  ]) {
    const h = setup(overrides);
    h.controller.start();
    assert.equal(h.audio.length, 0);
    h.controller.stop();
  }
});

test('invalid or incomplete cue sets fall back instead of playing unrelated audio', () => {
  for (const change of [
    (h) => { h.config.recordedTour.timeline.cues[2].post = '/missing/'; },
    (h) => { h.config.recordedTour.timeline.cues[2].start = 2; }
  ]) {
    const h = setup();
    change(h);
    h.controller.start();
    assert.equal(h.audio.length, 0);
    h.controller.stop();
  }
});
