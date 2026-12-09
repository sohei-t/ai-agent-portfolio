/*
 * video-builder.js
 * ----------------------------------------------------------------------------
 * Pict-Join-move-maker の中核。画像列 + 設定から ffmpeg(.wasm) の引数配列を
 * 組み立てる「純粋関数」群。ブラウザ(window.VideoBuilder) でも Node(require) でも
 * 動くようにしてあり、Node 側からネイティブ ffmpeg で同一引数を検証できる。
 *
 * 設計メモ:
 *  - simple    : 各画像 -loop 1 -t D で読み込み concat フィルタで連結（ハードカット）
 *  - crossfade : 各画像を整形後、xfade チェーンで重ねる。offset_k = k*(D-T)
 *  - kenburns  : 1フレーム入力 + zoompan で D 秒のズーム/パン動画を生成し xfade で連結
 *  - 背景      : black(レターボックス) / blur(ぼかし埋め)  ※kenburns は常に全面を覆う
 *  - BGM       : -stream_loop -1 でループ、afade in/out、-shortest で動画尺に合わせる
 *  - 動画(MP4) : buildClipArgs で「先頭 D 秒・WxH・fps 固定・無音」の中間クリップに
 *                正規化してから、写真と同じ1コマとして並べる（kinds[k]==='video'）。
 *                元の音声は使わない（BGM のみ）。kenburns でも動画にはズームをかけない。
 *
 *  全モードの filtergraph はネイティブ ffmpeg 8.1 (libx264/xfade/zoompan) で検証済み。
 */
(function (global) {
  'use strict';

  /** 出力解像度プリセット */
  var RESOLUTIONS = {
    '854x480':   { w: 854,  h: 480,  label: '480p ・ 高速' },
    '1280x720':  { w: 1280, h: 720,  label: '720p ・ 推奨' },
    '1920x1080': { w: 1920, h: 1080, label: '1080p ・ 高画質/低速' }
  };

  /** クロスフェード時の切り替えスタイル（xfade transition 名 → 表示名） */
  var TRANSITIONS = {
    fade:       'ディゾルブ',
    fadeblack:  '黒フェード',
    fadewhite:  '白フェード',
    wipeleft:   'ワイプ',
    slideleft:  'スライド',
    circleopen: 'サークル',
    smoothleft: 'スムーズ',
    dissolve:   'ノイズ溶解'
  };

  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }

  /** 表示時間を 1〜10 秒に丸める */
  function clampDuration(d) {
    return Math.min(10, Math.max(1, num(d, 3)));
  }

  /** トランジション時間を「表示時間の 80% 未満」かつ正の値に丸める */
  function clampTransition(t, d) {
    var v = num(t, 0.7);
    if (v <= 0) v = 0.7;
    return Math.min(v, Math.round(d * 0.8 * 1000) / 1000);
  }

  /** 完成動画の総尺（秒） */
  function totalDuration(mode, n, d, t) {
    if (n <= 0) return 0;
    if (n === 1) return d;
    if (mode === 'simple') return Math.round(n * d * 1000) / 1000;
    return Math.round((n * d - (n - 1) * t) * 1000) / 1000; // overlap 分を差し引く
  }

  /** xfade の各 offset（k=1..n-1） */
  function xfadeOffsets(n, d, t) {
    var o = [];
    for (var k = 1; k < n; k++) o.push(Math.round(k * (d - t) * 1000) / 1000);
    return o;
  }

  /**
   * simple / crossfade 用：事前合成済み(WxH)画像の素通しチェーン → [v{k}]
   * 余白処理（黒帯/ぼかし）は Canvas 側で1回だけ合成済みのため、ここでは整形のみ。
   * （静止画を毎フレーム再合成しないので大幅に高速）
   */
  function passChain(k, fps) {
    return '[' + k + ':v]setsar=1,fps=' + fps + ',format=yuv420p,setpts=PTS-STARTPTS[v' + k + ']';
  }

  /** 生画像（未合成）用：黒レターボックス。テスト/フォールバック用 → [v{k}] */
  function padChain(k, w, h, fps) {
    return '[' + k + ':v]scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease,' +
      'pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=' + fps + ',format=yuv420p,setpts=PTS-STARTPTS[v' + k + ']';
  }

  /** kenburns 用：1 入力 → ズーム/パンの D 秒クリップ → [v{k}] */
  function kenBurnsChain(k, w, h, fps, d) {
    var ssW = Math.round(w * 1.5);   // 拡大してからズームするとジッタが減る
    var ssH = Math.round(h * 1.5);
    var frames = Math.max(2, Math.round(d * fps));
    var Z = 1.18;                    // 最大ズーム倍率
    var zr = Math.round((Z - 1) / frames * 1e6) / 1e6;     // 1フレームあたりのズーム増分
    var zrSlow = Math.round(zr * 0.7 * 1e6) / 1e6;
    var denom = Math.max(1, frames - 1);
    var cx = 'iw/2-(iw/zoom/2)';
    var cy = 'ih/2-(ih/zoom/2)';
    // index ごとに 4 種の動きを循環させて変化をつける
    var presets = [
      { z: 'min(1+' + zr + '*on,' + Z + ')', x: cx, y: cy },                              // 中央ズームイン
      { z: 'max(' + Z + '-' + zr + '*on,1)', x: cx, y: cy },                              // 中央ズームアウト
      { z: 'min(1+' + zrSlow + '*on,1.12)', x: '(iw-iw/zoom)*on/' + denom, y: cy },        // 左→右パン
      { z: 'min(1+' + zrSlow + '*on,1.12)', x: cx, y: '(ih-ih/zoom)*on/' + denom }         // 上→下パン
    ];
    var p = presets[k % presets.length];
    return '[' + k + ':v]scale=' + ssW + ':' + ssH + ':force_original_aspect_ratio=increase,crop=' + ssW + ':' + ssH + ',' +
      "zoompan=z='" + p.z + "':d=" + frames + ":x='" + p.x + "':y='" + p.y + "':s=" + w + 'x' + h + ':fps=' + fps + ',' +
      'setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v' + k + ']';
  }

  /** 正規化済み動画クリップ（WxH・D秒）用：素通し + 尺の保険 → [v{k}] */
  function clipChain(k, fps, d) {
    return '[' + k + ':v]setsar=1,fps=' + fps + ',format=yuv420p,trim=duration=' + d + ',setpts=PTS-STARTPTS[v' + k + ']';
  }

  function even(x) { return Math.max(2, Math.round(x / 2) * 2); }

  function r4(v) { return Math.round(Math.max(0, Math.min(1, num(v, 0))) * 10000) / 10000; }

  /** 黒帯除去の crop フィルタ（割合指定 → 実寸は ffmpeg 側で iw/ih から算出、偶数に丸め） */
  function cropFilter(c) {
    if (!c) return '';
    var x = r4(c.x), y = r4(c.y), w = r4(c.w), h = r4(c.h);
    if (w <= 0 || h <= 0 || (w >= 1 && h >= 1)) return '';
    return 'crop=trunc(iw*' + w + '/2)*2:trunc(ih*' + h + '/2)*2:trunc(iw*' + x + '):trunc(ih*' + y + '),';
  }

  /**
   * 余白処理を実際に何で行うか。素材の比率が出力とほぼ同じ（±tol）なら、細い帯を出さないよう
   * 少し拡大して埋める（fill）。srcAspect が不明なら指定どおり。
   */
  function effectiveFit(background, srcAspect, outAspect, tol) {
    if (background === 'fill') return 'fill';
    tol = (tol == null) ? 0.12 : tol;
    if (srcAspect > 0 && outAspect > 0 && Math.abs(srcAspect / outAspect - 1) <= tol) return 'fill';
    return background === 'blur' ? 'blur' : 'black';
  }

  /**
   * 出力の向きを決める。pref: 'auto'|'landscape'|'portrait'
   * dims: [{w,h}]（黒帯除去後の実効サイズ。不明は null）
   * auto は縦長(<0.9)と横長(>1.1)の数を比べ、縦長が多ければ portrait。同数・不明は landscape。
   */
  function resolveOrientation(pref, dims) {
    if (pref === 'landscape' || pref === 'portrait') return pref;
    var p = 0, l = 0;
    (dims || []).forEach(function (d) {
      if (!d || !d.w || !d.h) return;
      var a = d.w / d.h;
      if (a < 0.9) p++; else if (a > 1.1) l++;
    });
    return p > l ? 'portrait' : 'landscape';
  }

  /**
   * 動画(MP4)を「先頭 D 秒・WxH・fps 固定・無音」の中間クリップに正規化する引数。
   * D 秒より短い動画は最終フレームを静止させて D 秒に揃える（総尺計算を写真と共通化）。
   * opts = { input, width, height, fps, duration, background:'black'|'blur'|'fill', output,
   *          （fill = 画面いっぱいに拡大し、はみ出しを中央でカット＝余白なし）
   *          crop:{x,y,w,h}|null（元映像に焼き込まれた黒帯を除く矩形。0〜1 の割合）,
   *          full:true（「動画の全編」モード：D 秒で切らず最後まで使う）,
   *          srcDuration:<秒>（full 時の暴走防止用フレーム上限の算出に使用。不明なら 0）,
   *          encode:'intermediate'|'final'
   *            intermediate = 後段で写真と同じグラフに入れる中間クリップ（高画質・軽量デコード）
   *            final        = そのまま完成セグメントとして concat で無劣化結合する（buildArgs と同一の
   *                           エンコード設定。プリセットが違うと H.264 の設定が食い違い結合が壊れる） }
   */
  function buildClipArgs(opts) {
    var w = opts.width, h = opts.height, fps = opts.fps || 30;
    var d = clampDuration(opts.duration);
    var full = !!opts.full;
    var head = '[0:v]setpts=PTS-STARTPTS,fps=' + fps + ',' + cropFilter(opts.crop);
    var tail = full
      ? 'setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v]'
      : 'setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=' + d +
        ',trim=duration=' + d + ',setpts=PTS-STARTPTS[v]';
    var fc;
    if (opts.background === 'fill') {
      fc = head + 'scale=' + w + ':' + h + ':force_original_aspect_ratio=increase,crop=' + w + ':' + h + ',' + tail;
    } else if (opts.background === 'blur') {
      // 縮小→拡大の軽量ぼかし + 薄暗幕（Canvas 側の写真処理と同じ見た目）
      var sw = even(w / 8), sh = even(h / 8);
      fc = head + 'split[bg][fg];' +
        '[bg]scale=' + sw + ':' + sh + ':force_original_aspect_ratio=increase,crop=' + sw + ':' + sh + ',' +
        'boxblur=2:1,scale=' + w + ':' + h + ':flags=bicubic,colorchannelmixer=rr=0.82:gg=0.82:bb=0.82[bgs];' +
        '[fg]scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2[fgs];' +
        '[bgs][fgs]overlay=(W-w)/2:(H-h)/2,' + tail;
    } else {
      fc = head + 'scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease,' +
        'pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2:color=black,' + tail;
    }
    var args = full ? [] : ['-t', String(d)];
    args.push('-i', opts.input, '-filter_complex', fc, '-map', '[v]', '-an');
    if (opts.encode === 'final') {
      args.push.apply(args, encodeArgs(fps, opts.crf));
    } else {
      // 中間ファイル：高画質・軽量デコード（ultrafast は参照1枚/Bフレーム無し → 後段のメモリ節約）
      args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(fps));
    }
    var frames = full
      ? (num(opts.srcDuration, 0) > 0 ? Math.ceil(opts.srcDuration * fps) : 0)  // 理論上限（暴走防止）
      : Math.max(1, Math.round(d * fps));
    if (frames > 0) args.push('-frames:v', String(frames));
    args.push('-y', opts.output || 'clip.mp4');
    return args;
  }

  /** 完成セグメント共通の映像エンコード設定（全セグメントで同一にして concat -c copy を成立させる） */
  function encodeArgs(fps, crf) {
    return ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', String(crf != null ? crf : 23),
      '-fps_mode', 'cfr', '-r', String(fps), '-movflags', '+faststart'];
  }

  /** 入力チェーン群を結合する最終段（concat / xfade） */
  function combiner(mode, n, d, t, transition) {
    if (mode === 'simple') {
      var s = '';
      for (var k = 0; k < n; k++) s += '[v' + k + ']';
      return s + 'concat=n=' + n + ':v=1:a=0[v]';
    }
    // crossfade / kenburns → xfade チェーン
    var offs = xfadeOffsets(n, d, t);
    var tr = (mode === 'kenburns') ? 'fade' : (transition || 'fade');
    var parts = [];
    var prev = '[v0]';
    for (var i = 1; i < n; i++) {
      var out = (i === n - 1) ? '[v]' : '[x' + i + ']';
      parts.push(prev + '[v' + i + ']xfade=transition=' + tr + ':duration=' + t + ':offset=' + offs[i - 1] + out);
      prev = out;
    }
    return parts.join(';');
  }

  /**
   * ffmpeg 引数配列を構築する。
   * opts = {
   *   inputs:[ファイル名...], kinds:['image'|'video'...]（省略時は全て image）,
   *   audio:'bgm.mp3'|null,
   *   mode:'simple'|'crossfade'|'kenburns',
   *   duration, transitionDur, transition, background:'black'|'blur',
   *   width, height, fps, crf, output
   * }
   */
  function buildArgs(opts) {
    var w = opts.width, h = opts.height, fps = opts.fps || 30;
    var inputs = opts.inputs || [];
    var kinds = opts.kinds || [];
    var isVideo = function (k) { return kinds[k] === 'video'; };
    var n = inputs.length;
    var mode = opts.mode || 'simple';
    var d = clampDuration(opts.duration);
    var t = clampTransition(opts.transitionDur, d);
    // composited: 入力が既に WxH に合成済み（余白処理は Canvas 側で完了）か
    var composited = !!opts.composited;
    var crf = (opts.crf != null) ? opts.crf : 23;
    var output = opts.output || 'output.mp4';
    if (n === 0) throw new Error('画像が指定されていません');

    var args = [];

    // --- 入力 ---
    for (var k = 0; k < n; k++) {
      if (isVideo(k)) {
        args.push('-i', inputs[k]);                       // 正規化済みクリップ（既に D 秒）
      } else if (mode === 'kenburns') {
        args.push('-i', inputs[k]);                       // 1 フレーム入力（zoompan が尺を作る）
      } else {
        args.push('-loop', '1', '-t', String(d), '-i', inputs[k]);
      }
    }
    var audioIdx = n;
    if (opts.audio) args.push('-stream_loop', '-1', '-i', opts.audio);

    // --- filter_complex ---
    var chains = [];
    for (var j = 0; j < n; j++) {
      if (isVideo(j)) chains.push(clipChain(j, fps, d));     // 動画クリップ → ズーム等はかけない
      else if (mode === 'kenburns') chains.push(kenBurnsChain(j, w, h, fps, d));
      else if (composited) chains.push(passChain(j, fps));   // Canvas 合成済み → 素通し（高速）
      else chains.push(padChain(j, w, h, fps));              // 生画像 → 黒レターボックス
    }
    var fc = chains.join(';');
    if (n === 1) {
      fc += ';[v0]null[v]';
    } else {
      fc += ';' + combiner(mode, n, d, t, opts.transition);
    }

    if (opts.audio) {
      var total = totalDuration(mode, n, d, t);
      var fadeD = Math.min(2, Math.round(total * 0.25 * 1000) / 1000);
      var st = Math.max(0, Math.round((total - fadeD) * 1000) / 1000);
      fc += ';[' + audioIdx + ':a]afade=t=in:d=1,afade=t=out:st=' + st + ':d=' + fadeD + '[a]';
    }

    args.push('-filter_complex', fc);

    // --- マッピング / エンコード ---
    args.push('-map', '[v]');
    if (opts.audio) args.push('-map', '[a]');
    args.push.apply(args, encodeArgs(fps, crf));
    if (opts.audio) args.push('-c:a', 'aac', '-b:a', '192k');
    // 防御策: 出力フレーム数を理論値で上限固定。万一どこかの入力が想定より長く
    // 解釈されても、完成尺＝理論値で必ず打ち切る（暴走による巨大ファイル/長尺/遅延を防止）。
    var total = totalDuration(mode, n, d, t);
    var totalFrames = Math.max(1, Math.round(total * fps));
    args.push('-frames:v', String(totalFrames));
    if (opts.audio) args.push('-shortest');
    args.push('-y', output);
    return args;
  }

  /**
   * バッチ分割で作った複数セグメント MP4 を結合する引数を構築。
   * concat demuxer + `-c:v copy`（無劣化・低メモリ）。BGM はここで合成。
   * opts = { list:'concat.txt', audio:'bgm.mp3'|null, total:<秒>, output }
   */
  function buildConcatArgs(opts) {
    var args = ['-f', 'concat', '-safe', '0', '-i', opts.list];
    if (opts.audio) {
      args.push('-stream_loop', '-1', '-i', opts.audio);
      args.push('-map', '0:v:0', '-map', '1:a:0');
      var total = opts.total || 0;
      var fadeD = Math.min(2, Math.round(total * 0.25 * 1000) / 1000);
      var st = Math.max(0, Math.round((total - fadeD) * 1000) / 1000);
      args.push('-filter:a', 'afade=t=in:d=1,afade=t=out:st=' + st + ':d=' + fadeD);
      args.push('-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest');
    } else {
      args.push('-c', 'copy');
    }
    args.push('-movflags', '+faststart', '-y', opts.output || 'output.mp4');
    return args;
  }

  /** 画像の重ね貼り：位置とサイズのプリセット */
  var OVERLAY_POSITIONS = { tr: '右上', br: '右下', tl: '左上', bl: '左下' };
  var OVERLAY_SIZES = { s: { ratio: 0.2, label: '小' }, m: { ratio: 0.3, label: '中' }, l: { ratio: 0.4, label: '大' } };

  /**
   * 重ねる画像の箱（画像は縦横比を保ったまま、この箱に収まる最大サイズ）と端からの余白。
   * 箱 = 動画の幅×ratio, 高さ×ratio（元スクリプトの「動画サイズの30%」と同じ考え方）。
   */
  function overlayBox(w, h, size) {
    var r = (OVERLAY_SIZES[size] || OVERLAY_SIZES.m).ratio;
    return { w: even(w * r), h: even(h * r), margin: Math.max(4, Math.round(Math.min(w, h) * 0.02)) };
  }

  /**
   * 完成した動画に画像を重ねる引数（仕上げの1パス）。音声はそのままコピー。
   * opts = { input, image, width, height, position:'tr'|'br'|'tl'|'bl', size:'s'|'m'|'l', fps, crf, output }
   */
  function buildOverlayArgs(opts) {
    var b = overlayBox(opts.width, opts.height, opts.size);
    var m = b.margin;
    var pos = OVERLAY_POSITIONS[opts.position] ? opts.position : 'tr';
    var x = pos.charAt(1) === 'r' ? 'main_w-overlay_w-' + m : String(m);
    var y = pos.charAt(0) === 'b' ? 'main_h-overlay_h-' + m : String(m);
    var fc = '[1:v]scale=' + b.w + ':' + b.h + ':force_original_aspect_ratio=decrease,format=rgba[lg];' +
      '[0:v][lg]overlay=' + x + ':' + y + ':shortest=1,format=yuv420p[v]';
    var args = ['-i', opts.input, '-loop', '1', '-i', opts.image, '-filter_complex', fc,
      '-map', '[v]', '-map', '0:a?'];
    args.push.apply(args, encodeArgs(opts.fps || 30, opts.crf));
    args.push('-c:a', 'copy', '-shortest', '-y', opts.output || 'overlay.mp4');
    return args;
  }

  /** BGM と動画の長さの合わせ方 */
  var BGM_FITS = {
    video:     '動画の長さで止める',
    loopBgm:   'BGM をくり返す（動画の長さ）',
    loopVideo: '動画をくり返す（BGM の長さ）'
  };

  /** 完成尺：loopVideo は BGM の長さ（ただし動画より短くはしない）、それ以外は動画の長さ */
  function bgmTotal(fit, videoDur, bgmDur) {
    var v = num(videoDur, 0), b = num(bgmDur, 0);
    var t = (fit === 'loopVideo' && b > v) ? b : v;
    return Math.round(t * 1000) / 1000;
  }

  /** 終わりのフェードアウト秒数（ゆっくり 4 秒。短い動画は全体の 3 割まで） */
  function bgmFadeOut(total) {
    return Math.max(0.3, Math.round(Math.min(4, total * 0.3) * 1000) / 1000);
  }

  /**
   * 完成した（無音の）動画に BGM を合成する引数。映像は再エンコードしない（-c:v copy）。
   * opts = { input, audio, fit:'video'|'loopBgm'|'loopVideo', videoDur, bgmDur, output }
   *   video     : 動画の長さ。BGM が長ければ途中で止める（短ければ 1 回流して終わり）
   *   loopBgm   : 動画の長さ。BGM が短ければくり返す
   *   loopVideo : BGM の長さ。動画が短ければくり返す
   *  どれも最初は 1 秒でフェードイン、最後はゆっくりフェードアウト。
   */
  function buildBgmArgs(opts) {
    var fit = BGM_FITS[opts.fit] ? opts.fit : 'video';
    var total = bgmTotal(fit, opts.videoDur, opts.bgmDur);
    var f = bgmFadeOut(total);
    var st = Math.max(0, Math.round((total - f) * 1000) / 1000);
    var args = [];
    if (fit === 'loopVideo' && total > num(opts.videoDur, 0)) args.push('-stream_loop', '-1');
    args.push('-i', opts.input);
    if (fit === 'loopBgm') args.push('-stream_loop', '-1');
    args.push('-i', opts.audio,
      '-map', '0:v:0', '-map', '1:a:0',
      '-af', 'afade=t=in:d=1,afade=t=out:st=' + st + ':d=' + f,
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
      '-t', String(total), '-movflags', '+faststart', '-y', opts.output || 'final.mp4');
    return args;
  }

  var api = {
    BGM_FITS: BGM_FITS,
    bgmTotal: bgmTotal,
    buildBgmArgs: buildBgmArgs,
    OVERLAY_POSITIONS: OVERLAY_POSITIONS,
    OVERLAY_SIZES: OVERLAY_SIZES,
    overlayBox: overlayBox,
    buildOverlayArgs: buildOverlayArgs,
    RESOLUTIONS: RESOLUTIONS,
    TRANSITIONS: TRANSITIONS,
    clampDuration: clampDuration,
    clampTransition: clampTransition,
    totalDuration: totalDuration,
    xfadeOffsets: xfadeOffsets,
    buildArgs: buildArgs,
    buildClipArgs: buildClipArgs,
    resolveOrientation: resolveOrientation,
    effectiveFit: effectiveFit,
    buildConcatArgs: buildConcatArgs
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.VideoBuilder = api;
  }
})(typeof self !== 'undefined' ? self : this);
