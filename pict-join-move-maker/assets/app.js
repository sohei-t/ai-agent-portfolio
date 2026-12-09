/* =============================================================
   PICT-JOIN — app.js
   画像・動画(MP4)取り込み（フォルダ/D&D）→ フィルムストリップ管理 →
   ffmpeg.wasm で MP4 生成 → プレビュー/ダウンロード
   ============================================================= */
(function () {
  'use strict';

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var dropzone   = $('dropzone');
  var folderInput= $('folderInput');
  var filesInput = $('filesInput');
  var bgmInput   = $('bgmInput');
  var recursive  = $('recursive');
  var stripSection = $('stripSection');
  var filmstrip  = $('filmstrip');
  var countLabel = $('countLabel');
  var totalLabel = $('totalLabel');
  var sortSelect = $('sortSelect');
  var durationRange = $('durationRange');
  var durationValue = $('durationValue');
  var transitionSelect = $('transitionSelect');
  var transRange = $('transRange');
  var transValue = $('transValue');
  var crossfadeOpts = $('crossfadeOpts');
  var bgField    = $('bgField');
  var bgLabel    = $('bgLabel');
  var resSelect  = $('resSelect');
  var orientValue= $('orientValue');
  var vlenField  = $('vlenField');
  var durationLabel = $('durationLabel');
  var autoCrop   = $('autoCrop');
  var bgmChip    = $('bgmChip');
  var bgmName    = $('bgmName');
  var generateBtn= $('generateBtn');
  var abortBtn   = $('abortBtn');
  var resetBtn   = $('resetBtn');
  var genLabel   = $('genLabel');
  var warn       = $('warn');
  var progress   = $('progress');
  var progressBar= $('progressBar');
  var progressPhase = $('progressPhase');
  var progressPct= $('progressPct');
  var logLine    = $('logLine');
  var monitor    = $('monitor');
  var preview    = $('preview');
  var downloadBtn= $('downloadBtn');
  var outMeta    = $('outMeta');

  // ---------- state ----------
  var items = [];          // { id, file(Blob), name, size, lastModified, url, kind:'image'|'video' }
  var bgmFile = null;
  var overlayFile = null;
  var seq = 0;
  var busy = false;
  var aborting = false;
  var progressHook = null; // ffmpeg の進捗(0〜1)を受け取る関数。null の間は全体バーに反映しない
  var lastLogDuration = 0; // 直近 exec の入力の長さ（ログの "Duration:" から。動画の長さが不明な時の保険）
  var lastVideoURL = null;

  var IMG_RE = /\.(jpe?g|png|gif|bmp|webp|avif)$/i;
  var VID_RE = /\.(mp4|m4v)$/i;
  function isImage(f) { return (f.type && f.type.indexOf('image/') === 0) || IMG_RE.test(f.name || ''); }
  function isVideoFile(f) { return f.type === 'video/mp4' || f.type === 'video/x-m4v' || VID_RE.test(f.name || ''); }
  function isMedia(f) { return isImage(f) || isVideoFile(f); }
  function videoCount() { var c = 0; for (var i = 0; i < items.length; i++) if (items[i].kind === 'video') c++; return c; }
  function keyOf(f) { return (f.name || '') + ':' + (f.size || 0) + ':' + (f.lastModified || 0); }

  // ============================================================
  //  取り込み
  // ============================================================

  // webkitdirectory：相対パス階層で「直下のみ / 再帰」を判定
  function fromFolderInput(fileList) {
    var rec = recursive.checked, out = [];
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      if (!isMedia(f)) continue;
      var rel = f.webkitRelativePath || f.name;
      var depth = rel.split('/').length; // root/file=2, root/sub/file=3
      if (!rec && depth > 2) continue;
      out.push(f);
    }
    return out;
  }

  // フォルダ選択：File System Access API（showDirectoryPicker）を優先。
  // 正式な「フォルダを選ぶ」ダイアログで、再帰/直下も確実に制御できる。
  // 非対応（Safari/Firefox 等）は webkitdirectory input にフォールバック。
  function readDirHandle(dirHandle, recursive, out) {
    return (async function () {
      for await (var entry of dirHandle.values()) {
        if (entry.kind === 'file') {
          try { var f = await entry.getFile(); if (isMedia(f)) out.push(f); } catch (_) {}
        } else if (entry.kind === 'directory' && recursive) {
          await readDirHandle(entry, recursive, out);
        }
      }
    })();
  }
  function pickFolder() {
    if (window.showDirectoryPicker) {
      window.showDirectoryPicker().then(function (handle) {
        var out = [];
        return readDirHandle(handle, recursive.checked, out).then(function () { addFiles(out); });
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return; // ユーザーがキャンセル
        flash('フォルダを読み込めませんでした: ' + (e && e.message ? e.message : e), true);
      });
      return;
    }
    folderInput.click(); // フォールバック
  }

  // D&D：フォルダは webkitGetAsEntry で走査（再帰チェックに従う）
  function readAllEntries(reader) {
    return new Promise(function (resolve, reject) {
      var acc = [];
      var step = function () {
        reader.readEntries(function (batch) {
          if (!batch.length) { resolve(acc); return; }
          acc = acc.concat(Array.prototype.slice.call(batch));
          step();
        }, reject);
      };
      step();
    });
  }
  function walkEntry(entry, rec, out, depth) {
    if (entry.isFile) {
      return new Promise(function (res) {
        entry.file(function (f) { if (isMedia(f)) out.push(f); res(); }, function () { res(); });
      });
    }
    if (entry.isDirectory) {
      if (depth > 0 && !rec) return Promise.resolve(); // 非再帰：サブフォルダへ降りない
      var reader = entry.createReader();
      return readAllEntries(reader).then(function (entries) {
        return entries.reduce(function (p, e) {
          return p.then(function () { return walkEntry(e, rec, out, depth + 1); });
        }, Promise.resolve());
      });
    }
    return Promise.resolve();
  }
  function fromDataTransfer(dt) {
    var rec = recursive.checked;
    var entries = [];
    if (dt.items && dt.items.length) {
      for (var i = 0; i < dt.items.length; i++) {
        var it = dt.items[i];
        var entry = it.webkitGetAsEntry && it.webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
    }
    if (entries.length) {
      var out = [];
      return entries.reduce(function (p, e) {
        return p.then(function () { return walkEntry(e, rec, out, 0); });
      }, Promise.resolve()).then(function () { return out; });
    }
    // フォールバック：フラットなファイル群
    var flat = [];
    var fl = dt.files || [];
    for (var j = 0; j < fl.length; j++) if (isMedia(fl[j])) flat.push(fl[j]);
    return Promise.resolve(flat);
  }

  function addFiles(files) {
    if (!files || !files.length) { flash('対応する画像・動画（MP4）が見つかりませんでした'); return; }
    var existing = {};
    items.forEach(function (it) { existing[keyOf(it.file)] = true; });
    var added = 0;
    files.forEach(function (f) {
      var k = keyOf(f);
      if (existing[k]) return;
      existing[k] = true;
      items.push({
        id: ++seq, file: f, name: f.name || ('image-' + seq),
        size: f.size || 0, lastModified: f.lastModified || 0,
        url: URL.createObjectURL(f),
        kind: isVideoFile(f) ? 'video' : 'image',
        w: 0, h: 0, crop: null, probe: null   // 寸法・黒帯は probeItem で非同期に解析
      });
      probeItem(items[items.length - 1]);
      added++;
    });
    if (added) applySort();
    render();
    syncBgField();
    if (added) flash(added + ' 点を追加しました', false);
  }

  // ============================================================
  //  素材の解析（縦横サイズ / 動画に焼き込まれた黒帯）
  //   → 出力の向き（自動）の判定と、動画の黒帯カットに使う
  // ============================================================
  var videoProbeQueue = Promise.resolve(); // 動画の解析は1本ずつ（<video> を同時に大量に開かない）
  function probeItem(it) {
    var run = it.kind === 'video'
      ? (videoProbeQueue = videoProbeQueue.then(function () { return probeVideo(it); }))
      : probeImage(it);
    it.probe = run.catch(function () {}).then(function () { if (!busy) updateSummary(); });
  }
  function waitProbes() { return Promise.all(items.map(function (it) { return it.probe; })); }

  function probeImage(it) {
    // <img> は EXIF の回転を反映した寸法を返す（スマホの縦写真も縦として扱える）
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () { it.w = img.naturalWidth; it.h = img.naturalHeight; res(); };
      img.onerror = function () { res(); };
      img.src = it.url;
    });
  }

  // 動画：使う範囲（先頭〜最大10秒）から4コマを縮小して取り出し、
  // 「どのコマでも暗いままの列・行」を黒帯とみなして切り取り範囲（割合）を求める。
  function probeVideo(it) {
    return new Promise(function (resolve) {
      var v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      var finished = false;
      var timer = setTimeout(finish, 15000); // 再生できない形式などは諦めて「不明」扱い
      function finish() {
        if (finished) return; finished = true; clearTimeout(timer);
        v.onseeked = v.onloadedmetadata = v.onerror = null;
        v.removeAttribute('src'); try { v.load(); } catch (_) {}
        resolve();
      }
      v.onerror = finish;
      v.onloadedmetadata = function () {
        it.w = v.videoWidth; it.h = v.videoHeight; // 回転情報は反映済み
        it.dur = isFinite(v.duration) ? v.duration : 0; // 「動画の全編」モードの尺
        if (!it.w || !it.h) return finish();
        var span = Math.min(isFinite(v.duration) ? v.duration : 0, 10);
        var times = span > 0.4 ? [0.1, 0.35, 0.6, 0.85].map(function (f) { return span * f; }) : [0];
        var SW = 160, SH = Math.max(2, Math.round(SW * it.h / it.w));
        var c = document.createElement('canvas'); c.width = SW; c.height = SH;
        var ctx = c.getContext('2d', { willReadFrequently: true });
        var colMax = new Uint8Array(SW), rowMax = new Uint8Array(SH);
        var k = 0;
        function grab() {
          try {
            ctx.drawImage(v, 0, 0, SW, SH);
            var d = ctx.getImageData(0, 0, SW, SH).data;
            for (var y = 0; y < SH; y++) for (var x = 0; x < SW; x++) {
              var i = (y * SW + x) * 4, l = Math.max(d[i], d[i + 1], d[i + 2]);
              if (l > colMax[x]) colMax[x] = l;
              if (l > rowMax[y]) rowMax[y] = l;
            }
          } catch (_) { return false; }
          return true;
        }
        function next() {
          if (k >= times.length) { analyze(); return finish(); }
          var t = times[k++];
          if (t === 0 && v.readyState >= 2) { if (!grab()) return finish(); return next(); }
          v.currentTime = t;
        }
        v.onseeked = function () { if (!grab()) return finish(); next(); };
        function analyze() {
          var TH = 24; // この明るさ以下しか出てこない列・行＝黒帯
          var L = 0, R = SW - 1, T = 0, B = SH - 1;
          while (L < SW && colMax[L] <= TH) L++;
          while (R > L && colMax[R] <= TH) R--;
          while (T < SH && rowMax[T] <= TH) T++;
          while (B > T && rowMax[B] <= TH) B--;
          if (L >= R || T >= B) return; // ほぼ真っ黒 → 判定しない
          var fx = L / SW, fw = (R - L + 1) / SW, fy = T / SH, fh = (B - T + 1) / SH;
          if (fw > 0.97) { fx = 0; fw = 1; } else { fx += 1 / SW; fw -= 2 / SW; } // 縁の暗い残りを避けて1px内側へ
          if (fh > 0.97) { fy = 0; fh = 1; } else { fy += 1 / SH; fh -= 2 / SH; }
          it.crop = (fw < 1 || fh < 1) ? { x: fx, y: fy, w: fw, h: fh } : null;
        }
        next();
      };
      v.src = it.url;
    });
  }

  // 黒帯カット後の実効サイズ（向きの自動判定用）
  function effDims(it) {
    if (!it.w || !it.h) return null;
    var c = (it.kind === 'video' && autoCrop.checked && it.crop) ? it.crop : null;
    return { w: it.w * (c ? c.w : 1), h: it.h * (c ? c.h : 1) };
  }

  // ============================================================
  //  並び替え / 並べ替え（手動DnD）
  // ============================================================
  function applySort() {
    var order = sortSelect.value;
    if (order === 'name') {
      items.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); });
    } else if (order === 'date') {
      items.sort(function (a, b) { return a.lastModified - b.lastModified; });
    } else if (order === 'random') {
      for (var i = items.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = items[i]; items[i] = items[j]; items[j] = t; }
    }
    // 'manual' は現状維持
  }

  var dragIndex = -1;
  function onDragStart(e) { dragIndex = +this.dataset.index; this.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(dragIndex)); } catch (_) {} }
  function onDragOver(e) { e.preventDefault(); this.classList.add('over'); e.dataTransfer.dropEffect = 'move'; }
  function onDragLeave() { this.classList.remove('over'); }
  function onDrop(e) {
    e.preventDefault(); e.stopPropagation();
    this.classList.remove('over');
    var to = +this.dataset.index;
    if (dragIndex < 0 || dragIndex === to) return;
    var moved = items.splice(dragIndex, 1)[0];
    items.splice(to, 0, moved);
    sortSelect.value = 'manual';
    render();
  }
  function onDragEnd() { this.classList.remove('dragging'); dragIndex = -1; }

  // ============================================================
  //  描画
  // ============================================================
  function fmtTime(sec) {
    sec = Math.round(sec);
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  var MAX_THUMBS = 300; // 大量選択時に描画するサムネイルの上限（状態は全件保持）
  function render() {
    stripSection.hidden = items.length === 0;
    filmstrip.innerHTML = '';
    var shown = Math.min(items.length, MAX_THUMBS);
    for (var i = 0; i < shown; i++) {
      var it = items[i];
      var frame = document.createElement('div');
      frame.className = 'frame';
      frame.draggable = true;
      frame.dataset.index = i;
      frame.innerHTML =
        '<span class="idx">' + (i + 1) + '</span>' +
        '<button class="rm" title="除外" aria-label="除外">×</button>' +
        (it.kind === 'video'
          ? '<video muted playsinline preload="metadata" src="' + it.url + '#t=0.1"></video><span class="vbadge">▶ MP4</span>'
          : '<img alt="" loading="lazy" decoding="async" src="' + it.url + '" />') +
        '<div class="name" title="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + '</div>';
      (function (id) {
        frame.querySelector('.rm').addEventListener('click', function (ev) { ev.stopPropagation(); removeItem(id); });
      })(it.id);
      frame.addEventListener('dragstart', onDragStart);
      frame.addEventListener('dragover', onDragOver);
      frame.addEventListener('dragleave', onDragLeave);
      frame.addEventListener('drop', onDrop);
      frame.addEventListener('dragend', onDragEnd);
      filmstrip.appendChild(frame);
    }
    if (items.length > MAX_THUMBS) {
      var more = document.createElement('div');
      more.className = 'frame frame-more';
      more.innerHTML = '<div class="more-n">+' + (items.length - MAX_THUMBS) + '</div><div class="more-t">点（並び順で処理）</div>';
      filmstrip.appendChild(more);
    }
    updateSummary();
  }

  function removeItem(id) {
    var idx = items.findIndex(function (it) { return it.id === id; });
    if (idx < 0) return;
    URL.revokeObjectURL(items[idx].url);
    items.splice(idx, 1);
    syncBgField();
    render();
  }

  function clearAll() {
    items.forEach(function (it) { URL.revokeObjectURL(it.url); });
    items = [];
    syncBgField();
    render();
  }

  // 生成所要時間のざっくり目安（ブラウザ単一スレッド・端末性能で変動）
  function estimateLabel(s, units) {
    var baseFps = s.mode === 'simple' ? 55 : (s.mode === 'crossfade' ? 24 : 21); // 720p 実測ベース(ブラウザ補正後)
    var pxRatio = Math.max(0.5, (s.width * s.height) / (1280 * 720));
    var sec = 0;
    units.forEach(function (u) {
      if (u.type === 'video') {
        // 全編の動画：元動画のデコード＋本エンコード（720p で毎秒 約20コマ が目安。1080p 元動画の実測は約35コマ、
        // 4K/HEVC の元動画はデコードが重く遅くなるため控えめに見積もる）
        sec += 3 + u.dur * s.fps / (20 / pxRatio);
      } else {
        var vids = u.items.filter(function (it) { return it.kind === 'video'; }).length;
        sec += u.dur * s.fps / (baseFps / pxRatio) + (u.items.length - vids) * 0.12 + vids * (4 + s.duration * 4);
      }
    });
    var min = sec / 60;
    if (min < 1) return '1分未満';
    if (min < 10) return '約' + (Math.round(min * 2) / 2) + '分';
    return '約' + Math.round(min) + '分';
  }

  // 生成の単位（セグメント）を組み立てる。
  //  - 「動画の全編」モードの動画は 1 本で 1 セグメント（表示時間で切らず最後まで・完成エンコード）
  //    → 前後の素材とは無劣化結合（つなぎ目はカット切り替え）
  //  - それ以外（写真・「表示時間で切る」モードの動画）はメモリ安全域ごとにまとめて 1 セグメント
  function planUnits(s) {
    var d = VideoBuilder.clampDuration(s.duration);
    var t = VideoBuilder.clampTransition(s.transitionDur, d);
    var BATCH = (s.mode === 'kenburns') ? 40 : 60; // メモリ安全域（写真1枚=重み1）
    var VIDEO_W = 4;                               // 中間クリップはデコーダ分メモリを食うので重み4
    var units = [], cur = [], wsum = 0;
    function flush() {
      if (!cur.length) return;
      units.push({ type: 'group', items: cur, dur: VideoBuilder.totalDuration(s.mode, cur.length, d, t) });
      cur = []; wsum = 0;
    }
    items.forEach(function (it) {
      if (it.kind === 'video' && s.videoLen === 'full') {
        flush();
        units.push({ type: 'video', item: it, dur: it.dur > 0 ? it.dur : d });
        return;
      }
      var wgt = it.kind === 'video' ? VIDEO_W : 1;
      if (cur.length && wsum + wgt > BATCH) flush();
      cur.push(it); wsum += wgt;
    });
    flush();
    units.forEach(function (u) { u.cost = u.type === 'video' ? 1 + u.dur * 2 : u.dur + u.items.length * 0.5; });
    return units;
  }
  function sumDur(units) { return Math.round(units.reduce(function (a, u) { return a + u.dur; }, 0) * 1000) / 1000; }

  function updateSummary() {
    var s = settings();
    var n = items.length;
    var vn = videoCount();
    countLabel.textContent = vn ? (n + ' 点（写真 ' + (n - vn) + '・動画 ' + vn + '）') : (n + ' 枚');
    var units = planUnits(s);
    var total = sumDur(units);
    totalLabel.textContent = 'TOTAL ' + fmtTime(total);
    var pending = items.some(function (it) { return !it.w; });
    orientValue.textContent = (s.orient === 'portrait' ? '縦 9:16' : '横 16:9') + ' ・ ' + s.width + '×' + s.height +
      (s.orientPref === 'auto' ? (pending && n ? '（自動・解析中…）' : '（自動）') : '');
    generateBtn.disabled = (n === 0 || busy);

    // 規模に応じた注意喚起 + 所要時間の目安
    var frames = Math.round(total * 30);
    var est = n > 0 ? estimateLabel(s, units) : '';
    var groups = units.filter(function (u) { return u.type === 'group'; }).length;
    var hasFull = units.some(function (u) { return u.type === 'video'; });
    if (busy) { /* 進行中はメッセージ維持 */ }
    else if (n === 0) { setNote('画像・動画（MP4）を読み込むと生成できます。すべての処理はこの端末内で完結します。', false); }
    else if (hasFull && frames > 4500) { setNote('⚠ 動画の全編を使うため完成尺 ' + fmtTime(total) + ' の長尺です。生成目安 ' + est + '（端末性能・元動画の画質で変動。途中で「中止」可・解像度↓で高速化）。', true); }
    else if (groups > 1 || n > 80 || frames > 4500) { setNote('⚠ ' + n + '点は分割処理（メモリ安全）で生成します。完成尺 ' + fmtTime(total) + ' / 生成目安 ' + est + '（端末性能で変動・途中で「中止」可・解像度↓で高速化）。', true); }
    else { setNote('完成尺 ' + fmtTime(total) + ' / 生成目安 ' + est + '（端末性能で変動）。準備OK。', false); }
  }

  // ============================================================
  //  設定の読み取り
  // ============================================================
  function settings() {
    var res = (resSelect.value || '1280x720').split('x');
    var modeEl = document.querySelector('input[name="mode"]:checked');
    var bgEl = document.querySelector('input[name="bg"]:checked');
    var orEl = document.querySelector('input[name="orient"]:checked');
    var pref = orEl ? orEl.value : 'auto';
    var orient = VideoBuilder.resolveOrientation(pref, items.map(effDims));
    var a = parseInt(res[0], 10), b = parseInt(res[1], 10); // 例: 1280x720
    var W = Math.max(a, b), H = Math.min(a, b);
    if (orient === 'portrait') { var tmp = W; W = H; H = tmp; } // 9:16 は縦横を入れ替え
    return {
      orient: orient, orientPref: pref, autoCrop: autoCrop.checked,
      videoLen: (document.querySelector('input[name="vlen"]:checked') || {}).value || 'full',
      mode: modeEl ? modeEl.value : 'simple',
      duration: parseFloat(durationRange.value),
      transition: transitionSelect.value || 'fade',
      transitionDur: parseFloat(transRange.value),
      background: bgEl ? bgEl.value : 'black',
      width: W,
      height: H,
      fps: 30
    };
  }

  // ============================================================
  //  ffmpeg.wasm
  // ============================================================
  var ffmpeg = null;
  var CORE_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd';
  var coreURLs = null; // core の blob URL（1回だけDLして使い回す）

  // ffmpeg.wasm は1つのインスタンスで exec を何度も続けると内部メモリが断片化・破損し、
  // 「RuntimeError: memory access out of bounds」で落ちることがある（既知の不具合）。
  // → exec は毎回「新品のインスタンス」で1回だけ実行する（runIsolated）。
  function loadCore() {
    if (coreURLs) return Promise.resolve(coreURLs);
    if (typeof FFmpegWASM === 'undefined' || typeof FFmpegUtil === 'undefined') {
      return Promise.reject(new Error('動画エンジンの読み込みに失敗しました（ネットワーク接続を確認してください）'));
    }
    setPhase('動画エンジンを準備中…（初回のみDL）');
    var toBlobURL = FFmpegUtil.toBlobURL;
    return Promise.all([
      toBlobURL(CORE_BASE + '/ffmpeg-core.js', 'text/javascript'),
      toBlobURL(CORE_BASE + '/ffmpeg-core.wasm', 'application/wasm')
    ]).then(function (urls) { coreURLs = urls; return urls; });
  }
  function killFFmpeg() { try { if (ffmpeg) ffmpeg.terminate(); } catch (_) {} ffmpeg = null; }
  async function freshFFmpeg() {
    var urls = await loadCore();
    killFFmpeg();
    var inst = new FFmpegWASM.FFmpeg();
    inst.on('log', function (e) {
      if (!e || !e.message) return;
      setLog(e.message);
      var m = !lastLogDuration && /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(e.message);
      if (m) lastLogDuration = (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]);
      try { console.log('[pict-join][ff]', e.message); } catch (_) {}
    });
    inst.on('progress', function (e) {
      if (!progressHook) return;
      if (e && typeof e.progress === 'number' && isFinite(e.progress)) progressHook(Math.max(0, Math.min(1, e.progress)));
    });
    ffmpeg = inst;
    await inst.load({ coreURL: urls[0], wasmURL: urls[1] });
    return inst;
  }

  function isCrash(e) {
    var m = String((e && (e.message || e)) || '');
    return /memory access out of bounds|RuntimeError|unreachable|Aborted|out of memory|OOM/i.test(m);
  }

  /**
   * 新品インスタンスで exec を1回だけ実行し、出力ファイルを返す。
   *  job = { args, files:{名前:Uint8Array}, video:{file, dir, name}|null, output, what }
   * wasm がクラッシュした場合は、インスタンスを作り直して1回だけ再試行する。
   */
  async function runIsolated(job) {
    for (var attempt = 0; attempt < 2; attempt++) {
      checkAbort();
      try {
        var ff = await freshFFmpeg();
        var names = Object.keys(job.files || {});
        // writeFile はバッファを worker へ「移譲」して元を空にするため、再試行に備えてコピーを渡す
        for (var i = 0; i < names.length; i++) await ff.writeFile(names[i], job.files[names[i]].slice());
        var args = job.args;
        if (job.video) {
          var src = null;
          try {
            await ff.createDir(job.video.dir);
            if (await ff.mount('WORKERFS', { blobs: [{ name: job.video.name, data: job.video.file }] }, job.video.dir)) src = job.video.dir + '/' + job.video.name;
          } catch (_) { src = null; }
          if (!src) { // WORKERFS 非対応コア → メモリへコピー
            src = job.video.name;
            await ff.writeFile(src, await FFmpegUtil.fetchFile(job.video.file));
          }
          args = args.map(function (a) { return a === '__SRC__' ? src : a; });
        }
        try { console.log('[pict-join] ffmpeg', args.join(' ')); } catch (_) {}
        lastLogDuration = 0;
        var rc = await ff.exec(args);
        checkAbort();
        if (rc !== 0) { var er = new Error('ffmpeg exit ' + rc); er.__rc = rc; throw er; }
        var out = await ff.readFile(job.output);
        killFFmpeg(); // メモリを即解放
        return out;
      } catch (e) {
        if (aborting || (e && e.__abort)) throw e;
        killFFmpeg();
        console.warn('[pict-join] exec failed (attempt ' + (attempt + 1) + '):', e);
        if (attempt === 0 && isCrash(e)) { setLog('動画エンジンを再起動して再試行中…'); continue; }
        var msg = isCrash(e)
          ? '動画エンジンのメモリが不足しました（' + job.what + '）。解像度を下げるか、素材の数を減らして再度お試しください'
          : (job.what + ' に失敗しました' + (e && e.__rc != null ? '（未対応の形式の可能性があります）' : '：' + (e && e.message ? e.message : e)));
        throw new Error(msg);
      }
    }
  }

  // 画像を「EXIF向き補正＋縮小」して JPEG 化（メモリ/速度の安定化）
  function capFor(s) { var L = Math.max(s.width, s.height); return Math.round(L * (s.mode === 'kenburns' ? 1.7 : 1.05)); }

  function makeCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') { try { return new OffscreenCanvas(w, h); } catch (_) {} }
    var c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function canvasToBlob(canvas, type, q) {
    if (canvas.convertToBlob) return canvas.convertToBlob({ type: type, quality: q });
    return new Promise(function (res) { canvas.toBlob(function (b) { res(b); }, type, q); });
  }
  function loadBitmap(file) {
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file, { imageOrientation: 'from-image' })
        .catch(function () { return createImageBitmap(file); });
    }
    // 旧環境フォールバック：<img> 経由
    return new Promise(function (res, rej) {
      var img = new Image(); var u = URL.createObjectURL(file);
      img.onload = function () { URL.revokeObjectURL(u); res(img); };
      img.onerror = function () { URL.revokeObjectURL(u); rej(new Error('画像を読み込めません: ' + file.name)); };
      img.src = u;
    });
  }
  // 中央に収める(contain) / 全面を覆う(cover) の矩形計算
  function fitRect(iw, ih, W, H) {
    var s = Math.min(W / iw, H / ih), w = Math.round(iw * s), h = Math.round(ih * s);
    return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: w, h: h };
  }
  function coverRect(iw, ih, W, H) {
    var s = Math.max(W / iw, H / ih), w = Math.round(iw * s), h = Math.round(ih * s);
    return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: w, h: h };
  }

  // 画像を前処理。
  //  - kenburns: 全体を保持したまま縮小（zoompan が動かす）
  //  - simple/crossfade: 最終フレーム(WxH)を Canvas で1回だけ合成（黒帯 or ぼかし背景）
  //    → ffmpeg 側は素通しになり、静止画を毎フレーム再合成しないので大幅に高速
  function preprocess(file, s) {
    return loadBitmap(file).then(function (bmp) {
      var canvas, ctx;
      if (s.mode === 'kenburns') {
        var cap = capFor(s);
        var scale = Math.min(1, cap / Math.max(bmp.width, bmp.height));
        var tw = Math.max(2, Math.round(bmp.width * scale)), th = Math.max(2, Math.round(bmp.height * scale));
        canvas = makeCanvas(tw, th); ctx = canvas.getContext('2d');
        ctx.drawImage(bmp, 0, 0, tw, th);
      } else {
        var W = s.width, H = s.height;
        canvas = makeCanvas(W, H); ctx = canvas.getContext('2d');
        var fit = VideoBuilder.effectiveFit(s.background, bmp.width / bmp.height, W / H);
        if (fit === 'fill') {
          // 余白なし：画面いっぱいに拡大し、はみ出しは中央基準でカット
          var cv = coverRect(bmp.width, bmp.height, W, H);
          ctx.drawImage(bmp, cv.x, cv.y, cv.w, cv.h);
        } else if (fit === 'blur') {
          // 低解像度に縮小→高品質拡大で軽量ぼかし背景（ctx.filter に依存せず全ブラウザで動作）
          var sw = Math.max(8, Math.round(W / 8)), sh = Math.max(8, Math.round(H / 8));
          var small = makeCanvas(sw, sh), sctx = small.getContext('2d');
          var cc = coverRect(bmp.width, bmp.height, sw, sh);
          sctx.drawImage(bmp, cc.x, cc.y, cc.w, cc.h);
          ctx.imageSmoothingEnabled = true;
          if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(small, 0, 0, W, H);
          ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(0, 0, W, H); // 前景を引き立てる薄暗幕
        } else {
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
        }
        if (fit !== 'fill') {
          var fr = fitRect(bmp.width, bmp.height, W, H);
          ctx.drawImage(bmp, fr.x, fr.y, fr.w, fr.h);
        }
      }
      if (bmp.close) bmp.close();
      return canvasToBlob(canvas, 'image/jpeg', 0.9);
    }).then(function (blob) {
      return blob.arrayBuffer();
    }).then(function (buf) { return new Uint8Array(buf); });
  }

  // 動画(MP4)を「先頭 D 秒・出力解像度・30fps・無音」の中間クリップに正規化して返す。
  // 元ファイルは WORKERFS でマウントして直接読む（巨大な動画を wasm メモリへコピーしない）。
  var vseq = 0;
  function normalizeVideo(item, s) {
    var file = item.file;
    var crop = s.autoCrop ? item.crop : null;
    var src = (item.w && item.h) ? (item.w * (crop ? crop.w : 1)) / (item.h * (crop ? crop.h : 1)) : 0;
    var fit = VideoBuilder.effectiveFit(s.background, src, s.width / s.height);
    var args = VideoBuilder.buildClipArgs({
      crop: crop,   // 作成済みムービー等に焼き込まれた黒帯を除去
      input: '__SRC__', width: s.width, height: s.height, fps: s.fps, duration: s.duration,
      // Ken Burns は余白設定が写真に無関係なので、動画だけに適用（UI でも動画がある時のみ表示）
      background: fit, output: 'clip.mp4'
    });
    progressHook = null; // 整形中の progress は全体バーに反映しない
    return runIsolated({
      args: args, files: {}, output: 'clip.mp4',
      video: { file: file, dir: '/vsrc' + (++vseq), name: 'src.mp4' },
      what: '動画「' + (file.name || 'video') + '」の読み込み'
    });
  }

  // 「動画の全編」モード：動画を最後まで、黒帯カット・向き合わせをして完成セグメントとして書き出す
  function encodeFullVideo(item, s, outName) {
    var file = item.file;
    var crop = s.autoCrop ? item.crop : null;
    var src = (item.w && item.h) ? (item.w * (crop ? crop.w : 1)) / (item.h * (crop ? crop.h : 1)) : 0;
    var args = VideoBuilder.buildClipArgs({
      input: '__SRC__', width: s.width, height: s.height, fps: s.fps,
      full: true, srcDuration: item.dur || 0, encode: 'final',
      crop: crop, background: VideoBuilder.effectiveFit(s.background, src, s.width / s.height),
      output: outName
    });
    return runIsolated({
      args: args, files: {}, output: outName,
      video: { file: file, dir: '/vsrc' + (++vseq), name: 'src.mp4' },
      what: '動画「' + (file.name || 'video') + '」のエンコード'
    });
  }

  // 重ねる画像を「向き補正＋枠に収まる大きさ」の PNG にする（透明部分を保持）
  function overlayPng(file, s) {
    var size = radioVal('ovsize') || 'm';
    var box = VideoBuilder.overlayBox(s.width, s.height, size);
    return loadBitmap(file).then(function (bmp) {
      var sc = Math.min(box.w / bmp.width, box.h / bmp.height);
      var w = Math.max(2, Math.round(bmp.width * sc / 2) * 2), h = Math.max(2, Math.round(bmp.height * sc / 2) * 2);
      var c = makeCanvas(w, h), ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return canvasToBlob(c, 'image/png');
    }).then(function (b) { return b.arrayBuffer(); }).then(function (buf) { return new Uint8Array(buf); });
  }

  // 音楽ファイルの長さ（秒）。読めなければ 0
  function audioDuration(file) {
    return new Promise(function (res) {
      var a = new Audio(), u = URL.createObjectURL(file), done = false;
      var fin = function (d) { if (done) return; done = true; URL.revokeObjectURL(u); res(isFinite(d) && d > 0 ? d : 0); };
      a.preload = 'metadata';
      a.onloadedmetadata = function () { fin(a.duration); };
      a.onerror = function () { fin(0); };
      setTimeout(function () { fin(0); }, 8000);
      a.src = u;
    });
  }

  function audioExt(file) {
    var m = (file.name || '').match(/\.[a-z0-9]+$/i);
    return m ? m[0].toLowerCase() : '.mp3';
  }

  // ============================================================
  //  生成
  // ============================================================
  function checkAbort() { if (aborting) { var e = new Error('aborted'); e.__abort = true; throw e; } }

  function generate() {
    if (busy || items.length === 0) return;
    var s = settings();
    busy = true; aborting = false; setBusy(true);
    progress.hidden = false;
    monitor.hidden = true;
    setProgress(2, '準備中…'); setLog('');

    runGenerate(s)
      .catch(function (err) {
        if (aborting || (err && err.__abort)) { aborting = false; return; }
        console.error(err);
        setPhase('エラー: ' + (err && err.message ? err.message : err));
        progressBar.style.background = '#e7563f';
        track('generate-failed', 'ムービー生成 失敗');
      })
      .then(function () {
        progressHook = null;
        busy = false; setBusy(false);
        setTimeout(function () { progressBar.style.background = ''; }, 50);
      });
  }

  // 素材を「セグメント」単位で順に生成し、複数あれば concat demuxer で無劣化結合する。
  //  - 写真のまとまり：ffmpeg.wasm のメモリ上限を超えないよう、最大 60 枚(Ken Burns 40)ごとに分割
  //  - 「動画の全編」モードの動画：1 本で 1 セグメント
  async function runGenerate(s) {
    setProgress(2, '素材を解析中…（向き・黒帯・長さ）');
    await waitProbes();
    s = settings(); // 解析結果で決まる「出力の向き」を反映
    await loadCore();

    var units = planUnits(s);
    var n = items.length;
    // 結合が必要か（セグメントが複数、または全編動画1本に BGM を重ねる場合）
    var needConcat = units.length > 1;   // BGM は最後に別工程で合成する
    var span = needConcat ? 86 : 94;
    var totalCost = units.reduce(function (a, u) { return a + u.cost; }, 0);
    var doneCost = 0, done = 0;
    function prog(unit, p, label) { setProgress(4 + span * Math.min(1, (doneCost + p * unit.cost) / totalCost), label); }


    var segs = {};   // セグメント名 → データ（結合時）
    var segNames = [];
    var out = null;

    for (var u = 0; u < units.length; u++) {
      checkAbort();
      var unit = units[u];
      var segOut = needConcat ? ('seg' + u + '.mp4') : 'output.mp4';
      var tag = units.length > 1 ? '区間 ' + (u + 1) + '/' + units.length + ' ' : '';
      var res;

      if (unit.type === 'video') {
        var vname = unit.item.name;
        prog(unit, 0, tag + '動画「' + vname + '」を全編エンコード中…');
        progressHook = (function (un, tg, nm) {
          return function (p) { prog(un, p, tg + '動画「' + nm + '」を全編エンコード中… ' + Math.round(p * 100) + '%'); };
        })(unit, tag, vname);
        res = await encodeFullVideo(unit.item, s, segOut);
        progressHook = null;
        if (!(unit.item.dur > 0) && lastLogDuration > 0) unit.dur = lastLogDuration; // 長さ不明時はログから
        done++;
      } else {
        var batch = unit.items;
        var inputs = [], kinds = [], files = {};
        for (var j = 0; j < batch.length; j++) {
          checkAbort();
          var label = tag + '素材を準備中… ' + (done + 1) + '/' + n;
          var nm;
          if (batch[j].kind === 'video') {
            prog(unit, 0.4 * j / batch.length, label + '（動画を整形中）');
            nm = 'in' + j + '.mp4';
            files[nm] = await normalizeVideo(batch[j], s);
            kinds.push('video');
          } else {
            nm = 'in' + j + '.jpg';
            files[nm] = await preprocess(batch[j].file, s);
            kinds.push('image');
          }
          inputs.push(nm);
          done++;
          prog(unit, 0.4 * (j + 1) / batch.length, label);
        }
        checkAbort();
        var args = VideoBuilder.buildArgs({
          inputs: inputs, kinds: kinds,
          mode: s.mode, duration: s.duration, transitionDur: s.transitionDur,
          transition: s.transition, background: s.background,
          composited: s.mode !== 'kenburns',          // simple/crossfade は Canvas 合成済み → 素通し
          width: s.width, height: s.height, fps: s.fps, output: segOut
        });
        progressHook = (function (un, tg) {
          return function (p) { prog(un, 0.4 + 0.6 * p, tg + 'エンコード中… ' + Math.round(p * 100) + '%'); };
        })(unit, tag);
        prog(unit, 0.4, tag + 'エンコード中…');
        res = await runIsolated({ args: args, files: files, output: segOut, what: tag ? tag + 'のエンコード' : 'ムービーのエンコード' });
        progressHook = null;
        files = null; // 入力を解放（メモリ確保）
      }
      doneCost += unit.cost;
      if (needConcat) { segs[segOut] = res; segNames.push(segOut); } else { out = res; }
    }

    var total = sumDur(units);
    if (needConcat) {
      checkAbort();
      setProgress(92, '結合中…（無劣化）');
      var listText = segNames.map(function (x) { return "file '" + x + "'"; }).join('\n') + '\n';
      segs['concat.txt'] = new TextEncoder().encode(listText);
      var cargs = VideoBuilder.buildConcatArgs({ list: 'concat.txt', audio: null, total: total, output: 'output.mp4' });
      out = await runIsolated({ args: cargs, files: segs, output: 'output.mp4', what: '結合' });
      segs = null;
    }

    // 仕上げ：画像を隅に重ねる（完成動画をもう一度エンコード）
    if (overlayFile) {
      checkAbort();
      var ovFiles = { 'base.mp4': out, 'overlay.png': await overlayPng(overlayFile, s) };
      out = null;
      progressHook = function (p) { setProgress(90 + 8 * p, '画像を重ねています… ' + Math.round(p * 100) + '%'); };
      setProgress(90, '画像を重ねています…');
      out = await runIsolated({
        args: VideoBuilder.buildOverlayArgs({
          input: 'base.mp4', image: 'overlay.png', width: s.width, height: s.height, fps: s.fps,
          position: radioVal('ovpos') || 'tr', size: radioVal('ovsize') || 'm', output: 'final.mp4'
        }),
        files: ovFiles, output: 'final.mp4', what: '画像の重ね貼り'
      });
      progressHook = null; ovFiles = null;
    }

    // BGM の合成（映像はそのままコピーなので速い）
    if (bgmFile) {
      checkAbort();
      setProgress(98, 'BGM を合成中…');
      var bgmDur = await audioDuration(bgmFile);
      var fit = radioVal('bgmfit') || 'video';
      var audioName = 'bgm' + audioExt(bgmFile);
      var bf = { 'base.mp4': out };
      bf[audioName] = await FFmpegUtil.fetchFile(bgmFile);
      out = await runIsolated({
        args: VideoBuilder.buildBgmArgs({ input: 'base.mp4', audio: audioName, fit: fit, videoDur: total, bgmDur: bgmDur, output: 'withbgm.mp4' }),
        files: bf, output: 'withbgm.mp4', what: 'BGM の合成'
      });
      bf = null;
      total = VideoBuilder.bgmTotal(fit, total, bgmDur);
    }

    setProgress(98, '仕上げ中…');
    var blob = new Blob([out.buffer], { type: 'video/mp4' });
    if (lastVideoURL) URL.revokeObjectURL(lastVideoURL);
    lastVideoURL = URL.createObjectURL(blob);
    preview.src = lastVideoURL;
    downloadBtn.href = lastVideoURL;
    downloadBtn.download = 'pict-join_' + stamp() + '.mp4';
    outMeta.textContent = s.width + '×' + s.height + ' • ' + fmtTime(total) + ' • ' + (blob.size / 1048576).toFixed(1) + ' MB';
    setProgress(100, '完成！');
    setLog('');   // 後片付け時の ffmpeg ログ（"Aborted()" 等）を完成画面に残さない
    track('generate-ok', 'ムービー生成 成功');
    setTimeout(showUsageStats, 5000);   // 集計に数秒かかるので少し待って表示を更新
    monitor.hidden = false;
    monitor.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function stamp() {
    var d = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  // ============================================================
  //  UI ヘルパ
  // ============================================================
  function setProgress(pct, phase) {
    pct = Math.max(0, Math.min(100, pct));
    progressBar.style.width = pct + '%';
    progressPct.textContent = Math.round(pct) + '%';
    if (phase) progressPhase.textContent = phase;
  }
  function setPhase(t) { progressPhase.textContent = t; }
  function setLog(t) { logLine.textContent = t; }

  // 利用回数の集計（GoatCounter）。送るのは「生成した/失敗した」というイベント名だけで、
  // 写真・動画・ファイル名・設定値は一切送らない。解析スクリプトが読めない環境（広告ブロック等）では何もしない。
  // 利用状況の表示（GoatCounter の公開カウンター）。読めなければ何も表示しない。
  //  - pict-join   : ページを開いた人数（同じ人の同じ日の再訪は 1 人）
  //  - generate-ok : ムービーが完成した回数
  var GC_BASE = 'https://sohei-t-apps.goatcounter.com/counter/';
  function fetchCount(path) {
    return fetch(GC_BASE + encodeURIComponent(path) + '.json', { cache: 'no-store' })
      .then(function (r) {
        if (r.status === 404) return '0';           // まだ 1 件も無い
        if (!r.ok) throw new Error('counter ' + r.status);
        return r.json().then(function (j) { return String(j.count).trim(); });
      });
  }
  function showUsageStats() {
    var el = $('usageStats');
    if (!el || !window.fetch || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
    Promise.all([fetchCount('pict-join'), fetchCount('generate-ok')])
      .then(function (c) {
        el.textContent = '👀 これまでの訪問 ' + c[0] + '人 ・ 🎬 作られたムービー ' + c[1] + '本';
        el.hidden = false;
      })
      .catch(function () { /* 集計サービスに届かないときは表示しない */ });
  }

  function track(path, title) {
    try {
      if (window.goatcounter && typeof window.goatcounter.count === 'function') {
        window.goatcounter.count({ path: path, title: title, event: true });
      }
    } catch (_) {}
  }
  function setBusy(b) {
    generateBtn.disabled = b || items.length === 0;
    generateBtn.classList.toggle('busy', b);
    genLabel.textContent = b ? '生成中…' : 'ムービーを生成';
    if (abortBtn) abortBtn.hidden = !b;
    if (resetBtn) resetBtn.disabled = b;
  }

  // リセット: 素材・重ねる画像・生成結果をクリアして次の処理へ（設定・BGMは維持。BGM は × でのみ外す）
  function resetAll() {
    if (busy) return;
    clearAll(); // 画像を全消去（objectURL も解放）
    if (overlayFile) clearOverlay();
    if (lastVideoURL) { URL.revokeObjectURL(lastVideoURL); lastVideoURL = null; }
    try { preview.pause(); } catch (_) {}
    preview.removeAttribute('src');
    try { preview.load(); } catch (_) {}
    downloadBtn.removeAttribute('href');
    monitor.hidden = true;
    progress.hidden = true;
    setProgress(0, '準備中…'); setLog('');
    progressBar.style.background = '';
    setNote('リセットしました。次の素材（画像・動画）を読み込んでください（設定・BGMは維持）。', false);
  }

  // 中止: ワーカーを終了して状態リセット（次回生成時に再ロード）
  function abortGenerate() {
    if (!busy) return;
    aborting = true;
    killFFmpeg(); progressHook = null;
    busy = false; setBusy(false);
    setProgress(0, '中止しました'); setLog('');
    progressBar.style.background = '';
  }
  // 余白処理の表示切替：Ken Burns の写真は全面を覆うので不要。ただし動画クリップには
  // ズームをかけないため、動画がある時だけ「動画のみ」に適用する設定として表示する。
  function syncBgField() {
    var hasVid = videoCount() > 0;
    vlenField.hidden = !hasVid; // 動画の長さモードは動画がある時だけ表示
    var full = hasVid && ((document.querySelector('input[name="vlen"]:checked') || {}).value || 'full') === 'full';
    durationLabel.textContent = full ? '1枚あたりの表示時間（写真）' : (hasVid ? '1枚（1本）あたりの表示時間' : '1枚あたりの表示時間');
    var modeEl = document.querySelector('input[name="mode"]:checked');
    var kb = modeEl && modeEl.value === 'kenburns';
    bgField.hidden = kb && videoCount() === 0;
    bgLabel.textContent = kb ? '余白の処理（動画のみ・縦横比が違う動画）' : '余白の処理（縦横比が違う写真・動画）';
  }
  function setNote(t, isWarn) { warn.textContent = t; warn.classList.toggle('warn', !!isWarn); }
  function flash(t, isWarn) { setNote(t, isWarn !== false ? isWarn : false); }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ============================================================
  //  サンプル画像（試用）
  // ============================================================
  function makeSample(i, w, h, c1, c2, label) {
    var canvas = makeCanvas(w, h);
    var ctx = canvas.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = 'bold ' + Math.round(h * 0.32) + 'px Sora, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2);
    return canvasToBlob(canvas, 'image/jpeg', 0.9).then(function (blob) {
      blob.name = 'sample-' + (i + 1) + '.jpg';
      blob.lastModified = Date.now() + i;
      return blob;
    });
  }
  function loadSamples() {
    var defs = [
      [1600, 900, '#1e3a8a', '#3b82f6', '01'],
      [900, 1600, '#7f1d1d', '#ef4444', '02'],
      [1200, 1200, '#064e3b', '#10b981', '03'],
      [1600, 900, '#78350f', '#f59e0b', '04'],
      [1400, 1050, '#3730a3', '#818cf8', '05']
    ];
    Promise.all(defs.map(function (d, i) { return makeSample(i, d[0], d[1], d[2], d[3], d[4]); }))
      .then(function (blobs) { addFiles(blobs); });
  }

  // ============================================================
  //  イベント配線
  // ============================================================
  // ドロップゾーン
  dropzone.addEventListener('click', function (e) {
    if (e.target.closest('button') || e.target.closest('.check')) return;
    filesInput.click();
  });
  dropzone.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); filesInput.click(); } });
  ['dragenter', 'dragover'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); dropzone.classList.add('drag'); });
  });
  ['dragleave', 'dragend'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); if (e.target === dropzone) dropzone.classList.remove('drag'); });
  });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault(); e.stopPropagation(); dropzone.classList.remove('drag');
    fromDataTransfer(e.dataTransfer).then(addFiles);
  });

  $('pickFolderBtn').addEventListener('click', pickFolder);
  $('pickFilesBtn').addEventListener('click', function () { filesInput.click(); });
  $('addMoreBtn').addEventListener('click', function () { filesInput.click(); });
  $('sampleBtn').addEventListener('click', loadSamples);
  $('clearBtn').addEventListener('click', clearAll);

  folderInput.addEventListener('change', function () { addFiles(fromFolderInput(folderInput.files)); folderInput.value = ''; });
  filesInput.addEventListener('change', function () {
    var arr = []; for (var i = 0; i < filesInput.files.length; i++) if (isMedia(filesInput.files[i])) arr.push(filesInput.files[i]);
    addFiles(arr); filesInput.value = '';
  });

  sortSelect.addEventListener('change', function () { applySort(); render(); });

  // 表示時間
  durationRange.addEventListener('input', function () {
    durationValue.textContent = parseFloat(durationRange.value).toFixed(1) + 's';
    syncRangeFill(durationRange);
    // トランジションは表示時間未満に
    var max = Math.max(0.2, parseFloat(durationRange.value) * 0.8);
    transRange.max = Math.min(2, max);
    if (parseFloat(transRange.value) > transRange.max) { transRange.value = transRange.max; transValue.textContent = parseFloat(transRange.value).toFixed(1) + 's'; }
    updateSummary();
  });
  transRange.addEventListener('input', function () { transValue.textContent = parseFloat(transRange.value).toFixed(1) + 's'; syncRangeFill(transRange); updateSummary(); });

  // モード選択
  document.querySelectorAll('input[name="mode"]').forEach(function (r) {
    r.addEventListener('change', function () {
      document.querySelectorAll('.mode-card').forEach(function (c) { c.classList.toggle('selected', c.querySelector('input').checked); });
      var mode = r.value;
      crossfadeOpts.hidden = (mode !== 'crossfade');
      syncBgField();
      updateSummary();
    });
  });
  // 背景セグメント
  document.querySelectorAll('input[name="orient"]').forEach(function (r) {
    r.addEventListener('change', function () {
      document.querySelectorAll('#orientSeg .seg-item').forEach(function (c) { c.classList.toggle('selected', c.querySelector('input').checked); });
      updateSummary();
    });
  });
  autoCrop.addEventListener('change', updateSummary);
  document.querySelectorAll('input[name="vlen"]').forEach(function (r) {
    r.addEventListener('change', function () {
      document.querySelectorAll('#vlenSeg .seg-item').forEach(function (c) { c.classList.toggle('selected', c.querySelector('input').checked); });
      syncBgField(); updateSummary();
    });
  });
  resSelect.addEventListener('change', updateSummary);
  document.querySelectorAll('input[name="bg"]').forEach(function (r) {
    r.addEventListener('change', function () {
      document.querySelectorAll('#bgSeg .seg-item').forEach(function (c) { c.classList.toggle('selected', c.querySelector('input').checked); });
    });
  });

  // BGM
  // 欄にファイルを1つドロップして選べるようにする（素材欄へは追加しない）
  function dropField(field, accept, onFile, rejectMsg) {
    var depth = 0;
    field.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; field.classList.add('drag'); });
    field.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    field.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; field.classList.remove('drag'); } });
    field.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation();
      depth = 0; field.classList.remove('drag');
      var fs = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      var f = fs.filter(accept)[0];
      if (f) onFile(f); else if (fs.length) setNote(rejectMsg, true);
    });
  }
  var AUDIO_RE = /\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|aiff?|mp4|m4v|mov)$/i;   // 動画は音声だけ使う
  function isAudio(f) { return (f.type && f.type.indexOf('audio/') === 0) || AUDIO_RE.test(f.name || ''); }
  // ローカル起動時は選んだファイルのコピーを保存 → コマンド版（./pictjoin）が省略時に使う
  function saveCopy(api, f) {
    if (!IS_LOCAL) return;
    fetch(api, { method: f ? 'PUT' : 'DELETE', headers: f ? { 'X-Filename': encodeURIComponent(f.name) } : {}, body: f || undefined })
      .catch(function () { /* 古い起動スクリプトでは保存先が無い → 無視 */ });
  }
  function restoreCopy(api, apply) {
    if (!IS_LOCAL) return;
    fetch(api, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) return;
      var name = decodeURIComponent(r.headers.get('X-Filename') || 'file');
      return r.blob().then(function (b) { apply(new File([b], name, { type: b.type })); });
    }).catch(function () {});
  }
  function setBgm(f, fromServer) {
    bgmFile = f; bgmName.textContent = f.name; bgmChip.hidden = false; $('bgmOpts').hidden = false;
    if (!fromServer) saveCopy('/api/bgm', f);
  }

  $('pickBgmBtn').addEventListener('click', function () { bgmInput.click(); });
  dropField($('bgmField'), isAudio, function (f) { bgmInput.value = ''; setBgm(f); },
    'BGM に使えるのは音楽ファイル（mp3 / m4a / wav など）か動画ファイル（mp4 / mov）だけです');
  bgmInput.addEventListener('change', function () {
    if (bgmInput.files && bgmInput.files[0]) setBgm(bgmInput.files[0]);
  });
  function clearBgm() {
    bgmFile = null; bgmChip.hidden = true; bgmInput.value = ''; $('bgmOpts').hidden = true;
    saveCopy('/api/bgm', null);
  }
  $('bgmClear').addEventListener('click', clearBgm);

  // 重ねる画像
  var overlayInput = $('overlayInput');
  $('pickOverlayBtn').addEventListener('click', function () { overlayInput.click(); });
  function setOverlay(f, fromServer) {
    overlayFile = f;
    $('overlayName').textContent = f.name; $('overlayChip').hidden = false;
    if (!fromServer) saveCopy('/api/overlay', f);
  }
  overlayInput.addEventListener('change', function () {
    if (overlayInput.files && overlayInput.files[0]) setOverlay(overlayInput.files[0]);
  });
  dropField($('overlayField'), isImage, function (f) { overlayInput.value = ''; setOverlay(f); },
    '重ねられるのは画像ファイル（jpg / png など）だけです');
  function clearOverlay() {
    overlayFile = null; overlayInput.value = ''; $('overlayChip').hidden = true;
    saveCopy('/api/overlay', null);
  }
  $('overlayClear').addEventListener('click', clearOverlay);
  ['ovPosSeg', 'ovSizeSeg', 'bgmFitSeg'].forEach(function (id) {
    $(id).querySelectorAll('input').forEach(function (el) {
      el.addEventListener('change', function () {
        $(id).querySelectorAll('.seg-item').forEach(function (c) { c.classList.toggle('selected', c.querySelector('input').checked); });
      });
    });
  });

  generateBtn.addEventListener('click', generate);
  if (abortBtn) abortBtn.addEventListener('click', abortGenerate);
  if (resetBtn) resetBtn.addEventListener('click', resetAll);

  // 全体への誤ドロップでページ遷移を防ぐ
  ['dragover', 'drop'].forEach(function (ev) { window.addEventListener(ev, function (e) { e.preventDefault(); }, false); });

  // transition セレクト構築
  (function fillTransitions() {
    var T = VideoBuilder.TRANSITIONS;
    Object.keys(T).forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = T[k]; transitionSelect.appendChild(o);
    });
  })();

  function syncRangeFill(el) {
    var min = +el.min, max = +el.max, val = +el.value;
    var pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.backgroundSize = pct + '% 100%';
  }

  // ============================================================
  //  設定の共有（ローカル起動時のみ）
  //  launch_app.command のサーバ経由で project/pictjoin-settings.json に保存し、
  //  コマンド版（./pictjoin）が同じ設定で動けるようにする。次回起動時はこの設定を復元。
  // ============================================================
  var IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var restoring = false, saveTimer = null;
  function radioVal(name) { var el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : null; }
  function sharedSettings() {
    return {
      mode: radioVal('mode'), duration: parseFloat(durationRange.value),
      transition: transitionSelect.value, transitionDur: parseFloat(transRange.value),
      background: radioVal('bg'), resolution: resSelect.value, orient: radioVal('orient'),
      videoLen: radioVal('vlen'), autoCrop: autoCrop.checked, sort: sortSelect.value,
      overlayPosition: radioVal('ovpos'), overlaySize: radioVal('ovsize'), bgmFit: radioVal('bgmfit')
    };
  }
  function saveShared() {
    if (!IS_LOCAL || restoring) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sharedSettings()) })
        .catch(function () { /* 古い起動スクリプトでは保存先が無い → 無視 */ });
    }, 300);
  }
  function setRadio(name, v) {
    var el = v != null && document.querySelector('input[name="' + name + '"][value="' + v + '"]');
    if (el && !el.checked) { el.checked = true; el.dispatchEvent(new Event('change')); }
  }
  function setValue(el, v, ev) {
    if (v == null || String(el.value) === String(v)) return;
    el.value = v;
    if (String(el.value) === String(v)) el.dispatchEvent(new Event(ev));
  }
  function restoreShared() {
    if (!IS_LOCAL) return;
    fetch('/api/settings', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) {
        if (!c) return;
        restoring = true;
        setRadio('mode', c.mode); setRadio('bg', c.background); setRadio('orient', c.orient); setRadio('vlen', c.videoLen);
        setRadio('ovpos', c.overlayPosition); setRadio('ovsize', c.overlaySize); setRadio('bgmfit', c.bgmFit);
        setValue(durationRange, c.duration, 'input');
        setValue(transRange, c.transitionDur, 'input');
        setValue(transitionSelect, c.transition, 'change');
        setValue(resSelect, c.resolution, 'change');
        setValue(sortSelect, c.sort, 'change');
        if (typeof c.autoCrop === 'boolean' && autoCrop.checked !== c.autoCrop) { autoCrop.checked = c.autoCrop; autoCrop.dispatchEvent(new Event('change')); }
        restoring = false;
      })
      .catch(function () { restoring = false; });
  }
  [durationRange, transRange].forEach(function (el) { el.addEventListener('input', saveShared); });
  [transitionSelect, resSelect, autoCrop, sortSelect].forEach(function (el) { el.addEventListener('change', saveShared); });
  document.querySelectorAll('input[name="mode"],input[name="bg"],input[name="orient"],input[name="vlen"],input[name="ovpos"],input[name="ovsize"],input[name="bgmfit"]')
    .forEach(function (el) { el.addEventListener('change', saveShared); });

  // 初期化
  restoreShared();
  restoreCopy('/api/bgm', function (f) { if (!bgmFile) setBgm(f, true); });
  restoreCopy('/api/overlay', function (f) { if (!overlayFile) setOverlay(f, true); });
  syncRangeFill(durationRange); syncRangeFill(transRange);
  durationValue.textContent = parseFloat(durationRange.value).toFixed(1) + 's';
  transValue.textContent = parseFloat(transRange.value).toFixed(1) + 's';
  render();
  showUsageStats();
})();
