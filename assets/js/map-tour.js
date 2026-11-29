// Auto-play chuyên đề trên bản đồ (tách từ site-map.js): tour bay qua
// từng pin theo mốc thời gian tăng dần, mở quick view và đọc thuyết minh
// bằng Web Speech API (TTS) hoặc ghi âm thật (front matter tour_audio),
// có nhạc nền, nút pause/mute/skip/stop và phím tắt (Space/K/→/Esc +
// phím multimedia qua Media Session).
// Dùng: MapTour.init({ map, entries, openQuickview, tx, licon, seriesName })
// → { start, stop, isOn, playBtn }
(function (root) {
  function init(ctx) {
    var map = ctx.map;
    var entries = ctx.entries;
    var openQuickview = ctx.openQuickview;
    var tx = ctx.tx;
    var licon = ctx.licon;

    var playBtn = document.getElementById('map-play-btn');
    var tourBar = document.getElementById('map-tour-bar');
    L.DomEvent.disableClickPropagation(playBtn);
    L.DomEvent.disableClickPropagation(tourBar);
    var tourYearEl = tourBar.querySelector('.map-tour-year');
    var tourTitleEl = tourBar.querySelector('.map-tour-title');
    var tourSubEl = tourBar.querySelector('.map-tour-sub');
    var tourProgEl = tourBar.querySelector('.map-tour-progress');
    var pauseBtn = tourBar.querySelector('[data-act="pause"]');
    var muteBtn = tourBar.querySelector('[data-act="mute"]');
    var synth = window.speechSynthesis || null;
    var tour = { on: false, paused: false, muted: false, stopNow: false, skip: false, endSpeech: null };
    var musicBtn = tourBar.querySelector('[data-act="music"]');
    tour.musicOn = localStorage.getItem('inspiring-map-music') !== 'off';
    if (musicBtn) musicBtn.setAttribute('aria-checked', tour.musicOn ? 'true' : 'false');

    // Nhạc nền tour: 1 <audio> dùng chung, mỗi lần phát chọn ngẫu nhiên
    // 1 track trong cfg.music (piano Kevin MacLeod, CC BY — credit ở
    // cuối section map). Volume thấp cố định để lùi sau giọng TTS;
    // mute/pause của tour tác động luôn cả nhạc.
    var tourMusic = null;
    function musicStart() {
      var list = (window.__athleteMapConfig || {}).music || [];
      if (!list.length || !tour.musicOn) return;
      if (!tourMusic) tourMusic = new Audio();
      tourMusic.src = list[Math.floor(Math.random() * list.length)];
      tourMusic.loop = true;
      tourMusic.volume = 0.16;
      tourMusic.muted = tour.muted;
      try { tourMusic.play().catch(function () {}); } catch (e) {}
    }
    function musicStop() {
      if (!tourMusic) return;
      tourMusic.pause();
      tourMusic.currentTime = 0;
    }
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var isEn = (window.__athleteMapConfig || {}).lang !== (window.__athleteMapConfig || {}).defaultLang;

    // Chờ ms — dừng ngay khi stop, đóng băng khi pause.
    function tourSleep(ms) {
      return new Promise(function (resolve) {
        var left = ms, last = Date.now();
        var t = setInterval(function () {
          if (tour.stopNow || tour.skip) { clearInterval(t); resolve(); return; }
          var now = Date.now();
          if (!tour.paused) left -= now - last;
          last = now;
          if (left <= 0) { clearInterval(t); resolve(); }
        }, 120);
      });
    }

    // Đọc thuyết minh bằng Web Speech API; khi mute (hoặc trình duyệt
    // không có TTS) chờ theo độ dài câu. Resolve khi giọng đọc xong —
    // poll synth.speaking/pending thay vì timeout ước tính, vì nếu nhảy
    // sang bài tiếp trong khi giọng vẫn đang đọc thì màn hình sẽ đi
    // trước lời đọc một bài.
    function speak(text) {
      return new Promise(function (resolve) {
        if (!synth || tour.muted) {
          tourSleep(Math.min(Math.max(text.length * 85, 2600), 14000)).then(resolve);
          return;
        }
        var u = new SpeechSynthesisUtterance(text);
        u.lang = isEn ? 'en-US' : 'vi-VN';
        var prefix = u.lang.slice(0, 2);
        var voice = synth.getVoices().filter(function (v) {
          return v.lang && v.lang.slice(0, 2) === prefix;
        })[0];
        if (voice) u.voice = voice;
        var done = false;
        function fin() { if (!done) { done = true; clearInterval(t); tour.endSpeech = null; resolve(); } }
        tour.endSpeech = fin;
        u.onend = fin;
        u.onerror = fin;
        var started = false;
        u.onstart = function () { started = true; };
        var est = Math.min(Math.max(text.length * 90, 2500), 20000);
        var elapsed = 0, quiet = 0, lastResume = 0;
        var t = setInterval(function () {
          // Đóng băng đồng hồ khi pause: tránh hardTimeout nổ giữa chừng
          // và tránh resume() đè lên pause của user.
          if (tour.paused) return;
          elapsed += 500;
          if (tour.stopNow) { clearInterval(t); fin(); return; }
          if (synth.speaking || synth.pending) {
            quiet = 0;
          } else {
            // Voice chưa từng bắt đầu sau 4s → coi như lỗi, bỏ qua sớm
            // thay vì chờ hết est.
            if (!started && elapsed > 4000) { clearInterval(t); fin(); return; }
            // Đã quá thời lượng ước tính VÀ im lặng liên tục >=2s (4 tick)
            // mới coi là đọc xong — chống Chrome flap 'speaking' giữa câu
            // làm nhảy bài sớm trong khi giọng vẫn đang đọc.
            if (elapsed > est) {
              quiet++;
              if (quiet >= 4) { clearInterval(t); fin(); return; }
            }
          }
          if (elapsed > Math.max(60000, est * 5)) { clearInterval(t); fin(); return; }
          // Workaround lỗi Chrome cắt giọng sau ~15s với voice remote.
          if (elapsed - lastResume >= 10000 && synth.speaking) {
            lastResume = elapsed;
            try { synth.resume(); } catch (e) {}
          }
        }, 500);
        try { synth.speak(u); } catch (e) { fin(); }
      });
    }

    // Ghi âm thật (front matter tour_audio, vd bản đọc Tuyên ngôn Độc lập):
    // phát <audio> thay giọng TTS — pin có clip thì BẮT BUỘC phát hết clip
    // mới sang bài kế, không cho giọng bot chen vào hay nhảy sớm. Cắt mọi
    // TTS còn sót trước khi phát; chờ file load (canplay) rồi retry play
    // liên tục; chỉ khi file thật sự lỗi mới rơi về đọc TTS của fallbackText.
    // Pause/mute/skip/stop tác động như TTS; khi mute chờ theo độ dài câu.
    var tourAudio = null;
    function playClip(url, fallbackText) {
      return new Promise(function (resolve) {
        var est = Math.min(Math.max(fallbackText.length * 85, 2600), 14000);
        if (tour.muted) { tourSleep(est).then(resolve); return; }
        if (synth) synth.cancel();
        if (!tourAudio) tourAudio = new Audio();
        var a = tourAudio;
        a.src = url;
        a.muted = tour.muted;
        var done = false, failed = false, retries = 0;
        function fin() { if (!done) { done = true; clearInterval(t); tour.endSpeech = null; a.pause(); resolve(); } }
        tour.endSpeech = fin;
        a.onended = fin;
        a.onerror = function () { failed = true; };
        var t = setInterval(function () {
          if (tour.stopNow || tour.skip) { fin(); return; }
          if (a.ended) { fin(); return; }
          if (failed) { clearInterval(t); tour.endSpeech = null; speak(fallbackText).then(fin); return; }
          if (tour.paused) { if (!a.paused) a.pause(); return; }
          if (a.paused) {
            retries++;
            // File tải chậm/lỗi mạng: thử tới ~10s vẫn chưa phát được thì
            // mới coi là hỏng — tránh bot đọc chen vào ghi âm thật.
            if (retries > 33) { failed = true; return; }
            try { a.play().catch(function () {}); } catch (e) {}
          }
        }, 300);
        try { a.play().catch(function () {}); } catch (e) {}
      });
    }

    function cleanTourTitle(t) {
      return String(t || '').replace(/^\s*\[[^\]]*\]\s*:?\s*/, '');
    }

    // Mốc thời gian đọc trước nội dung: ưu tiên tour_marker dạng chữ
    // ("Qua nhiều thời kỳ"), sau đó "Ngày 7 tháng 5 năm 1954" / "Năm 1986".
    function tourMarker(d) {
      if (d.tourMarker) return d.tourMarker;
      if (!d.eventYear) return '';
      var dm = String(d.historyDate || '').split('-');
      if (dm.length === 2) {
        return tx('tour_date', 'Ngày %1 tháng %2 năm %3')
          .replace('%1', String(+dm[1])).replace('%2', String(+dm[0])).replace('%3', d.eventYear);
      }
      return tx('tour_year', 'Năm %1').replace('%1', d.eventYear);
    }

    // Lời thuyết minh: mốc thời gian + tour_note (văn riêng do tác giả
    // viết); không có tour_note thì ghép title + subtitle.
    function narrationOf(d) {
      var marker = tourMarker(d);
      var body;
      if (d.tourNote) body = d.tourNote;
      else {
        var name = d.kind === 'place' && d.title ? cleanTourTitle(d.title) : d.name;
        var bits = [name];
        var sub = d.subtitle || d.summary;
        if (sub) bits.push(sub);
        body = bits.join('. ');
      }
      // Note đã tự mở bằng đúng năm sự kiện thì không đọc lại mốc nữa.
      if (marker && d.eventYear && body.slice(0, 90).indexOf(String(d.eventYear)) === -1) {
        return marker + '. ' + body;
      }
      if (marker && !d.eventYear) return marker + '. ' + body;
      return body;
    }

    // Sắp xếp theo mốc thời gian tăng dần: năm sự kiện (hoặc mốc gần
    // nhất) → series_order (tác giả đánh số theo trình tự) →
    // history-date (MM-DD) → tên.
    function tourSortKey(en) {
      var d = en.d;
      return [
        d.sortYear || 99999,
        Number(d.seriesOrder) || 9999,
        String(d.historyDate || '99-99'),
        d.title || d.name || ''
      ];
    }
    function tourCompare(a, b) {
      var ka = tourSortKey(a), kb = tourSortKey(b);
      for (var i = 0; i < ka.length; i++) {
        if (ka[i] < kb[i]) return -1;
        if (ka[i] > kb[i]) return 1;
      }
      return 0;
    }

    // Pin nằm trong cụm trùng tọa độ không hiện riêng trên bản đồ — tour
    // tới điểm đó phải tạm ẩn pin cụm, hiện đúng pin của bài đang đọc,
    // không thì người xem thấy avatar bài khác trong khi nghe bài này.
    var tourRevealed = null;
    function hideStopMarker() {
      if (!tourRevealed) return;
      var en = tourRevealed;
      tourRevealed = null;
      map.removeLayer(en.marker);
      if (en.cluster && en.cluster.visList.length > 1) en.cluster.marker.addTo(map);
    }
    function revealStopMarker(en) {
      if (tourRevealed === en) return;
      hideStopMarker();
      if (en.cluster && en.cluster.visList.length > 1) {
        map.removeLayer(en.cluster.marker);
        en.marker.addTo(map);
        tourRevealed = en;
      }
    }

    function renderTourStop(d, idx, total) {
      var markerText = tourMarker(d);
      tourYearEl.textContent = markerText || cleanTourTitle(d.title) || d.name;
      tourTitleEl.textContent = markerText ? (cleanTourTitle(d.title) || d.name) : '';
      tourSubEl.textContent = d.subtitle || d.summary || '';
      tourProgEl.textContent = idx + '/' + total;
    }

    function startTour() {
      if (tour.on) return;
      var seq = entries.filter(function (en) { return en._vis !== false; }).sort(tourCompare);
      if (!seq.length) return;
      tour.on = true;
      tour.stopNow = false;
      tour.skip = false;
      tour.paused = false;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      tourBar.hidden = false;
      playBtn.innerHTML = licon('l-square');
      playBtn.title = tx('stop_tour', 'Dừng phát');
      playBtn.setAttribute('aria-label', playBtn.title);
      playBtn.setAttribute('aria-pressed', 'true');
      musicStart();
      runTour(seq);
    }

    function stopTour() {
      if (!tour.on) return;
      tour.stopNow = true;
      tour.on = false;
      hideStopMarker();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
      if (tour.endSpeech) tour.endSpeech();
      if (synth) synth.cancel();
      if (tourAudio) tourAudio.pause();
      musicStop();
      tourBar.hidden = true;
      playBtn.innerHTML = licon('l-play');
      playBtn.title = tx('play_tour', 'Phát chuyên đề');
      playBtn.setAttribute('aria-label', playBtn.title);
      playBtn.setAttribute('aria-pressed', 'false');
    }

    function runTour(seq) {
      // Lời giới thiệu: thu nhỏ bản đồ về khung trọn chuyên đề rồi đọc
      // intro ("Chuyên đề X — N điểm theo mốc thời gian") trước điểm đầu.
      var seqBounds = L.latLngBounds(seq.map(function (en) { return en.marker.getLatLng(); }));
      var seriesName = ctx.seriesName();
      tourYearEl.textContent = seriesName;
      tourTitleEl.textContent = tx('showing', 'Đang hiện %1 điểm').replace('%1', seq.length);
      tourSubEl.textContent = '';
      tourProgEl.textContent = '';
      if (reducedMotion) map.fitBounds(seqBounds, { padding: [50, 50], animate: false });
      else map.flyToBounds(seqBounds, { padding: [50, 50], duration: 1.4, maxZoom: 6 });
      var intro = tx('tour_intro', 'Chuyên đề %1. Hành trình qua %2 điểm đến theo mốc thời gian tăng dần.')
        .replace('%1', seriesName).replace('%2', seq.length);
      speak(intro).then(function () {
        if (tour.stopNow) return;
        next();
      });

      var i = 0;
      function next() {
        if (tour.stopNow || i >= seq.length) { stopTour(); return; }
        tour.skip = false;
        var en = seq[i];
        revealStopMarker(en);
        renderTourStop(en.d, i + 1, seq.length);
        var ll = en.marker.getLatLng();
        var zoom = Math.max(map.getZoom(), 6);
        if (reducedMotion) map.setView(ll, zoom, { animate: false });
        else map.flyTo(ll, zoom, { duration: 1.5 });
        tourSleep(reducedMotion ? 400 : 1700).then(function () {
          if (tour.stopNow) return;
          if (tour.skip) { i++; next(); return; }
          openQuickview(en.d);
          var say = en.d.tourAudio ? playClip(en.d.tourAudio, narrationOf(en.d)) : speak(narrationOf(en.d));
          return say.then(function () { return tourSleep(1000); });
        }).then(function () {
          if (tour.stopNow) return;
          i++;
          next();
        });
      }
      next();
    }

    playBtn.addEventListener('click', function () {
      if (tour.on) stopTour(); else startTour();
    });
    tourBar.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.dataset.act;
      if (act === 'stop') stopTour();
      else if (act === 'next') {
        // Nhảy sang điểm kế: cắt lời đọc hiện tại, cờ skip làm mọi
        // chờ đợi (bay + đọc) kết thúc ngay → next() đi tiếp.
        tour.skip = true;
        if (tour.paused && synth) { try { synth.resume(); } catch (e) {} }
        if (synth) synth.cancel();
        if (tour.endSpeech) tour.endSpeech();
      }
      else if (act === 'pause') {
        tour.paused = !tour.paused;
        if ('mediaSession' in navigator) navigator.mediaSession.playbackState = tour.paused ? 'paused' : 'playing';
        if (synth) tour.paused ? synth.pause() : synth.resume();
        if (tourMusic) {
          if (tour.paused) tourMusic.pause();
          else try { tourMusic.play().catch(function () {}); } catch (e) {}
        }
        btn.innerHTML = licon(tour.paused ? 'l-play' : 'l-pause');
        btn.title = tx(tour.paused ? 'resume_tour' : 'pause_tour', tour.paused ? 'Tiếp tục' : 'Tạm dừng');
        btn.setAttribute('aria-label', btn.title);
      }
      else if (act === 'mute') {
        tour.muted = !tour.muted;
        if (tourMusic) tourMusic.muted = tour.muted;
        if (tourAudio) tourAudio.muted = tour.muted;
        if (tour.muted && synth) {
          synth.cancel();
          if (tour.endSpeech) tour.endSpeech();
        }
        btn.innerHTML = licon(tour.muted ? 'l-volume-x' : 'l-volume-2');
        btn.title = tx(tour.muted ? 'unmute_tour' : 'mute_tour', tour.muted ? 'Bật tiếng' : 'Tắt tiếng');
        btn.setAttribute('aria-label', btn.title);
      } else if (act === 'music') {
        tour.musicOn = !tour.musicOn;
        try { localStorage.setItem('inspiring-map-music', tour.musicOn ? 'on' : 'off'); } catch (e) {}
        btn.setAttribute('aria-checked', tour.musicOn ? 'true' : 'false');
        if (tourMusic) {
          if (tour.musicOn && !tour.paused) try { tourMusic.play().catch(function () {}); } catch (e) {}
          else tourMusic.pause();
        } else if (tour.musicOn && tour.on && !tour.paused) {
          musicStart();
        }
      }
    });
    // Phím tắt tour: Space/K = play-pause (chưa chạy thì bắt đầu),
    // → = qua điểm kế, Esc = dừng. Bỏ qua khi đang gõ trong ô nhập.
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented) return;
      var el = e.target;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        if (!tour.on) {
          if (!playBtn.hidden) { e.preventDefault(); startTour(); }
          return;
        }
        e.preventDefault();
        if (pauseBtn) pauseBtn.click();
      } else if (e.key === 'ArrowRight' && tour.on) {
        e.preventDefault();
        var nextBtn = tourBar.querySelector('[data-act="next"]');
        if (nextBtn) nextBtn.click();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !e.defaultPrevented && tour.on) {
        e.preventDefault();
        stopTour();
      }
    });
    // Phím multimedia trên bàn phím/tai nghe (⏯ ⏭) đi qua Media Session,
    // không phát keydown — bắt ở đây để play/pause/skip được như Space.
    if ('mediaSession' in navigator) {
      var mediaAct = function (a, fn) {
        try { navigator.mediaSession.setActionHandler(a, fn); } catch (e) {}
      };
      mediaAct('play', function () {
        if (!tour.on) { if (!playBtn.hidden) startTour(); }
        else if (tour.paused && pauseBtn) pauseBtn.click();
      });
      mediaAct('pause', function () {
        if (tour.on && !tour.paused && pauseBtn) pauseBtn.click();
      });
      mediaAct('nexttrack', function () {
        if (!tour.on) return;
        var nb = tourBar.querySelector('[data-act="next"]');
        if (nb) nb.click();
      });
      mediaAct('stop', function () { if (tour.on) stopTour(); });
    }

    return {
      start: startTour,
      stop: stopTour,
      isOn: function () { return tour.on; },
      playBtn: playBtn
    };
  }

  root.MapTour = { init: init };
})(typeof window !== 'undefined' ? window : globalThis);
