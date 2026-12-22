/*
 * 码上扫 · 内容脚本（注入到当前页面）
 *
 * 在用户点击「框选识码」后，由 background 注入本脚本。
 * 流程：加载截图 → 页面铺一层遮罩 → 鼠标拖动框选 → 裁剪选区 → 二值化+jsQR 解码
 *       → 在页面上弹出结果面板（文字栏）。
 */
(function () {
  'use strict';

  if (window.__mashangscanContentLoaded) return;
  window.__mashangscanContentLoaded = true;

  var jsQR = window.jsQR;
  var QRDecode = window.QRDecode;

  var overlay = null;
  var shadeTop = null;
  var shadeBottom = null;
  var shadeLeft = null;
  var shadeRight = null;
  var selBox = null;
  var hint = null;
  var toastEl = null;
  var panel = null;

  var capturedImage = null;
  var selecting = false;
  var startX = 0;
  var startY = 0;
  var curX = 0;
  var curY = 0;
  var toastTimer = 0;

  var MIN_SIZE = 16;

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (msg && msg.type === 'START' && msg.dataUrl) {
      begin(msg.dataUrl);
      if (sendResponse) sendResponse({ ok: true });
    }
    return false;
  });

  function begin(dataUrl) {
    var img = new Image();
    img.onload = function () {
      capturedImage = img;
      buildOverlay();
    };
    img.onerror = function () {
      showToast('截图加载失败，请重试');
    };
    img.src = dataUrl;
  }

  function removeOverlay() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    shadeTop = shadeBottom = shadeLeft = shadeRight = null;
    selBox = hint = null;
    selecting = false;
  }

  function buildOverlay() {
    removeOverlay();
    removePanel();

    overlay = document.createElement('div');
    overlay.className = '__ms-overlay';

    shadeTop = document.createElement('div');
    shadeBottom = document.createElement('div');
    shadeLeft = document.createElement('div');
    shadeRight = document.createElement('div');
    shadeTop.className = '__ms-shade';
    shadeBottom.className = '__ms-shade';
    shadeLeft.className = '__ms-shade';
    shadeRight.className = '__ms-shade';

    selBox = document.createElement('div');
    selBox.className = '__ms-sel';
    selBox.style.display = 'none';

    hint = document.createElement('div');
    hint.className = '__ms-hint';
    hint.textContent = '按住鼠标左键拖拽框选二维码区域 · 按 Esc 取消';

    overlay.appendChild(shadeTop);
    overlay.appendChild(shadeBottom);
    overlay.appendChild(shadeLeft);
    overlay.appendChild(shadeRight);
    overlay.appendChild(selBox);
    overlay.appendChild(hint);

    overlay.addEventListener('mousedown', onMouseDown);
    document.body.appendChild(overlay);

    // 进入框选模式立即整页变暗（遮罩挖空效果随拖拽实时更新）
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    shadeTop.style.left = '0';
    shadeTop.style.top = '0';
    shadeTop.style.width = vw + 'px';
    shadeTop.style.height = vh + 'px';

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    overlay.addEventListener('wheel', preventDefault, { passive: false });
  }

  function preventDefault(e) {
    e.preventDefault();
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      cancel();
    }
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    selecting = true;
    startX = e.clientX;
    startY = e.clientY;
    curX = e.clientX;
    curY = e.clientY;
    selBox.style.display = 'block';
    updateSelection();
  }

  function onMouseMove(e) {
    if (!selecting) return;
    curX = e.clientX;
    curY = e.clientY;
    updateSelection();
  }

  function onMouseUp(e) {
    if (!selecting) return;
    selecting = false;
    var rect = currentRect();
    if (rect.w < MIN_SIZE || rect.h < MIN_SIZE) {
      resetSelection();
      showToast('选区太小，请重新框选');
      return;
    }
    finalize(rect);
  }

  function currentRect() {
    var x = Math.min(startX, curX);
    var y = Math.min(startY, curY);
    var w = Math.abs(curX - startX);
    var h = Math.abs(curY - startY);
    return { x: x, y: y, w: w, h: h };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function updateSelection() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var r = currentRect();
    r.x = clamp(r.x, 0, vw);
    r.y = clamp(r.y, 0, vh);
    r.w = clamp(r.w, 0, vw - r.x);
    r.h = clamp(r.h, 0, vh - r.y);

    shadeTop.style.left = '0';
    shadeTop.style.top = '0';
    shadeTop.style.width = vw + 'px';
    shadeTop.style.height = r.y + 'px';

    var bottomTop = r.y + r.h;
    shadeBottom.style.left = '0';
    shadeBottom.style.top = bottomTop + 'px';
    shadeBottom.style.width = vw + 'px';
    shadeBottom.style.height = (vh - bottomTop) + 'px';

    shadeLeft.style.left = '0';
    shadeLeft.style.top = r.y + 'px';
    shadeLeft.style.width = r.x + 'px';
    shadeLeft.style.height = r.h + 'px';

    shadeRight.style.left = (r.x + r.w) + 'px';
    shadeRight.style.top = r.y + 'px';
    shadeRight.style.width = (vw - r.x - r.w) + 'px';
    shadeRight.style.height = r.h + 'px';

    selBox.style.left = r.x + 'px';
    selBox.style.top = r.y + 'px';
    selBox.style.width = r.w + 'px';
    selBox.style.height = r.h + 'px';
  }

  function resetSelection() {
    selBox.style.display = 'none';
    shadeTop.style.width = '100%';
    shadeTop.style.height = '100%';
    shadeTop.style.left = '0';
    shadeTop.style.top = '0';
    shadeBottom.style.width = '0';
    shadeLeft.style.width = '0';
    shadeRight.style.width = '0';
  }

  function cancel() {
    cleanup();
    showToast('已取消');
  }

  function cleanup() {
    removeOverlay();
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
  }

  function finalize(rect) {
    cleanup();

    var img = capturedImage;
    if (!img || !img.naturalWidth) {
      showToast('截图不可用，请重试');
      return;
    }

    var scaleX = img.naturalWidth / Math.max(1, window.innerWidth);
    var scaleY = img.naturalHeight / Math.max(1, window.innerHeight);

    var sx = Math.round(rect.x * scaleX);
    var sy = Math.round(rect.y * scaleY);
    var sw = Math.round(rect.w * scaleX);
    var sh = Math.round(rect.h * scaleY);

    sw = clamp(sw, 1, img.naturalWidth - sx);
    sh = clamp(sh, 1, img.naturalHeight - sy);

    var canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    var imageData = null;
    try {
      imageData = ctx.getImageData(0, 0, sw, sh);
    } catch (err) {
      showToast('无法读取选区，请重试');
      return;
    }

    var result = QRDecode.decode(imageData.data, sw, sh, jsQR);

    if (result && result.data) {
      saveLastScan(result.data);
      showResult(result.data);
    } else {
      showToast('未识别到二维码，请重新框选');
    }
  }

  function saveLastScan(text) {
    try {
      var url = location.href;
      var title = document.title || '';
      chrome.storage.local.set({
        lastScan: {
          text: text,
          sourceUrl: url,
          sourceTitle: title,
          recognizedAt: new Date().toISOString()
        }
      });
    } catch (err) {
      /* ignore */
    }
  }

  function isHttpUrl(text) {
    return /^https?:\/\//i.test(String(text || '').trim());
  }

  function showToast(message) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = '__ms-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('is-visible');
    }, 2400);
  }

  function showResult(text) {
    removePanel();

    panel = document.createElement('div');
    panel.className = '__ms-panel';

    var head = document.createElement('div');
    head.className = '__ms-panel-head';
    var title = document.createElement('div');
    title.className = '__ms-panel-title';
    title.textContent = '识别结果';
    var closeBtn = document.createElement('button');
    closeBtn.className = '__ms-icon-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = '关闭';
    closeBtn.addEventListener('click', removePanel);
    head.appendChild(title);
    head.appendChild(closeBtn);

    var ta = document.createElement('textarea');
    ta.className = '__ms-panel-text';
    ta.readOnly = true;
    ta.spellcheck = false;
    ta.value = text;
    ta.addEventListener('click', function () {
      ta.focus();
      ta.select();
    });

    var foot = document.createElement('div');
    foot.className = '__ms-panel-foot';

    var copyBtn = document.createElement('button');
    copyBtn.className = '__ms-btn __ms-btn-accent';
    copyBtn.type = 'button';
    copyBtn.textContent = '复制内容';
    copyBtn.addEventListener('click', function () {
      copyText(text).then(function (ok) {
        copyBtn.textContent = ok ? '已复制' : '复制失败';
        setTimeout(function () { copyBtn.textContent = '复制内容'; }, 1400);
      });
    });

    var againBtn = document.createElement('button');
    againBtn.className = '__ms-btn';
    againBtn.type = 'button';
    againBtn.textContent = '重新框选';
    againBtn.addEventListener('click', function () {
      removePanel();
      if (capturedImage) buildOverlay();
    });

    foot.appendChild(againBtn);
    foot.appendChild(copyBtn);

    panel.appendChild(head);
    panel.appendChild(ta);
    panel.appendChild(foot);

    if (isHttpUrl(text)) {
      var openBtn = document.createElement('button');
      openBtn.className = '__ms-btn __ms-btn-link';
      openBtn.type = 'button';
      openBtn.textContent = '打开链接';
      openBtn.addEventListener('click', function () {
        var u = text.trim();
        if (isHttpUrl(u)) {
          try { chrome.runtime.sendMessage({ type: 'OPEN_URL', url: u }); } catch (e) { window.open(u, '_blank'); }
        }
      });
      foot.appendChild(openBtn);
    }

    document.body.appendChild(panel);
  }

  function removePanel() {
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }
})();
