/* 捷径树 · 跟 AI 聊（2027-01-01）
 * 主人：「所有人能和 ai 对话讨论，让 ai 帮他加自己想加的想改的等等」
 * 挂在每个页面右下角（index/tree/pian/me 都引这个文件）。
 * 说清楚后调用云函数 jjs_chat 拿回 {reply, proposal}；proposal 显示成卡片，
 * 点「就这么提交」→ 走原来的 jjs_submit（AI 审核 → 上架）。
 * 失败表现：云函数没这个 action → 气泡里显示「未知 action: jjs_chat」（说明云端被覆盖、要重部署）。
 */
(function () {
  var FC = 'https://studio-proxy-fqnkglmqva.cn-hangzhou.fcapp.run';
  var uid = '';
  try { uid = localStorage.getItem('jjs_uid') || ''; } catch (e) {}
  if (!uid) {
    uid = 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    try { localStorage.setItem('jjs_uid', uid); } catch (e) {}
  }

  var css = [
    '#jjsAiBtn{position:fixed;right:12px;bottom:70px;z-index:98;background:#0f9d58;color:#fff;border-radius:24px;padding:10px 14px;font-size:14px;font-weight:800;box-shadow:0 4px 14px rgba(15,157,88,.4);cursor:pointer}',
    '#jjsAiPanel{position:fixed;left:0;right:0;bottom:0;z-index:120;background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -6px 30px rgba(0,0,0,.25);display:none;flex-direction:column;max-height:82vh}',
    '#jjsAiPanel.on{display:flex}',
    '.jaiHd{display:flex;align-items:center;padding:12px 14px;border-bottom:1px solid #e6eee9;font-weight:800;color:#0f9d58;font-size:15px}',
    '.jaiHd span{flex:1}',
    '.jaiHd b{padding:2px 10px;color:#8a9a90;font-weight:400;font-size:18px;cursor:pointer}',
    '#jaiMsgs{flex:1;overflow:auto;padding:12px 12px 4px;min-height:160px}',
    '.jaiM{margin:0 0 10px;max-width:86%;padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.55;white-space:pre-wrap;word-break:break-word}',
    '.jaiU{margin-left:auto;background:#0f9d58;color:#fff;border-bottom-right-radius:4px}',
    '.jaiA{background:#eef6f1;color:#1f2d24;border-bottom-left-radius:4px}',
    '.jaiTip{font-size:12px;color:#8a9a90;text-align:center;margin:4px 0 10px}',
    '.jaiProp{background:#fff8e6;border:1px dashed #f0a020;border-radius:12px;padding:10px 12px;margin:0 0 10px;font-size:13px;line-height:1.55}',
    '.jaiProp .t{font-weight:800;color:#b26a00;margin-bottom:4px}',
    '.jaiProp .x{max-height:120px;overflow:auto;white-space:pre-wrap;word-break:break-word}',
    '.jaiProp button{margin-top:8px;border:0;border-radius:10px;background:#f0a020;color:#fff;font-size:14px;font-weight:800;padding:9px 12px;width:100%}',
    '.jaiIn{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #e6eee9}',
    '#jaiInput{flex:1;border:1px solid #d8e4dc;border-radius:10px;padding:10px;font-size:14px;outline:0;font-family:inherit;min-width:0}',
    '#jaiSend{border:0;border-radius:10px;background:#0f9d58;color:#fff;font-size:14px;font-weight:800;padding:0 16px}',
    '#jaiSearchBar{display:none;gap:8px;padding:8px 12px;border-bottom:1px solid #e6eee9}',
    '#jaiSearchBar.on{display:flex}',
    '#jaiSearch{flex:1;border:1px solid #d8e4dc;border-radius:10px;padding:9px 10px;font-size:14px;outline:0;font-family:inherit;min-width:0}',
    '#jaiSearchClose{padding:0 8px;color:#8a9a90;font-size:16px;cursor:pointer}'
  ].join('\n');
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  var btn = document.createElement('div');
  btn.id = 'jjsAiBtn';
  btn.textContent = '🤖 跟 AI 聊';
  document.body.appendChild(btn);

  var panel = document.createElement('div');
  panel.id = 'jjsAiPanel';
  panel.innerHTML = '<div class="jaiHd"><span>🤖 跟 AI 聊：想加什么 / 想改什么</span><b id="jaiSearchBtn">🔍</b><b id="jaiClear">🗑</b><b id="jaiClose">✕</b></div>'
    + '<div id="jaiSearchBar"><input id="jaiSearch" placeholder="搜聊天记录（输入关键词）"><b id="jaiSearchClose">✕</b></div>'
    + '<div id="jaiMsgs"><div class="jaiTip">直接说你的想法，AI 会跟你讨论；聊清楚后它会整理成一份可提交的内容 🌳</div></div>'
    + '<div class="jaiIn"><input id="jaiInput" placeholder="比如：我想加一棵学做菜的树"><button id="jaiSend">发送</button></div>';
  document.body.appendChild(panel);

  var msgsBox = document.getElementById('jaiMsgs');
  var input = document.getElementById('jaiInput');
  var HKEY = 'jjs_ai_hist';
  var hist = [];
  try {
    var saved = JSON.parse(localStorage.getItem(HKEY) || '[]');
    if (Array.isArray(saved)) {
      saved.forEach(function (m) {
        if (m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content) {
          var item = { role: m.role, content: m.content };
          if (typeof m.ts === 'number') item.ts = m.ts;
          hist.push(item);
        }
      });
    }
  } catch (e) {}
  function saveHist() {
    try { localStorage.setItem(HKEY, JSON.stringify(hist.slice(-40))); } catch (e) {}
  }
  var busy = false;
  var opened = false;

  function addBubble(role, text) {
    var d = document.createElement('div');
    d.className = 'jaiM ' + (role === 'user' ? 'jaiU' : 'jaiA');
    d.textContent = text;
    msgsBox.appendChild(d);
    msgsBox.scrollTop = msgsBox.scrollHeight;
    return d;
  }

  function ctx() {
    var p = (location.pathname.split('/').pop() || 'index.html').replace('.html', '');
    var c = { page: p };
    if (p === 'tree') {
      c.id = new URLSearchParams(location.search).get('id') || '';
      c.title = (document.getElementById('title') || {}).textContent || '';
      try {
        var sm = window.STEPMAP || {};
        var arr = [];
        for (var k in sm) {
          if (Object.prototype.hasOwnProperty.call(sm, k)) arr.push(k + ' ' + ((sm[k] || {}).title || ''));
        }
        if (arr.length) c.steps = arr.join('；').slice(0, 1100);
      } catch (e) {}
    }
    return c;
  }

  var KIND_NAMES = { tree: '🌳 新树 / 新经验', note: '💬 补充 / 纠错', edit: '✏️ 修改', pian: '⚠️ 防坑一条' };

  function addProposal(prop) {
    var card = document.createElement('div');
    card.className = 'jaiProp';
    var head = document.createElement('div');
    head.className = 't';
    head.textContent = '📝 ' + (KIND_NAMES[prop.kind] || prop.kind) + (prop.target ? ' → ' + prop.target : '');
    var body = document.createElement('div');
    body.className = 'x';
    body.textContent = prop.text;
    var b = document.createElement('button');
    b.textContent = '✅ 就这么提交（AI 审核后上架）';
    b.onclick = function () {
      if (b.disabled) return;
      b.disabled = true;
      b.textContent = '提交中…';
      fetch(FC, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'jjs_submit', kind: prop.kind, target: prop.target || '', text: prop.text, nick: '' })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) { b.textContent = '提交失败：' + (j.error || '未知错误'); return; }
        if (j.st === 'ok') {
          b.textContent = '✅ 已通过 AI 审核，刷新页面就能看到';
          addBubble('ai', '搞定！这份内容已经上架了（刷新页面就能看到）。');
        } else if (j.st === 'del') {
          b.textContent = '这条被 AI 审核拦下了（疑似广告 / 灌水 / 不合适）';
        } else {
          b.textContent = '已提交，等待审核';
        }
      }).catch(function (e) {
        b.disabled = false;
        b.textContent = '网络失败，点我再试：' + e;
      });
    };
    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(b);
    msgsBox.appendChild(card);
    msgsBox.scrollTop = msgsBox.scrollHeight;
  }

  function send() {
    if (busy) return;
    var txt = (input.value || '').trim();
    if (!txt) return;
    input.value = '';
    var sbar0 = document.getElementById('jaiSearchBar');
    if (sbar0.classList.contains('on')) {
      sbar0.classList.remove('on');
      document.getElementById('jaiSearch').value = '';
      renderLast();
    }
    hist.push({ role: 'user', content: txt, ts: Date.now() });
    if (hist.length > 60) hist = hist.slice(-40);
    saveHist();
    addBubble('user', txt);
    busy = true;
    var wait = addBubble('ai', 'AI 正在想…');
    fetch(FC, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'jjs_chat', uid: uid, msgs: hist.slice(-20), ctx: ctx() })
    }).then(function (r) { return r.json(); }).then(function (j) {
      busy = false;
      wait.remove();
      if (!j.ok) { saveHist(); addBubble('ai', '出错了：' + (j.error || '未知错误')); return; }
      hist.push({ role: 'assistant', content: j.reply || '', ts: Date.now() });
      saveHist();
      addBubble('ai', j.reply || '（AI 没说话）');
      if (j.proposal) addProposal(j.proposal);
    }).catch(function (e) {
      busy = false;
      wait.remove();
      addBubble('ai', '网络出错了：' + e);
    });
  }

  function renderLast() {
    msgsBox.innerHTML = '';
    if (hist.length) {
      var tip = document.createElement('div');
      tip.className = 'jaiTip';
      tip.textContent = '接着上次聊（已存 ' + hist.length + ' 条记录，更早的已收起）';
      msgsBox.appendChild(tip);
      hist.slice(-12).forEach(function (m) { addBubble(m.role === 'user' ? 'user' : 'ai', m.content); });
    } else {
      addBubble('ai', '你好！想加什么、想改什么，跟我说说～ 聊清楚后我帮你整理成一份内容，AI 审核过就上架。');
    }
  }

  function fmtTs(ts) {
    try {
      var d = new Date(ts);
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    } catch (e) { return ''; }
  }

  // 搜聊天记录（2027-01-01）：🔍 按钮 → 搜索框 → 按关键词过滤 hist，命中的高亮显示
  function doSearch() {
    var q = (document.getElementById('jaiSearch').value || '').trim();
    msgsBox.innerHTML = '';
    if (!q) { renderLast(); return; }
    var ql = q.toLowerCase();
    var hits = hist.filter(function (m) { return (m.content || '').toLowerCase().indexOf(ql) >= 0; });
    var tip = document.createElement('div');
    tip.className = 'jaiTip';
    tip.textContent = hits.length ? ('找到 ' + hits.length + ' 条含「' + q + '」的记录') : ('没找到含「' + q + '」的记录');
    msgsBox.appendChild(tip);
    hits.slice(-30).forEach(function (m) {
      var d = document.createElement('div');
      d.className = 'jaiM ' + (m.role === 'user' ? 'jaiU' : 'jaiA');
      var c = (m.content || '').toLowerCase(), idx = 0, pos;
      while ((pos = c.indexOf(ql, idx)) >= 0) {
        if (pos > idx) d.appendChild(document.createTextNode(m.content.slice(idx, pos)));
        var mk = document.createElement('mark');
        mk.textContent = m.content.slice(pos, pos + q.length);
        d.appendChild(mk);
        idx = pos + q.length;
      }
      if (idx < m.content.length) d.appendChild(document.createTextNode(m.content.slice(idx)));
      if (m.ts) {
        var t = document.createElement('div');
        t.style.cssText = 'font-size:11px;opacity:.65;margin-top:4px';
        t.textContent = fmtTs(m.ts);
        d.appendChild(t);
      }
      msgsBox.appendChild(d);
    });
    msgsBox.scrollTop = 0;
  }

  btn.onclick = function () {
    panel.classList.add('on');
    if (!opened) {
      opened = true;
      renderLast();
    }
    setTimeout(function () { input.focus(); }, 100);
  };
  document.getElementById('jaiClose').onclick = function () { panel.classList.remove('on'); };
  document.getElementById('jaiClear').onclick = function () {
    if (!confirm('清空跟 AI 的聊天记录？')) return;
    hist = [];
    saveHist();
    document.getElementById('jaiSearchBar').classList.remove('on');
    document.getElementById('jaiSearch').value = '';
    msgsBox.innerHTML = '<div class="jaiTip">记录已清空，重新聊吧～</div>';
  };
  document.getElementById('jaiSearchBtn').onclick = function () {
    var bar = document.getElementById('jaiSearchBar');
    var si = document.getElementById('jaiSearch');
    if (bar.classList.contains('on')) {
      bar.classList.remove('on');
      si.value = '';
      renderLast();
    } else {
      bar.classList.add('on');
      si.value = '';
      si.focus();
    }
  };
  document.getElementById('jaiSearch').addEventListener('input', doSearch);
  document.getElementById('jaiSearchClose').onclick = function () {
    document.getElementById('jaiSearchBar').classList.remove('on');
    document.getElementById('jaiSearch').value = '';
    renderLast();
  };
  document.getElementById('jaiSend').onclick = send;
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
})();
