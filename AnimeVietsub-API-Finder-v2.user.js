// ==UserScript==
// @name         AnimeVietsub API Finder
// @namespace    https://github.com/quanghuy2203/Animevietsub-api-finder
// @version      2.1.0
// @description  Find fetch, XHR, iframe, video and JSON requests used by AnimeVietsub
// @match        *://*/*
// @run-at       document-start
// @grant        none
// @updateURL    https://raw.githubusercontent.com/quanghuy2203/Animevietsub-api-finder/main/AnimeVietsub-API-Finder-v2.user.js
// @downloadURL  https://raw.githubusercontent.com/quanghuy2203/Animevietsub-api-finder/main/AnimeVietsub-API-Finder-v2.user.js
// ==/UserScript==

(function () {
    'use strict';

    if (!/(^|\.)animevietsub\.[a-z.]+$/i.test(location.hostname)) return;

    const MESSAGE = '__AVS_API_FINDER__';
    const records = [];
    const seen = new Set();
    let panel;
    let list;
    let filter;

    function injectPageHook() {
        const code = [
            '(function () {',
            '  "use strict";',
            '  const MESSAGE = "' + MESSAGE + '";',
            '  const emit = (kind, url, extra) => {',
            '    if (!url) return;',
            '    try { window.postMessage({ type: MESSAGE, payload: Object.assign({ kind, url: String(url), time: new Date().toISOString() }, extra || {}) }, "*"); } catch (_) {}',
            '  };',
            '  const urlOf = input => {',
            '    try { return typeof input === "string" ? input : input && input.url ? input.url : String(input || ""); } catch (_) { return ""; }',
            '  };',
            '  const originalFetch = window.fetch;',
            '  if (originalFetch) {',
            '    window.fetch = function () {',
            '      const args = arguments;',
            '      const url = urlOf(args[0]);',
            '      const init = args[1] || {};',
            '      emit("fetch", url, { method: (init.method || "GET").toUpperCase() });',
            '      return originalFetch.apply(this, args).then(response => {',
            '        emit("fetch-response", response.url || url, { method: String(init.method || args[0]?.method || "GET").toUpperCase(), status: response.status, contentType: response.headers.get("content-type") || "" });',
            '        return response;',
            '      });',
            '    };',
            '  }',
            '  const originalOpen = XMLHttpRequest.prototype.open;',
            "  const originalSend = XMLHttpRequest.prototype.send;",
            "  let playerSequence = 0;",
            '  XMLHttpRequest.prototype.open = function (method, url) {',
            '    this.__avsUrl = urlOf(url);',
            '    this.__avsMethod = method || "GET";',
            '    emit("xhr-open", this.__avsUrl, { method: String(this.__avsMethod).toUpperCase() });',
            '    return originalOpen.apply(this, arguments);',
            '  };',
            '  XMLHttpRequest.prototype.send = function () {',
            '    const xhr = this;',
            "    const body = arguments[0];",
            "    const target = new URL(xhr.__avsUrl, location.href);",
            "    const inspect = target.origin === location.origin && ['/ajax/player', '/ajax/all'].includes(target.pathname) && /^post$/i.test(xhr.__avsMethod);",
            "    const requestId = inspect ? ++playerSequence : undefined;",
            "    let bodyKeys;",
            "    let bodyFormat = body == null ? 'none' : 'unknown';",
            "    if (inspect) {",
            "      try {",
            "        if (body instanceof FormData || body instanceof URLSearchParams) {",
            "          bodyFormat = body instanceof FormData ? 'multipart' : 'urlencoded';",
            "          bodyKeys = [...new Set(body.keys())];",
            "        }",
            "        else if (typeof body === \"string\" && body.length <= 64000) {",
            "          if (body.trim().startsWith('{')) {",
            "            bodyKeys = Object.keys(JSON.parse(body));",
            "            bodyFormat = 'json';",
            "          }",
            "          else if (body.includes('=')) {",
            "            bodyKeys = [...new Set(new URLSearchParams(body).keys())];",
            "            bodyFormat = 'urlencoded';",
            "          }",
            "        }",
            "      } catch (_) {}",
            "    }",
            "    if (inspect) emit('player-send', xhr.__avsUrl, { requestId, method: 'POST', bodyFormat, bodyKeys });",
            "    xhr.addEventListener('loadend', function () {",
            "      const contentType = xhr.getResponseHeader(\"content-type\") || \"\";",
            "      let hasIframe, responseShape;",
            "      if (inspect && xhr.responseURL && new URL(xhr.responseURL).origin === location.origin && /text\\/html/i.test(contentType) && (xhr.responseType === \"\" || xhr.responseType === \"text\")) {",
            "        const html = xhr.responseText;",
            "        const sample = html.slice(0, 262144);",
            "        const tags = Object.fromEntries(['iframe','video','source','script','form'].map(tag => [tag, (sample.match(new RegExp('<' + tag + '\\\\b', 'gi')) || []).length]));",
            "        hasIframe = tags.iframe > 0;",
            "        const mediaHints = [...new Set((sample.match(/\\.(m3u8|mpd|mp4|webm|vtt)\\b/gi) || []).map(x => x.toLowerCase()))];",
            "        const shape = sample.trimStart().startsWith('<') ? 'markup' : /^[{\\[]/.test(sample.trimStart()) ? 'json-like' : sample.trim() ? 'text' : 'empty';",
            "        responseShape = { shape, tags, mediaHints, characters: html.length, truncated: html.length > sample.length };",
            "      }",
            "      emit('xhr-response', inspect ? xhr.__avsUrl : (xhr.responseURL || xhr.__avsUrl), { method: String(xhr.__avsMethod).toUpperCase(), status: xhr.status, contentType, bodyKeys, bodyFormat: inspect ? bodyFormat : undefined, requestId, responseShape, hasIframe });",
            "    }, { once: true });",
            '    return originalSend.apply(this, arguments);',
            '  };',
            '  const observe = entries => entries.forEach(entry => emit("resource", entry.name, { initiatorType: entry.initiatorType || "" }));',
            '  try { observe(performance.getEntriesByType("resource")); } catch (_) {}',
            '  if (window.PerformanceObserver) {',
            '    try { new PerformanceObserver(list => observe(list.getEntries())).observe({ entryTypes: ["resource"] }); } catch (_) {}',
            '  }',
            '  document.addEventListener("load", event => {',
            '    const element = event.target;',
            '    if (element && element.src) emit(element.tagName.toLowerCase(), element.src, { initiatorType: element.tagName.toLowerCase() });',
            '  }, true);',
            '})();'
        ].join('\n');

        const script = document.createElement('script');
        script.textContent = code;
        (document.documentElement || document.head).appendChild(script);
        script.remove();
    }

    function createPanel() {
        if (panel) return;

        panel = document.createElement('section');
        panel.id = 'avs-api-finder-panel';
        panel.innerHTML = [
            '<div class="avs-head"><strong>AVS API Finder</strong><button data-action="hide" aria-expanded="true" aria-label="Thu nhỏ">−</button></div>',
            '<div class="avs-tools"><input data-filter placeholder="Lọc URL..."><button data-action="copy">Copy</button><button data-action="download">JSON</button><button data-action="clear">Clear</button></div>',
            '<div class="avs-count">0 requests</div>',
            '<pre data-list></pre>'
        ].join('');

        const style = document.createElement('style');
        style.textContent = [
            '#avs-api-finder-panel{position:fixed;z-index:2147483647;top:10px;right:10px;width:min(760px,calc(100vw - 20px));max-height:70vh;background:#111827;color:#e5e7eb;border:1px solid #374151;border-radius:8px;box-shadow:0 8px 30px #0008;font:12px/1.4 Arial,sans-serif;overflow:hidden}',
            '#avs-api-finder-panel .avs-head,#avs-api-finder-panel .avs-tools{display:flex;gap:6px;align-items:center;padding:8px;background:#1f2937}',
            '#avs-api-finder-panel .avs-head strong{flex:1;font-size:13px}',
            '#avs-api-finder-panel button{border:0;border-radius:4px;padding:5px 8px;background:#2563eb;color:#fff;cursor:pointer}',
            '#avs-api-finder-panel button[data-action="hide"]{background:#4b5563;font-size:16px;line-height:14px}',
            '#avs-api-finder-panel input{min-width:0;flex:1;padding:6px;border:1px solid #4b5563;border-radius:4px;background:#111827;color:#fff}',
            '#avs-api-finder-panel .avs-count{padding:5px 8px;color:#9ca3af}',
            '#avs-api-finder-panel pre{margin:0;padding:8px;max-height:50vh;overflow:auto;white-space:pre-wrap;word-break:break-all}'
        ].join('');
        document.body.append(style, panel);

        list = panel.querySelector('[data-list]');
        filter = panel.querySelector('[data-filter]');
        panel.addEventListener('click', event => {
            const action = event.target.closest('button')?.dataset.action;
            if (action === 'hide') {
                const button = event.target.closest('button');
                const collapsed = button.getAttribute('aria-expanded') === 'true';
                button.setAttribute('aria-expanded', String(!collapsed));
                button.setAttribute('aria-label', collapsed ? 'Mở rộng' : 'Thu nhỏ');
                button.textContent = collapsed ? '+' : '−';
                for (const element of panel.querySelectorAll('.avs-tools, .avs-count, [data-list]')) {
                    element.style.display = collapsed ? 'none' : '';
                }
            }
            if (action === 'clear') { records.length = 0; seen.clear(); render(); }
            if (action === 'copy') copyText(JSON.stringify(records, null, 2));
            if (action === 'download') downloadJson();
        });
        filter.addEventListener('input', render);
        render();
    }

    function copyText(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
    }

    function downloadJson() {
        const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'animevietsub-api-requests.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    function scanResources() {
        try {
            performance.getEntriesByType('resource').forEach(entry => {
                addRecord({
                    kind: entry.initiatorType || 'resource',
                    url: entry.name,
                    time: new Date().toISOString()
                });
            });
        } catch (_) {}
    }

    function addRecord(item) {
        if (typeof item?.url !== 'string') return;
        let url;
        try { url = new URL(item.url, location.href); } catch { return; }
        if (!['https:', 'http:'].includes(url.protocol) || url.pathname.startsWith('/cdn-cgi/')) return;
        const api = /^(fetch|xhr|xmlhttprequest)/.test(item.kind);
        if (item.kind !== 'player-send' && item.kind !== 'iframe' && !(api && url.origin === location.origin) &&
            !/\.(m3u8|mpd|mp4|vtt)$/i.test(url.pathname)) return;
        const path = url.pathname.split('/').map(p => p.length > 32 ? '[redacted]' : p).join('/');
        item = { kind: item.kind, url: url.origin + path, method: item.method,
            status: item.status, contentType: item.contentType,
            queryKeys: [...new Set(url.searchParams.keys())],
            bodyKeys: Array.isArray(item.bodyKeys) ? item.bodyKeys.filter(key => typeof key === 'string' && /^[a-z0-9_.\[\]-]{1,64}$/i.test(key)).slice(0, 50) : undefined,
            observedAt: typeof item.time === 'string' ? item.time : undefined,
            requestId: Number.isInteger(item.requestId) ? item.requestId : undefined,
            bodyFormat: ['none','unknown','multipart','urlencoded','json'].includes(item.bodyFormat) ? item.bodyFormat : undefined,
            responseShape: item.responseShape ? {
                shape: ['markup', 'json-like', 'text', 'empty'].includes(item.responseShape.shape) ? item.responseShape.shape : undefined,
                tags: Object.fromEntries(['iframe','video','source','script','form'].map(tag =>
                    [tag, Number.isInteger(item.responseShape.tags?.[tag]) ? item.responseShape.tags[tag] : 0])),
                mediaHints: Array.isArray(item.responseShape.mediaHints) ?
                    item.responseShape.mediaHints.filter(hint => ['.m3u8','.mpd','.mp4','.webm','.vtt'].includes(hint)) : [],
                characters: Number.isInteger(item.responseShape.characters) ? item.responseShape.characters : undefined,
                truncated: item.responseShape.truncated === true
            } : undefined,
            hasIframe: typeof item.hasIframe === 'boolean' ? item.hasIframe : undefined };
        const key = (item.requestId ?? '') + '|' + item.kind + '|' + item.url + '|' + (item.status || '');
        if (seen.has(key)) return;
        seen.add(key);
        records.push(item);
        if (records.length > 500) records.shift();
        createPanel();
        render();
    }

    function render() {
        if (!list) return;
        const query = (filter?.value || '').toLowerCase();
        const visible = records.filter(item => JSON.stringify(item).toLowerCase().includes(query));
        panel.querySelector('.avs-count').textContent = records.length + ' requests (' + visible.length + ' shown)';
        list.textContent = visible.map(item => '[' + item.kind + '] ' + item.url + (item.status ? ' | status=' + item.status : '') + (item.contentType ? ' | ' + item.contentType : '') + (item.bodyKeys?.length ? ' | POST: ' + item.bodyKeys.join(', ') : '') + (typeof item.hasIframe === 'boolean' ? ' | iframe: ' + (item.hasIframe ? 'Có' : 'Không') : '')).join('\n');
    }

    window.addEventListener('message', event => {
        if (event.origin !== location.origin || event.data?.type !== MESSAGE) return;
        addRecord(event.data.payload);
    });

    function startPanel() {
        if (!document.body) {
            setTimeout(startPanel, 10);
            return;
        }
        try {
            createPanel();
            scanResources();
            setInterval(scanResources, 1000);
            window.addEventListener('load', scanResources, true);
        } catch (error) {
            console.warn('[AVS API Finder] Panel creation failed:', error);
        }
    }

    startPanel();

    function startPageHook() {
        if (!document.documentElement) {
            setTimeout(startPageHook, 10);
            return;
        }

        try {
            injectPageHook();
        } catch (error) {
            console.warn('[AVS API Finder] Hook injection failed:', error);
        }
    }

    startPageHook();
})();