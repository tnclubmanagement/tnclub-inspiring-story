// Thời tiết trên quick view bản đồ: nhãn (icon + nhiệt độ, mô tả, gió) và
// hiệu ứng minh hoạ trên ảnh. Tách khỏi site-map.js; CSS ở map-weather.css.
// Dùng: var w = MapWeather.create({ badge, fx, tx }); w.show(place); w.clear();
(function (root) {
  // Thời tiết hiện tại qua Open-Meteo (miễn phí, không cần API key).
  // Cache localStorage TTL 6 giờ theo tọa độ làm tròn để giảm số lần gọi;
  // chỉ áp dụng kết quả mới nhất.
  var WX_LS = 'map-weather-v3';
  var WX_TTL = 6 * 60 * 60 * 1000;
  var WX_LABEL = {
    clear: ['wx_clear', 'Trời quang'], partly: ['wx_partly', 'Ít mây'], cloudy: ['wx_cloudy', 'Nhiều mây'],
    fog: ['wx_fog', 'Sương mù'], drizzle: ['wx_drizzle', 'Mưa phùn'], rain: ['wx_rain', 'Mưa'],
    snow: ['wx_snow', 'Tuyết'], storm: ['wx_storm', 'Giông bão']
  };
  // Icon Lucide — id <symbol> trong _includes/lucide-map.html
  var WX_ICON = {
    clear: 'l-sun', partly: 'l-cloud-sun', cloudy: 'l-cloud', fog: 'l-cloud-fog',
    drizzle: 'l-cloud-drizzle', rain: 'l-cloud-rain', snow: 'l-snowflake', storm: 'l-cloud-lightning'
  };
  var WX_NIGHT_ICON = { clear: 'l-moon', partly: 'l-cloud-moon' };
  // Hình minh hoạ chạy qua ảnh theo loại thời tiết: mặt trời/trăng, mây
  // (trôi ngang hoặc mây đen lơ lửng khi mưa), tia sét khi giông.
  var WX_PARTS = {
    clear: ['sun'], partly: ['sun', 'cloud'], cloudy: ['cloud', 'cloud', 'cloud'], fog: [],
    drizzle: ['rain-cloud', 'rain-cloud'], rain: ['rain-cloud', 'rain-cloud', 'rain-cloud'],
    storm: ['rain-cloud', 'rain-cloud', 'bolt'], snow: ['rain-cloud', 'rain-cloud']
  };
  // Mặt trời và mây vẽ bằng CSS (.wx-sun / .wx-cloud), còn lại dùng icon Lucide
  var WX_PART_ICON = { moon: 'l-moon', bolt: 'l-zap', wind: 'l-leaf' };
  var WX_WINDY = 20; // km/h — từ mức này thêm lá bay ngang (gió)

  function kindFromCode(code) {
    if (code === 0) return 'clear';
    if (code <= 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return 'drizzle';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    return '';
  }

  // Kế hoạch hiệu ứng (thuần, không đụng DOM): `kind` cho data-wx của lớp
  // pseudo-element, `parts` là danh sách hình minh hoạ cần tạo.
  // Ban đêm thay mặt trời bằng mặt trăng và bỏ vệt nắng (clear/partly).
  function fxPlan(wx) {
    var night = wx.day === false;
    var kind = night && (wx.kind === 'clear' || wx.kind === 'partly') ? 'night' : wx.kind || '';
    var parts = (WX_PARTS[wx.kind] || []).map(function (p) { return night && p === 'sun' ? 'moon' : p; });
    if (wx.wind >= WX_WINDY) parts = parts.concat(['wind', 'wind', 'wind']);
    return { kind: kind, parts: parts };
  }

  function badgeIcon(wx) {
    return (wx.day === false && WX_NIGHT_ICON[wx.kind]) || WX_ICON[wx.kind] || '';
  }

  function store() {
    return SiteStorage.getJSON(WX_LS, {});
  }
  function cacheGet(key) {
    var entry = store()[key];
    return entry && (Date.now() - entry.t < WX_TTL) ? entry.v : null;
  }
  function cacheSet(key, value) {
    var s = store();
    s[key] = { t: Date.now(), v: value };
    SiteStorage.setJSON(WX_LS, s);
  }

  // Âm thanh môi trường tổng hợp bằng Web Audio (không cần file mp3):
  // mưa/phùn = noise qua bandpass, gió/tuyết/mây/sương = noise lowpass
  // điều chế chậm, giông = mưa + sấm trầm, ngày quang thêm tiếng chim.
  var WX_VOL = 0.16;
  // Âm thanh chạy một đoạn rồi tự fade-out, không loop vô hạn — cùng
  // tinh thần hiệu ứng hình ảnh "chạy 1 lần" của site.
  var WX_SOUND_MS = 6000;
  var actx = null, master = null, liveNodes = [], birdTimer = null, fadeTimer = null;

  function audioCtx() {
    if (!actx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
      master = actx.createGain();
      master.gain.value = 0;
      master.connect(actx.destination);
    }
    return actx;
  }

  function noiseSrc() {
    var buf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    var src = actx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    return src;
  }

  // Một lớp noise: source → bộ lọc → gain (có thể LFO biên độ) → master.
  function noiseLayer(type, freq, q, gain, lfoRate, lfoDepth) {
    var src = noiseSrc();
    var filter = actx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    var g = actx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    if (lfoRate) {
      var lfo = actx.createOscillator();
      var lg = actx.createGain();
      lfo.frequency.value = lfoRate;
      lg.gain.value = lfoDepth || 0;
      lfo.connect(lg);
      lg.connect(g.gain);
      lfo.start();
      liveNodes.push(lfo);
    }
    src.start();
    liveNodes.push(src);
  }

  // Tiếng chim nhỏ: vài nốt glissando ngắn, hẹn ngẫu nhiên lại.
  function chirp() {
    if (!actx || !liveNodes.length) return;
    var t = actx.currentTime;
    var osc = actx.createOscillator();
    var g = actx.createGain();
    var f = 2400 + Math.random() * 1800;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * (1.2 + Math.random() * 0.6), t + 0.09);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(WX_VOL * 0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.16);
    birdTimer = setTimeout(chirp, 1200 + Math.random() * 3500);
  }

  function ambientPlan(wx) {
    var windy = wx.wind >= WX_WINDY;
    var wind = windy ? 0.5 : 1;
    switch (wx.kind) {
      case 'rain':
        return function () {
          noiseLayer('bandpass', 1400, 0.6, 1.0);
          noiseLayer('lowpass', 380, 0.4, 0.25);
        };
      case 'drizzle':
        return function () { noiseLayer('bandpass', 1900, 0.7, 0.55); };
      case 'storm':
        return function () {
          noiseLayer('bandpass', 1300, 0.6, 0.8);
          noiseLayer('lowpass', 120, 0.8, 0.5, 0.07, 0.35);
        };
      case 'snow': case 'cloudy': case 'fog':
        return function () { noiseLayer('lowpass', 480, 0.5, 0.45 * wind, 0.11, 0.2); };
      case 'partly':
        return function () {
          noiseLayer('lowpass', 520, 0.5, 0.28 * wind, 0.13, 0.15);
          if (wx.day !== false) chirp();
        };
      case 'clear':
        return function () {
          noiseLayer('lowpass', 560, 0.5, (wx.day === false ? 0.15 : 0.22) * wind, 0.15, 0.12);
          if (wx.day !== false) chirp();
        };
      default: return null;
    }
  }

  function ambientStop() {
    clearTimeout(birdTimer);
    clearTimeout(fadeTimer);
    birdTimer = null;
    if (!master) return;
    var nodes = liveNodes;
    liveNodes = [];
    if (!nodes.length) return;
    master.gain.cancelScheduledValues(actx.currentTime);
    master.gain.setTargetAtTime(0, actx.currentTime, 0.15);
    setTimeout(function () {
      nodes.forEach(function (n) { try { n.stop(); } catch (e) {} });
    }, 500);
  }

  function ambientStart(wx) {
    var build = ambientPlan(wx);
    if (!build || !audioCtx()) return;
    ambientStop();
    if (actx.resume) actx.resume();
    build();
    master.gain.cancelScheduledValues(actx.currentTime);
    master.gain.setTargetAtTime(WX_VOL, actx.currentTime, 0.4);
    fadeTimer = setTimeout(ambientStop, WX_SOUND_MS);
  }

  var inflight = {};
  function fetchWeather(d, key) {
    if (!inflight[key]) {
      inflight[key] = fetch('https://api.open-meteo.com/v1/forecast?latitude=' + d.lat +
            '&longitude=' + d.lng + '&current=temperature_2m,weather_code,wind_speed_10m,is_day')
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var c = j.current;
          if (!c) return null;
          var wx = {
            text: [Math.round(c.temperature_2m) + '°C', Math.round(c.wind_speed_10m) + ' km/h'],
            kind: kindFromCode(c.weather_code),
            wind: Math.round(c.wind_speed_10m),
            day: c.is_day !== 0
          };
          cacheSet(key, wx);
          return wx;
        })
        .catch(function () { return null; })
        .then(function (wx) { delete inflight[key]; return wx; });
    }
    return inflight[key];
  }

  function create(opts) {
    var badge = opts.badge, fx = opts.fx;
    var tx = opts.tx || function (k, d) { return d; };
    var seq = 0;
    var placeName = '';
    var soundOn = !!opts.sound;
    var lastWx = null;

    // Hiệu ứng chạy 1 lần mỗi lần mở, không loop.
    function play(wx) {
      if (!fx) return;
      fx.classList.remove('is-on');
      fx.replaceChildren();
      var plan = fxPlan(wx);
      if (!plan.kind && !plan.parts.length) return;
      var seen = {};
      plan.parts.forEach(function (p) {
        var n = seen[p] = (seen[p] || 0) + 1;
        var el = document.createElement('i');
        el.className = 'wx-part wx-' + p + ' wx-n' + n;
        if (WX_PART_ICON[p]) {
          el.innerHTML = '<svg class="licon" aria-hidden="true"><use href="#' + WX_PART_ICON[p] + '"/></svg>';
        }
        fx.appendChild(el);
      });
      fx.dataset.wx = plan.kind;
      void fx.offsetWidth;
      fx.classList.add('is-on');
    }

    function render(wx) {
      var label = WX_LABEL[wx.kind];
      var icon = badgeIcon(wx);
      var parts = wx.text.slice();
      if (label) parts.splice(1, 0, tx(label[0], label[1]));
      if (placeName) parts.unshift(placeName);
      badge.replaceChildren();
      if (icon) {
        var ic = document.createElement('span');
        ic.innerHTML = '<svg class="licon" aria-hidden="true"><use href="#' + icon + '"/></svg>';
        ic.setAttribute('aria-hidden', 'true');
        badge.append(ic, ' ');
      }
      badge.append(parts.join(' · '));
      badge.hidden = false;
      lastWx = wx;
      play(wx);
      if (soundOn) ambientStart(wx);
    }

    // Ẩn nhãn, dừng hiệu ứng và bỏ kết quả của lần tải đang chờ.
    function clear() {
      seq++;
      placeName = '';
      badge.hidden = true;
      badge.textContent = '';
      if (fx) fx.classList.remove('is-on');
      lastWx = null;
      ambientStop();
    }

    function show(d) {
      clear();
      var mySeq = seq;
      placeName = d.name || '';
      badge.href = 'https://www.windy.com/' + d.lat.toFixed(3) + '/' + d.lng.toFixed(3);
      var key = d.lat.toFixed(2) + ',' + d.lng.toFixed(2);
      var apply = function (wx) {
        if (mySeq === seq && wx && wx.text) render(wx);
      };
      var cached = cacheGet(key);
      if (cached) apply(cached);
      else fetchWeather(d, key).then(apply);
    }

    // Bật/tắt âm thanh từ panel cài đặt — áp ngay: tắt là ngắt luôn,
    // bật lại thì phát tiếp nếu quick view đang hiện thời tiết.
    function setSound(on) {
      soundOn = !!on;
      if (soundOn) { if (lastWx) ambientStart(lastWx); }
      else ambientStop();
    }

    return { show: show, clear: clear, setSound: setSound };
  }

  var api = { create: create, kindFromCode: kindFromCode, fxPlan: fxPlan, badgeIcon: badgeIcon, WINDY: WX_WINDY };
  root.MapWeather = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
