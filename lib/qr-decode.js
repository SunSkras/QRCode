/*
 * 码上扫 · 二维码解码（含二值化预处理）
 *
 * jsQR 自带分块自适应二值化，但对部分真实截图（抗锯齿、渐变背景、
 * 低对比度、带 gamma 的 PNG 等）会定位失败返回 null。
 * 这里的思路是：先按灰度做「大津法 Otsu」全局二值化，再交给 jsQR 解码；
 * 若仍失败，再用多个固定阈值兜底。二值化只做「降噪」，不会改变二维码内容。
 *
 * 暴露全局 QRDecode：{ luminance, otsuThreshold, binarize, decode }
 */
(function (root) {
  'use strict';

  function luminance(r, g, b) {
    return (299 * r + 587 * g + 114 * b) / 1000;
  }

  // 大津法（Otsu）全局阈值
  function otsuThreshold(data, width, height) {
    var hist = new Float64Array(256);
    var n = width * height;
    var i;
    for (i = 0; i < n; i++) {
      var off = i * 4;
      var g = Math.round(luminance(data[off], data[off + 1], data[off + 2]));
      hist[g]++;
    }

    var sum = 0;
    for (i = 0; i < 256; i++) sum += i * hist[i];

    var sumB = 0;
    var wB = 0;
    var maxVar = -1;
    var threshold = 127;
    for (i = 0; i < 256; i++) {
      wB += hist[i];
      if (wB === 0) continue;
      var wF = n - wB;
      if (wF === 0) break;
      sumB += i * hist[i];
      var mB = sumB / wB;
      var mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        threshold = i;
      }
    }
    return threshold;
  }

  // 灰度 + 阈值 → 纯黑白 RGBA
  function binarize(data, width, height, threshold) {
    var out = new Uint8ClampedArray(data.length);
    var n = width * height;
    var i;
    for (i = 0; i < n; i++) {
      var off = i * 4;
      var g = luminance(data[off], data[off + 1], data[off + 2]);
      var v = g < threshold ? 0 : 255;
      out[off] = v;
      out[off + 1] = v;
      out[off + 2] = v;
      out[off + 3] = 255;
    }
    return out;
  }

  // 用 jsQR 尝试解码，失败则二值化后重试
  function decode(data, width, height, jsQR) {
    if (!jsQR || width < 10 || height < 10) return null;

    var r = jsQR(data, width, height);
    if (r && r.data) return r;

    var t = otsuThreshold(data, width, height);
    r = jsQR(binarize(data, width, height, t), width, height);
    if (r && r.data) return r;

    var ths = [128, 96, 160, 192, 224];
    var k;
    for (k = 0; k < ths.length; k++) {
      r = jsQR(binarize(data, width, height, ths[k]), width, height);
      if (r && r.data) return r;
    }
    return null;
  }

  root.QRDecode = {
    luminance: luminance,
    otsuThreshold: otsuThreshold,
    binarize: binarize,
    decode: decode
  };
})(
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof self !== 'undefined'
      ? self
      : typeof window !== 'undefined'
        ? window
        : this
);
