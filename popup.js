/* 码上扫 — 弹窗逻辑：网页生码 + 截图识码入口 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const RESTRICTED_PREFIXES = [
    'chrome://',
    'chrome-extension://',
    'chrome-search://',
    'chrome-untrusted://',
    'devtools://',
    'edge://',
    'about:',
    'view-source:',
    'https://chromewebstore.google.com',
    'https://chrome.google.com/webstore'
  ];

  let toastTimer = 0;

  function isRestrictedUrl(url) {
    if (!url) return false;
    return RESTRICTED_PREFIXES.some((p) => url.startsWith(p));
  }

  function isHttpUrl(text) {
    return /^https?:\/\//i.test(String(text || '').trim());
  }

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 1800);
  }

  function showInlineAlert(id, text) {
    const box = $(id);
    const textEl = $(id + 'Text');
    if (textEl) textEl.textContent = text;
    box.hidden = false;
  }

  function hideInlineAlert(id) {
    $(id).hidden = true;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err2) {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  function setStatusChip(chipId, textId, state, text) {
    const chip = $(chipId);
    chip.className = 'status-chip ' + state;
    $(textId).textContent = text;
  }

  function getAvatarChar(title, url) {
    if (title) {
      const first = title.trim().charAt(0);
      if (/[\p{L}\p{N}]/u.test(first)) return first;
    }
    if (url) {
      try {
        const host = new URL(url).hostname.replace(/^www\./, '');
        const c = host.charAt(0);
        if (/[\p{L}\p{N}]/u.test(c)) return c;
      } catch (err) {
        /* ignore */
      }
    }
    return '·';
  }

  function setPageInfo(tab) {
    const title = (tab && tab.title) || '';
    const url = (tab && tab.url) || '';
    $('pageTitle').textContent = title || '未知网页';
    const avatar = $('siteAvatar');
    avatar.textContent = getAvatarChar(title, url);
    avatar.classList.toggle('is-generic', !title && !url);
    $('pageUrl').value = url;
    autoSize($('pageUrl'));
  }

  function autoSize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 76) + 'px';
  }

  function generateQr(url) {
    let qr = null;
    try {
      qr = qrcode(0, 'M');
      qr.addData(url, 'Byte');
      qr.make();
    } catch (err) {
      try {
        qr = qrcode(0, 'L');
        qr.addData(url, 'Byte');
        qr.make();
      } catch (err2) {
        qr = null;
      }
    }
    return qr;
  }

  function drawQr(qr) {
    const canvas = $('qrCanvas');
    const size = 960;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const count = qr.getModuleCount();
    const quiet = 4;
    const total = count + quiet * 2;
    const moduleSize = Math.floor(size / total);
    const used = moduleSize * total;
    const offset = Math.floor((size - used) / 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0f2a22';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          const x = offset + (c + quiet) * moduleSize;
          const y = offset + (r + quiet) * moduleSize;
          ctx.fillRect(x, y, moduleSize, moduleSize);
        }
      }
    }
  }

  function renderQr(tab) {
    setPageInfo(tab);
    const qr = generateQr(tab.url);
    if (!qr) {
      failQr('二维码内容过长，无法生成');
      return;
    }
    drawQr(qr);
    $('qrFrame').classList.add('has-qr');
    $('qrPlaceholder').hidden = true;
    $('qrCanvas').setAttribute('aria-label', '当前网页二维码');
    setStatusChip('qrStatus', 'qrStatusText', 'is-ready', '可扫描');
    hideInlineAlert('qrError');
    $('copyUrlBtn').disabled = false;
    $('downloadQrBtn').disabled = false;
  }

  function failQr(message) {
    setStatusChip('qrStatus', 'qrStatusText', 'is-error', '无法生成');
    $('qrPlaceholderText').textContent = '二维码生成失败';
    $('qrSpinner').hidden = true;
    $('copyUrlBtn').disabled = false;
    $('downloadQrBtn').disabled = true;
    showInlineAlert('qrError', message);
  }

  function handleRestrictedTab(tab) {
    setPageInfo(tab);
    setStatusChip('qrStatus', 'qrStatusText', 'is-error', '无法生成');
    $('qrPlaceholderText').textContent = '该页面无法生成二维码';
    $('qrSpinner').hidden = true;
    $('copyUrlBtn').disabled = false;
    $('downloadQrBtn').disabled = true;
    showInlineAlert('qrError', '浏览器内置页面（chrome:// 等）不允许生成二维码。请打开一个普通网页后重试。');
  }

  function sanitizeFilename(name) {
    const clean = String(name || '')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return clean.slice(0, 40) || '网页二维码';
  }

  function downloadQr() {
    const canvas = $('qrCanvas');
    canvas.toBlob((blob) => {
      if (!blob) {
        toast('保存失败：无法生成图片');
        return;
      }
      const filename = sanitizeFilename($('pageTitle').textContent) + '-二维码.png';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('二维码已保存');
    }, 'image/png');
  }

  function setCaptureBusy(busy) {
    const btn = $('startCaptureBtn');
    btn.disabled = busy;
    $('captureSpinner').hidden = !busy;
    $('startCaptureLabel').textContent = busy ? '正在进入框选…' : '开始框选';
  }

  async function startCapture() {
    setCaptureBusy(true);
    hideInlineAlert('captureError');
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs && tabs[0];
      if (!tab) throw new Error('未找到当前标签页');
      if (tab.url && isRestrictedUrl(tab.url)) {
        throw new Error('浏览器内置页面无法截图，请切换到普通网页后重试。');
      }
      // 先截取当前可见区域（干净、不含框选遮罩），再交给后台注入页面内框选
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      if (!dataUrl) throw new Error('截图失败，请重试。');
      const res = await chrome.runtime.sendMessage({ type: 'REGION_CAPTURE', dataUrl });
      if (!res || !res.ok) {
        throw new Error((res && res.error) || '无法在当前页面启动框选');
      }
      window.close();
    } catch (err) {
      const msg = (err && err.message) || '截图失败，请检查扩展权限后重试。';
      showInlineAlert('captureError', msg);
      setCaptureBusy(false);
    }
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const pad = (n) => String(n).padStart(2, '0');
      return pad(d.getHours()) + ':' + pad(d.getMinutes());
    } catch (err) {
      return '';
    }
  }

  function setResult(text, sourceTitle, sourceUrl, recognizedAt) {
    const resultEl = $('captureResult');
    resultEl.value = text;
    resultEl.classList.add('has-value');
    resultEl.classList.remove('is-error');
    autoSizeResult(resultEl);
    setStatusChip('resultStatus', 'resultStatusText', 'is-ready', '识别成功');
    const host = (() => {
      try {
        return new URL(sourceUrl || '').hostname;
      } catch (err) {
        return sourceTitle || '';
      }
    })();
    const t = formatTime(recognizedAt);
    $('resultSource').textContent = (host ? host + (t ? ' · ' : '') : '') + (t ? t + ' 识别' : '上次识别');
    $('copyResultBtn').disabled = false;
    $('openLinkBtn').hidden = !isHttpUrl(text);
  }

  function autoSizeResult(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(Math.max(el.scrollHeight, 64), 112) + 'px';
  }

  async function restoreLastScan() {
    try {
      const data = await chrome.storage.local.get('lastScan');
      const scan = data && data.lastScan;
      if (scan && scan.text) {
        setResult(scan.text, scan.sourceTitle, scan.sourceUrl, scan.recognizedAt);
      }
    } catch (err) {
      /* ignore */
    }
  }

  function activateTab(name) {
    const qrActive = name === 'qr';
    const qrTab = $('tabQr');
    const capTab = $('tabCapture');
    qrTab.classList.toggle('is-active', qrActive);
    capTab.classList.toggle('is-active', !qrActive);
    qrTab.setAttribute('aria-selected', String(qrActive));
    capTab.setAttribute('aria-selected', String(!qrActive));
    qrTab.tabIndex = qrActive ? 0 : -1;
    capTab.tabIndex = qrActive ? -1 : 0;
    $('panelQr').hidden = !qrActive;
    $('panelCapture').hidden = qrActive;
    chrome.storage.local.set({ uiTab: name });
  }

  async function restoreUiState() {
    try {
      const data = await chrome.storage.local.get('uiTab');
      activateTab(data && data.uiTab === 'capture' ? 'capture' : 'qr');
    } catch (err) {
      activateTab('qr');
    }
  }

  async function getActiveTab() {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return (tabs && tabs[0]) || null;
    } catch (err) {
      return null;
    }
  }

  async function init() {
    await restoreUiState();
    await restoreLastScan();
    const tab = await getActiveTab();
    if (tab && tab.url && !isRestrictedUrl(tab.url)) {
      renderQr(tab);
    } else if (tab) {
      handleRestrictedTab(tab);
    }
  }

  $('tabQr').addEventListener('click', () => activateTab('qr'));
  $('tabCapture').addEventListener('click', () => activateTab('capture'));

  const tabList = [$('tabQr'), $('tabCapture')];
  tabList.forEach((tab, i) => {
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next = tabList[(i + (e.key === 'ArrowRight' ? 1 : 1 + tabList.length - 1)) % tabList.length];
      next.focus();
      next.click();
    });
  });

  $('copyUrlBtn').addEventListener('click', async () => {
    const val = $('pageUrl').value;
    if (!val) return;
    const ok = await copyText(val);
    if (ok) {
      const label = $('copyUrlBtn').querySelector('.btn-label');
      const old = label.textContent;
      label.textContent = '已复制';
      toast('网址已复制');
      setTimeout(() => {
        label.textContent = old;
      }, 1400);
    } else {
      const field = $('pageUrl');
      field.focus();
      field.select();
      toast('请按 Ctrl+C 复制');
    }
  });

  $('downloadQrBtn').addEventListener('click', downloadQr);
  $('startCaptureBtn').addEventListener('click', startCapture);

  $('copyResultBtn').addEventListener('click', async () => {
    const val = $('captureResult').value;
    if (!val) return;
    const ok = await copyText(val);
    if (ok) {
      const label = $('copyResultBtn').querySelector('.btn-label');
      const old = label.textContent;
      label.textContent = '已复制';
      toast('识别内容已复制');
      setTimeout(() => {
        label.textContent = old;
      }, 1400);
    } else {
      $('captureResult').focus();
      $('captureResult').select();
      toast('请按 Ctrl+C 复制');
    }
  });

  $('openLinkBtn').addEventListener('click', () => {
    const val = $('captureResult').value.trim();
    if (isHttpUrl(val)) {
      chrome.tabs.create({ url: val });
    }
  });

  document.addEventListener('DOMContentLoaded', init);
})();
