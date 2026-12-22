/*
 * 码上扫 · 后台 Service Worker（Manifest V3）
 *
 * 负责在收到弹窗发来的截图后，把「框选识码」所需的脚本注入到当前页面，
 * 再把截图数据交给内容脚本，由内容脚本在当前页面上完成框选与识别。
 */
'use strict';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'REGION_CAPTURE') {
    handleRegionCapture(msg.dataUrl)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: (err && err.message) || '注入失败' }));
    return true; // 异步响应
  }
  if (msg && msg.type === 'OPEN_URL' && msg.url) {
    chrome.tabs.create({ url: msg.url }).catch(() => {});
    return false;
  }
  return false;
});

async function handleRegionCapture(dataUrl) {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || tab.id == null) {
    return { ok: false, error: '未找到当前标签页' };
  }

  // 注入样式与脚本（顺序：jsQR → 解码器 → 内容脚本，共享同一隔离世界）
  await chrome.scripting.insertCSS({
    target: { tabId: tab.id },
    files: ['content.css']
  });
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['lib/vendor/jsQR.js', 'lib/qr-decode.js', 'content.js']
  });

  await chrome.tabs.sendMessage(tab.id, { type: 'START', dataUrl: dataUrl });
  return { ok: true };
}
