// Auto-play chuyên đề trên bản đồ (tách từ site-map.js): tour bay qua
// từng pin theo mốc thời gian tăng dần, mở quick view và đọc thuyết minh
// bằng Web Speech API (TTS) hoặc ghi âm thật (front matter tour_audio),
// có nhạc nền, nút pause/mute/skip/stop và phím tắt (Space/K/→/Esc +
// phím multimedia qua Media Session).
// Dùng: MapTour.init({ map, entries, openQuickview, tx, licon, seriesName,
//        cfg, speech, reducedMotion, store }) — không đọc global tự
//        lấy ngoài browser API (document/navigator/L).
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
    var cfg = ctx.cfg || {};
    var synth = ctx.speech || null;
    // gen = số thứ tự tour: mỗi lần start tăng 1. Chuỗi promise của tour
    // cũ tự chết khi tour mới bắt đầu — nếu chỉ dùng stopNow thì ▶→⏹→▶
    // nhanh sẽ "hồi sinh" chuỗi cũ (stopNow bị reset false) và 2 tour
    // chạy chồng nhau: chuỗi cũ gọi speak() đè lên clip của chuỗi mới.
    var tour = { on: false, paused: false, muted: false, stopNow: false, skip: false, endSpeech: null, gen: 0 };
    var musicBtn = tourBar.querySelector('[data-act="music"]');
    // Nhạc nền mặc định TẮT (user bật trong settings hoặc nút nhạc trên
    // tour bar); SiteStorage key 'map-music' dùng chung với panel.
    tour.musicOn = ctx.store.get('map-music', 'off') === 'on';
    if (musicBtn) musicBtn.setAttribute('aria-checked', tour.musicOn ? 'true' : 'false');

    // Nhạc nền tour: 1 <audio> dùng chung, mỗi lần phát chọn ngẫu nhiên
    // 1 track trong cfg.music (piano Kevin MacLeod, CC BY — credit ở
    // cuối section map). Volume thấp cố định để lùi sau giọng TTS;
    // mute/pause của tour tác động luôn cả nhạc.
    var tourMusic = null;
    function musicStart() {
      var list = cfg.music || [];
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
    // Hiệu ứng chuyển động: tôn trọng prefers-reduced-motion của OS và
    // cả setting 'map-anim' trong panel — đọc động mỗi lần dùng để user
    // tắt/bật áp ngay giữa tour.
    function animOff() {
      return ctx.reducedMotion || (ctx.store && ctx.store.get('map-anim', 'on') === 'off');
    }
    // Pref giọng đọc (panel settings): 'clip' = ưu tiên file mp3 làm sẵn
    // (mặc định), 'tts' = luôn dùng giọng trình duyệt.
    function preferClip() {
      return !ctx.store || ctx.store.get('map-voice', 'clip') !== 'tts';
    }
    // Auto-center (panel settings, mặc định bật): tắt thì tour chỉ
    // đọc/mở quickview, bản đồ đứng yên cho user tự ngắm.
    function autoCenter() {
      return !ctx.store || ctx.store.get('map-autocenter', 'on') !== 'off';
    }
    // Locale giọng đọc TTS lấy từ strings.yml mục js.locale theo
    // active_lang — thêm ngôn ngữ mới chỉ cần khai locale tương ứng
    // (vd fr → "fr-FR"), JS không cần đổi.
    var speakLocale = cfg.locale || 'vi-VN';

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
        u.lang = speakLocale;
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

    // Ghi âm thật (front matter tour_audio / tour_voice): phát <audio>
    // thay giọng TTS — pin có clip thì BẮT BUỘC phát hết clip mới sang bài
    // kế. Thuần event-driven (ended/error/canplay + endSpeech trigger),
    // không poll setInterval: resolve sớm CHỈ khi 'ended' thật hoặc người
    // dùng bấm skip/stop (đi qua tour.endSpeech). Pause/mute xử lý trực
    // tiếp trên element trong handler nút, không qua vòng poll.
    var tourAudio = null;
    function playClip(url, fallbackText) {
      return new Promise(function (resolve) {
        var est = Math.min(Math.max(fallbackText.length * 85, 2600), 14000);
        if (tour.muted) { tourSleep(est).then(resolve); return; }
        // Dứt khoát: kết thúc speak() đang treo (interval của nó cứ gọi
        // resume() mỗi ~10s) rồi PAUSE hẳn TTS suốt thời gian clip phát —
        // nếu chỉ cancel() thì giọng bot "hồi sinh" chen vào giữa clip.
        if (tour.endSpeech) { try { tour.endSpeech(); } catch (e) {} }
        if (synth) { try { synth.cancel(); synth.pause(); } catch (e) {} }
        if (!tourAudio) tourAudio = new Audio();
        var a = tourAudio;
        a.src = url;
        a.muted = tour.muted;
        var done = false;
        function wakeTts() { if (synth) { try { synth.resume(); } catch (e) {} } }
        function cleanup() {
          done = true;
          tour.endSpeech = null;
          a.onended = a.onerror = a.oncanplay = a.onloadeddata = a.ontimeupdate = null;
          a.pause();
          wakeTts();
        }
        // Clip hỏng/never-load: trả TTS về trạng thái thường rồi để bot
        // đọc tour_note thay — nhưng chỉ sau khi hết deadline tải file.
        function fail() {
          if (done) return;
          a.onended = a.onerror = a.oncanplay = a.onloadeddata = null;
          tour.endSpeech = null;
          a.pause();
          if (synth) { try { synth.resume(); } catch (e) {} }
          speak(fallbackText).then(function () { if (!done) { done = true; resolve(); } });
        }
        // Skip/stop từ nút tour bar gọi endSpeech → cắt clip, resolve ngay.
        tour.endSpeech = function () {
          if (!done) { cleanup(); resolve(); }
        };
        a.onended = function () {
          if (done) return;
          // Log để chẩn đoán: clip phải đi đến hết (ended) — nếu console
          // thấy lý do khác thì còn đường cắt sớm nào đó sót lại.
          if (window.console) console.debug('[map-tour] clip ended at ' + a.currentTime.toFixed(1) + 's');
          cleanup(); resolve();
        };
        a.onerror = function () {
          if (window.console) console.warn('[map-tour] clip error', url);
          fail();
        };
        // Autoplay bị chặn hoặc file tải chậm: retry play() ở mỗi mốc
        // sẵn sàng (event trigger), không dùng vòng lặp.
        function tryPlay() {
          if (done || tour.paused || !a.paused) return;
          try { a.play().catch(function () {}); } catch (e) {}
        }
        a.oncanplay = tryPlay;
        a.onloadeddata = tryPlay;
        // Đánh thức TTS sớm ~0.8s trước khi clip hết: Chrome mất ~1s dựng
        // lại voice sau resume(), nên resume ngay lúc 'ended' sẽ có khe
        // im lặng. Nhờ warm-up này bot đọc nối gần như liền mạch.
        a.ontimeupdate = function () {
          if (!done && a.duration && a.duration - a.currentTime < 0.8) wakeTts();
        };
        // Deadline duy nhất (trigger 1 lần, không phải poll): quá 15s mà
        // clip vẫn chưa phát được (file lỗi/autoplay chặn vĩnh viễn) →
        // coi như hỏng, rơi về TTS.
        tourSleep(15000).then(function () {
          if (!done && a.readyState < 2 && a.currentTime === 0 && !tour.paused) fail();
        });
        tryPlay();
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
        return tx('tour_date')
          .replace('%1', String(+dm[1])).replace('%2', String(+dm[0])).replace('%3', d.eventYear);
      }
      return tx('tour_year').replace('%1', d.eventYear);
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

    var recordedNext = null;
    var recordedActive = false;

    function recordedTrack() {
      return [cfg.recordedTour].concat(cfg.recordedTours || []).filter(function (track) {
        var meta = track && (track.timeline || track);
        return meta && meta.series === ctx.seriesName() && meta.lang === cfg.lang;
      })[0];
    }

    function recordedCues(seq) {
      var track = recordedTrack();
      var timeline = track && track.timeline;
      if (!preferClip() || !timeline || timeline.series !== ctx.seriesName() || timeline.lang !== cfg.lang) return null;
      var cues = timeline.cues;
      if (!Array.isArray(cues) || !cues.length || cues[0].start !== 0) return null;
      var stops = 0;
      var resolved = cues.map(function (cue, i) {
        if (!Number.isFinite(cue.start) || cue.start < 0 || cue.start >= timeline.duration ||
            (i && cue.start <= cues[i - 1].start)) return null;
        if (cue.type !== 'stop' && cue.type !== 'archive') return { cue: cue };
        if (cue.type === 'stop') stops++;
        var en = seq.find(function (entry) { return entry.d.id === cue.post; });
        var stopIndex = cue.type === 'stop' ? stops : cues.filter(function (c) {
          return c.type === 'stop';
        }).findIndex(function (c) { return c.post === cue.post; }) + 1;
        return en && stopIndex ? { cue: cue, entry: en, index: stopIndex } : null;
      });
      return stops === seq.length && resolved.every(Boolean) ? resolved : null;
    }

    function playRecordedTour(seq, gen, cues) {
      return new Promise(function (resolve) {
        if (!alive(gen)) { resolve(true); return; }
        if (synth) synth.cancel();
        if (!tourAudio) tourAudio = new Audio();
        var a = tourAudio;
        var index = -1, done = false;
        var archivePlayed = new Set();
        var clip = null, clipTimer = null, resumeAt = 0, restoring = false, playback = 0, narrationAt = 0;
        function clearArchive() {
          clearTimeout(clipTimer);
          clip = null;
          a.onended = a.onerror = a.onplaying = a.onloadedmetadata = a.ontimeupdate = null;
          a.pause();
          a.muted = tour.muted;
        }
        function loadNarration(time) {
          var currentPlayback = ++playback;
          restoring = time > 0;
          narrationAt = time;
          a.onended = function () { finish(true); };
          a.onerror = function () { finish(false); };
          a.ontimeupdate = update;
          a.onplaying = function () { clearTimeout(loadTimer); };
          a.onloadedmetadata = function () {
            if (done || !alive(gen) || currentPlayback !== playback) return;
            a.onloadedmetadata = null;
            a.currentTime = narrationAt;
            restoring = false;
            update();
          };
          a.src = recordedTrack().audio;
          a.muted = tour.muted;
          if (a.readyState >= 1) a.onloadedmetadata();
          else if (!restoring) update();
          clearTimeout(loadTimer);
          loadTimer = setTimeout(function () { if (!tour.paused) finish(false); }, 15000);
          if (!tour.paused) {
            try {
              a.play().catch(function () {
                if (!done && alive(gen) && currentPlayback === playback) finish(false);
              });
            } catch (err) { finish(false); }
          }
        }
        function resumeNarration() {
          if (done || !alive(gen)) return;
          clearArchive();
          loadNarration(resumeAt);
        }
        function insertArchive(item) {
          archivePlayed.add(index);
          clearTimeout(loadTimer);
          clearArchive();
          resumeAt = item.cue.type === 'archive' ? item.cue.start : cues[index + 1].cue.start;
          clip = {};
          var currentClip = clip;
          playback++;
          a.src = item.entry.d.tourAudio;
          a.muted = tour.muted;
          function completed() {
            if (!done && clip === currentClip && alive(gen)) resumeNarration();
          }
          a.onended = a.onerror = completed;
          clipTimer = setTimeout(completed, 15000);
          a.onplaying = function () { clearTimeout(clipTimer); };
          try { a.play().catch(completed); }
          catch (err) { completed(); }
        }
        recordedActive = true;
        function finish(ok) {
          if (done) return;
          done = true;
          clearTimeout(loadTimer);
          clearArchive();
          a.onended = a.onerror = a.ontimeupdate = a.onplaying = null;
          a.pause();
          recordedNext = null;
          recordedActive = false;
          tour.endSpeech = null;
          resolve(ok);
        }
        function update() {
          if (done || clip || restoring) return;
          if (!alive(gen)) { finish(true); return; }
          var next = 0;
          for (var j = 1; j < cues.length && cues[j].cue.start <= a.currentTime; j++) next = j;
          if (next === index) return;
          var previous = cues[index];
          if (next > index && previous && previous.cue.archive && previous.entry &&
              previous.entry.d.tourAudio && !archivePlayed.has(index)) {
            insertArchive(previous);
            return;
          }
          index = next;
          var item = cues[index];
          if (item.entry) {
            revealStopMarker(item.entry);
            renderTourStop(item.entry.d, item.index, seq.length);
            if (autoCenter()) {
              var ll = item.entry.marker.getLatLng();
              var zoom = Math.max(map.getZoom(), 6);
              if (animOff()) map.setView(ll, zoom, { animate: false });
              else map.flyTo(ll, zoom, { duration: 1.5 });
            }
            openQuickview(item.entry.d);
          } else {
            hideStopMarker();
            tourYearEl.textContent = recordedTrack().timeline.series;
            tourTitleEl.textContent = item.cue.title || '';
            tourSubEl.textContent = '';
            tourProgEl.textContent = '';
            if (autoCenter()) map.fitBounds(L.latLngBounds(seq.map(function (en) { return en.marker.getLatLng(); })), { padding: [50, 50], animate: !animOff() });
          }
          if (item.cue.type === 'archive' && item.entry.d.tourAudio && !archivePlayed.has(index)) insertArchive(item);
        }
        recordedNext = function () {
          if (index + 1 >= cues.length) { finish(true); return; }
          var wasArchive = !!clip;
          archivePlayed.add(index);
          var time = cues[index + 1].cue.start;
          if (wasArchive) {
            clearArchive();
            loadNarration(time);
          } else if (restoring) {
            narrationAt = time;
          } else {
            a.currentTime = time;
            update();
          }
        };
        tour.endSpeech = function () { finish(true); };
        var loadTimer = null;
        loadNarration(0);
      });
    }

    function startTour() {
      if (tour.on) return;
      var seq = entries.filter(function (en) { return en._vis !== false; }).sort(tourCompare);
      if (!seq.length) return;
      tour.on = true;
      tour.stopNow = false;
      tour.skip = false;
      tour.paused = false;
      if (pauseBtn) {
        pauseBtn.innerHTML = licon('l-pause');
        pauseBtn.title = tx('pause_tour');
        pauseBtn.setAttribute('aria-label', pauseBtn.title);
      }
      tour.gen++;
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
      tourBar.hidden = false;
      playBtn.innerHTML = licon('l-square');
      playBtn.title = tx('stop_tour');
      playBtn.setAttribute('aria-label', playBtn.title);
      playBtn.setAttribute('aria-pressed', 'true');
      musicStart();
      runTour(seq, tour.gen);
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
      playBtn.title = tx('play_tour');
      playBtn.setAttribute('aria-label', playBtn.title);
      playBtn.setAttribute('aria-pressed', 'false');
    }

    // Driver tour: MỘT vòng lặp tuần tự duy nhất — mỗi điểm dừng await
    // xong lời đọc/clip rồi mới đi tiếp, không còn chuỗi .then lồng nhau
    // cho promise cũ lẻn vào. alive() kiểm soát vòng đời ở mọi bước:
    // chết khi user stop HOẶC tour mới đã start (gen lệch — chặn tour cũ
    // "hồi sinh" khi bấm ▶→⏹→▶ nhanh, nguồn gốc tiếng chồng tiếng).
    function alive(gen) { return tour.on && !tour.stopNow && tour.gen === gen; }
    async function runTour(seq, gen) {
      var track = recordedTrack();
      if (preferClip() && track && track.timelineUrl && !track.timeline &&
          track.series === ctx.seriesName() && track.lang === cfg.lang) {
        var controller = new AbortController();
        var timeout = setTimeout(function () { controller.abort(); }, 5000);
        try {
          var response = await fetch(track.timelineUrl, { signal: controller.signal });
          if (!response.ok) throw new Error('Tour timeline HTTP ' + response.status);
          track.timeline = await response.json();
        } catch (err) {
          if (window.console) console.warn('[map-tour] timeline unavailable', err);
        } finally {
          clearTimeout(timeout);
        }
        if (!alive(gen)) return;
      }
      var cues = recordedCues(seq);
      if (cues) {
        var played = await playRecordedTour(seq, gen, cues);
        if (!alive(gen)) return;
        if (played) { stopTour(); return; }
      }
      // Lời giới thiệu: thu nhỏ bản đồ về khung trọn chuyên đề rồi đọc
      // intro ("Chuyên đề X — N điểm theo mốc thời gian") trước điểm đầu.
      var seqBounds = L.latLngBounds(seq.map(function (en) { return en.marker.getLatLng(); }));
      var seriesName = ctx.seriesName();
      tourYearEl.textContent = seriesName;
      tourTitleEl.textContent = tx('showing').replace('%1', seq.length);
      tourSubEl.textContent = '';
      tourProgEl.textContent = '';
      if (!autoCenter()) { /* giữ nguyên khung nhìn của user */ }
      else if (animOff()) map.fitBounds(seqBounds, { padding: [50, 50], animate: false });
      else map.flyToBounds(seqBounds, { padding: [50, 50], duration: 1.4, maxZoom: 6 });
      var intro = tx('tour_intro')
        .replace('%1', seriesName).replace('%2', seq.length);
      try { await speak(intro); }
      catch (err) { if (window.console) console.error('[map-tour]', err); }

      for (var i = 0; i < seq.length && alive(gen); i++) {
        tour.skip = false;
        var en = seq[i];
        revealStopMarker(en);
        renderTourStop(en.d, i + 1, seq.length);
        var ll = en.marker.getLatLng();
        var zoom = Math.max(map.getZoom(), 6);
        if (!autoCenter()) { /* bản đồ đứng yên */ }
        else if (animOff()) map.setView(ll, zoom, { animate: false });
        else map.flyTo(ll, zoom, { duration: 1.5 });
        await tourSleep(animOff() ? 400 : 1700);
        if (!alive(gen)) break;
        if (tour.skip) continue;
        openQuickview(en.d);
        try {
          // Nguồn lời đọc, theo thứ tự ưu tiên:
          //   tour_voice (mp3 tổng hợp sẵn, giọng tự nhiên nhất)
          //   tour_audio (ghi âm tư liệu lịch sử)
          //   TTS        (bot đọc narrationOf: mốc thời gian + tour_note)
          var clip = preferClip() ? (en.d.tourVoice || en.d.tourAudio) : null;
          await (clip ? playClip(clip, narrationOf(en.d)) : speak(narrationOf(en.d)));
        } catch (err) {
          // Lỗi ở một điểm dừng không được làm chết cả tour.
          if (window.console) console.error('[map-tour]', err);
        }
        await tourSleep(1000);
      }
      if (tour.gen === gen) stopTour();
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
        if (recordedNext) { recordedNext(); return; }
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
        // Không còn poll trong playClip — pause/resume clip trực tiếp.
        if (tourAudio) {
          if (tour.paused) tourAudio.pause();
          else try { tourAudio.play().catch(function () {}); } catch (e) {}
        }
        if (tourMusic) {
          if (tour.paused) tourMusic.pause();
          else try { tourMusic.play().catch(function () {}); } catch (e) {}
        }
        btn.innerHTML = licon(tour.paused ? 'l-play' : 'l-pause');
        btn.title = tx(tour.paused ? 'resume_tour' : 'pause_tour');
        btn.setAttribute('aria-label', btn.title);
      }
      else if (act === 'mute') {
        tour.muted = !tour.muted;
        if (tourMusic) tourMusic.muted = tour.muted;
        if (tourAudio) tourAudio.muted = tour.muted;
        if (tour.muted && synth && !recordedActive) {
          synth.cancel();
          if (tour.endSpeech) tour.endSpeech();
        }
        btn.innerHTML = licon(tour.muted ? 'l-volume-x' : 'l-volume-2');
        btn.title = tx(tour.muted ? 'unmute_tour' : 'mute_tour');
        btn.setAttribute('aria-label', btn.title);
      } else if (act === 'music') {
        tour.musicOn = !tour.musicOn;
        ctx.store.set('map-music', tour.musicOn ? 'on' : 'off');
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
    // Chrome giữ speechSynthesis sống qua reload (utterance là của trình
    // duyệt, không phải trang) — phải cancel khi trang bị gỡ nếu không
    // giọng đọc cũ vẫn vang tiếp trên trang mới.
    window.addEventListener('pagehide', function () {
      if (synth) { try { synth.cancel(); } catch (e) {} }
      if (tourAudio) { try { tourAudio.pause(); } catch (e) {} }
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
