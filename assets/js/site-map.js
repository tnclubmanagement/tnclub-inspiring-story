(function () {
  // Icon "x" của Lucide (inline SVG, không cần tải thư viện icon ngoài)
  var CLOSE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

  function buildClusterPopup(list, countryLabels) {
    function escape(value) {
      return String(value || '').replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
      });
    }
    var groups = [];
    list.forEach(function (en, idx) {
      var d = en.d;
      // Pin địa danh cùng một nơi đều có name giống nhau (vd 4 bài "Hà Nội")
      // — dùng tiêu đề bài làm nhãn chính, địa danh đưa xuống dòng phụ.
      var label = d.kind === 'place' && d.title ? d.title : d.name;
      var sub = d.kind === 'place'
        ? [d.name, countryLabels[d.country] || d.country, d.region].filter(Boolean).join(' · ')
        : [d.event || d.series, countryLabels[d.country] || d.country].filter(Boolean).join(' · ');
      var match = d.topic === 'food' && label.match(/^\[\s*\d+\s*·\s*([^\]]+)\]\s*:\s*(.+)$/);
      var title = match ? match[1].trim() : '';
      if (match) label = match[2].trim();
      var group = title && groups.filter(function (g) { return g.title === title && g.sub === sub; })[0];
      if (!group) {
        group = { title: title, sub: sub, items: [] };
        groups.push(group);
      }
      group.items.push('<button type="button" class="map-cluster-item" data-idx="' + idx + '">' +
        (d.avatar ? '<img src="' + escape(d.avatar) + '" alt="" loading="lazy">' : '<span class="map-cluster-noimg"></span>') +
        '<span class="map-cluster-text"><strong>' + escape(label) + '</strong>' +
        (!title && sub ? '<small>' + escape(sub) + '</small>' : '') + '</span></button>');
    });
    return '<div class="map-cluster-list">' + groups.map(function (group) {
      return (group.title ? '<div class="map-cluster-heading"><h3>' + escape(group.title) + '</h3>' +
        (group.sub ? '<small>' + escape(group.sub) + '</small>' : '') + '</div>' : '') + group.items.join('');
    }).join('') + '</div>';
  }

  function initMap() {
    var el = document.getElementById('athlete-map');
    var qv = document.getElementById('athlete-quickview');
    var count = document.getElementById('athlete-map-count');
    var totalCount = document.getElementById('map-total-count');
    if (!el || !window.L || !window.__athletePins) return;

    // Chuỗi UI theo ngôn ngữ — đổ từ _data/strings.yml qua window.__mapStrings
    // trong site-map.html. Fallback giữ nguyên tiếng Việt gốc.
    var S = window.__mapStrings || {};
    // Thiếu key trong strings.yml → hiện luôn tên key, dễ phát hiện
    // thiếu dịch khi thêm ngôn ngữ mới (không fallback tiếng Việt).
    function tx(k) { return S[k] || k; }
    // Icon Lucide qua sprite <symbol> trong _includes/lucide-map.html
    function licon(id) { return '<svg class="licon" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
    // Bỏ tiền tố "[xx · series] : " khỏi tiêu đề bài khi hiển thị pin —
    // bản trùng nằm trong map-tour.js (2 module độc lập, tự giữ 1 bản).
    function cleanTourTitle(t) {
      return String(t || '').replace(/^\s*\[[^\]]*\]\s*:?\s*/, '');
    }

    var map = L.map(el, {
      minZoom: 2, maxZoom: 10, zoomSnap: 0.5,
      worldCopyJump: true,
      attributionControl: true
    }).setView([20, 105], 2);
    map.setMaxBounds([[-75, -200], [80, 200]]);

    // Tiles kiểu Google Maps — Esri World Street Map, miễn phí không cần key
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Esri, HERE, Garmin &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      // Giữ tile đã tải ngoài viewport để pan/zoom mượt hơn; browser tự
      // cache tile theo HTTP cache của Esri nên lần sau vào sẽ nhanh hơn
      keepBuffer: 4, updateWhenZooming: false, updateWhenIdle: true
    }).addTo(map);

    function selectPin(d) {
      (entries || []).forEach(function (en) {
        var markerEl = en.marker.getElement();
        en.marker.setZIndexOffset(en.d === d ? 10000 : 0);
        if (!markerEl) return;
        markerEl.classList.remove('is-selected');
        if (en.d === d) {
          void markerEl.offsetWidth;
          markerEl.classList.add('is-selected');
        }
      });
    }

    function close() {
      selectPin(null);
      qv.hidden = true;
      if (weather) weather.clear(); // dừng hiệu ứng + âm thanh thời tiết
      currentPin = null;
      if (location.hash.indexOf('#pin=') === 0) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      }
    }
    var detail = document.getElementById('athlete-detail');
    var modal = document.getElementById('athlete-modal');
    // Đưa modal ra <body> để position:fixed thoát khỏi mọi stacking context /
    // containing block của ancestor trong section (lỗi modal nằm dưới navbar).
    if (modal && modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
    var mediaContent = document.getElementById('athlete-media-content');
    var detailCache = {};
    var currentPin = null;

    // Slug định danh pin trong deep-link #pin=<slug> — lấy đoạn cuối
    // của URL bài (permalink đã là slug sạch).
    function slugOf(d) {
      return String(d.url || '').split('/').filter(Boolean).pop() || '';
    }
    function pinHash(d) { return '#pin=' + encodeURIComponent(slugOf(d)); }

    function closeDetail() { detail.hidden = true; }
    function closeModal() {
      if (modal.hidden) return;
      modal.hidden = true;
      mediaContent.innerHTML = ''; // dừng video đang phát
      document.body.style.overflow = section && (section.classList.contains('is-max') || section.classList.contains('is-fullscreen')) ? 'hidden' : '';
    }

    modal.querySelector('.athlete-modal-backdrop').addEventListener('click', closeModal);
    modal.querySelector('.athlete-modal-close').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) {
        e.preventDefault();
        closeModal();
      }
    });

    // Fetch + parse bài viết, cache lại Document
    function fetchDoc(url) {
      if (detailCache[url]) return Promise.resolve(detailCache[url]);
      return fetch(url).then(function (r) { return r.text(); }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        detailCache[url] = doc;
        return doc;
      });
    }

    // Panel hồ sơ inline dưới bản đồ
    function loadPost(url) {
      close();
      detail.hidden = false;
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      detail.innerHTML = '<p class="athlete-detail-loading">' + tx('loading_profile') + '</p>';
      fetchDoc(url).then(function (doc) {
        var body = doc.querySelector('.post-body');
        detail.innerHTML = '<button class="athlete-detail-close" type="button" aria-label="' + tx('close_profile') + '">' + CLOSE_ICON + '</button>' +
          (body ? '<div class="blog-post post-body">' + body.innerHTML + '</div>'
                : '<p>' + tx('no_content') + '</p>');
      }).catch(function () {
        detail.innerHTML = '<button class="athlete-detail-close" type="button" aria-label="' + tx('close_profile') + '">' + CLOSE_ICON + '</button>' +
          '<p class="athlete-detail-loading"><a href="' + url + '">' + tx('load_failed') + '</a></p>';
      });
    }

    // Modal riêng cho Galleries / Videos — trích đúng phần đó từ bài
    function openMedia(url, kind, name) {
      close();
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      mediaContent.innerHTML = '<p class="athlete-detail-loading">' + tx('loading') + '</p>';
      fetchDoc(url).then(function (doc) {
        var body = doc.querySelector('.post-body'), inner = '';
        if (body) {
          if (kind === 'gallery') {
            var figs = body.querySelectorAll('figure');
            if (figs.length) {
              inner = '<h3 class="athlete-media-title">Galleries — ' + name + '</h3>' +
                '<div class="blog-post post-body"><div class="athlete-media-gallery">' +
                Array.prototype.map.call(figs, function (f) { return f.outerHTML; }).join('') +
                '</div></div>';
            }
          } else {
            var vids = body.querySelectorAll('.video-embed');
            if (vids.length) {
              inner = '<h3 class="athlete-media-title">Videos — ' + name + '</h3>' +
                '<div class="blog-post post-body"><div class="athlete-media-videos">' +
                Array.prototype.map.call(vids, function (v) { return v.outerHTML; }).join('') +
                '</div></div>';
            }
          }
        }
        mediaContent.innerHTML = inner ||
          '<p class="athlete-detail-loading">' + name + ' ' + tx('no_media') + ' ' +
          (kind === 'gallery' ? tx('media_gallery') : tx('media_video')) + '.</p>';
      }).catch(function () {
        mediaContent.innerHTML = '<p class="athlete-detail-loading">' + tx('load_failed_media') + '</p>';
      });
    }

    detail.addEventListener('click', function (e) {
      if (e.target.closest('.athlete-detail-close')) closeDetail();
    });
    qv.querySelector('.athlete-qv-link').addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      loadPost(this.href);
    });
    qv.querySelectorAll('.athlete-qv-goto').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openMedia(qv.querySelector('.athlete-qv-link').href, a.dataset.goto,
          qv.querySelector('.athlete-qv-name').textContent);
      });
    });
    // Nút chia sẻ pin: navigator.share trên mobile, fallback copy link
    // dạng #pin=<slug> vào clipboard, đổi nhãn tạm thời làm phản hồi.
    var shareBtn = qv.querySelector('.athlete-qv-share');
    if (shareBtn) {
      shareBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!currentPin) return;
        var url = location.origin + location.pathname + pinHash(currentPin);
        var title = qv.querySelector('.athlete-qv-name').textContent;
        function done() {
          shareBtn.innerHTML = licon('l-check') + ' ' + tx('link_copied');
          setTimeout(function () { shareBtn.innerHTML = shareBtn.dataset.orig; }, 1600);
        }
        shareBtn.dataset.orig = shareBtn.innerHTML;
        if (navigator.share) {
          navigator.share({ title: title, url: url }).catch(function () {});
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done, done);
        } else {
          done();
        }
      });
    }
    map.on('click', close);
    map.on('zoomstart', close);
    qv.querySelector('.athlete-qv-close').addEventListener('click', close);

    // Bảng tra quốc gia → châu lục / mã ISO là dữ liệu tĩnh — tách sang
    // assets/js/map-geo.js (window.MapGeo) để khỏi nằm lẫn logic bản đồ.
    var COUNTRY_CONTINENT = window.MapGeo.COUNTRY_CONTINENT;
    var COUNTRY_CODE = window.MapGeo.COUNTRY_CODE;
    var CONTINENT_LABEL = { asia: tx('continent_asia'), europe: tx('continent_europe'), americas: tx('continent_americas'), africa: tx('continent_africa'), oceania: tx('continent_oceania'), mideast: tx('continent_mideast') };
    var COUNTRY_LABEL = { Vietnam: tx('country_vietnam'), 'United Arab Emirates': 'UAE' };
    function normalizeCountry(country) {
      var value = (country || '').trim();
      return /^(việt nam|viet nam|vietnam)$/i.test(value) ? 'Vietnam' : value;
    }

    L.DomEvent.disableClickPropagation(qv);
    L.DomEvent.disableScrollPropagation(qv);

    var scoreHelp = document.querySelector('.map-score-help');
    document.addEventListener('pointerdown', function (e) {
      if (scoreHelp && !scoreHelp.contains(e.target)) scoreHelp.open = false;
      var active = document.activeElement;
      if (active && active.classList.contains('athlete-qv-score') && !active.contains(e.target)) active.blur();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      var tips = qv.querySelectorAll('.athlete-qv-score:is(:hover, :focus) .athlete-qv-score-tooltip:not([hidden])');
      if (tips.length) {
        tips.forEach(function (tip) {
          tip.hidden = true;
          tip.parentElement.blur();
        });
        e.preventDefault();
      }
      if (scoreHelp && scoreHelp.open) {
        scoreHelp.open = false;
        e.preventDefault();
      }
      if (!e.defaultPrevented) close();
    });

    function renderFacts(selector, rows) {
      var list = qv.querySelector(selector);
      list.replaceChildren();
      rows.forEach(function (row) {
        var value = Array.isArray(row[1]) ? row[1].filter(Boolean).slice(0, 3).join(' · ') : row[1];
        if (value === '' || value == null) return;
        var group = document.createElement('div');
        var label = document.createElement('dt');
        var text = document.createElement('dd');
        label.textContent = row[0];
        if (row[2]) {
          var flag = document.createElement('span');
          flag.className = 'fi fi-' + row[2];
          flag.setAttribute('aria-hidden', 'true');
          text.appendChild(flag);
        }
        text.appendChild(document.createTextNode(value));
        group.append(label, text);
        list.appendChild(group);
      });
      list.hidden = !list.childElementCount;
      return list.childElementCount;
    }

    // Thời tiết quick view — module riêng assets/js/map-weather.js
    var weather = window.MapWeather && window.MapWeather.create({
      badge: qv.querySelector('.athlete-qv-weather'),
      fx: qv.querySelector('.athlete-qv-wx-fx'),
      tx: tx
    });

    function readScore(value) {
      if (typeof value !== 'number' && typeof value !== 'string') return null;
      if (String(value).trim() === '') return null;
      var score = Number(value);
      return Number.isFinite(score) && score >= 0 && score <= 10 ? score : null;
    }

    function renderScores(d) {
      var section = qv.querySelector('.athlete-qv-scores');
      var list = section.querySelector('.athlete-qv-score-list');
      list.replaceChildren();
      var scores = [[tx('score_content'), d.contentScore, d.contentNote]];
      if (d.kind === 'place') scores.push([tx('score_destination'), d.destinationScore, d.destinationNote]);
      scores.forEach(function (item, index) {
        var score = readScore(item[1]);
        if (score === null && d.kind !== 'place') return;
        var row = document.createElement('div');
        row.className = 'athlete-qv-score';
        row.dataset.level = score === null ? 'empty' : score < 5 ? 'low' : score < 8 ? 'medium' : 'high';
        var heading = document.createElement('div');
        var label = document.createElement('span');
        var value = document.createElement('strong');
        label.innerHTML = licon(index === 0 ? 'l-file-text' : 'l-map-pin');
        label.setAttribute('aria-hidden', 'true');
        value.textContent = score === null ? '—' : score + '/10';
        row.tabIndex = 0;
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', item[0]);
        row.addEventListener('click', function () { row.focus(); });
        heading.append(label, value);
        var track = document.createElement('div');
        track.className = 'athlete-qv-score-track';
        var fill = document.createElement('span');
        fill.style.width = (score === null ? 0 : score * 10) + '%';
        track.appendChild(fill);
        if (score !== null) {
          track.setAttribute('role', 'meter');
          track.setAttribute('aria-label', item[0]);
          track.setAttribute('aria-valuemin', '0');
          track.setAttribute('aria-valuemax', '10');
          track.setAttribute('aria-valuenow', String(score));
        }
        row.append(heading, track);
        var tooltip = document.createElement('span');
        tooltip.className = 'athlete-qv-score-tooltip';
        tooltip.id = 'map-score-tip-' + index;
        tooltip.setAttribute('role', 'tooltip');
        tooltip.textContent = item[0] + ': ' + (score === null ? tx('not_rated') : score + '/10') +
          (score !== null && item[2] ? '. ' + item[2] : '') +
          (score !== null && d.ratingUpdated ? ' · ' + tx('updated') + ': ' + d.ratingUpdated : '');
        row.setAttribute('aria-describedby', tooltip.id);
        function showTooltip() {
          tooltip.hidden = false;
          tooltip.style.bottom = 'auto';
          var card = qv.getBoundingClientRect();
          var anchor = row.getBoundingClientRect();
          tooltip.style.maxHeight = (card.height - 12) + 'px';
          var height = tooltip.offsetHeight;
          var top = anchor.top - height - 6;
          if (top < card.top + 6 && anchor.bottom + height + 6 <= card.bottom - 6) top = anchor.bottom + 6;
          tooltip.style.top = (Math.max(card.top + 6, Math.min(top, card.bottom - height - 6)) - anchor.top) + 'px';
        }
        row.addEventListener('mouseenter', showTooltip);
        row.addEventListener('focus', showTooltip);
        row.appendChild(tooltip);
        list.appendChild(row);
      });
      section.hidden = !list.childElementCount;
    }

    function openQuickview(d) {
        qv.querySelector('.athlete-qv-avatar').src = d.image || d.avatar;
        qv.querySelector('.athlete-qv-avatar').alt = d.name;
        var isPlace = d.kind === 'place';
        // Pin địa danh hiện tiêu đề bài (bỏ tiền tố "[xx · series] :"),
        // tên địa điểm đưa xuống dòng Địa điểm trong grid.
        qv.querySelector('.athlete-qv-name').textContent = isPlace && d.title
          ? (cleanTourTitle(d.title) || d.name) : d.name;
        var nick = qv.querySelector('.athlete-qv-nick');
        nick.textContent = !isPlace && d.nick ? '“' + d.nick + '”' : '';
        nick.hidden = !nick.textContent;
        var summary = qv.querySelector('.athlete-qv-summary');
        summary.textContent = (isPlace ? d.subtitle : d.summary) || '';
        summary.hidden = !summary.textContent;
        renderScores(d);
        var hasScores = readScore(d.contentScore) !== null || (isPlace && readScore(d.destinationScore) !== null);
        var hasLegacyScore = d.score !== '' && d.score != null;
        renderFacts('.athlete-qv-rating', [
          [tx('f_ranking'), d.ranking], [tx('f_score'), hasScores ? '' : d.score],
          [tx('updated'), d.ranking || (!hasScores && hasLegacyScore) ? d.ratingUpdated : '']
        ]);
        renderFacts('.athlete-qv-grid', isPlace
          ? [[tx('f_place'), d.name], [tx('f_country'), COUNTRY_LABEL[d.country] || d.country, COUNTRY_CODE[d.country]], [tx('f_region'), d.region], [tx('f_area'), d.area], [tx('f_population'), d.population]]
          : [[tx('f_nationality'), COUNTRY_LABEL[d.country] || d.country, COUNTRY_CODE[d.country]], [tx('f_event'), d.event], [tx('f_best_rank'), d.rank]]);
        renderFacts('.athlete-qv-facts', isPlace
          ? [[tx('f_highlights'), d.highlights], [tx('f_best_time'), d.bestTime]]
          : [[tx('f_skills'), d.skills], [tx('f_achievement'), d.achievement]]);
        var more = qv.querySelector('.athlete-qv-more');
        more.open = false;
        more.hidden = !renderFacts('.athlete-qv-extra', isPlace
          ? [[tx('f_transport'), d.transport], [tx('f_food'), d.food],
             [tx('f_economy'), d.economy], [tx('f_festival'), d.festival]]
          : [[tx('f_hometown'), d.hometown], [tx('f_born'), d.born], [tx('f_height'), d.height],
             [tx('f_hand'), d.hand], [tx('f_debut'), d.debut]]);
        var directions = qv.querySelector('.athlete-qv-directions');
        directions.hidden = !isPlace;
        if (isPlace) directions.href = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(d.lat + ',' + d.lng);
        var google = qv.querySelector('.athlete-qv-google');
        var googleQuery = [d.name, d.country, isPlace ? '' : d.event].filter(Boolean).join(' ');
        google.href = 'https://www.google.com/search?q=' + encodeURIComponent(googleQuery);
        google.setAttribute('aria-label', tx('google_aria').replace('%1', d.name));
        qv.scrollTop = 0;
        qv.querySelector('.athlete-qv-link').href = d.url;
        qv.querySelector('.athlete-qv-link').textContent = d.kind === 'place'
          ? tx('view_post') : tx('view_profile');
        if (weather) {
          if (isPlace) weather.show(d); else weather.clear();
        }
        qv.hidden = false;
        currentPin = d;
        selectPin(d);
        try { history.replaceState(null, '', pinHash(d)); } catch (e) {}
    }

    var entries = window.__athletePins.map(function (d, i) {
      d.country = normalizeCountry(d.country);
      var icon = L.divIcon({
        className: 'athlete-pin-wrap' + (d.kind === 'place' ? ' place-pin-wrap' : ''),
        html: '<span class="athlete-pin' + (d.kind === 'place' ? ' place-pin' : '') + '" style="animation-delay:' + Math.min(i * 20, 1200) + 'ms">' +
              (d.avatar ? '<img src="' + d.avatar + '" alt="" draggable="false" decoding="async" loading="lazy">' : '') +
              '<span class="athlete-pin-shadow"></span></span>',
        iconSize: [44, 54], iconAnchor: [22, 52]
      });
      var m = L.marker([d.lat, d.lng], { icon: icon, riseOnHover: true });
      var tipHtml = d.kind === 'place'
        ? '<strong>' + (d.topic === 'food' && d.title ? d.title : d.name) + '</strong>' +
          (d.region ? '<br><small>' + d.region + '</small>' : '')
        : '<strong>' + d.name + '</strong>' +
          (d.nick ? '<br><em>“' + d.nick + '”</em>' : '') +
          '<br><small>' + (d.born ? d.born.split('/').pop() : '') +
          (d.hometown ? ' · ' + d.hometown : '') + '</small>';
      m.bindTooltip(tipHtml,
        { direction: 'top', offset: [0, -24], className: 'athlete-pin-tip' }
      );
      m.on('click', function () { stopTour(); openQuickview(d); });
      return {
        marker: m, d: d, kind: d.kind, topic: d.topic, url: d.url, region: d.region || '', series: d.series, country: d.country || '',
        searchText: normalizeText([d.name, d.title, d.nick, d.series, d.country, COUNTRY_LABEL[d.country], d.hometown,
          d.event, d.subtitle, d.region, d.economy, d.festival,
          CONTINENT_LABEL[COUNTRY_CONTINENT[d.country]] || ''].join(' '))
      };
    });

    // Gom các bài trùng tọa độ thành 1 ghim có số lượng — bấm vào hiện
    // danh sách để chọn bài, thay vì xếp chồng nhiều pin khó bấm.
    var clusters = [];
    var clusterGroups = Object.create(null);
    entries.forEach(function (en) {
      var ll = en.marker.getLatLng();
      var key = ll.lat.toFixed(5) + ',' + ll.lng.toFixed(5);
      (clusterGroups[key] = clusterGroups[key] || []).push(en);
    });
    Object.keys(clusterGroups).forEach(function (key) {
      var members = clusterGroups[key];
      if (members.length < 2) return;
      var isPlace = members[0].kind === 'place';
      var avatar = members.map(function (en) { return en.d.avatar; }).filter(Boolean)[0] || '';
      var cm = L.marker(members[0].marker.getLatLng(), {
        icon: L.divIcon({
          className: 'athlete-pin-wrap' + (isPlace ? ' place-pin-wrap' : '') + ' map-cluster-wrap',
          html: '<span class="athlete-pin' + (isPlace ? ' place-pin' : '') + ' map-cluster">' +
                (avatar ? '<img src="' + avatar + '" alt="" draggable="false" decoding="async" loading="lazy">' : '') +
                '<b class="map-cluster-count"></b>' +
                '<span class="athlete-pin-shadow"></span></span>',
          iconSize: [44, 54], iconAnchor: [22, 52]
        }),
        riseOnHover: true
      });
      cm.bindTooltip('', { direction: 'top', offset: [0, -24], className: 'athlete-pin-tip' });
      cm.bindPopup('', { className: 'map-cluster-popup', maxWidth: 280, offset: [0, -14] });
      var cl = { marker: cm, members: members, visList: [] };
      cm.on('click', function () {
        if (cl.visList.length === 1) { map.closePopup(); stopTour(); openQuickview(cl.visList[0].d); return; }
        if (!cl.visList.length) return;
        var html = buildClusterPopup(cl.visList, COUNTRY_LABEL);
        cm.getPopup().setContent(html);
      });
      cm.on('popupopen', function () {
        var node = cm.getPopup().getElement();
        if (!node || node._wired) return;
        node._wired = true;
        node.addEventListener('click', function (e) {
          var btn = e.target.closest('[data-idx]');
          if (!btn) return;
          map.closePopup();
          var en = cl.visList[+btn.dataset.idx];
          if (en) { stopTour(); openQuickview(en.d); }
        });
      });
      members.forEach(function (en) { en.cluster = cl; });
      clusters.push(cl);
    });

    // Khung nhìn mặc định bao trọn tất cả pin — tự tính theo dữ liệu
    // thay vì hardcode center/zoom (đổi chiều cao map không bị lệch).
    var homeBounds = L.latLngBounds(entries.map(function (en) {
      return en.marker.getLatLng();
    }));

    var filterBar = document.getElementById('athlete-map-filters');
    var seriesDrop = document.getElementById('filter-drop-series');
    var seriesLabel = seriesDrop ? seriesDrop.querySelector('.filter-drop-label') : null;
    var activeFilter = 'all', activeSeries = 'all';

    // Filter mặc định + ghi nhớ lựa chọn của người dùng
    var DEFAULT_FILTER = (window.__athleteMapConfig || {}).defaultFilter || 'all';
    var LS_KEY = 'map-filters';
    function saveFilters() {
      SiteStorage.setJSON(LS_KEY, { f: activeFilter, series: activeSeries });
    }
    // Hàng chip dưới filter bar: giữ chỗ cho các lựa chọn phụ sau này.
    // Chuyên đề đã hiện ngay trên nhãn dropdown nên không cần chip nữa.
    var chipsRow = document.getElementById('map-filter-chips');
    function renderChips() {
      if (chipsRow) chipsRow.hidden = !chipsRow.childElementCount;
    }

    // Nhãn dropdown Chuyên đề: hiện tên series đang chọn thay vì chữ
    // "Chuyên đề" trống — nhìn là biết đang lọc cái gì, không cần chip.
    function syncSeriesLabel() {
      if (!seriesLabel) return;
      var sel = activeSeries !== 'all' && seriesDrop
        ? seriesDrop.querySelector('[data-series="' + activeSeries + '"]') : null;
      seriesLabel.textContent = sel ? sel.textContent.trim() : tx('series');
    }

    function normalizeText(value) {
      return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    }

    var searchInput = document.getElementById('athlete-map-search');
    searchInput.addEventListener('input', function () { applyFilters(true); });

    function applyFilters(silent) {
      var shown = 0;
      var terms = normalizeText(searchInput.value).trim().split(/\s+/).filter(Boolean);
      entries.forEach(function (en) {
        var on;
        if (activeFilter === 'all') on = true;
        else if (activeFilter === 'Chuyên đề')
          on = activeSeries === 'all' ? !!en.series : en.series === activeSeries;
        else on = false;
        on = on && terms.every(function (term) { return en.searchText.indexOf(term) !== -1; });
        en._vis = on;
        if (en.cluster) {
          if (on) shown++;
          return;
        }
        if (on) {
          en.marker.addTo(map);
          var pinEl = en.marker.getElement() &&
            en.marker.getElement().querySelector('.athlete-pin');
          if (pinEl) pinEl.style.animationDelay = Math.min(shown * 20, 1200) + 'ms';
          shown++;
        }
        else map.removeLayer(en.marker);
      });
      clusters.forEach(function (cl) {
        cl.visList = cl.members.filter(function (en) { return en._vis; });
        map.removeLayer(cl.marker);
        cl.members.forEach(function (en) { map.removeLayer(en.marker); });
        if (!cl.visList.length) return;
        if (cl.visList.length === 1) {
          cl.visList[0].marker.addTo(map);
          return;
        }
        cl.marker.addTo(map);
        var cmEl = cl.marker.getElement();
        if (cmEl) {
          cmEl.querySelector('.map-cluster-count').textContent = cl.visList.length;
          var pinEl = cmEl.querySelector('.athlete-pin');
          if (pinEl) pinEl.style.animationDelay = Math.min(shown * 20, 1200) + 'ms';
        }
        cl.marker.setTooltipContent('<strong>' + tx('cluster_tip').replace('%1', cl.visList.length) + '</strong>');
      });
      if (count) count.textContent = shown;
      if (totalCount) totalCount.textContent = shown;
      renderChips();
      syncSeriesLabel();
      close();
      // Nút ▶ chuyên đề chỉ hiện khi đang lọc một chuyên đề cụ thể
      if (playBtn) playBtn.hidden = !(activeFilter === 'Chuyên đề' && activeSeries !== 'all' && shown > 1);
      stopTour();

      // Tự zoom theo filter: quốc gia cụ thể → khung nước đó;
      // "Tất cả" → về khung nhìn mặc định; còn lại fit theo các pin đang hiện
      if (silent) return;
      focusView();
    }

    // Bay về đúng khung nhìn của lựa chọn hiện tại — nút ◎ trên bản đồ
    // và filter đều đi qua hàm này (zoom luôn được áp theo vùng đích).
    function focusView() {
      if (activeFilter === 'all') {
        map.flyToBounds(homeBounds, { padding: [50, 50], duration: 1.0, maxZoom: 6 });
      } else {
        var bounds = [];
        entries.forEach(function (en) {
          if (en._vis !== false) bounds.push(en.marker.getLatLng());
        });
        if (bounds.length) {
          map.flyToBounds(L.latLngBounds(bounds), { padding: [50, 50], duration: 1.2, maxZoom: 7 });
        }
      }
    }

    function resetDrop(wrap, label, baseLabel, key, items) {
      wrap.querySelectorAll('.drop-item').forEach(function (b) {
        b.classList.toggle('drop-item-active', b.dataset[key] === 'all');
      });
      wrap.querySelectorAll('.drop-group-title').forEach(function (b) {
        b.classList.remove('drop-group-title-active');
      });
      label.textContent = baseLabel;
    }

    function setMainFilter(name, btn, silent) {
      activeFilter = name;
      filterBar.querySelectorAll(':scope > .home-tab, :scope .filter-drop > .home-tab').forEach(function (b) {
        b.classList.toggle('home-tab-active', b === btn);
      });
      if (name !== 'Chuyên đề' && activeSeries !== 'all' && seriesDrop) {
        activeSeries = 'all';
        resetDrop(seriesDrop, seriesLabel, tx('series'), 'series');
      }
      applyFilters(silent);
      saveFilters();
    }

    filterBar.addEventListener('click', function (e) {
      var btn = e.target.closest('button');
      if (!btn) return;
      // Chọn chuyên đề trong dropdown → tự bật filter Chuyên đề
      if (btn.dataset.series && seriesDrop) {
        activeSeries = btn.dataset.series;
        seriesDrop.querySelectorAll('.drop-item').forEach(function (b) {
          b.classList.toggle('drop-item-active', b === btn);
        });
        syncSeriesLabel();
        setMainFilter('Chuyên đề', seriesDrop.querySelector('[data-filter="Chuyên đề"]'));
        seriesDrop.classList.remove('open');
        return;
      }

      if (!btn.dataset.filter) return;
      var f = btn.dataset.filter;
      if (seriesDrop) {
        if (f === 'Chuyên đề') seriesDrop.classList.toggle('open');
        else seriesDrop.classList.remove('open');
      }
      if (f === activeFilter) {
        // Bấm lại nút đang active: Chuyên đề chỉ toggle menu (đã xử lý ở
        // trên), các nút khác đóng menu — không reset về "tất cả"
        // (menu không còn mục Tất cả; muốn bỏ lọc dùng nút × trên chip).
        if (seriesDrop && f !== 'Chuyên đề') seriesDrop.classList.remove('open');
      } else {
        setMainFilter(f, btn);
      }
    });

    // Phóng to trong tab trình duyệt — phủ viewport, giữ hàng filter phía trên
    var section = el.closest('.athlete-map-section');
    var fsBtn = document.getElementById('map-fs-btn');
    var expandBtn = document.getElementById('map-expand-btn');
    L.DomEvent.disableClickPropagation(el.querySelector('#map-fs-btn'));
    L.DomEvent.disableClickPropagation(expandBtn);
    L.DomEvent.disableClickPropagation(document.getElementById('map-center-btn'));
    var fullscreenFallback = false;
    function syncFullscreen() {
      var on = document.fullscreenElement === section || fullscreenFallback;
      section.classList.toggle('is-fullscreen', on);
      fsBtn.setAttribute('aria-pressed', String(on));
      fsBtn.title = on ? tx('exit_fullscreen') : tx('fullscreen');
      fsBtn.setAttribute('aria-label', fsBtn.title);
      document.body.style.overflow = on || section.classList.contains('is-max') ? 'hidden' : '';
      map.invalidateSize();
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    fsBtn.addEventListener('click', function () {
      if (document.fullscreenElement === section) {
        document.exitFullscreen().catch(function () {});
      } else if (fullscreenFallback) {
        fullscreenFallback = false;
        syncFullscreen();
      } else if (section.requestFullscreen && document.fullscreenEnabled) {
        section.requestFullscreen().catch(function () {
          fullscreenFallback = true;
          syncFullscreen();
        });
      } else {
        fullscreenFallback = true;
        syncFullscreen();
      }
    });
    if (window.ResizeObserver) new ResizeObserver(function () { map.invalidateSize(); }).observe(el);
    var navEl = document.querySelector('.navbar-custom');
    function updateNavOffset() {
      if (!section.classList.contains('is-max') && !section.classList.contains('is-fullscreen')) return;
      var navBottom = navEl ? navEl.getBoundingClientRect().bottom : 0;
      section.style.setProperty('--nav-h', Math.max(Math.round(navBottom), 0) + 'px');
    }
    if (navEl && window.ResizeObserver) new ResizeObserver(updateNavOffset).observe(navEl);
    if (navEl) navEl.addEventListener('transitionend', updateNavOffset);
    window.addEventListener('scroll', updateNavOffset, { passive: true });
    function setMax(on) {
      section.classList.toggle('is-max', on);
      updateNavOffset();
      document.body.style.overflow = on || section.classList.contains('is-fullscreen') ? 'hidden' : '';
      expandBtn.textContent = on ? '↙' : '↗';
      expandBtn.title = on ? tx('collapse') : tx('expand');
      expandBtn.setAttribute('aria-label', expandBtn.title);
      expandBtn.setAttribute('aria-pressed', String(on));
      setTimeout(function () { map.invalidateSize(); }, 60);
    }
    expandBtn.addEventListener('click', function () {
      setMax(!section.classList.contains('is-max'));
    });
    document.getElementById('map-center-btn').addEventListener('click', function () {
      close();
      focusView();
    });

    // ===== Auto-play chuyên đề: logic tour (TTS + ghi âm + nhạc nền
    // + phím tắt) tách sang assets/js/map-tour.js (module MapTour).
    var tourCtl = window.MapTour ? window.MapTour.init({
      map: map,
      entries: entries,
      openQuickview: openQuickview,
      tx: tx,
      licon: licon,
      seriesName: function () {
        var b = seriesDrop && seriesDrop.querySelector('[data-series="' + activeSeries + '"]');
        return b ? b.textContent.trim() : activeSeries;
      },
      cfg: window.__athleteMapConfig || {},
      speech: window.speechSynthesis || null,
      reducedMotion: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      store: window.SiteStorage
    }) : null;
    var playBtn = tourCtl ? tourCtl.playBtn : null;
    function stopTour() { if (tourCtl) tourCtl.stop(); }

    // ===== Cài đặt bản đồ (icon bánh răng cạnh nút "i"): giọng đọc,
    // nhạc nền mặc định, hiện thời tiết, hiệu ứng chuyển động — lưu qua
    // SiteStorage, áp ngay không cần reload (trừ voice: áp từ pin kế).
    (function initMapSettings() {
      var st = window.SiteStorage;
      var box = document.getElementById('map-settings');
      if (!st || !box) return;
      var mapEl = document.getElementById('athlete-map');
      var voiceClip = document.getElementById('set-voice-clip');
      var voiceTts = document.getElementById('set-voice-tts');
      var musicCb = document.getElementById('set-music');
      var weatherCb = document.getElementById('set-weather');
      var soundCb = document.getElementById('set-wxsound');
      var animCb = document.getElementById('set-anim');
      // Giá trị mặc định: ưu tiên mp3, nhạc TẮT, weather/anim BẬT.
      var voice = st.get('map-voice', 'clip');
      if (voiceClip && voiceTts) {
        voiceClip.checked = voice !== 'tts';
        voiceTts.checked = voice === 'tts';
        box.addEventListener('change', function (e) {
          if (e.target.name === 'map-voice') st.set('map-voice', e.target.value);
        });
      }
      if (musicCb) {
        musicCb.checked = st.get('map-music', 'off') === 'on';
        musicCb.addEventListener('change', function () {
          st.set('map-music', musicCb.checked ? 'on' : 'off');
        });
      }
      function applyFlags() {
        if (!mapEl) return;
        mapEl.classList.toggle('no-weather', st.get('map-weather', 'on') === 'off');
        mapEl.classList.toggle('no-anim', st.get('map-anim', 'on') === 'off');
        mapEl.classList.toggle('no-pin-bounce', st.get('map-pin-bounce', 'on') === 'off');
      }
      if (weatherCb) {
        weatherCb.checked = st.get('map-weather', 'on') !== 'off';
        weatherCb.addEventListener('change', function () {
          st.set('map-weather', weatherCb.checked ? 'on' : 'off');
          applyFlags();
          // Tắt thời tiết thì âm thanh môi trường cũng ngừng theo
          if (weather) weather.setSound(weatherCb.checked && soundCb && soundCb.checked);
        });
      }
      // Âm thanh thời tiết mặc định TẮT — người dùng tự bật vì tiếng
      // động bất ngờ dễ gây khó chịu (giống quy ước nhạc nền).
      if (soundCb && weather) {
        soundCb.checked = st.get('map-wx-sound', 'off') === 'on';
        weather.setSound(soundCb.checked && (!weatherCb || weatherCb.checked));
        soundCb.addEventListener('change', function () {
          st.set('map-wx-sound', soundCb.checked ? 'on' : 'off');
          weather.setSound(soundCb.checked);
        });
      }
      if (animCb) {
        animCb.checked = st.get('map-anim', 'on') !== 'off';
        animCb.addEventListener('change', function () {
          st.set('map-anim', animCb.checked ? 'on' : 'off');
          applyFlags();
        });
      }
      var bounceCb = document.getElementById('set-pin-bounce');
      if (bounceCb) {
        bounceCb.checked = st.get('map-pin-bounce', 'on') !== 'off';
        bounceCb.addEventListener('change', function () {
          st.set('map-pin-bounce', bounceCb.checked ? 'on' : 'off');
          applyFlags();
          selectPin(currentPin);
        });
      }
      var centerCb = document.getElementById('set-autocenter');
      if (centerCb) {
        centerCb.checked = st.get('map-autocenter', 'on') !== 'off';
        centerCb.addEventListener('change', function () {
          st.set('map-autocenter', centerCb.checked ? 'on' : 'off');
        });
      }
      applyFlags();
    })();

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (fullscreenFallback) {
        fullscreenFallback = false;
        syncFullscreen();
      } else if (!document.fullscreenElement && section.classList.contains('is-max')) setMax(false);
    });

    // Đóng dropdown khi click ra ngoài
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.filter-drop')) {
        if (seriesDrop) seriesDrop.classList.remove('open');
      }
    });

    // Khôi phục filter lần trước (localStorage), fallback về default
    try {
      var saved = SiteStorage.getJSON(LS_KEY, {});
      var f = ['all', 'Chuyên đề'].indexOf(saved.f) >= 0 ? saved.f : DEFAULT_FILTER;
      if (f === 'Chuyên đề' && !seriesDrop) f = 'all';
      if (saved.series && seriesDrop && seriesDrop.querySelector('[data-series="' + saved.series + '"]')) {
        activeSeries = saved.series;
        var seb = seriesDrop.querySelector('[data-series="' + saved.series + '"]');
        var allSeb = seriesDrop.querySelector('[data-series="all"]');
        if (allSeb) allSeb.classList.remove('drop-item-active');
        seb.classList.add('drop-item-active');
      }
      var initBtn = f === 'all' ? filterBar.querySelector('[data-filter="all"]')
        : seriesDrop && seriesDrop.querySelector(':scope > .home-tab');
      setMainFilter(f, initBtn); // căn khung nhìn theo filter đã lưu, giống bấm nút ◎
    } catch (e) {}

    // Deep-link #pin=<slug> trong URL được chia sẻ: mở thẳng quickview
    // pin đó sau khi map + filter đã sẵn sàng.
    var deepPin = (location.hash.match(/^#pin=(.+)$/) || [])[1];
    if (deepPin) {
      var deepSlug = decodeURIComponent(deepPin);
      var deepTarget = entries.filter(function (en) { return slugOf(en.d) === deepSlug; })[0];
      if (deepTarget) {
        var deepLl = deepTarget.marker.getLatLng();
        map.setView(deepLl, Math.max(map.getZoom(), 5));
        openQuickview(deepTarget.d);
      }
    }
  }

  // Data pin nằm trong /map-pins.json (plugin map_pins_index.rb xuất):
  // fetch xong mới initMap — marker xuất hiện sau 1 nhịp thay vì nhúng
  // sẵn trong HTML như trước.
  function boot() {
    var cfg = window.__athleteMapConfig || {};
    if (!window.L || !cfg.pinsUrl || !window.MapPins) return;
    // Promise public để module khác (travel-spinner) chờ pins sẵn sàng
    window.__mapPinsReady = window.MapPins.load(cfg.pinsUrl, cfg);
    var loading = document.getElementById('map-loading');
    window.__mapPinsReady
      .then(function (pins) {
        if (loading) loading.remove();
        window.__athletePins = pins;
        initMap();
      })
      .catch(function () {
        if (loading) loading.remove();
        var S = window.__mapStrings || {};
        var el = document.getElementById('athlete-map');
        if (el) el.insertAdjacentHTML('beforeend',
          '<p class="map-load-error">' + (S.load_failed_pins || 'Không tải được dữ liệu bản đồ — thử tải lại trang.') + '</p>');
      });
  }

  if (window.L) boot();
  else document.addEventListener('DOMContentLoaded', boot);
})();
