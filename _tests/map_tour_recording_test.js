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
  assert.deepEqual(timeline.cues.filter((cue) => cue.archive || cue.type === 'archive').map((cue) => cue.post), [
    '/post/lich-su-2-thang-9-1945/', '/post/lich-su-30-thang-4-1975/'
  ]);
  assert.equal(new Set(stops.map((cue) => cue.post)).size, 9);
  timeline.cues.forEach((cue, i) => {
    assert.ok(cue.start >= 0 && cue.start < timeline.duration);
    if (i) assert.ok(cue.start > timeline.cues[i - 1].start);
  });
});

test('peace timeline covers twelve unique stops and three archive clips', () => {
  const dir = path.join(__dirname, '../series/hoa-binh-khong-de-co');
  const timeline = JSON.parse(fs.readFileSync(path.join(dir, 'tour.json'), 'utf8'));
  assert.equal(timeline.series, 'Hòa bình không dễ có');
  assert.equal(timeline.lang, 'vi');
  assert.equal(timeline.cues[0].start, 0);
  assert.equal(timeline.cues[0].type, 'intro');
  assert.ok(fs.statSync(path.join(dir, 'hoa-binh-khong-de-co.mp3')).size > 0);
  const stops = timeline.cues.filter((cue) => cue.type === 'stop');
  assert.equal(stops.length, 12);
  assert.equal(new Set(stops.map((cue) => cue.post)).size, 12);
  assert.deepEqual(stops.filter((cue) => cue.archive).map((cue) => cue.post), [
    '/post/hoa-binh-khong-de-co-02-tay-tien/',
    '/post/hoa-binh-khong-de-co-05-mau-than-o-hue/',
    '/post/hoa-binh-khong-de-co-04-ha-noi-12-ngay-dem/'
  ]);
  timeline.cues.forEach((cue, i) => {
    assert.ok(cue.start >= 0 && cue.start < timeline.duration);
    if (i) assert.ok(cue.start > timeline.cues[i - 1].start);
  });
});

test('selects the recording for the active series without replacing the history recording', () => {
  const h = setup({ seriesName: () => 'Hòa bình không dễ có' });
  h.config.recordedTours = [{
    audio: '/blog/series/hoa-binh-khong-de-co/hoa-binh-khong-de-co.mp3',
    timeline: { ...h.config.recordedTour.timeline, series: 'Hòa bình không dễ có' }
  }];
  h.controller.start();
  assert.equal(h.audio[0].src, h.config.recordedTours[0].audio);
  assert.equal(h.config.recordedTour.timeline.series, 'Lịch sử Việt Nam');
  h.controller.stop();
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
    constructor() { this.paused = true; this.currentTime = 0; this.readyState = 1; audio.push(this); }
    set src(value) { this._src = value; this.currentTime = 0; }
    get src() { return this._src; }
    play() {
      if (overrides.blockNewAudio && audio.indexOf(this) > 0) {
        return Promise.reject(Object.assign(new Error('User gesture required'), { name: 'NotAllowedError' }));
      }
      this.paused = false;
      if (this.onplaying) this.onplaying();
      return Promise.resolve();
    }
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
  return { controller, audio, opened, timers, click, controls, config, sandbox, seq };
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

for (const reducedMotion of [false, true]) {
  test(`recorded tour keeps quick view visible after map zoom (reduced motion: ${reducedMotion})`, () => {
    let visible = false;
    let moves = 0;
    const zoomStart = () => { visible = false; moves++; };
    const h = setup({
      reducedMotion,
      map: {
        removeLayer() {}, fitBounds: zoomStart, flyToBounds: zoomStart,
        setView: zoomStart, flyTo: zoomStart, getZoom: () => 3
      },
      openQuickview: () => { visible = true; }
    });
    h.controller.start();
    for (const time of [6, 16]) {
      const before = moves;
      h.audio[0].currentTime = time;
      h.audio[0].ontimeupdate();
      assert.ok(moves > before);
      assert.equal(visible, true);
    }
    h.controller.stop();
  });
}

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

function withArchive(h, cueIndex = 1) {
  h.config.recordedTour.timeline.cues[cueIndex].archive = true;
  h.seq[cueIndex - 1].d.tourAudio = '/blog/posts/archive-' + cueIndex + '.mp3';
  return h;
}

test('mobile policy allowing only the original audio element still plays both archives', async () => {
  const h = withArchive(withArchive(setup({ blockNewAudio: true })), 2);
  h.controller.start();
  const player = h.audio[0];
  player.currentTime = 6; player.ontimeupdate();
  player.currentTime = 15.2; player.ontimeupdate();
  await Promise.resolve();
  assert.equal(player.src, '/blog/posts/archive-1.mp3');
  assert.equal(player.paused, false);
  player.onended();
  assert.equal(player.src, h.config.recordedTour.audio);
  assert.equal(player.currentTime, 15);
  player.currentTime = 25.1; player.ontimeupdate();
  await Promise.resolve();
  assert.equal(player.src, '/blog/posts/archive-2.mp3');
  player.onended();
  assert.equal(player.src, h.config.recordedTour.audio);
  assert.equal(player.currentTime, 25);
  assert.equal(h.audio.length, 1);
  h.controller.stop();
});

function advanceToArchive(h) {
  const a = h.audio[0];
  a.currentTime = 6; a.ontimeupdate();
  a.currentTime = 15.2; a.ontimeupdate();
  return h.audio[0];
}

test('inserts archival audio after narration, holds the pin, then resumes at the boundary', () => {
  const h = withArchive(setup());
  h.controller.start();
  const clip = advanceToArchive(h);
  const a = h.audio[0];
  assert.equal(h.audio.length, 1);
  assert.equal(clip, a);
  assert.equal(clip.src, '/blog/posts/archive-1.mp3');
  assert.equal(a.paused, false);
  assert.equal(a.currentTime, 0);
  assert.deepEqual(h.opened, ['/post/one/']);
  clip.onended();
  assert.equal(a.paused, false);
  assert.equal(a.src, h.config.recordedTour.audio);
  assert.equal(a.currentTime, 15);
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  a.ontimeupdate();
  assert.equal(h.audio.length, 1);
  h.controller.stop();
});

test('both configured stops insert their own archive once', () => {
  const h = withArchive(withArchive(setup()), 2);
  h.controller.start();
  advanceToArchive(h).onended();
  const a = h.audio[0];
  a.currentTime = 25.1; a.ontimeupdate();
  assert.equal(h.audio.length, 1);
  assert.equal(a.src, '/blog/posts/archive-2.mp3');
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  a.onended();
  assert.equal(a.paused, false);
  h.controller.stop();
});

test('pause, mute and next control the archive without overlapping narration', () => {
  const h = withArchive(setup());
  h.controller.start();
  const clip = advanceToArchive(h);
  h.click('pause');
  assert.equal(clip.paused, true);
  h.click('mute');
  assert.equal(clip.muted, true);
  h.click('pause');
  assert.equal(clip.paused, false);
  assert.equal(clip.src, '/blog/posts/archive-1.mp3');
  h.click('next');
  assert.equal(clip.src, h.config.recordedTour.audio);
  assert.equal(h.audio[0].paused, false);
  assert.equal(h.audio[0].muted, true);
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  h.controller.stop();
  assert.equal(h.timers.size, 0);
});

test('restores the narration timestamp only after metadata loads and respects pause', () => {
  const h = withArchive(setup());
  h.controller.start();
  const a = advanceToArchive(h);
  a.readyState = 0;
  h.click('pause');
  a.onended();
  assert.equal(a.src, h.config.recordedTour.audio);
  assert.equal(a.currentTime, 0);
  a.ontimeupdate();
  assert.deepEqual(h.opened, ['/post/one/']);
  a.readyState = 1;
  a.onloadedmetadata();
  assert.equal(a.currentTime, 15);
  assert.equal(a.paused, true);
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  h.click('pause');
  assert.equal(a.paused, false);
  h.controller.stop();
});

test('stopping while narration metadata loads prevents stale seeking and playback', () => {
  const h = withArchive(setup());
  h.controller.start();
  const a = advanceToArchive(h);
  a.readyState = 0;
  a.onended();
  const loaded = a.onloadedmetadata;
  h.controller.stop();
  loaded();
  assert.equal(a.currentTime, 0);
  assert.equal(a.paused, true);
  assert.equal(h.timers.size, 0);
});

test('archive failure resumes narration without TTS or stopping the tour', () => {
  const h = withArchive(setup());
  h.controller.start();
  advanceToArchive(h).onerror();
  assert.equal(h.audio[0].paused, false);
  assert.equal(h.controller.isOn(), true);
  assert.deepEqual(h.opened, ['/post/one/', '/post/two/']);
  h.controller.stop();
});

test('stopping during an archive prevents stale callbacks from restarting audio', async () => {
  const h = withArchive(setup());
  h.controller.start();
  const clip = advanceToArchive(h);
  const ended = clip.onended;
  h.controller.stop();
  ended();
  await Promise.resolve();
  assert.equal(h.audio[0].paused, true);
  assert.equal(clip.paused, true);
  assert.equal(h.timers.size, 0);
});

test('an explicit archive cue pauses and resumes at its own source timestamp', () => {
  const h = setup();
  h.seq[1].d.tourAudio = '/archive-1975.mp3';
  h.config.recordedTour.timeline.cues.splice(2, 0, { start: 14.5, type: 'archive', post: '/post/two/' });
  h.controller.start();
  const a = h.audio[0];
  a.currentTime = 6; a.ontimeupdate();
  a.currentTime = 14.6; a.ontimeupdate();
  const clip = h.audio[0];
  assert.equal(clip.src, '/archive-1975.mp3');
  assert.equal(a.paused, false);
  assert.equal(a.currentTime, 0);
  assert.equal(h.opened.at(-1), '/post/two/');
  clip.onended();
  assert.equal(a.paused, false);
  assert.equal(a.currentTime, 14.5);
  a.currentTime = 16; a.ontimeupdate();
  assert.equal(h.audio.length, 1);
  h.controller.stop();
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
