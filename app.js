/* 寒鹤 · 个人博客 —— 纯静态前端逻辑 */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bust = p => p + (p.includes('?') ? '&' : '?') + 't=' + Date.now();

/* ---------------- 通用工具 ---------------- */
function stripFrontMatter(text) {
  const t = String(text == null ? '' : text);
  if (!/^---\s*\r?\n/.test(t)) return t;
  const m = t.match(/^---\s*\r?\n[\s\S]*?\r?\n---\s*\r?\n?/);
  return m ? t.slice(m[0].length) : t;
}
/* 字数口径：中文按字、英文按单词（数字串算 1 词）；
   去掉 front matter、Markdown 符号、图片地址与链接地址；
   围栏代码块整体不计入。 */
function countWords(md) {
  let t = stripFrontMatter(md);
  t = t.replace(/```[\s\S]*?```/g, ' ');
  t = t.replace(/<[^>]+>/g, ' ');
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  t = t.replace(/[#>*_`~|=+\-\[\]()]/g, ' ');
  const cjk = (t.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length;
  const words = (t.match(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:\.\d+)?/g) || []).length;
  return cjk + words;
}
function readMinutes(n) { return Math.max(1, Math.ceil(n / 350)); }
function wordLabel(n) { return n ? ('约 ' + n.toLocaleString('zh-CN') + ' 字 · 阅读 ' + readMinutes(n) + ' 分钟') : ''; }
function slugify(text) {
  return String(text == null ? '' : text)
    .replace(/\*\*|__/g, '')
    .replace(/[\s\u3000]+/g, '-')
    .replace(/[，。！？、：；（）【】《》「」『』“”‘’"'!?,.:;()\[\]<>\/\\|@#$%^&*+=~`]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}
const safeDecode = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
function reduceMotion() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
let vtBusy = false;
function withVT(fn) {
  if (!document.startViewTransition || reduceMotion() || vtBusy ||
      document.documentElement.classList.contains('booting')) { fn(); return; }
  try {
    vtBusy = true;
    const t = document.startViewTransition(fn);
    if (t) {
      [t.finished, t.ready, t.updateCallbackDone].forEach(p => { if (p && p.catch) p.catch(() => {}); });
      if (t.finished) t.finished.catch(() => {}).then(() => { vtBusy = false; });
      else vtBusy = false;
    } else vtBusy = false;
  } catch (e) { vtBusy = false; fn(); }
}
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => { el.hidden = true; }, 240);
  }, 2000);
}
function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
  }
  return Promise.resolve(legacyCopy(text));
}
function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}


const state = {
  config: null, docs: [], photos: [], links: [], music: null, diary: [], now: null, books: null,
  glossary: null, plans: [], plansUpdated: '', current: -1, sourceText: '', photoShown: 0, track: 0, giscusLoaded: false
};
const PAGE_SIZE = 60;

/* ---------------- 站主模式 ----------------
   仅隐藏编辑入口，不构成安全防护：静态站无法验证身份。
   ?owner=1 进入（写入 localStorage，本机长期有效）；?owner=0 或面板内按钮退出。 */
const OWNER_KEY = 'owner';
function isOwner() { try { return localStorage.getItem(OWNER_KEY) === '1'; } catch (e) { return false; } }
function setOwner(on) {
  try { on ? localStorage.setItem(OWNER_KEY, '1') : localStorage.removeItem(OWNER_KEY); } catch (e) {}
  document.body.classList.toggle('owner', !!on);
}
function refreshOwnerViews() {
  renderLinks();
  renderMusic();
  renderDiary();
  renderCalendar();
  renderPlan();
  renderTokenState();
  setPublish(planPublishState === 'saving' || planPublishState === 'fail' ? planPublishState : 'idle');
  /* 思维导图的可见性跟站主模式走；正停在该视图时重渲染 */
  const mmView = $('#view-mindmaps');
  if (mmView && mmView.classList.contains('active')) renderMindmaps();
  else updateMindmapGate();
}
function toggleOwner() {
  setOwner(!isOwner());
  const dlg = $('#customize');
  if (!isOwner() && dlg && dlg.open) dlg.close();
  refreshOwnerViews();
}
function initOwner() {
  const p = new URLSearchParams(location.search);
  const flag = p.get('owner');
  if (flag === '1') setOwner(true);
  else if (flag === '0') setOwner(false);
  else setOwner(isOwner());
  if (flag === '1' || flag === '0') {
    p.delete('owner');
    const qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }

  /* 连点品牌 5 次进入 / 退出（触屏同样可用） */
  let taps = 0, timer = null;
  $('.brand').addEventListener('click', e => {
    taps++;
    clearTimeout(timer);
    timer = setTimeout(() => { taps = 0; }, 2500);
    if (taps >= 5) {
      taps = 0;
      e.preventDefault();
      toggleOwner();
    }
  });
}

/* ---------------- 主题 ---------------- */
function currentTheme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem('theme', t); } catch (e) {}
  const btn = $('#themeToggle');
  if (btn) btn.textContent = t === 'dark' ? '☀' : '☾';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#121417' : '#f7f6f2');
  syncGiscusTheme(t);
}
function syncGiscusTheme(t) {
  const f = $('iframe.giscus-frame');
  if (f) f.contentWindow.postMessage({ giscus: { setConfig: { theme: t === 'dark' ? 'dark' : 'light' } } }, 'https://giscus.app');
}

/* ---------------- 数据 ---------------- */
const locked = d => !!(d.locked || (d.publishAfter && new Date() < new Date(d.publishAfter + 'T00:00:00')));
const isIntro = d => (d.title || '').indexOf('寒鹤') === 0;
const fmtDate = s => (s || '').replace(/-/g, '.');
const docRef = (d, i) => d.id || String(i);
function docIndex(ref) {
  if (/^\d+$/.test(ref)) {
    const n = +ref;
    const byLegacy = state.docs.findIndex(d => d.legacyIndex === n);
    if (byLegacy >= 0) return byLegacy;
    return n >= 0 && n < state.docs.length ? n : -1;
  }
  const byId = state.docs.findIndex(d => String(d.id) === String(ref));
  if (byId >= 0) return byId;
  /* 兼容用标题作深链：#note-计算机网络 */
  return state.docs.findIndex(d => String(d.title || '') === String(ref));
}

async function loadJSON(path) {
  const res = await fetch(bust(path));
  if (!res.ok) throw new Error('load fail: ' + path);
  return res.json();
}

async function bootstrap() {
  try {
    const [config, docs, photos, links, music, diary, now, books, plans] = await Promise.all([
      loadJSON('config.json'), loadJSON('manifest.json'), loadJSON('data/photos.json'),
      loadJSON('data/links.json'), loadJSON('data/music.json'), loadJSON('data/diary.json'),
      loadJSON('data/now.json').catch(() => null), loadJSON('data/books.json').catch(() => null),
      loadJSON('data/plans.json').catch(() => null)
    ]);
    state.config = config; state.docs = docs || [];
    state.photos = (photos && photos.photos) || [];
    state.links = links || []; state.music = music; state.diary = diary || [];
    state.now = now || {}; state.books = books || {};
    state.plans = (plans && plans.items) || [];
    state.plansUpdated = (plans && plans.updatedAt) || '';
  } catch (e) {
    console.error(e);
  }
  applySiteConfig();
  initPlan();
  initStats();
  renderNavs();
  renderHome();
  renderArchive();
  renderLinks();
  renderMusic();
  renderPhotos();
  /* 把照片数据交给 3D 相框墙（scene3d.js 按需使用） */
  window.HanheBlog = { photos: state.photos };
  window.dispatchEvent(new Event('hanhe:photos'));
  renderDiary();
  initArticleTools();
  route();
  /* 首屏不做切换动画：先给当前视图打上 initial，再放开后续过渡 */
  $$('.view').forEach(v => v.classList.add('initial'));
  requestAnimationFrame(() => {
    document.documentElement.classList.add('ready');
    document.documentElement.classList.remove('booting');
  });
}

/* ---------------- 站点配置 ---------------- */
function applySiteConfig() {
  const s = (state.config && state.config.site) || {};
  const set = (sel, txt) => { const el = $(sel); if (el && txt) el.textContent = txt; };
  set('#brandMark', s.brandMark);
  set('#brandName', s.brandName);
  set('#brandSub', s.brandSub);
  set('#heroTitle', s.heroTitle);
  setHeroSubtitle(s.heroSubtitle);
  set('#heroEyebrow', s.heroEyebrow);
  set('#profileName', s.nickname);
  set('#profileSign', s.signature);
  if (s.brandName) document.title = s.brandName + ' · 个人博客';

  const avatar = localStorage.getItem('custom:avatar') || s.avatar;
  const hero = localStorage.getItem('custom:hero') || s.heroImage;
  if (avatar) { $('#profileAvatar').src = avatar; }
  if (hero) { $('#heroImg').src = hero; }
  $('#year').textContent = new Date().getFullYear();
  applyTheme(currentTheme());
}

/* hero 副标题：逐字出现 + 细光标。隐藏的 sizer 提前占好高度，
   文案长短或 390px 折行都不会让下方内容跳动；只在本页首次加载播一次。 */
let heroTyped = false;
function setHeroSubtitle(text) {
  const el = $('#heroSub');
  if (!el) return;
  const full = text || '';
  if (!full) { el.textContent = ''; return; }
  if (heroTyped || reduceMotion()) {
    heroTyped = true;
    el.textContent = full;
    return;
  }
  heroTyped = true;
  el.innerHTML =
    '<span class="hero-sr">' + esc(full) + '</span>' +
    '<span class="hero-ghost" aria-hidden="true">' + esc(full) + '</span>' +
    '<span class="hero-typed" aria-hidden="true"><span class="hero-chars"></span><i class="hero-caret"></i></span>';
  const chars = el.querySelector('.hero-chars');
  let i = 0;
  const step = () => {
    if (!chars || !chars.isConnected) return;
    chars.textContent = full.slice(0, ++i);
    if (i < full.length) setTimeout(step, 65);
    else setTimeout(() => { if (el.isConnected) el.classList.add('hero-typed-done'); }, 220);
  };
  setTimeout(step, 140);
}

/* ---------------- 导航渲染 ---------------- */
function renderNavs() {
  const course = state.docs.filter(d => !isIntro(d));
  const introIdx = state.docs.findIndex(isIntro);
  const intro = introIdx >= 0 ? `<a class="side-link" href="#note-${docRef(state.docs[introIdx], introIdx)}" data-i="${introIdx}">${esc(state.docs[introIdx].title)}</a>` : '';
  const items = course.map(d => {
    const i = state.docs.indexOf(d);
    return `<a class="side-link" href="#note-${docRef(d, i)}" data-i="${i}">${esc(d.title)}${locked(d) ? '　<span class="lock-label">未公开</span>' : ''}</a>`;
  }).join('');
  const html = intro + '<div class="side-group">FZU 课程</div>' + items;
  $('#notesNav').innerHTML = html;
  $('#articleNav').innerHTML = html;
  $('#notesCount').textContent = String(course.length).padStart(2, '0');
  $('#articleCount').textContent = String(course.length).padStart(2, '0');
  $('#notesTotal').textContent = String(course.length).padStart(2, '0') + ' 篇笔记';

  $$('#notesNav, #articleNav').forEach(box => box.addEventListener('click', e => {
    const a = e.target.closest('[data-i]');
    if (a) { e.preventDefault(); openDoc(+a.dataset.i); }
  }));
}

/* ---------------- 现在（Now） ---------------- */
const NOW_SECTIONS = [
  { key: 'reading', label: '在读', sub: 'READING' },
  { key: 'watching', label: '在追', sub: 'WATCHING' },
  { key: 'writing', label: '在写', sub: 'WRITING' },
  { key: 'plans', label: '近期计划', sub: 'PLANS' }
];
function nowItems(now, key) {
  const v = now && now[key];
  if (!Array.isArray(v)) return [];
  return v.map(x => (typeof x === 'string' ? { title: x, note: '' } : { title: (x && x.title) || '', note: (x && x.note) || '' }))
    .filter(x => x.title);
}
function daysAgo(dateStr) {
  if (!dateStr) return null;
  const d = new Date(String(dateStr) + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const n = new Date();
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const diff = Math.round((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  return diff >= 0 ? diff : null;
}
function agoLabel(dateStr) {
  const n = daysAgo(dateStr);
  if (n == null) return '还没有填写更新日期';
  if (n === 0) return '最后更新于今天';
  return '最后更新于 ' + n + ' 天前';
}
function renderNowCard() {
  const now = state.now || {};
  const first = NOW_SECTIONS.map(s => nowItems(now, s.key)[0]).filter(Boolean)[0];
  const line = $('#nowCardLine');
  const meta = $('#nowCardMeta');
  if (line) line.textContent = first ? first.title : '还没填';
  if (meta) meta.textContent = now.updated ? agoLabel(now.updated) : '等你补上';
}
function renderNow() {
  const now = state.now || {};
  const stamp = $('#nowStamp');
  if (stamp) stamp.textContent = agoLabel(now.updated);
  const body = $('#nowBody');
  if (!body) return;
  const total = NOW_SECTIONS.reduce((n, s) => n + nowItems(now, s.key).length, 0);
  body.innerHTML = NOW_SECTIONS.map(s => {
    const list = nowItems(now, s.key);
    return `<section class="now-sec">
      <div class="now-sec-head"><span class="eyebrow">${s.sub}</span><h2>${s.label}</h2></div>
      ${list.length ? `<ul class="now-list">${list.map(it =>
        `<li><b>${esc(it.title)}</b>${it.note ? `<span>${esc(it.note)}</span>` : ''}</li>`).join('')}</ul>`
        : '<p class="now-empty">还没填</p>'}
    </section>`;
  }).join('') + (total ? '' : '<p class="now-hint tiny owner-only">在 <code>data/now.json</code> 或 Pages CMS 的「现在（Now）」里填上几条，这里就会显示出来。</p>');
}

/* ---------------- 书单 ---------------- */
const COVER_COLORS = ['#6f7f6a', '#a8895f', '#8a7d97', '#7c8d93', '#a37a6a', '#7f8b7d'];
let shelfKey = 'books';
function shelfItems(key) {
  const v = state.books && state.books[key];
  return Array.isArray(v) ? v : [];
}
function bookStars(n) {
  const v = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return `<span class="book-stars" aria-label="${v} 星">${'★'.repeat(v)}${'☆'.repeat(5 - v)}</span>`;
}
function bookExcerpts(b) {
  return (Array.isArray(b.excerpts) ? b.excerpts : [])
    .map(x => (typeof x === 'string' ? x : (x && x.text) || ''))
    .filter(Boolean);
}
function coverColor(title) {
  let h = 0;
  const s = String(title || '书');
  for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i)) % COVER_COLORS.length;
  return COVER_COLORS[h];
}
function bookCover(b, big) {
  const letter = esc(String(b.title || '书').trim().charAt(0) || '书');
  const img = b.cover ? `<img src="${esc(b.cover)}" alt="${esc(b.title || '封面')}" loading="lazy" decoding="async">` : '';
  return `<div class="book-cover${big ? ' big' : ''}" style="--cover:${coverColor(b.title)}"><span class="book-letter">${letter}</span>${img}</div>`;
}
function bindCoverErrors(root) {
  $$('.book-cover img', root).forEach(img => {
    img.addEventListener('error', () => { img.remove(); }, { once: true });
  });
}
function bookCard(b, i) {
  return `<article class="book-card" data-i="${i}" tabindex="0" role="button" aria-label="查看《${esc(b.title || '未命名')}》的摘抄">
    ${bookCover(b)}
    <div class="book-info">
      <b>${esc(b.title || '未命名')}</b>
      <span class="book-author">${esc(b.author || '')}</span>
      ${b.review ? `<p>${esc(b.review)}</p>` : ''}
      ${bookStars(b.rating)}
    </div>
  </article>`;
}
function renderBooks() {
  const grid = $('#bookGrid');
  if (!grid) return;
  const nb = shelfItems('books').length, nf = shelfItems('films').length;
  $('#booksCount').textContent = nb || nf ? ` 共 ${nb} 本书、${nf} 部片` : '';
  $$('.shelf-tab').forEach(btn => {
    const on = btn.dataset.shelf === shelfKey;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const items = shelfItems(shelfKey);
  if (!items.length) {
    grid.innerHTML = '<div class="empty">' + (shelfKey === 'books' ? '书单' : '观影记录') +
      '还是空的 —— 站主还没有往里填，这里不会编造书目。</div>';
    return;
  }
  grid.innerHTML = items.map(bookCard).join('');
  bindCoverErrors(grid);
}
function openBookDrawer(b) {
  const excerpts = bookExcerpts(b);
  $('#bookDrawerBody').innerHTML = `
    <div class="book-drawer-head">
      ${bookCover(b, true)}
      <div>
        <h2>${esc(b.title || '未命名')}</h2>
        <p class="book-author">${esc(b.author || '')}</p>
        ${bookStars(b.rating)}
      </div>
    </div>
    ${b.review ? `<p class="book-review">${esc(b.review)}</p>` : ''}
    <div class="book-excerpts">
      <h3>摘抄</h3>
      ${excerpts.length ? excerpts.map(t => `<blockquote>${esc(t)}</blockquote>`).join('') : '<p class="tiny">还没有摘抄。</p>'}
    </div>`;
  bindCoverErrors($('#bookDrawerBody'));
  $('#bookMask').hidden = false;
  $('#bookDrawer').hidden = false;
}
function closeBookDrawer() {
  const d = $('#bookDrawer');
  if (!d || d.hidden) return;
  d.hidden = true;
  $('#bookMask').hidden = true;
}

/* ---------------- 术语速查 ----------------
   数据来自 data/glossary.json，只收笔记正文明确讲过的词条；支持课程分组、
   中英文/缩写搜索、键盘上下选择、抽屉详情与 #term-<id> 深链。 */
const COURSE_ORDER = ['数据结构', '计算机组成原理', '操作系统', '计算机网络', '系统架构', '编译原理'];
const COURSE_PENDING = {};
let termCourse = '全部';
let termQuery = '';
let termResults = [];
let termCursor = -1;
let termOpenId = '';
let glossaryLoading = null;

/* 懒加载：术语表不进首屏 bootstrap，第一次打开术语视图/搜索时才拉取 */
function ensureGlossary() {
  if (state.glossary) return Promise.resolve();
  if (!glossaryLoading) {
    glossaryLoading = loadJSON('data/glossary.json')
      .then(g => { state.glossary = g; })
      .catch(() => { state.glossary = {}; })
      .then(() => { glossaryLoading = null; });
  }
  return glossaryLoading;
}
function glossaryTerms() {
  const g = state.glossary || {};
  return Array.isArray(g.terms) ? g.terms : [];
}
function termById(id) {
  return glossaryTerms().find(t => t.id === id) || null;
}
function termMatch(t, key) {
  if (!key) return true;
  return [t.term, t.abbr, t.brief, t.detail, t.source].join(' ').toLowerCase().indexOf(key) >= 0;
}
function filterTerms() {
  const key = termQuery.trim().toLowerCase();
  return glossaryTerms().filter(t => (termCourse === '全部' || t.course === termCourse) && termMatch(t, key));
}
function termHref(id) {
  return '#term-' + encodeURIComponent(id);
}
function renderGlossary() {
  const box = $('#glossaryList');
  if (!box) return;
  if (!state.glossary) { ensureGlossary().then(() => renderGlossary()); return; }
  const all = glossaryTerms();
  const count = $('#glossaryCount');
  const courses = COURSE_ORDER.concat(all.map(t => t.course).filter(c => COURSE_ORDER.indexOf(c) < 0));
  const chips = ['全部'].concat(courses).map(c => {
    const n = c === '全部' ? all.length : all.filter(t => t.course === c).length;
    return `<button class="course-chip${c === termCourse ? ' on' : ''}" type="button" role="tab"
      aria-selected="${c === termCourse}" data-course="${esc(c)}">${esc(c)}<span class="n">${n}</span></button>`;
  }).join('');
  const results = filterTerms();
  if (count) count.textContent = all.length ? ' 共 ' + all.length + ' 条' : ' 暂无词条';
  const chipBox = $('#glossaryCourses');
  if (chipBox) chipBox.innerHTML = chips;

  termResults = results;
  termCursor = -1;
  if (!termResults.length) {
    box.innerHTML = '';
    const empty = $('#glossaryEmpty');
    if (empty) {
      empty.hidden = false;
      empty.textContent = termQuery.trim()
        ? '没有匹配的术语，换个关键词试试。'
        : (COURSE_PENDING[termCourse] || '这门课暂时没有可查的词条。');
    }
    return;
  }
  const empty = $('#glossaryEmpty');
  if (empty) empty.hidden = true;
  const groups = [];
  termResults.forEach(t => {
    let g = groups.find(x => x.course === t.course);
    if (!g) { g = { course: t.course, items: [] }; groups.push(g); }
    g.items.push(t);
  });
  box.innerHTML = groups.map(g => `<section class="glossary-group">
      <h2>${esc(g.course)}<span>${g.items.length} TERMS</span></h2>
      ${g.items.map(t => `<button class="term-item" type="button" data-id="${esc(t.id)}">
        <span class="term-abbr">${esc(t.abbr || '·')}</span>
        <span class="term-main"><b>${esc(t.term || t.id)}</b><span>${esc(t.brief || '')}</span></span>
      </button>`).join('')}
    </section>`).join('');
  syncTermHighlight();
}
/* 抽屉打开期间重绘列表（视图切换动画、筛选、搜索）时保持当前词条高亮 */
function syncTermHighlight() {
  $$('#glossaryList .term-item').forEach(el => el.classList.toggle('on', !!termOpenId && el.dataset.id === termOpenId));
}
async function openTerm(id, fromHash) {
  await ensureGlossary();
  const t = termById(id);
  if (!t) return;
  /* 深链可能指向当前筛选/搜索之外的词条：先取消过滤，保证列表里能找到它 */
  if (!filterTerms().some(x => x.id === id)) {
    termCourse = '全部';
    termQuery = '';
    const si = $('#glossarySearch');
    if (si) si.value = '';
  }
  termOpenId = id;
  renderGlossary();
  const relIds = Array.isArray(t.related) ? t.related : String(t.related || '').split(/[,，]/);
  const rel = relIds.map(x => termById(String(x).trim())).filter(Boolean);
  $('#termDrawerBody').innerHTML = `
    <div class="book-drawer-head">
      <div>
        <p class="eyebrow">${esc(t.course || 'TERM')}</p>
        <h2>${esc(t.term || t.id)}</h2>
        <p class="tiny">${t.abbr ? esc(t.abbr) + ' · ' : ''}${esc(t.source || '')}</p>
      </div>
    </div>
    <p class="book-review">${esc(t.brief || '')}</p>
    ${t.detail ? `<p class="term-detail">${esc(t.detail)}</p>` : ''}
    ${t.diagram ? `<figure class="term-figure">
      <div class="term-figure-box" role="button" tabindex="0" aria-label="放大配图"
        data-caption="${esc(t.caption || '')}">${t.diagram}</div>
      ${t.caption ? `<figcaption>${esc(t.caption)}</figcaption>` : ''}
      <p class="term-figure-tip">点击图可放大</p>
    </figure>` : ''}
    ${rel.length ? `<div class="term-rel"><b>相关术语</b><div class="term-related">
      ${rel.map(r => `<button type="button" data-term="${esc(r.id)}">${esc(r.term || r.id)}</button>`).join('')}
    </div></div>` : ''}
    <button class="ghost-btn term-copy" id="termCopy" type="button">复制这条链接</button>`;
  $('#termMask').hidden = false;
  $('#termDrawer').hidden = false;
  if (!fromHash) history.replaceState(null, '', termHref(id));
  syncTermHighlight();
  const target = $$('#glossaryList .term-item').find(el => el.dataset.id === id);
  termCursor = termResults.findIndex(x => x.id === id);
  if (target) target.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
}
function closeTerm() {
  const d = $('#termDrawer');
  if (!d || d.hidden) return;
  d.hidden = true;
  $('#termMask').hidden = true;
  termOpenId = '';
  $$('#glossaryList .term-item').forEach(el => el.classList.remove('on'));
  if ((location.hash || '').indexOf('#term-') === 0) history.replaceState(null, '', '#glossary');
}
function moveTermCursor(delta) {
  if (!termResults.length) return;
  termCursor = (termCursor + delta + termResults.length) % termResults.length;
  const items = $$('#glossaryList .term-item');
  items.forEach((el, i) => el.classList.toggle('on', i === termCursor));
  if (items[termCursor]) items[termCursor].scrollIntoView({ block: 'nearest' });
}
/* ---------------- 思维导图 ----------------
   数据在 data/mindmaps.json，进入视图时才加载。
   releaseAt 之前仅站主模式可见；到点后自动对所有人公开。 */
const MINDMAP_KEY = 'mindmaps';
let mindmapData = null;
let mindmapLoading = null;
let mmOpen = null;        /* 当前打开的导图 id */
let mmScale = 1, mmTx = 0, mmTy = 0;

function mindmapsPublic() {
  if (!mindmapData || !mindmapData.releaseAt) return true;
  const t = new Date(mindmapData.releaseAt);
  return !(t.getTime() > 0) || Date.now() >= t.getTime();
}
function mindmapsVisible() { return mindmapsPublic() || isOwner(); }
function ensureMindmaps() {
  if (mindmapData) return Promise.resolve();
  if (!mindmapLoading) {
    mindmapLoading = loadJSON('data/mindmaps.json')
      .then(g => { mindmapData = g || { maps: [] }; })
      .catch(() => { mindmapData = { maps: [] }; })
      .then(() => { mindmapLoading = null; });
  }
  return mindmapLoading;
}
/* 首页 STUDY 卡片与视图内容的可见性：未公开且非站主 → 隐藏 */
function updateMindmapGate() {
  const card = $('#mindmapCard');
  if (card) card.hidden = !mindmapsVisible();
  const seg = $('#mindmapSeg');
  if (seg) seg.hidden = !mindmapsVisible();
  const note = $('#mindmapNote');
  if (note) note.hidden = !(isOwner() && !mindmapsPublic());
}
function renderMindmaps() {
  updateMindmapGate();
  const grid = $('#mindmapGrid');
  if (!grid) return;
  ensureMindmaps().then(() => {
    updateMindmapGate();
    const visible = mindmapsVisible();
    const maps = visible ? (mindmapData.maps || []) : [];
    $('#mindmapLocked').hidden = visible;
    grid.innerHTML = maps.map(m => `<button class="mindmap-card" type="button" data-mm="${esc(m.id)}">
      <span class="mm-thumb"><img src="${esc(m.thumb)}" alt="${esc(m.title)} 缩略图" loading="lazy"
        width="${m.thumbWidth || ''}" height="${m.thumbHeight || ''}"></span>
      <span class="mm-meta">
        <span class="eyebrow">${esc(m.course || '')}</span>
        <b>${esc(m.title)}</b>
        <span class="tiny">${esc(m.source || '')}${m.added ? ' · ' + esc(m.added) : ''}</span>
        <span class="study-go">打开查看器 →</span>
      </span>
    </button>`).join('');
  });
}
/* 查看器：初始适配宽度，滚轮以光标为中心缩放，拖拽平移，双击切换 100% */
function mmApply() {
  const img = $('#mmImg');
  img.style.transform = 'translate(' + mmTx + 'px,' + mmTy + 'px) scale(' + mmScale + ')';
}
function mmFit() {
  const img = $('#mmImg');
  const stage = $('#mmStage');
  if (!img.naturalWidth) return;
  const s = Math.min((stage.clientWidth - 24) / img.naturalWidth, 1);
  mmScale = s;
  mmTx = (stage.clientWidth - img.naturalWidth * s) / 2;
  mmTy = (stage.clientHeight - img.naturalHeight * s) / 2;
  mmApply();
}
function mmZoomAt(cx, cy, factor) {
  const next = Math.min(3, Math.max(0.08, mmScale * factor));
  const k = next / mmScale;
  mmTx = cx - (cx - mmTx) * k;
  mmTy = cy - (cy - mmTy) * k;
  mmScale = next;
  mmApply();
}
function openMapViewer(m) {
  mmOpen = m.id;
  $('#mmTitle').textContent = m.title || m.course || '';
  const img = $('#mmImg');
  img.style.transform = 'translate(0,0) scale(1)';
  /* 先用缩略图占位并适配，原图加载完成后替换并重新适配，弱网下不用干等 */
  let fullDone = false;
  img.onload = () => { if (fullDone) $('#mmLoading').hidden = true; mmFit(); };
  img.src = m.thumb || '';
  $('#mmViewer').hidden = false;
  $('#mmLoading').hidden = false;
  document.body.style.overflow = 'hidden';
  const full = new Image();
  full.onload = () => {
    if (mmOpen !== m.id) return;
    fullDone = true;
    img.src = m.full;
    img.alt = m.title || '';
  };
  full.src = m.full;
}
function closeMapViewer() {
  if ($('#mmViewer').hidden) return;
  $('#mmViewer').hidden = true;
  $('#mmImg').src = '';
  mmOpen = null;
  document.body.style.overflow = '';
}
function initMapViewer() {
  const viewer = $('#mmViewer');
  const stage = $('#mmStage');
  if (!viewer || viewer.dataset.bound) return;
  viewer.dataset.bound = '1';
  $('#mmClose').addEventListener('click', closeMapViewer);
  $('#mmZoomIn').addEventListener('click', () => mmZoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.25));
  $('#mmZoomOut').addEventListener('click', () => mmZoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 0.8));
  $('#mmReset').addEventListener('click', mmFit);
  viewer.addEventListener('click', e => { if (e.target === viewer || e.target === stage) closeMapViewer(); });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    mmZoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
  stage.addEventListener('dblclick', e => {
    if (e.target.closest('.mm-btn')) return;
    const r = stage.getBoundingClientRect();
    if (Math.abs(mmScale - 1) < 0.01) mmFit();
    else mmZoomAt(e.clientX - r.left, e.clientY - r.top, 1 / mmScale);
  });
  /* 指针拖拽 / 双指捏合：同一套 pointer 事件处理 */
  const pts = new Map();
  let pinch = null;
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.mm-btn')) return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: mmScale };
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = stage.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const factor = (d / pinch.dist) * pinch.scale / mmScale;
      mmZoomAt(cx, cy, factor);
      pinch.scale = mmScale;
      pinch.dist = d;
    } else if (pts.size === 1) {
      mmTx += e.clientX - prev.x;
      mmTy += e.clientY - prev.y;
      mmApply();
    }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !viewer.hidden) closeMapViewer();
  });
}
/* ---------------- 交互演示 ----------------
   列表只加载 registry；每个演示是独立 ESM 模块，点开时才 import()，
   首页与笔记页首屏不下载任何演示代码。 */
let demoRegistry = null;
let activeDemo = null;
let demoToken = 0;

function closeDemo() {
  demoToken++;
  if (activeDemo) {
    try { if (activeDemo.dispose) activeDemo.dispose(); } catch (e) {}
    activeDemo = null;
  }
  const holder = $('#demoMount');
  if (holder) { holder.hidden = true; holder.innerHTML = ''; }
  const list = $('#demoList');
  if (list) list.hidden = false;
}

async function renderDemos() {
  const box = $('#demoList');
  if (!box || box.dataset.ready === '1') return;
  try {
    demoRegistry = await import('./demos/registry.mjs?v=31');
  } catch (e) {
    console.error(e);
    box.innerHTML = '<div class="empty">演示清单加载失败，请刷新重试。</div>';
    return;
  }
  const groups = demoRegistry.COURSE_ORDER.map(course => ({
    course,
    items: demoRegistry.DEMOS.filter(d => d.course === course)
  })).filter(g => g.items.length);
  box.innerHTML = groups.map(g => `
    <section class="demo-course">
      <h2>${esc(g.course)}<span>${g.items.length} DEMOS</span></h2>
      <div class="demo-cards">
        ${g.items.map(d => `<a class="demo-card" href="#vis-${esc(d.id)}">
          <span class="demo-card-kicker">${esc(d.id.toUpperCase())}</span>
          <b>${esc(d.title)}</b>
          <p>${esc(d.desc)}</p>
          <span class="demo-go">打开演示 →</span>
        </a>`).join('')}
      </div>
    </section>`).join('');
  box.dataset.ready = '1';
}

async function openDemo(id, fromHash, query) {
  if (!/^[a-z0-9-]+$/.test(id)) return;
  const holder = $('#demoMount');
  const list = $('#demoList');
  if (!holder) return;
  let meta;
  try {
    demoRegistry = demoRegistry || await import('./demos/registry.mjs');
    meta = demoRegistry.demoById(id);
  } catch (e) { meta = null; }
  if (!meta) {
    if (!fromHash) location.hash = '#vis';
    return;
  }
  closeDemo();
  const token = demoToken;
  holder.hidden = false;
  holder.innerHTML = '<div class="demo-loading">正在加载演示…</div>';
  if (list) list.hidden = true;
  try {
    const mod = await import('./demos/' + id + '.mjs?v=31');
    if (token !== demoToken) return;
    holder.innerHTML = '';
    const params = new URLSearchParams(query || '');
    const instance = mod.mount(holder, { id, params });
    activeDemo = { id, dispose: instance && instance.dispose };
  } catch (e) {
    console.error(e);
    if (token !== demoToken) return;
    holder.innerHTML = '<div class="empty">这个演示加载失败，请刷新重试。</div>';
    activeDemo = null;
  }
}

/* ---------------- 笔记知识图谱 ----------------
   节点 = 文章；边 = 共享标签 / related 显式关联 / 正文双链（只读解析）。
   手写 SVG 力导向，无第三方图表库；节点超过 80 个或窄屏/省动效时降级静态布局。 */
const GRAPH_NS = 'http://www.w3.org/2000/svg';
const GRAPH_LIVE_LIMIT = 80;
let graphMode = false, graphRaf = 0, graphData = null;
let graphView = { x: 0, y: 0, k: 1 };

function svgEl(tag, attrs) {
  const el = document.createElementNS(GRAPH_NS, tag);
  if (attrs) Object.keys(attrs).forEach(k => el.setAttribute(k, attrs[k]));
  return el;
}
function buildGraphData() {
  const nodes = state.docs.map((d, i) => ({
    id: String(d.id || d.title || i),
    title: String(d.title || ('笔记 ' + i)),
    index: i,
    tags: Array.isArray(d.tags) ? d.tags : [],
    related: Array.isArray(d.related) ? d.related : [],
    links: Array.isArray(d.links) ? d.links : [],
    locked: locked(d),
    x: 0, y: 0, vx: 0, vy: 0, pinned: false
  }));
  const byRef = new Map();
  nodes.forEach(n => {
    byRef.set(n.id.toLowerCase(), n);
    byRef.set(n.title.toLowerCase(), n);
  });
  const resolve = ref => byRef.get(String(ref).trim().toLowerCase()) || null;
  const edges = new Map();
  function addEdge(a, b, kind, label) {
    if (!a || !b || a === b) return;
    const key = [a.id, b.id].sort().join('|');
    if (edges.has(key)) return;
    edges.set(key, { a: a, b: b, kind: kind, label: label });
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const shared = nodes[i].tags.filter(t => nodes[j].tags.indexOf(t) >= 0);
      if (shared.length) addEdge(nodes[i], nodes[j], 'tag', shared.join('、'));
    }
  }
  nodes.forEach(n => {
    n.related.forEach(r => addEdge(n, resolve(r), 'related', '显式关联'));
    n.links.forEach(r => addEdge(n, resolve(r), 'link', '双链'));
  });
  return { nodes: nodes, edges: [...edges.values()], W: 800, H: 560 };
}
function renderGraph() {
  const canvas = $('#graphCanvas');
  const list = $('#graphList');
  if (!canvas) return;
  stopGraph();
  graphData = buildGraphData();
  const g = graphData;
  const W = Math.max(320, Math.round(canvas.getBoundingClientRect().width || $('#graphWrap').clientWidth || 800));
  g.W = W; g.H = 560;
  canvas.setAttribute('viewBox', '0 0 ' + W + ' ' + g.H);
  canvas.innerHTML = '';
  const view = svgEl('g', { class: 'graph-view' });
  canvas.appendChild(view);
  const R = Math.min(W, g.H) * 0.32;
  g.nodes.forEach((n, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, g.nodes.length);
    n.x = W / 2 + Math.cos(a) * R;
    n.y = g.H / 2 + Math.sin(a) * R;
    n.r = 30;
  });
  g.edges.forEach(e => {
    const line = svgEl('line', { class: 'graph-edge ' + e.kind, x1: 0, y1: 0, x2: 0, y2: 0 });
    const t = svgEl('title');
    t.textContent = e.label || '关联';
    line.appendChild(t);
    view.appendChild(line);
    e.el = line;
  });
  g.nodes.forEach(n => {
    const el = svgEl('g', { class: 'graph-node' + (n.locked ? ' locked' : '') });
    el.appendChild(svgEl('circle', { r: n.r, cx: 0, cy: 0 }));
    const txt = svgEl('text');
    txt.textContent = n.title.length > 5 ? n.title.slice(0, 5) + '…' : n.title;
    el.appendChild(txt);
    el.addEventListener('pointerenter', () => highlightGraphNode(n));
    el.addEventListener('pointerleave', clearGraphHighlight);
    view.appendChild(el);
    n.el = el;
  });
  applyGraphTransform();
  drawGraph();
  renderGraphList();
  const hint = $('#graphHint');
  if (hint) {
    hint.textContent = g.nodes.length > GRAPH_LIVE_LIMIT
      ? '节点超过 ' + GRAPH_LIVE_LIMIT + ' 个，已降级为静态布局；仍可缩放、点开阅读。'
      : '节点是笔记，连线是共享标签或显式关联。拖拽移动、滚轮缩放、点节点阅读。';
  }
}
function drawGraph() {
  const g = graphData;
  if (!g) return;
  g.edges.forEach(e => {
    e.el.setAttribute('x1', e.a.x);
    e.el.setAttribute('y1', e.a.y);
    e.el.setAttribute('x2', e.b.x);
    e.el.setAttribute('y2', e.b.y);
  });
  g.nodes.forEach(n => n.el.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')'));
}
function stepPhysics(g, alpha) {
  const nodes = g.nodes;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      let dx = a.x - b.x, dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 100) { dx = (Math.random() - .5) * 8; dy = (Math.random() - .5) * 8; d2 = 64; }
      const d = Math.sqrt(d2);
      const f = Math.min(4000 / d2, 40) + (d < 76 ? (76 - d) * 0.5 : 0);
      const fx = dx / d * f, fy = dy / d * f;
      a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
    }
  }
  g.edges.forEach(e => {
    const a = e.a, b = e.b;
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    const f = (d - 150) * 0.016;
    const fx = dx / d * f, fy = dy / d * f;
    if (!a.pinned) { a.vx += fx; a.vy += fy; }
    if (!b.pinned) { b.vx -= fx; b.vy -= fy; }
  });
  nodes.forEach(n => {
    if (n.pinned) { n.vx = 0; n.vy = 0; return; }
    n.vx += (g.W / 2 - n.x) * 0.0035;
    n.vy += (g.H / 2 - n.y) * 0.0035;
    n.vx *= 0.86; n.vy *= 0.86;
    n.x = Math.max(40, Math.min(g.W - 40, n.x + n.vx * alpha));
    n.y = Math.max(40, Math.min(g.H - 40, n.y + n.vy * alpha));
  });
}
function startGraphSim() {
  stopGraph();
  const g = graphData;
  if (!g) return;
  const narrow = window.matchMedia('(max-width:700px)').matches;
  if (reduceMotion() || narrow || g.nodes.length > GRAPH_LIVE_LIMIT) {
    drawGraph();
    return;
  }
  let alpha = 1;
  const step = () => {
    stepPhysics(g, alpha);
    alpha *= 0.98;
    drawGraph();
    if (alpha > 0.03) graphRaf = requestAnimationFrame(step);
    else graphRaf = 0;
  };
  graphRaf = requestAnimationFrame(step);
}
function stopGraph() {
  if (graphRaf) cancelAnimationFrame(graphRaf);
  graphRaf = 0;
}
function highlightGraphNode(node) {
  if (!graphData) return;
  const ids = {};
  ids[node.id] = true;
  graphData.edges.forEach(e => {
    const hot = e.a.id === node.id || e.b.id === node.id;
    e.el.classList.toggle('hot', hot);
    if (hot) { ids[e.a.id] = true; ids[e.b.id] = true; }
  });
  graphData.nodes.forEach(n => n.el.classList.toggle('dim', !ids[n.id]));
}
function clearGraphHighlight() {
  if (!graphData) return;
  graphData.edges.forEach(e => e.el.classList.remove('hot'));
  graphData.nodes.forEach(n => n.el.classList.remove('dim'));
}
function applyGraphTransform() {
  const canvas = $('#graphCanvas');
  const g = canvas && canvas.querySelector('.graph-view');
  if (g) g.setAttribute('transform', 'translate(' + graphView.x + ',' + graphView.y + ') scale(' + graphView.k + ')');
}
function renderGraphList() {
  const list = $('#graphList');
  if (!list || !graphData) return;
  const rel = {};
  graphData.edges.forEach(e => {
    (rel[e.a.id] = rel[e.a.id] || []).push(e.b.title);
    (rel[e.b.id] = rel[e.b.id] || []).push(e.a.title);
  });
  list.innerHTML = graphData.nodes.map(n =>
    `<button type="button" class="graph-rel" data-i="${n.index}">
      <b>${esc(n.title)}</b>
      <span>${n.tags.length ? '标签：' + esc(n.tags.join('、')) : '暂无标签'}</span>
      ${rel[n.id] ? '<span>关联：' + esc(rel[n.id].join('、')) + '</span>' : ''}
    </button>`).join('');
}
function setGraphMode(on) {
  graphMode = !!on;
  const cards = $('#notesCards'), wrap = $('#graphWrap');
  if (cards) cards.hidden = graphMode;
  if (wrap) wrap.hidden = !graphMode;
  const btnCards = $('#notesModeCards'), btnGraph = $('#notesModeGraph');
  if (btnCards) { btnCards.classList.toggle('on', !graphMode); btnCards.setAttribute('aria-selected', !graphMode ? 'true' : 'false'); }
  if (btnGraph) { btnGraph.classList.toggle('on', graphMode); btnGraph.setAttribute('aria-selected', graphMode ? 'true' : 'false'); }
  if (graphMode) {
    renderGraph();
    startGraphSim();
  } else {
    stopGraph();
  }
}
function graphPoint(e) {
  const canvas = $('#graphCanvas');
  const view = canvas.querySelector('.graph-view');
  const pt = canvas.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(view.getScreenCTM().inverse());
}

function renderHome() {
  const course = state.docs.filter(d => !isIntro(d));
  $('#homeCards').innerHTML = course.map(d => {
    const i = state.docs.indexOf(d);
    return `<a class="card ${locked(d) ? 'locked' : ''}" href="#note-${docRef(d, i)}" data-i="${i}">
      <span class="arrow">${locked(d) ? '◷' : '↗'}</span>
      <span class="num">${fmtDate(d.date) || 'NOTE'}　/　${locked(d) ? '未公开' : 'NOTE'}</span>
      <b>${esc(d.title)}</b>
      <p>${locked(d) ? '将于 2026.12.21 公开' : esc(d.excerpt || d.source || '课程学习笔记')}</p></a>`;
  }).join('');
  $('#homeCards').addEventListener('click', e => {
    const a = e.target.closest('[data-i]');
    if (a) { e.preventDefault(); openDoc(+a.dataset.i); }
  });

  const items = state.photos.slice(0, 8).map(photoCard).join('');
  $('#homePhotos').innerHTML = items || '<div class="empty">相册还是空的 —— 把照片放进 <code>photos/</code> 就会出现在这里。</div>';
  $('#homePhotos').addEventListener('click', e => {
    const fig = e.target.closest('.ph');
    if (fig) openLightbox(fig.dataset.src, fig.dataset.at, fig.dataset.place);
  });
  renderNowCard();
  const nb = shelfItems('books').length, nf = shelfItems('films').length;
  $('#booksCardLine').textContent = (nb || nf) ? ('书 ' + nb + ' · 片 ' + nf) : '还没填';
  $('#booksCardMeta').textContent = (nb || nf) ? '点开看摘抄' : '等你补上';
}

/* ---------------- 归档 ---------------- */
function renderArchive() {
  const sorted = [...state.docs].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const groups = {};
  sorted.forEach(d => {
    const y = (d.date || '2026').slice(0, 4);
    (groups[y] = groups[y] || []).push(d);
  });
  const years = Object.keys(groups).sort((a, b) => b.localeCompare(a));
  $('#archiveList').innerHTML = years.map(y => `
    <div class="year-group"><h2>${y}</h2>
      ${groups[y].map(d => {
        const i = state.docs.indexOf(d);
        return `<a class="arch-item" href="#note-${docRef(d, i)}" data-i="${i}">
          <time>${fmtDate(d.date || '')}</time>
          <b>${esc(d.title)}</b>${locked(d) ? '<span class="lock-label">未公开</span>' : ''}
        </a>`;
      }).join('')}
    </div>`).join('');
  $('#archiveList').addEventListener('click', e => {
    const a = e.target.closest('[data-i]');
    if (a) { e.preventDefault(); openDoc(+a.dataset.i); }
  });
}

/* ---------------- Links ---------------- */
function linkCard(l) {
  return `
    <a class="link-card" href="${esc(l.url)}" target="_blank" rel="noopener">
      <span class="tag">${esc(l.tag || 'LINK')}</span>
      <b>${esc(l.name)}</b>
      <span>${esc(l.desc || l.url)}</span>
    </a>`;
}
function renderLinks() {
  const box = $('#linkGrid');
  const tools = state.links.filter(l => !l.friend);
  const friends = state.links.filter(l => l.friend);
  if (!tools.length) {
    box.innerHTML = isOwner()
      ? '<div class="empty">还没有添加链接。编辑 <code>data/links.json</code> 后刷新即可显示。</div>'
      : '<div class="empty">还没有整理好链接，稍后再来看看。</div>';
  } else {
    box.innerHTML = tools.map(linkCard).join('');
  }
  const fbox = $('#friendGrid'), block = $('#friendBlock');
  if (fbox && block) {
    fbox.innerHTML = friends.map(linkCard).join('');
    block.hidden = !friends.length;
  }
}

/* ---------------- 照片墙（按年份分卷 + 胶卷条） ---------------- */
function photoAlt(p) {
  return [p.at, p.place].filter(Boolean).join('　') || '照片';
}
function photoCard(p) {
  return `<figure class="ph" data-src="${esc(p.src)}" data-at="${esc(p.at || '')}" data-place="${esc(p.place || '')}" tabindex="0" role="button" aria-label="${esc(photoAlt(p))}"><img src="${esc(p.src)}" alt="${esc(photoAlt(p))}" loading="lazy" decoding="async" width="1" height="1"></figure>`;
}
function photoYear(p) { return Number(p.year) || 0; }
function renderPhotos() {
  const box = $('#photoGrid');
  $('#photoTotal').textContent = state.photos.length;
  state.photoShown = 0;
  box.innerHTML = '';
  if (!state.photos.length) {
    box.innerHTML = '<div class="empty">相册还是空的 —— 把照片放进 <code>photos/</code> 就会出现在这里。</div>';
    $('#photoMore').hidden = true;
    return;
  }
  appendPhotos();
  box.addEventListener('click', e => {
    const fig = e.target.closest('.ph');
    if (fig) openLightbox(fig.dataset.src, fig.dataset.at, fig.dataset.place);
  });
  box.addEventListener('keydown', e => {
    const fig = e.target.closest('.ph');
    if (fig && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openLightbox(fig.dataset.src, fig.dataset.at, fig.dataset.place);
    }
  });
}
function appendPhotos() {
  const box = $('#photoGrid');
  const next = state.photos.slice(state.photoShown, state.photoShown + PAGE_SIZE);
  const totals = {};
  state.photos.forEach(p => { totals[photoYear(p)] = (totals[photoYear(p)] || 0) + 1; });
  next.forEach(p => {
    const y = photoYear(p);
    let roll = box.querySelector('.roll[data-year="' + y + '"]');
    if (!roll) {
      roll = document.createElement('section');
      roll.className = 'roll';
      roll.dataset.year = y;
      roll.innerHTML = `<div class="roll-head"><b>${y || '未分卷'}</b><span>${totals[y] || 0} 张</span></div><div class="roll-strip"></div>`;
      const before = [...box.querySelectorAll('.roll')].find(el => Number(el.dataset.year) < y);
      if (before) box.insertBefore(roll, before); else box.appendChild(roll);
    }
    roll.querySelector('.roll-strip').insertAdjacentHTML('beforeend', photoCard(p));
  });
  state.photoShown += next.length;
  $('#photoMore').hidden = state.photoShown >= state.photos.length;
}

function openLightbox(src, at, place) {
  const lb = $('#lightbox');
  $('#lbPhoto').hidden = false;
  $('#lbDiagram').hidden = true;
  $('#lbSvg').innerHTML = '';
  $('#lbSvgCaption').hidden = true;
  $('#lightboxImg').src = src;
  $('#lbDate').textContent = at ? fmtDate(at) : '';
  $('#lbPlace').textContent = place || '';
  $('#lbCaption').hidden = !(at || place);
  lb.hidden = false;
}
/* 术语配图放大：复用灯箱，但换成随主题变色的 SVG 面板 */
function openDiagramLightbox(svg, caption) {
  const lb = $('#lightbox');
  $('#lbPhoto').hidden = true;
  $('#lbDiagram').hidden = false;
  $('#lightboxImg').src = '';
  $('#lbSvg').innerHTML = svg || '';
  $('#lbSvgCaption').textContent = caption || '';
  $('#lbSvgCaption').hidden = !caption;
  lb.hidden = false;
}
function closeLightbox() {
  $('#lightbox').hidden = true;
  $('#lightboxImg').src = '';
  $('#lbDate').textContent = '';
  $('#lbPlace').textContent = '';
  $('#lbCaption').hidden = true;
  $('#lbSvg').innerHTML = '';
  $('#lbSvgCaption').textContent = '';
  $('#lbSvgCaption').hidden = true;
  $('#lbPhoto').hidden = false;
  $('#lbDiagram').hidden = true;
}

/* ---------------- 音乐 ---------------- */
let audio = null;
function ensureAudio() {
  if (!audio) {
    audio = new Audio();
    audio.addEventListener('timeupdate', paintProgress);
    audio.addEventListener('ended', () => nextTrack());
    audio.addEventListener('play', paintPlayState);
    audio.addEventListener('pause', paintPlayState);
  }
  return audio;
}
function tracks() { return (state.music && state.music.tracks) || []; }
function recentTracks() { return (state.music && state.music.recent) || []; }
function playlistData() { return (state.music && state.music.playlist) || null; }
function curTrack() { return tracks()[state.track] || null; }
function fmtTime(t) {
  if (!isFinite(t)) return '0:00';
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ':' + String(s).padStart(2, '0');
}
/* 首页迷你卡：有本地音频时沿用 <audio> 播放器；
   没有本地音频时改成可直接选曲并原地播放 B 站嵌入的小播放器。 */
let miniPick = null;
const MINI_KEY = 'music:mini-pick';
function miniPickLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(MINI_KEY) || 'null');
    if (!v || (v.group !== 'recent' && v.group !== 'playlist')) return null;
    const i = Number(v.i);
    return Number.isInteger(i) && i >= 0 ? { group: v.group, i } : null;
  } catch (e) { return null; }
}
function miniPickSave(pick) {
  try { localStorage.setItem(MINI_KEY, JSON.stringify(pick)); } catch (e) {}
}
function miniPickTrack(pick) {
  if (!pick) return null;
  if (pick.group === 'recent') return recentTracks()[pick.i] || null;
  const pl = playlistData();
  return (pl && pl.items && pl.items[pick.i]) || null;
}
function miniDefaultPick() {
  if (recentTracks().length) return { group: 'recent', i: 0 };
  const pl = playlistData();
  if (pl && pl.items && pl.items.length) return { group: 'playlist', i: 0 };
  return null;
}
function miniMeta(t) {
  const a = t.artist || '信息未取到';
  const up = t.up ? ' · UP 主 ' + t.up : '';
  const dur = t.duration ? ' · ' + fmtDur(t.duration) : '';
  return a + up + dur;
}
function miniGroupHTML(group, label, items, pick) {
  return `<details class="mm-group" data-mm-group="${group}">
    <summary><span>${esc(label)}</span><b>${items.length}</b></summary>
    <ul class="mm-list">${items.map((t, i) => {
      const on = pick && pick.group === group && pick.i === i;
      return `<li><button class="mm-row${on ? ' on' : ''}" type="button" data-mm-pick="${group}" data-mm-i="${i}">
        <span class="mm-idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="mm-name">${esc(t.title)}</span>
        <span class="mm-dur">${t.duration ? fmtDur(t.duration) : ''}</span>
      </button></li>`;
    }).join('')}</ul>
  </details>`;
}
function miniMusicHTML() {
  const list = tracks();
  if (list.length) {
    const cover = (state.music && state.music.cover) || '';
    const t = curTrack();
    return `<div class="mc-cover">${cover ? `<img src="${esc(cover)}" alt="">` : '<span>♪</span>'}</div>
      <p class="mc-title">${esc(t ? t.title : (state.music && state.music.title) || '暂无歌单')}</p>
      <p class="mc-artist">${esc(t ? (t.artist || '') : '')}</p>
      <div class="mc-bar"><i id="mcFill"></i></div>
      <div class="mc-time"><span id="mcNow">0:00</span><span id="mcDur">0:00</span></div>
      <div class="mc-controls">
        <button class="mc-sub" data-act="prev" title="上一首">⏮</button>
        <button class="mc-play" data-act="toggle" title="播放/暂停">▶</button>
        <button class="mc-sub" data-act="next" title="下一首">⏭</button>
      </div>`;
  }
  const rec = recentTracks();
  const pl = playlistData();
  const plItems = (pl && pl.items) || [];
  if (!miniPick) miniPick = miniPickLoad();
  if (!miniPickTrack(miniPick)) miniPick = miniDefaultPick();
  const t = miniPickTrack(miniPick);
  const cover = t && t.cover;
  return `<div class="mm-media" id="mmMedia">
      ${cover ? `<img src="${esc(cover)}" alt="${esc(t.title)} 封面" loading="lazy" decoding="async">` : '<span class="mm-fallback">♪</span>'}
    </div>
    <p class="mc-title" id="mmTitle">${esc(t ? t.title : '暂无曲目')}</p>
    <p class="mc-artist" id="mmMeta">${esc(t ? miniMeta(t) : '音乐页可查看说明')}</p>
    <div class="mm-actions">
      ${t ? '<button class="rl-btn rl-btn-play" type="button" data-mm-play>▶ 播放</button>' : ''}
      <a class="rl-btn" href="#music">去音乐页 ↗</a>
    </div>
    ${rec.length ? miniGroupHTML('recent', '最近在听', rec, miniPick) : ''}
    ${plItems.length ? miniGroupHTML('playlist', (pl && pl.title) || '歌单', plItems, miniPick) : ''}
    <p class="mm-tip">点曲目会在这张卡里直接播放；B 站嵌入不提供进度，也没有整张歌单连续播放。</p>`;
}
function miniSelect(pick, play) {
  const t = miniPickTrack(pick);
  if (!t) return;
  miniPick = pick;
  miniPickSave(pick);
  const title = $('#mmTitle'), meta = $('#mmMeta'), media = $('#mmMedia');
  if (title) title.textContent = t.title;
  if (meta) meta.textContent = miniMeta(t);
  if (media && play) {
    media.innerHTML = `<iframe class="mm-iframe" src="${biliPlayerSrc(t)}" title="${esc(t.title)} · B 站播放器" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen frameborder="0" scrolling="no"></iframe>`;
  }
  $$('#miniMusic [data-mm-pick]').forEach(b => {
    b.classList.toggle('on', b.dataset.mmPick === pick.group && +b.dataset.mmI === pick.i);
  });
}
function miniClick(e) {
  const row = e.target.closest('[data-mm-pick]');
  if (row) { miniSelect({ group: row.dataset.mmPick, i: +row.dataset.mmI }, true); return; }
  if (e.target.closest('[data-mm-play]')) {
    if (!miniPickTrack(miniPick)) miniPick = miniDefaultPick();
    if (miniPick) miniSelect(miniPick, true);
  }
}
function renderMusic() {
  const mini = $('#miniMusic');
  mini.innerHTML = miniMusicHTML();
  if (!mini.dataset.bound) {
    mini.dataset.bound = '1';
    mini.addEventListener('click', miniClick);
  }
  const list = tracks();
  const cover = (state.music && state.music.cover) || '';
  const player = $('#player');
  /* 没有本地音频时不要摆一个 0:00 的空播放器（访客会以为坏了）。
     播放交给紧随其后的歌单块：选中曲目后原地插入 B 站官方 iframe。 */
  player.hidden = !list.length && !isOwner();
  player.innerHTML = !list.length
    ? (isOwner()
      ? '<div class="empty player-note">本地音频还没配置：把 mp3 放进 <code>audio/</code>，在 <code>data/music.json</code> 的 <code>tracks</code> 里加一条 <code>{"title":"歌名","artist":"歌手","src":"audio/xxx.mp3","lyrics":"xxx"}</code>，歌词放 <code>data/lyrics/xxx.json</code>。访客默认用下方歌单里的 B 站嵌入播放。</div>'
      : '')
    : `
    <div class="mc-cover">${cover ? `<img src="${esc(cover)}" alt="">` : '<span>♪</span>'}</div>
    <div>
      <p class="pl-title">${esc((state.music && state.music.title) || '歌单')}</p>
      <p class="pl-artist">${esc((state.music && state.music.artist) || '')}</p>
      <div class="mc-bar"><i id="mcFill2"></i></div>
      <div class="mc-time"><span id="mcNow2">0:00</span><span id="mcDur2">0:00</span></div>
      <div class="mc-controls" style="justify-content:flex-start">
        <button class="mc-sub" data-act="prev">⏮</button>
        <button class="mc-play" data-act="toggle">▶</button>
        <button class="mc-sub" data-act="next">⏭</button>
      </div>
      ${list.length ? `<ul class="pl-list" id="plList">${list.map((t, i) =>
        `<li data-track="${i}" class="${i === state.track ? 'on' : ''}"><span>${esc(t.title)}</span><span>${esc(t.artist || '')}</span></li>`).join('')}</ul>`
      : `<div class="empty" style="margin-top:18px">${isOwner()
          ? '还没有音频文件。把 mp3 放进仓库（例如 <code>audio/xxx.mp3</code>），然后在 <code>data/music.json</code> 的 <code>tracks</code> 里加一条 <code>{"title":"歌名","artist":"歌手","src":"audio/xxx.mp3","lyrics":"xxx"}</code> 即可播放并自动跟歌词（歌词放 <code>data/lyrics/xxx.json</code>）。'
          : '博主还没有上传音乐。'}</div>`}
      <div class="pl-lrc" id="playerLyrics" hidden></div>
    </div>`;

  $$('[data-act]').forEach(btn => btn.addEventListener('click', () => {
    const act = btn.dataset.act;
    if (act === 'toggle') togglePlay();
    if (act === 'next') nextTrack();
    if (act === 'prev') prevTrack();
  }));
  const pl = $('#plList');
  if (pl) pl.addEventListener('click', e => {
    const li = e.target.closest('[data-track]');
    if (li) { state.track = +li.dataset.track; loadTrack(true); }
  });
  renderRecentMusic();
  renderPlaylist();
}
/* 最近在听：不接收音频文件，点开才插入 B 站官方嵌入播放器 */
function renderRecentMusic() {
  const box = $('#recentListen');
  if (!box) return;
  const list = recentTracks();
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `
    <div class="rl-head">
      <h2>最近在听 <span>/ NOW PLAYING</span></h2>
      <span class="tiny">B 站嵌入播放器，未放音频文件</span>
    </div>
    <div class="rl-grid">${list.map((t, i) => `
      <article class="rl-card" data-rl-card="${i}">
        <div class="rl-media">
          <img src="${esc(t.cover)}" alt="${esc(t.title)} 封面" width="${t.coverW || 480}" height="${t.coverH || 270}" loading="lazy" decoding="async">
          <button class="rl-play" type="button" data-rl-play="${i}" aria-label="在站内播放 ${esc(t.title)}">▶</button>
        </div>
        <div class="rl-body">
          <p class="rl-title">${esc(t.title)}</p>
          <p class="rl-meta">${esc(t.artist || '')} · UP 主 ${esc(t.up || '')}${t.note ? ' · ' + esc(t.note) : ''}</p>
          <div class="rl-actions">
            <button class="rl-btn rl-btn-play" type="button" data-rl-play="${i}">站内播放</button>
            <a class="rl-btn" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">去 B 站 ↗</a>
            ${t.lyrics ? `<button class="rl-btn" type="button" data-rl-lyrics="${i}" aria-expanded="false">歌词</button>` : ''}
          </div>
          <p class="rl-tip">播放器点击后才加载；若提示无法播放，请点「去 B 站」。</p>
          <div class="lrc-slot" data-lrc-slot hidden></div>
        </div>
      </article>`).join('')}</div>`;
  if (box.dataset.bound) return;
  box.dataset.bound = '1';
  box.addEventListener('click', e => {
    const lbtn = e.target.closest('[data-rl-lyrics]');
    if (lbtn) { toggleRecentLyrics(lbtn); return; }
    const line = e.target.closest('[data-lrc-time]');
    if (line) { jumpRecentLyric(line); return; }
    const btn = e.target.closest('[data-rl-play]');
    if (!btn) return;
    const t = recentTracks()[+btn.dataset.rlPlay];
    const media = btn.closest('.rl-card') && btn.closest('.rl-card').querySelector('.rl-media');
    if (!t || !media || media.querySelector('iframe')) return;
    media.innerHTML = `<iframe class="rl-iframe" src="${biliPlayerSrc(t)}" title="${esc(t.title)} · B 站播放器" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen frameborder="0" scrolling="no"></iframe>`;
    btn.closest('.rl-card').classList.add('playing');
  });
}
/* 歌词：每首一份 JSON，点开才拉；B 站曲目只做「点行跳秒」，不跟唱 */
const lyricCache = new Map();
function loadLyrics(id) {
  const key = String(id || '');
  if (!/^[a-z0-9-]+$/i.test(key)) return Promise.reject(new Error('bad lyrics id'));
  if (lyricCache.has(key)) return lyricCache.get(key);
  const p = fetch(bust('data/lyrics/' + key + '.json')).then(r => {
    if (!r.ok) throw new Error('lyrics ' + r.status);
    return r.json();
  });
  lyricCache.set(key, p);
  return p;
}
/* 只带 bvid 时，这批音乐视频在 iframe 里会落到 B 站「无法正常播放」提示页；
   补上官方嵌入需要的 aid/cid 与 isOutside=true 后才有真实画面（已实测）。 */
function biliPlayerSrc(t, sec) {
  const tv = typeof t === 'string' ? { bvid: t } : (t || {});
  if (!tv.bvid) return '';
  let s = 'https://player.bilibili.com/player.html?isOutside=true';
  if (tv.aid) s += '&aid=' + encodeURIComponent(tv.aid);
  s += '&bvid=' + encodeURIComponent(tv.bvid);
  if (tv.cid) s += '&cid=' + encodeURIComponent(tv.cid);
  s += '&p=1&autoplay=1&danmaku=0&high_quality=1';
  if (sec) s += '&t=' + Math.floor(sec);
  return s;
}
function lrcListHTML(d) {
  return `<ol class="lrc-list">${(d.lines || []).map(l =>
    `<li><button class="lrc-line" type="button" data-lrc-time="${+l.time}"><time>${fmtTime(+l.time)}</time><span>${esc(l.text)}</span></button></li>`).join('')}</ol>`;
}
function lrcHeadHTML(d) {
  return `<div class="lrc-head"><span class="lrc-kicker">LYRICS</span><span class="lrc-credit">${esc(d.credit || '')}</span></div>` +
    `<p class="lrc-note">出处：${esc(d.origin || '')}</p>`;
}
function toggleRecentLyrics(btn) {
  const t = recentTracks()[+btn.dataset.rlLyrics];
  const card = btn.closest('.rl-card');
  const slot = card && card.querySelector('[data-lrc-slot]');
  if (!t || !t.lyrics || !slot) return;
  if (!slot.hidden) {
    slot.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.textContent = '歌词';
    return;
  }
  slot.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  btn.textContent = '收起歌词';
  if (slot.dataset.loaded) return;
  slot.innerHTML = '<p class="lrc-loading">歌词加载中…</p>';
  loadLyrics(t.lyrics).then(d => {
    slot.innerHTML = lrcHeadHTML(d) + lrcListHTML(d) +
      '<p class="lrc-note">点击某行让上方播放器从该秒起播；不自动滚动、不高亮。</p>';
    slot.dataset.loaded = '1';
  }).catch(() => {
    slot.innerHTML = '<p class="lrc-loading">歌词加载失败，可点「去 B 站」。</p>';
  });
}
function jumpRecentLyric(line) {
  const card = line.closest('.rl-card');
  if (!card) return;
  const t = recentTracks()[+card.dataset.rlCard];
  const media = card.querySelector('.rl-media');
  if (!t || !media) return;
  const sec = Math.max(0, Math.floor(+line.dataset.lrcTime || 0));
  media.innerHTML = `<iframe class="rl-iframe" src="${biliPlayerSrc(t, sec)}" title="${esc(t.title)} · B 站播放器" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen frameborder="0" scrolling="no"></iframe>`;
  card.classList.add('playing');
  const out = card.querySelector('.rl-actions a');
  if (out) out.href = t.url + '?t=' + sec;
}
/* 站内音频：timeupdate 逐行高亮 + 自动滚动 + 点行 seek */
let localLrc = null;
function renderLocalLyrics() {
  const box = $('#playerLyrics');
  const t = curTrack();
  if (!box) return;
  localLrc = null;
  box.hidden = true;
  box.innerHTML = '';
  if (!t || !t.lyrics) return;
  box.hidden = false;
  box.innerHTML = '<p class="lrc-loading">歌词加载中…</p>';
  loadLyrics(t.lyrics).then(d => {
    const now = curTrack();
    if (!now || now.lyrics !== t.lyrics || !box.isConnected) return;
    box.innerHTML = lrcHeadHTML(d) + lrcListHTML(d) +
      '<p class="lrc-note">播放时逐行高亮并自动滚动；点某行可跳到该句。</p>';
    const list = box.querySelector('.lrc-list');
    localLrc = { lines: d.lines || [], els: [...box.querySelectorAll('.lrc-line')], idx: -1, scroller: list };
    list.addEventListener('click', e => {
      const line = e.target.closest('[data-lrc-time]');
      if (!line || !audio) return;
      audio.currentTime = Math.max(0, +line.dataset.lrcTime || 0);
      syncLocalLyrics(audio.currentTime);
    });
    syncLocalLyrics(audio ? audio.currentTime : 0);
  }).catch(() => {
    box.innerHTML = '<p class="lrc-loading">歌词加载失败。</p>';
  });
}
function syncLocalLyrics(sec) {
  if (!localLrc || !localLrc.els.length) return;
  const lines = localLrc.lines;
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (+lines[i].time <= sec) idx = i; else break;
  }
  if (idx === localLrc.idx) return;
  localLrc.idx = idx;
  localLrc.els.forEach((el, i) => el.classList.toggle('on', i === idx));
  if (idx < 0) return;
  const el = localLrc.els[idx];
  const list = localLrc.scroller;
  if (!list) return;
  const elTop = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
  const top = elTop - list.clientHeight / 2 + el.clientHeight / 2;
  if (reduceMotion()) list.scrollTop = Math.max(0, top);
  else if (list.scrollTo) list.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  else list.scrollTop = Math.max(0, top);
}
/* 收藏夹歌单：整体列表，选中后同一块舞台按需插入 B 站播放器 */
let plCurrent = -1;
function fmtDur(s) {
  s = Math.max(0, Math.round(+s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function trackMeta(t) {
  const a = t.artist ? esc(t.artist) : '信息未取到';
  return a + ' · UP 主 ' + esc(t.up || '信息未取到');
}
function renderPlaylist() {
  const box = $('#playlistBlock');
  if (!box) return;
  const pl = playlistData();
  if (!pl || !pl.items || !pl.items.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const items = pl.items;
  const cur = plCurrent >= 0 ? items[plCurrent] : null;
  box.innerHTML = `
    <div class="rl-head">
      <h2>${esc(pl.title || '歌单')} <span>/ PLAYLIST</span></h2>
      <span class="tiny">${items.length} 首 · B 站嵌入${pl.collectionUrl ? ` · <a href="${esc(pl.collectionUrl)}" target="_blank" rel="noopener noreferrer">收藏夹 ↗</a>` : ''}</span>
    </div>
    <div class="pl-stage">
      <div class="pl-stage-media" id="plStageMedia">
        ${cur ? `<img src="${esc(cur.cover)}" alt="${esc(cur.title)} 封面" width="640" height="360" loading="lazy" decoding="async">`
        : `<div class="pl-stage-empty"><span class="pl-stage-mark">♪</span><b>从下面列表点一首</b><small>B 站官方嵌入会在这一块原地播放，不跳转</small></div>`}
      </div>
      <div class="pl-stage-side">
        <p class="pl-now-kicker">当前选择</p>
        <p class="pl-now-title">${cur ? esc(cur.title) : '还没选曲目'}</p>
        <p class="pl-now-meta">${cur ? trackMeta(cur) + ' · ' + fmtDur(cur.duration) : '点一首后这里显示歌名、歌手与时长；首屏不预载多个 iframe。'}</p>
        <div class="pl-stage-actions">
          <button class="rl-btn" type="button" data-pl-step="-1" aria-label="上一首">⏮</button>
          <button class="rl-btn rl-btn-play" type="button" data-pl-stage-play${cur ? '' : ' disabled'}>▶ 站内播放</button>
          <button class="rl-btn" type="button" data-pl-step="1" aria-label="下一首">⏭</button>
          ${cur ? `<a class="rl-btn" href="${esc(cur.url)}" target="_blank" rel="noopener noreferrer">去 B 站 ↗</a>` : ''}
        </div>
        <p class="rl-tip">本站不放音频文件，全部用 B 站官方嵌入；B 站没有整张歌单连续播放的嵌入能力，切歌请点曲目或上/下一首；嵌入也不提供进度，不做假同步。</p>
      </div>
    </div>
    <ol class="plv-list">
      ${items.map((t, i) => `
        <li class="pl-row${i === plCurrent ? ' on' : ''}">
          <button class="pl-main" type="button" data-pl-i="${i}" aria-label="播放 ${esc(t.title)}">
            <span class="pl-idx">${String(i + 1).padStart(2, '0')}</span>
            <img class="pl-thumb" src="${esc(t.cover)}" alt="" width="64" height="40" loading="lazy" decoding="async">
            <span class="pl-text"><b>${esc(t.title)}</b><small>${trackMeta(t)}</small></span>
            <span class="pl-dur">${fmtDur(t.duration)}</span>
          </button>
          <a class="pl-out" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" aria-label="在 B 站打开 ${esc(t.title)}">↗</a>
        </li>`).join('')}
    </ol>`;
  if (box.dataset.bound) return;
  box.dataset.bound = '1';
  box.addEventListener('click', e => {
    const row = e.target.closest('[data-pl-i]');
    if (row) { selectPlaylistTrack(+row.dataset.plI); return; }
    const step = e.target.closest('[data-pl-step]');
    if (step) {
      const n = items.length;
      selectPlaylistTrack(plCurrent < 0 ? 0 : (plCurrent + (+step.dataset.plStep) + n) % n);
      return;
    }
    if (e.target.closest('[data-pl-stage-play]')) selectPlaylistTrack(plCurrent < 0 ? 0 : plCurrent);
  });
}
function selectPlaylistTrack(i) {
  const pl = playlistData();
  if (!pl || !pl.items || !pl.items[i]) return;
  plCurrent = i;
  renderPlaylist();
  const t = pl.items[i];
  const media = $('#plStageMedia');
  if (!media) return;
  media.innerHTML = `<iframe class="pl-iframe" src="${biliPlayerSrc(t)}" title="${esc(t.title)} · B 站播放器" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen frameborder="0" scrolling="no"></iframe>`;
  /* 从列表底部点歌时舞台可能已经滚出视口，把它带回来，否则播放器“插入”了却看不见 */
  const stage = media.closest('.pl-stage');
  if (stage && stage.getBoundingClientRect().bottom < 0) {
    try {
      stage.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
    } catch (e) { stage.scrollIntoView(); }
  }
}
function loadTrack(play) {
  const t = curTrack();
  if (!t) return false;
  const a = ensureAudio();
  a.src = t.src;
  $$('#plList li').forEach(li => li.classList.toggle('on', +li.dataset.track === state.track));
  renderLocalLyrics();
  if (play) a.play().catch(() => {});
  return true;
}
function togglePlay() {
  if (!tracks().length) return;
  const a = ensureAudio();
  if (!a.src) { loadTrack(true); return; }
  if (a.paused) a.play().catch(() => {}); else a.pause();
}
function nextTrack() {
  if (!tracks().length) return;
  state.track = (state.track + 1) % tracks().length;
  loadTrack(true);
}
function prevTrack() {
  if (!tracks().length) return;
  state.track = (state.track - 1 + tracks().length) % tracks().length;
  loadTrack(true);
}
function paintProgress() {
  if (!audio) return;
  const pct = audio.duration ? (audio.currentTime / audio.duration * 100) : 0;
  ['#mcFill', '#mcFill2'].forEach(s => { const el = $(s); if (el) el.style.width = pct + '%'; });
  ['#mcNow', '#mcNow2'].forEach(s => { const el = $(s); if (el) el.textContent = fmtTime(audio.currentTime); });
  ['#mcDur', '#mcDur2'].forEach(s => { const el = $(s); if (el) el.textContent = fmtTime(audio.duration); });
  syncLocalLyrics(audio.currentTime);
}
function paintPlayState() {
  $$('.mc-play').forEach(b => b.textContent = (audio && !audio.paused) ? '❚❚' : '▶');
}

/* ---------------- 日记 ---------------- */
function renderDiary() {
  const box = $('#diaryList');
  if (!state.diary.length) {
    box.innerHTML = `<div class="empty">还没有公开的日记。<br>
      ${isOwner() ? '在 <code>data/diary-all.json</code> 写好内容后运行 <code>python tools/filter_diary.py</code>，只有 <code>public: true</code> 的条目会出现在这里。' : '博主还没有公开任何日记。'}</div>`;
  } else {
    box.innerHTML = state.diary.map(e => `
      <article class="diary-item">
        <time>${fmtDate(e.date || '')}</time>
        <h3>${esc(e.title || '无题')}</h3>
        <div class="body">${window.marked ? marked.parse(e.body || '') : esc(e.body || '')}</div>
      </article>`).join('');
  }
  const saved = localStorage.getItem('diary:draft');
  if (saved) $('#draftBox').value = saved;
}
function initDiaryDraft() {
  $('#draftSave').addEventListener('click', () => {
    localStorage.setItem('diary:draft', $('#draftBox').value);
    $('#draftStatus').textContent = '已保存到本机 ' + new Date().toLocaleTimeString();
  });
  $('#draftExport').addEventListener('click', () => {
    const text = $('#draftBox').value || '';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    a.download = 'diary-' + new Date().toISOString().slice(0, 10) + '.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#draftClear').addEventListener('click', () => {
    localStorage.removeItem('diary:draft');
    $('#draftBox').value = '';
    $('#draftStatus').textContent = '已清空';
  });
}

/* ---------------- 留言榜 ---------------- */
function renderGuestbook() {
  const g = (state.config && state.config.giscus) || {};
  const wrap = $('#giscusWrap');
  if (!g.enabled || !g.repoId || !g.categoryId) {
    if (!isOwner()) {
      wrap.innerHTML = '<div class="empty">留言板还在准备中，稍后再来看看。</div>';
      return;
    }
    wrap.innerHTML = `<div class="gb-steps">
      <b>留言板还没启用，需要你完成三步（约 3 分钟）：</b>
      <ol>
        <li>打开 GitHub 仓库 <code>${esc(g.repo || '你的仓库')}</code> → Settings → 勾选 <b>Discussions</b>。</li>
        <li>访问 <a href="https://github.com/apps/giscus" target="_blank" rel="noopener">github.com/apps/giscus</a>，安装到该仓库。</li>
        <li>打开 <a href="https://giscus.app/zh-CN" target="_blank" rel="noopener">giscus.app/zh-CN</a>，填入仓库名，复制生成的
          <code>data-repo-id</code> 与 <code>data-category-id</code>，填进 <code>config.json</code> 的
          <code>giscus.repoId</code> / <code>giscus.categoryId</code>，并把 <code>enabled</code> 改为 <code>true</code>。</li>
      </ol>
      <pre><code>"giscus": {
  "enabled": true,
  "repo": "${esc(g.repo || '用户名/仓库名')}",
  "repoId": "R_xxxxxxx",
  "category": "${esc(g.category || 'Announcements')}",
  "categoryId": "DIC_xxxxxxx"
}</code></pre>
      <p class="tiny">保存后提交推送，刷新本页即可看到评论区。在此之前这里只显示这段说明，不会报错。</p>
    </div>`;
    return;
  }
  if (state.giscusLoaded) return;
  wrap.innerHTML = '';
  const s = document.createElement('script');
  s.src = 'https://giscus.app/client.js';
  s.async = true;
  s.crossOrigin = 'anonymous';
  const attrs = {
    'data-repo': g.repo, 'data-repo-id': g.repoId, 'data-category': g.category,
    'data-category-id': g.categoryId, 'data-mapping': g.mapping || 'specific',
    'data-term': g.term || '留言榜',
    'data-strict': '0', 'data-reactions-enabled': g.reactionsEnabled || '1',
    'data-emit-metadata': g.emitMetadata || '0', 'data-input-position': g.inputPosition || 'top',
    'data-theme': currentTheme() === 'dark' ? 'dark' : 'light',
    'data-lang': g.lang || 'zh-CN', 'data-loading': 'eager'
  };
  Object.keys(attrs).forEach(k => s.setAttribute(k, attrs[k]));
  wrap.appendChild(s);
  state.giscusLoaded = true;
}

/* ---------------- 关于 ---------------- */
async function renderAbout() {
  const box = $('#aboutBody');
  if (box.dataset.done) return;
  try {
    const res = await fetch(bust('articles/寒鹤.md'));
    const text = stripFrontMatter(await res.text());
    box.innerHTML = window.marked ? marked.parse(text) : '<pre>' + esc(text) + '</pre>';
    box.appendChild(buildFollowBlock());
    box.dataset.done = '1';
  } catch (e) {
    box.innerHTML = '<div class="empty">介绍文章加载失败。</div>';
  }
}

/* 关注区块：GitHub 关注 + RSS 订阅入口（不影响介绍文章正文） */
function buildFollowBlock() {
  const wrap = document.createElement('div');
  wrap.className = 'follow-card';
  const rssUrl = new URL('feed.xml', location.href).href;
  wrap.innerHTML = `
    <h2>关注我</h2>
    <p class="follow-tip">如果想第一时间看到博客更新，可以通过下面两种方式关注：</p>
    <div class="follow-row">
      <a class="chip chip-gh" href="https://github.com/Hannah-Akitsuki" target="_blank" rel="noopener">
        <svg class="chip-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
        在 GitHub 关注我
      </a>
      <a class="chip" href="${rssUrl}" target="_blank" rel="noopener">RSS 订阅</a>
    </div>
    <p class="tiny">GitHub：登录后点击页面上的 Follow 按钮即可关注。<br>RSS：复制 feed 链接到任意 RSS 阅读器（如 Follow、Feedly），新文章会自动推送。</p>`;
  return wrap;
}

/* ---------------- 访问统计 ----------------
   数据来自自建 Cloudflare Worker（见 stats-worker/）。接口地址写在
   config.json 的 stats.endpoint；未配置、请求失败或字段不合法时整块隐藏，
   不显示 0 或其它占位数字，也不弹错误提示。 */
async function initStats() {
  const box = $('#footStats');
  const cfg = (state.config && state.config.stats) || {};
  const endpoint = String(cfg.endpoint || '').trim();
  if (!box) return;
  // Published content metrics are available on GitHub Pages without a server.
  const docs = Array.isArray(state.docs) ? state.docs : [];
  const categories = new Set(docs.map(d => String(d.category || '').trim()).filter(Boolean));
  const tags = new Set(docs.flatMap(d => Array.isArray(d.tags) ? d.tags : []).map(String).filter(Boolean));
  let words = 0;
  for (const d of docs) {
    try {
      const res = await fetch(bust(d.file));
      if (res.ok) words += countWords(stripFrontMatter(await res.text()));
    } catch (_) {}
  }
  $('#statArticles').textContent = docs.length.toLocaleString('zh-CN');
  $('#statCategories').textContent = categories.size.toLocaleString('zh-CN');
  $('#statTags').textContent = tags.size.toLocaleString('zh-CN');
  $('#statWords').textContent = words.toLocaleString('zh-CN');
  const firstDate = docs.map(d => String(d.date || '')).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort()[0];
  const days = firstDate ? Math.max(1, Math.floor((Date.now() - new Date(firstDate + 'T00:00:00+08:00').getTime()) / 86400000) + 1) : '—';
  $('#statDays').textContent = typeof days === 'number' ? days.toLocaleString('zh-CN') + ' 天' : days;
  const lastDate = docs.map(d => String(d.date || '')).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop();
  $('#statActivity').textContent = lastDate === new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) ? '今天' : (lastDate || '—');
  box.hidden = false;
  if (!endpoint) return;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(endpoint, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) throw new Error('stats status ' + res.status);
    const data = await res.json();
    const today = Number(data && data.today);
    const total = Number(data && data.total);
    if (!Number.isInteger(today) || !Number.isInteger(total) || today < 0 || total < 0) {
      throw new Error('stats payload invalid');
    }
    /* 首页统计格已改用不蒜子（busuanzi）；Worker 路径保留为休眠备用，元素不存在时跳过 */
    const tEl = $('#statToday');
    const sEl = $('#statTotal');
    if (tEl) tEl.textContent = today.toLocaleString('zh-CN');
    if (sEl) sEl.textContent = total.toLocaleString('zh-CN');
    box.hidden = false;
  } catch (e) {
    /* 静默降级：保持隐藏，控制台也不打扰普通访客 */
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 文章 ---------------- */
let tocItems = [];
function setArticleChrome(mode) {
  $('#content').hidden = mode !== 'read';
  $('#writer').hidden = mode !== 'edit';
  $('#edit').hidden = mode !== 'read';
  $('#save').hidden = mode !== 'edit';
  $('#cancel').hidden = mode !== 'edit';
}
function drawPreview() {
  $('#preview').innerHTML = window.marked ? marked.parse(stripFrontMatter($('#source').value)) : '<pre>' + esc($('#source').value) + '</pre>';
}
function navOffset() {
  const bar = $('.topbar');
  return (bar ? bar.offsetHeight : 70) + 16;
}
function setActiveToc(slug) {
  $$('#toc a, #tocSheetList a').forEach(a => a.classList.toggle('on', a.dataset.sec === slug));
}
function updateTocActive() {
  if (!tocItems.length) return;
  const view = $('#view-article');
  if (!view || !view.classList.contains('active')) return;
  const limit = navOffset() + 10;
  let active = tocItems[0].id;
  for (const t of tocItems) {
    if (t.el.getBoundingClientRect().top <= limit) active = t.id;
    else break;
  }
  setActiveToc(active);
}
function scrollToSection(slug, smooth) {
  const el = slug ? document.getElementById(slug) : null;
  if (!el) return false;
  const top = el.getBoundingClientRect().top + (window.scrollY || 0) - navOffset();
  window.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  setActiveToc(slug);
  return true;
}
function openTocSheet() { const s = $('#tocSheet'); if (s) s.hidden = false; }
function closeTocSheet() { const s = $('#tocSheet'); if (s) s.hidden = true; }
function setTocAvailable(on) {
  const col = $('#tocCol');
  if (col) col.hidden = !on;
  const layout = $('#view-article .layout');
  if (layout) layout.classList.toggle('no-toc', !on);
  const fab = $('#tocFab');
  if (fab) fab.classList.toggle('has-toc', !!on);
  if (!on) closeTocSheet();
}
/* 等正文图片加载完（或 1.2s 超时）再滚动，避免深链落到空位置 */
function afterImagesThen(cb) {
  const imgs = $$('#content img');
  let done = false;
  const run = () => { if (!done) { done = true; cb(); } };
  const pending = imgs.filter(im => !im.complete);
  if (!pending.length) { requestAnimationFrame(() => requestAnimationFrame(run)); return; }
  let left = pending.length;
  const tick = () => { if (--left <= 0) run(); };
  pending.forEach(im => {
    im.addEventListener('load', tick, { once: true });
    im.addEventListener('error', tick, { once: true });
  });
  setTimeout(run, 1200);
}
async function openDoc(i, section) {
  const d = state.docs[i];
  if (!d) return;
  const already = state.current === i && $('#content').dataset.rendered === '1';
  state.current = i;
  const want = '#note-' + encodeURIComponent(docRef(d, i)) + (section ? '/' + encodeURIComponent(section) : '');
  if (safeDecode(location.hash || '') !== safeDecode(want)) history.replaceState(null, '', want);
  if (already) { if (section) scrollToSection(section, true); return; }

  showView('article', true);
  $$('#articleNav .side-link, #notesNav .side-link').forEach(a => a.classList.toggle('active', +a.dataset.i === i));
  $('#content').dataset.rendered = '0';
  $('#toc').innerHTML = '';
  $('#tocSheetList').innerHTML = '';
  tocItems = [];
  setTocAvailable(false);
  $('#wordCount').textContent = '';

  if (locked(d)) {
    $('#content').innerHTML = `<div class="locked-page"><div class="eyebrow">COMING SOON</div>
      <h1>${esc(d.title)}</h1><p>计划于 <b>2026.12.21</b> 公开。</p><p>当前仅显示未公开状态。</p></div>`;
    $('#status').textContent = '尚未公开';
    setArticleChrome('read');
    $('#edit').hidden = true;
    $('#content').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  $('#status').textContent = '正在加载…';
  setArticleChrome('read');
  $('#content').hidden = false;
  try {
    const res = await fetch(bust(d.file));
    if (!res.ok) throw new Error('missing');
    state.sourceText = await res.text();
    const rendered = stripFrontMatter(state.sourceText);
    $('#source').value = localStorage.getItem('draft:' + d.file) || state.sourceText;
    $('#content').innerHTML = window.marked ? marked.parse(rendered) : '<pre>' + esc(rendered) + '</pre>';
    $('#content').dataset.rendered = '1';
    buildToc(d);
    $('#wordCount').textContent = wordLabel(countWords(state.sourceText));
    updateWriterCount($('#source').value);
    $('#status').textContent = '阅读模式 · ' + d.title;
    if (section) afterImagesThen(() => scrollToSection(section, false));
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    $('#content').innerHTML = '<p>文章加载失败。请刷新页面后重试。</p>';
    $('#status').textContent = '文章加载失败';
  }
}
function buildToc(doc) {
  tocItems = [];
  const headings = $$('#content h1, #content h2, #content h3, #content h4');
  const title = ((doc && doc.title) || '').trim();
  const used = Object.create(null);
  headings.forEach((h, idx) => {
    const clone = h.cloneNode(true);
    const old = clone.querySelector('.sec-anchor');
    if (old) old.remove();
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    /* 跳过与文章标题重复的首个 h1（例如「# 编译原理」） */
    if (idx === 0 && h.tagName === 'H1' && title && (text.indexOf(title) >= 0 || title.indexOf(text) >= 0)) return;
    let slug = slugify(text);
    if (used[slug]) { used[slug] += 1; slug = slug + '-' + used[slug]; }
    else used[slug] = 1;
    h.id = slug;
    h.classList.add('has-anchor');
    if (!h.querySelector('.sec-anchor')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sec-anchor';
      btn.title = '复制本节链接';
      btn.setAttribute('aria-label', '复制本节链接');
      btn.textContent = '#';
      h.appendChild(btn);
    }
    tocItems.push({ id: slug, text: text, el: h, tag: +h.tagName.slice(1), level: 0 });
  });
  if (tocItems.length) {
    const minTag = Math.min.apply(null, tocItems.map(t => t.tag));
    tocItems.forEach(t => { t.level = Math.min(t.tag - minTag, 2); });
  }
  const ref = doc ? docRef(doc, state.current) : '';
  const html = tocItems.map(t =>
    `<a class="toc-link lv${t.level}" href="#note-${encodeURIComponent(ref)}/${encodeURIComponent(t.id)}" data-sec="${esc(t.id)}">${esc(t.text)}</a>`
  ).join('');
  $('#toc').innerHTML = html;
  $('#tocSheetList').innerHTML = html;
  setTocAvailable(tocItems.length > 0);
  updateTocActive();
}
function updateWriterCount(text) {
  const n = countWords(text || '');
  const el = $('#writerCount');
  if (el) el.textContent = n ? wordLabel(n) : '';
}
function initArticleTools() {
  $('#edit').addEventListener('click', () => {
    const d = state.docs[state.current];
    if (!d || locked(d)) return;
    $('#source').value = state.sourceText;
    drawPreview();
    updateWriterCount($('#source').value);
    setArticleChrome('edit');
    $('#status').textContent = '编辑模式 · 支持 Markdown、图片和即时预览';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('#cancel').addEventListener('click', () => {
    const d = state.docs[state.current];
    if (!d) return;
    $('#source').value = state.sourceText;
    localStorage.removeItem('draft:' + d.file);
    setArticleChrome('read');
    $('#status').textContent = '阅读模式';
  });
  $('#source').addEventListener('input', () => {
    const d = state.docs[state.current];
    drawPreview();
    updateWriterCount($('#source').value);
    if (d) localStorage.setItem('draft:' + d.file, $('#source').value);
  });
  $('#save').addEventListener('click', () => {
    const d = state.docs[state.current];
    if (!d) return;
    const text = $('#source').value;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    a.download = d.file.split('/').pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    state.sourceText = text;
    $('#content').innerHTML = window.marked ? marked.parse(stripFrontMatter(text)) : '<pre>' + esc(text) + '</pre>';
    buildToc(d);
    $('#wordCount').textContent = wordLabel(countWords(text));
    setArticleChrome('read');
    $('#status').textContent = '修改稿已下载 · 上传替换 articles 里的同名文件即可发布';
  });
  $('#insertImage').addEventListener('click', () => $('#imageFile').click());
  $('#imageFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const data = await new Promise(ok => {
      const im = new Image(), url = URL.createObjectURL(file);
      im.onload = () => {
        const scale = Math.min(1, 1600 / im.width, 1600 / im.height);
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * scale);
        c.height = Math.round(im.height * scale);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok(c.toDataURL('image/webp', .82));
      };
      im.src = url;
    });
    const label = file.name.replace(/[[\]()]/g, '_');
    const insert = '\n\n![' + label + '](' + data + ')\n\n';
    const ta = $('#source');
    const a = ta.selectionStart, b = ta.selectionEnd;
    ta.setRangeText(insert, a, b, 'end');
    ta.dispatchEvent(new Event('input'));
    e.target.value = '';
  });
}

/* ---------------- 视图路由 ---------------- */
const VIEWS = ['home', 'now', 'books', 'notes', 'article', 'glossary', 'demos', 'mindmaps', 'links', 'archive', 'music', 'photos', 'diary', 'plan', 'guestbook', 'about'];
function showView(name, keepScroll) {
  if (VIEWS.indexOf(name) < 0) name = 'home';
  withVT(() => {
    $$('.view').forEach(v => { v.classList.remove('initial'); v.classList.toggle('active', v.dataset.view === name); });
    $('#hero').hidden = name !== 'home';
    const navKey = name === 'article' ? 'notes' : name;
    $$('#mainNav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + navKey));

    if (name === 'about') renderAbout();
    if (name === 'guestbook') renderGuestbook();
    if (name === 'now') renderNow();
    if (name === 'plan') { renderCalendar(); renderPlan(); renderTimer(); timerNotifyRender(); }
    if (name === 'books') renderBooks();
    if (name === 'glossary') renderGlossary();
    if (name !== 'glossary') closeTerm();
    if (name === 'demos') renderDemos();
    else closeDemo();
    if (name === 'mindmaps') renderMindmaps();
    else closeMapViewer();
    if (name !== 'notes') stopGraph();
    if (name === 'notes' && graphMode) {
      if (!graphData) renderGraph();
      startGraphSim();
    }

    if (!keepScroll) window.scrollTo({ top: 0, behavior: 'auto' });
    document.body.classList.remove('mobile-open');
    $('#drawerMask').hidden = true;
    onScroll();
  });
}
function route() {
  const h = (location.hash || '#home').replace(/^#/, '');
  if (h.indexOf('term-') === 0) {
    const id = safeDecode(h.slice(5));
    showView('glossary');
    openTerm(id, true);
    return;
  }
  if (h === 'vis') {
    showView('demos');
    closeDemo();
    return;
  }
  if (h.indexOf('vis-') === 0) {
    const rest = h.slice(4);
    const cut = rest.indexOf('?');
    const id = safeDecode(cut >= 0 ? rest.slice(0, cut) : rest);
    const qs = cut >= 0 ? rest.slice(cut + 1) : '';
    showView('demos');
    openDemo(id, true, qs);
    return;
  }
  if (h.indexOf('note-') === 0) {
    const rest = h.slice(5);
    const cut = rest.indexOf('/');
    const ref = safeDecode(cut >= 0 ? rest.slice(0, cut) : rest);
    const sec = cut >= 0 ? safeDecode(rest.slice(cut + 1)) : '';
    const idx = docIndex(ref);
    if (idx >= 0) { openDoc(idx, sec); return; }
  }
  if (h === 'library') { location.replace('#notes'); return; }
  showView(safeDecode(h));
}

/* ---------------- 本篇目录交互 ---------------- */
function initToc() {
  const onLink = e => {
    const a = e.target.closest('[data-sec]');
    if (!a) return;
    const view = $('#view-article');
    if (!view || !view.classList.contains('active')) return;
    e.preventDefault();
    const id = a.dataset.sec;
    const d = state.docs[state.current];
    if (!d) return;
    scrollToSection(id, true);
    history.replaceState(null, '', '#note-' + encodeURIComponent(docRef(d, state.current)) + '/' + encodeURIComponent(id));
    closeTocSheet();
  };
  $('#toc').addEventListener('click', onLink);
  $('#tocSheetList').addEventListener('click', onLink);

  $('#content').addEventListener('click', e => {
    const img = e.target.closest('#content img');
    if (img) {
      e.preventDefault();
      openLightbox(img.currentSrc || img.src, '', img.getAttribute('alt') || '');
      return;
    }
    const b = e.target.closest('.sec-anchor');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const h = b.parentElement;
    const d = state.docs[state.current];
    if (!h || !d) return;
    const url = location.origin + location.pathname + '#note-' +
      encodeURIComponent(docRef(d, state.current)) + '/' + encodeURIComponent(h.id);
    copyText(url).then(ok => toast(ok ? '已复制本节链接' : '复制失败，请手动复制地址栏'));
  });

  $('#content').addEventListener('load', e => {
    if (e.target.tagName === 'IMG') onScroll();
  }, true);
  $('#tocFab').addEventListener('click', openTocSheet);
  $('#tocSheetClose').addEventListener('click', closeTocSheet);
  $('#tocSheetMask').addEventListener('click', closeTocSheet);
}

/* ---------------- 顶栏交互 ---------------- */
let scrollRaf = 0;
function onScroll() {
  const y = window.scrollY || 0;
  const scrolled = y > 40;
  document.body.classList.toggle('scrolled', scrolled);
  const isHome = $('#hero') && !$('#hero').hidden;
  $('.topbar').classList.toggle('over-hero', !!isHome && !scrolled);
  updateReadProgress(y);
  if (!scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; updateTocActive(); });
}
function updateReadProgress(y) {
  const bar = $('#readBar');
  if (!bar) return;
  if (!$('#view-article.active')) { bar.style.width = '0%'; return; }
  const total = document.documentElement.scrollHeight - window.innerHeight;
  bar.style.width = (total > 0 ? Math.min(100, Math.max(0, (y / total) * 100)) : 0).toFixed(2) + '%';
}

/* ---------------- 搜索 ---------------- */
function searchDocs(q) {
  const key = q.trim().toLowerCase();
  if (!key) return [];
  return state.docs.filter(d =>
    (d.title || '').toLowerCase().includes(key) ||
    (d.excerpt || '').toLowerCase().includes(key)
  );
}
let searchHits = [];
let searchCursor = -1;
function searchSections(key) {
  const out = [];
  state.docs.forEach((d, i) => {
    if (locked(d)) return;
    (d.sections || []).forEach(s => {
      if (s && s.t && s.t.toLowerCase().indexOf(key) >= 0) out.push({ i, d, s });
    });
  });
  return out.slice(0, 8);
}
function searchTerms(key) {
  return glossaryTerms().filter(t => termMatch(t, key)).slice(0, 8);
}
function resetSearchCursor() {
  searchHits = $$('#searchResults a');
  searchCursor = -1;
  searchHits.forEach(a => a.classList.remove('on'));
}
function moveSearchCursor(delta) {
  if (!searchHits.length) return;
  searchCursor = (searchCursor + delta + searchHits.length) % searchHits.length;
  searchHits.forEach((a, i) => a.classList.toggle('on', i === searchCursor));
  searchHits[searchCursor].scrollIntoView({ block: 'nearest' });
}
function activateSearchHit(a) {
  if (!a) return;
  closeSearch();
  const kind = a.dataset.kind;
  if (kind === 'term') { showView('glossary'); openTerm(a.dataset.id); return; }
  openDoc(+a.dataset.i, kind === 'sec' ? (a.dataset.sec || '') : '');
}
function paintSearch(q) {
  const box = $('#searchResults');
  const key = q.trim();
  if (!key) { box.innerHTML = ''; searchHits = []; searchCursor = -1; return; }
  if (!state.glossary) {
    ensureGlossary().then(() => {
      const input = $('#searchInput');
      if (input && input.value === q) paintSearch(q);
    });
  }
  const lk = key.toLowerCase();
  const docs = searchDocs(key).slice(0, 6);
  const secs = searchSections(lk);
  const terms = searchTerms(lk);
  let html = '';
  if (docs.length) {
    html += '<div class="search-group-label">笔记</div>' + docs.map(d => {
      const i = state.docs.indexOf(d);
      return `<a href="#note-${docRef(d, i)}" data-kind="doc" data-i="${i}">
        <span>${esc(d.title)}</span><span class="lock-label">${locked(d) ? '未公开' : (d.date || '')}</span></a>`;
    }).join('');
  }
  if (secs.length) {
    html += '<div class="search-group-label">章节</div>' + secs.map(x =>
      `<a href="#note-${docRef(x.d, x.i)}/${encodeURIComponent(x.s.slug)}" data-kind="sec" data-i="${x.i}" data-sec="${esc(x.s.slug)}">
        <span>${esc(x.s.t)}</span><span class="lock-label">${esc(x.d.title)}</span></a>`).join('');
  }
  if (terms.length) {
    html += '<div class="search-group-label">术语</div>' + terms.map(t =>
      `<a href="${termHref(t.id)}" data-kind="term" data-id="${esc(t.id)}">
        <span>${esc(t.term || t.id)}</span><span class="lock-label">${esc(t.course || '')}</span></a>`).join('');
  }
  box.innerHTML = html || '<div class="empty">没有匹配的笔记、章节或术语</div>';
  resetSearchCursor();
}
function openSearch(prefill) {
  const p = $('#searchPanel');
  p.hidden = false;
  const input = $('#searchInput');
  input.value = prefill || '';
  paintSearch(input.value);
  input.focus();
}
function closeSearch() { $('#searchPanel').hidden = true; }

/* ---------------- 设置面板 ---------------- */
function initCustomize() {
  const dlg = $('#customize');
  $('#customizeBtn').addEventListener('click', () => dlg.showModal());
  $('#custClose').addEventListener('click', () => dlg.close());
  const readFile = (file) => new Promise(ok => {
    const fr = new FileReader();
    fr.onload = () => ok(fr.result);
    fr.readAsDataURL(file);
  });
  $('#pickAvatar').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const data = await readFile(f);
    localStorage.setItem('custom:avatar', data);
    $('#profileAvatar').src = data;
    $('#custStatus').textContent = '头像已在本浏览器生效；要发布请替换 assets/avatar.jpg。';
  });
  $('#pickHero').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const data = await readFile(f);
    localStorage.setItem('custom:hero', data);
    $('#heroImg').src = data;
    $('#custStatus').textContent = '背景已在本浏览器生效；要发布请替换 assets/hero.webp。';
  });
  $('#custReset').addEventListener('click', () => {
    localStorage.removeItem('custom:avatar');
    localStorage.removeItem('custom:hero');
    const s = (state.config && state.config.site) || {};
    if (s.avatar) $('#profileAvatar').src = s.avatar;
    if (s.heroImage) $('#heroImg').src = s.heroImage;
    $('#custStatus').textContent = '已恢复为 config.json 中的默认图片。';
  });
  $('#custExit').addEventListener('click', () => {
    setOwner(false);
    dlg.close();
    refreshOwnerViews();
  });
}

/* ---------------- 交互反馈：触感 + 点击音效 ---------------- */
const FX_KEY = 'fx';
const fx = { haptic: true, sound: false };
let actx = null;
let fxHinted = false;
function loadFx() {
  try {
    const raw = localStorage.getItem(FX_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (typeof o.haptic === 'boolean') fx.haptic = o.haptic;
      if (typeof o.sound === 'boolean') fx.sound = o.sound;
    }
    fxHinted = localStorage.getItem('hint:fx') === '1';
  } catch (e) {}
}
function saveFx() { try { localStorage.setItem(FX_KEY, JSON.stringify(fx)); } catch (e) {} }
function coarsePointer() { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } }
function hapticTap(strong) {
  if (!fx.haptic || !coarsePointer() || !navigator.vibrate) return;
  try { navigator.vibrate(strong ? 12 : 8); } catch (e) {}
}
function ensureAudioCtx() {
  if (actx) {
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  }
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  try { actx = new C(); } catch (e) { actx = null; }
  return actx;
}
function clickSound(kind) {
  if (!fx.sound) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = kind === 'tab' ? 880 : 620;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.05);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.045, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  } catch (e) {}
}
const FX_TARGETS = 'button,.chip,.card,.side-link,.main-nav a,.icon-btn,.link-card,.ph,.arch-item,.pl-list li,.toc-col a,.toc-sheet-list a,.feed-head a,.gb-tip a';
function initFx() {
  loadFx();
  const hap = $('#optHaptic');
  const snd = $('#optSound');
  if (hap) hap.checked = !!fx.haptic;
  if (snd) snd.checked = !!fx.sound;
  if (hap) hap.addEventListener('change', () => { fx.haptic = hap.checked; saveFx(); });
  if (snd) snd.addEventListener('change', () => {
    fx.sound = snd.checked;
    saveFx();
    if (fx.sound) { ensureAudioCtx(); clickSound('tab'); }
  });

  const panel = $('#fxPanel');
  const btn = $('#fxToggle');
  if (btn) btn.addEventListener('click', e => { e.stopPropagation(); if (panel) panel.hidden = !panel.hidden; });
  document.addEventListener('click', e => {
    if (panel && !panel.hidden && !panel.contains(e.target) && e.target !== btn) panel.hidden = true;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && panel) panel.hidden = true; });

  document.addEventListener('pointerdown', e => {
    const el = e.target.closest(FX_TARGETS);
    if (!el) return;
    const isTab = el.matches('.main-nav a,.chip,.toc-col a,.toc-sheet-list a,.pl-list li');
    if (e.pointerType === 'touch') hapticTap(isTab);
    clickSound(isTab ? 'tab' : 'tap');
    if (!fxHinted) {
      fxHinted = true;
      try { localStorage.setItem('hint:fx', '1'); } catch (err) {}
      if (!fx.sound) toast('可在右上角 ⚙ 里开启点击音效与触感反馈');
    }
  }, { passive: true });
}

/* ---------------- 计划 + 定时器 ----------------
   公开计划读 data/plans.json（所有人只读）；站主模式的草稿存 localStorage，
   填 fine-grained PAT 后通过 GitHub Contents API 发布；定时器只在本机。 */
const PLAN_KEY = 'plan:items:v1';
const TIMER_KEY = 'plan:timer:v1';
const PAT_KEY = 'plan:pat';
const PLAN_ST = { todo: '未开始', doing: '进行中', done: '完成' };
const WK = ['日', '一', '二', '三', '四', '五', '六'];
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const parseYmd = s => { const a = String(s || '').split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
const planToday = () => ymd(new Date());
const fmtShort = s => s.slice(5).replace('-', '.');

let planItems = [];
let planHasLocal = false;
let planRange = 'day';
let planSelected = planToday();
let planMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let planPublishState = 'idle';
let pageTitle = '';
let titleFlash = null;

function planIdOf(x) {
  return String(x.id || (x.date + '|' + x.start + '|' + x.title).replace(/\s+/g, '_'));
}
function normPlanItem(x) {
  const it = { id: planIdOf(x), date: String(x.date || ''), start: String(x.start || ''), end: String(x.end || ''),
    title: String(x.title || '').slice(0, 80), status: PLAN_ST[x.status] ? x.status : 'todo', note: String(x.note || '') };
  return it;
}
function validPlanItem(x) {
  return x && typeof x === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date || '')) && String(x.title || '').trim();
}
function publicPlanItems() { return (state.plans || []).filter(validPlanItem).map(normPlanItem); }
function activePlanItems() { return isOwner() ? planItems : publicPlanItems(); }
function planCanonical(items) {
  return JSON.stringify(items.map(x => [x.date, x.start, x.end, x.title, x.status, x.note]).sort());
}
function planIsDirty() {
  return isOwner() && planCanonical(planItems) !== planCanonical(publicPlanItems());
}
function savePlanLocal() {
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(planItems)); } catch (e) {}
}
function planLoadLocal() {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (raw) {
      planHasLocal = true;
      const o = JSON.parse(raw);
      const arr = Array.isArray(o) ? o : (o && o.items) || [];
      planItems = arr.filter(validPlanItem).map(normPlanItem);
    }
  } catch (e) {}
  if (!planHasLocal) planItems = publicPlanItems();
}

/* 日历 */
function weekOf(dateStr) {
  const d = parseYmd(dateStr);
  const off = (d.getDay() + 6) % 7;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - off);
  return Array.from({ length: 7 }, (_, i) => ymd(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
}
function renderCalendar() {
  const grid = $('#calGrid');
  if (!grid) return;
  const y = planMonth.getFullYear(), m = planMonth.getMonth();
  $('#calTitle').textContent = y + ' 年 ' + (m + 1) + ' 月';
  const startPad = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const byDate = {};
  activePlanItems().forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
  let html = '';
  for (let i = 0; i < startPad; i++) html += '<span class="cal-cell cal-blank" aria-hidden="true"></span>';
  for (let day = 1; day <= days; day++) {
    const ds = ymd(new Date(y, m, day));
    const list = byDate[ds] || [];
    let dot = '';
    if (list.length) dot = '<i class="cal-dot ' + (list.every(x => x.status === 'done') ? 'done' : 'pending') + '"></i>';
    const cls = 'cal-cell' + (ds === planToday() ? ' is-today' : '') + (ds === planSelected ? ' is-selected' : '');
    html += '<button type="button" role="gridcell" class="' + cls + '" data-cal-date="' + ds + '" aria-label="' +
      (m + 1) + ' 月 ' + day + ' 日' + (list.length ? '，' + list.length + ' 项计划' : '') + '"' +
      (list.length ? ' aria-current="date"' : '') + '><span>' + day + '</span>' + dot + '</button>';
  }
  grid.innerHTML = html;
}

/* 计划列表 */
function planSortCmp(a, b) { return (a.start || '99:99').localeCompare(b.start || '99:99') || a.title.localeCompare(b.title); }
function syncRangeTabs() {
  $$('[data-plan-range]').forEach(b => {
    const on = b.dataset.planRange === planRange;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}
function renderPlan() {
  const box = $('#planList');
  if (!box) return;
  const items = activePlanItems();
  const days = planRange === 'week' ? weekOf(planSelected) : [planSelected];
  $('#planDayLabel').textContent = planRange === 'week'
    ? fmtShort(days[0]) + ' – ' + fmtShort(days[6]) + ' · 本周'
    : fmtShort(planSelected) + ' 的安排';
  const subset = items.filter(x => days.indexOf(x.date) >= 0);
  $('#planSummary').textContent = subset.length ? ('完成 ' + subset.filter(x => x.status === 'done').length + ' / ' + subset.length) : '';
  $('#planReadonlyNote').hidden = isOwner();
  let html = '';
  days.forEach(ds => {
    const list = items.filter(x => x.date === ds).sort(planSortCmp);
    const d = parseYmd(ds);
    html += '<div class="plan-day"><div class="plan-day-head"><b>' + fmtShort(ds) + '</b><span>星期' + WK[d.getDay()] +
      (ds === planToday() ? ' · 今天' : '') + '</span>' +
      (list.length ? '<em>' + list.filter(x => x.status === 'done').length + '/' + list.length + ' 完成</em>' : '') + '</div>';
    if (!list.length) {
      html += '<p class="plan-empty-line">没有安排</p>';
    } else {
      html += '<ul class="plan-items">';
      list.forEach(it => {
        const owner = isOwner();
        const range = it.start + (it.end ? '–' + it.end : '');
        html += '<li class="plan-item' + (it.status === 'done' ? ' done' : '') + '" data-plan-id="' + esc(it.id) + '">' +
          '<span class="plan-time">' + esc(range) + '</span>' +
          '<span class="plan-title" title="' + esc(it.title) + '">' + esc(it.title) + '</span>' +
          (owner
            ? '<button class="plan-status st-' + it.status + '" data-plan-status="' + esc(it.id) + '" type="button" title="点击切换状态">' + PLAN_ST[it.status] + '</button>'
            : '<span class="plan-status st-' + it.status + '">' + PLAN_ST[it.status] + '</span>') +
          (owner
            ? '<button class="plan-edit" data-plan-edit="' + esc(it.id) + '" type="button" title="编辑" aria-label="编辑">✎</button>' +
              '<button class="plan-del" data-plan-del="' + esc(it.id) + '" type="button" title="删除" aria-label="删除">×</button>'
            : '') +
          '</li>';
      });
      html += '</ul>';
    }
    html += '</div>';
  });
  box.innerHTML = html;
  setPublish(planPublishState === 'saving' || planPublishState === 'fail' ? planPublishState : 'idle');
}

/* 编辑表单 */
function openPlanForm(id) {
  const form = $('#planForm');
  if (!form || !isOwner()) return;
  const found = id ? planItems.find(x => x.id === id) : null;
  $('#planEditId').value = found ? found.id : '';
  $('#planDate').value = found ? found.date : planSelected;
  const h = Math.min(23, new Date().getHours() + 1);
  $('#planStart').value = found ? found.start : pad2(h) + ':00';
  $('#planEnd').value = found ? found.end : '';
  $('#planTitle').value = found ? found.title : '';
  $('#planStatus').value = found ? found.status : 'todo';
  form.hidden = false;
  $('#planTitle').focus();
}
function closePlanForm() {
  const form = $('#planForm');
  if (form) form.hidden = true;
  $('#planEditId').value = '';
}
function markPlanEdited() {
  savePlanLocal();
  if (planPublishState !== 'saving') setPublish('idle');
  renderCalendar();
}

/* 发布状态 / token */
function planTokenGet() { try { return localStorage.getItem(PAT_KEY) || ''; } catch (e) { return ''; } }
function planTokenSet(t) {
  try { t ? localStorage.setItem(PAT_KEY, t) : localStorage.removeItem(PAT_KEY); } catch (e) {}
}
function renderTokenState() {
  const has = !!planTokenGet();
  const el = $('#tokenState');
  if (el) el.textContent = has ? '已保存 token（仅本浏览器，不会写进代码）。' : '未保存 token：可以编辑本地计划，但无法发布。';
  const inp = $('#planToken');
  if (inp) inp.placeholder = has ? '已保存，粘贴新 token 可覆盖' : '粘贴 GitHub fine-grained PAT';
}
function setPublish(state, msg) {
  planPublishState = state;
  const el = $('#publishState');
  if (!el) return;
  const label = { idle: planIsDirty() ? '尚未发布' : '已发布', saving: '发布中…', ok: '已发布', fail: '发布失败' }[state] || '尚未发布';
  el.textContent = label;
  el.className = 'tiny publish-state ' + state;
  const m = $('#publishMsg');
  if (m) m.textContent = msg || (state === 'saving' ? '正在提交到 GitHub…' : '提交后约 1–2 分钟线上生效。');
  const btn = $('#planPublish');
  if (btn) btn.disabled = state === 'saving';
}
function planRepo() {
  const g = (state.config && state.config.giscus) || {};
  const parts = String(g.repo || 'Hannah-Akitsuki/Hannah-blog').split('/');
  return { owner: parts[0] || 'Hannah-Akitsuki', name: parts[1] || 'Hannah-blog', branch: 'main' };
}
function b64utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}
function ghErrorText(status, msg) {
  if (status === 401) return 'token 无效或已过期，请重新生成 fine-grained PAT。';
  if (status === 403) return 'token 没有本仓库 Contents 读写权限，或触发了 GitHub 频率限制。';
  if (status === 404) return '仓库 / 分支 / 文件路径找不到，请检查 token 的仓库权限。';
  if (status === 409 || status === 422) return '远端 data/plans.json 有冲突，请刷新页面后再发布。';
  return 'GitHub 返回 ' + status + (msg ? '：' + msg : '') + '。';
}
async function publishPlan() {
  if (!isOwner()) return;
  const token = planTokenGet();
  if (!token) { setPublish('fail', '还没有保存 token，无法发布。当前改动只在本机。'); toast('请先保存 GitHub token'); return; }
  const repo = planRepo();
  setPublish('saving');
  const api = 'https://api.github.com/repos/' + repo.owner + '/' + repo.name + '/contents/data/plans.json';
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
  try {
    let sha = '';
    const gr = await fetch(api + '?ref=' + encodeURIComponent(repo.branch) + '&t=' + Date.now(), { headers, cache: 'no-store' });
    if (gr.status !== 404) {
      const gj = await gr.json().catch(() => ({}));
      if (!gr.ok) throw { status: gr.status, message: gj.message };
      sha = gj.sha || '';
    }
    const payload = { app: 'hanhe-plan', version: 1, updatedAt: new Date().toISOString(), items: planItems };
    const body = {
      message: '计划更新：' + planItems.length + ' 项（' + planToday() + '）',
      content: b64utf8(JSON.stringify(payload, null, 2) + '\n'),
      branch: repo.branch
    };
    if (sha) body.sha = sha;
    const pr = await fetch(api, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const pj = await pr.json().catch(() => ({}));
    if (!pr.ok) throw { status: pr.status, message: pj.message };
    state.plans = planItems.map(x => ({ ...x }));
    state.plansUpdated = payload.updatedAt;
    setPublish('ok', '已提交' + (pj.commit && pj.commit.sha ? ' commit ' + pj.commit.sha.slice(0, 7) : '') + '；GitHub Pages 约 1–2 分钟后生效。');
    toast('已发布，稍等 1–2 分钟生效');
  } catch (e) {
    if (e && (e.name === 'TypeError' || e instanceof TypeError)) {
      setPublish('fail', '网络请求失败：' + (e.message || '请检查网络后重试') + '。本地计划未丢。');
    } else {
      setPublish('fail', ghErrorText(e && e.status, e && e.message) + ' 本地计划未丢。');
    }
  }
}

/* 导出 / 导入 */
function exportPlan() {
  const payload = { app: 'hanhe-plan', version: 1, updatedAt: new Date().toISOString(), items: planItems };
  const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'plan-' + planToday().replace(/-/g, '') + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('已导出，可放到 reminders/plan.json');
}
function importPlanFile(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    let arr = null;
    try {
      const o = JSON.parse(String(fr.result || ''));
      arr = Array.isArray(o) ? o : (o && o.items);
    } catch (e) {}
    const good = Array.isArray(arr) ? arr.filter(validPlanItem).map(normPlanItem) : [];
    if (!good.length) { toast('这个文件里没有可导入的计划'); return; }
    if (!confirm('导入会替换当前本地全部计划（' + planItems.length + ' 条），继续？')) return;
    planItems = good;
    markPlanEdited();
    renderPlan();
    toast('已导入 ' + good.length + ' 条，本地已保存');
  };
  fr.readAsText(file);
}

/* 定时器 */
let timerState = { mode: 'down', duration: 25 * 60 * 1000, remain: 25 * 60 * 1000, upBase: 0, running: false, endAt: 0, startedAt: 0, doneDate: '', doneCount: 0 };
function timerSaveLocal() { try { localStorage.setItem(TIMER_KEY, JSON.stringify(timerState)); } catch (e) {} }
function timerTodayFix() {
  if (timerState.doneDate !== planToday()) { timerState.doneDate = planToday(); timerState.doneCount = 0; }
}
function timerLoad() {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (raw) { const o = JSON.parse(raw); if (o && typeof o === 'object') Object.assign(timerState, o); }
  } catch (e) {}
  if (timerState.mode !== 'up') timerState.mode = 'down';
  timerTodayFix();
  if (timerState.running && timerState.mode === 'down') {
    const left = timerState.endAt - Date.now();
    if (left <= 0) {
      timerState.running = false; timerState.remain = 0; timerState.endAt = 0;
      timerBumpDone(); timerSaveLocal();
      setTimeout(() => toast('上次倒计时在页面关闭时已经结束'), 500);
    } else {
      timerState.remain = left;
    }
  }
}
function timerBumpDone() { timerTodayFix(); timerState.doneCount += 1; timerSaveLocal(); }
function timerFmt(ms) {
  let s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60), ss = s % 60;
  return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(ss);
}
function timerDisplayText() {
  if (timerState.mode === 'down') return timerFmt(timerState.remain);
  return timerFmt(timerState.running ? timerState.upBase + (Date.now() - timerState.startedAt) : timerState.upBase);
}
function renderTimer() {
  const d = $('#timerDisplay');
  if (!d) return;
  d.textContent = timerDisplayText();
  $('#timerToggle').textContent = timerState.running ? '暂停' : '开始';
  $$('[data-timer-mode]').forEach(b => {
    const on = b.dataset.timerMode === timerState.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $$('#timerPresets [data-min]').forEach(b => {
    b.classList.toggle('on', timerState.mode === 'down' && +b.dataset.min * 60000 === timerState.duration);
  });
  const st = $('#timerState');
  if (timerState.mode === 'down') {
    if (timerState.running) st.textContent = '运行中 · 剩余 ' + timerFmt(timerState.remain);
    else if (timerState.remain <= 0) st.textContent = '已结束 · 点开始重新计时';
    else if (timerState.remain === timerState.duration) st.textContent = '待开始 · ' + Math.round(timerState.duration / 60000) + ' 分钟';
    else st.textContent = '已暂停 · 剩余 ' + timerFmt(timerState.remain);
  } else {
    st.textContent = timerState.running ? '正计时中' : (timerState.upBase > 0 ? '已暂停' : '待开始');
  }
  $('#timerDone').textContent = '今天完成 ' + timerState.doneCount + ' 次';
}
function timerStart() {
  ensureAudioCtx();
  if (timerState.mode === 'down') {
    const ms = timerState.remain > 0 ? timerState.remain : timerState.duration;
    timerState.remain = ms;
    timerState.endAt = Date.now() + ms;
  } else {
    timerState.startedAt = Date.now();
  }
  timerState.running = true;
  timerSaveLocal(); renderTimer();
}
function timerPause() {
  const now = Date.now();
  if (timerState.mode === 'down') timerState.remain = Math.max(0, timerState.endAt - now);
  else timerState.upBase += now - timerState.startedAt;
  timerState.running = false; timerState.endAt = 0; timerState.startedAt = 0;
  timerSaveLocal(); renderTimer();
}
function timerStop(remainMs) {
  timerState.running = false; timerState.endAt = 0; timerState.startedAt = 0;
  if (timerState.mode === 'down') timerState.remain = remainMs;
  else timerState.upBase = 0;
  timerSaveLocal();
}
function timerFinish(quiet) {
  if (timerState.mode !== 'down') return;
  timerState.running = false; timerState.remain = 0; timerState.endAt = 0;
  timerBumpDone();
  timerSaveLocal(); renderTimer();
  if (quiet) { toast('倒计时已经结束'); return; }
  timerAlert();
}
function timerTick() {
  if (!timerState.running) return;
  if (timerState.mode === 'down') {
    const left = timerState.endAt - Date.now();
    if (left <= 0) { timerFinish(false); return; }
    timerState.remain = left;
  }
  renderTimer();
}
function timerBeep() {
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t0 = ctx.currentTime;
    [0, 0.42, 0.84].forEach((off, i) => {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 988 : 740;
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(0.09, t0 + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.3);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0 + off); osc.stop(t0 + off + 0.32);
    });
  } catch (e) {}
}
function timerFlashTitle() {
  if (titleFlash || !document.hidden) return;
  let flip = false;
  titleFlash = setInterval(() => {
    flip = !flip;
    document.title = flip ? '⏰ 时间到 · ' + pageTitle : pageTitle;
  }, 700);
}
function stopTitleFlash() {
  if (titleFlash) { clearInterval(titleFlash); titleFlash = null; }
  document.title = pageTitle;
}
function timerAlert() {
  toast('时间到，休息一下');
  timerBeep();
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('寒鹤 · 时间到', { body: Math.round(timerState.duration / 60000) + ' 分钟到了，站起来活动一下。', tag: 'hanhe-timer' });
    } catch (e) {}
  }
  timerFlashTitle();
}
function timerNotifyRender() {
  const el = $('#timerNotif'), btn = $('#timerNotifyBtn'), hint = $('#timerHint');
  if (!el) return;
  const supported = 'Notification' in window;
  const perm = supported ? Notification.permission : 'unsupported';
  btn.hidden = perm !== 'default';
  hint.hidden = true;
  if (perm === 'granted') { el.textContent = '通知已开启'; }
  else if (perm === 'denied') {
    el.textContent = '通知已被拒绝';
    hint.hidden = false;
    hint.textContent = '通知被浏览器拒绝：到点仍会响铃并把标签页标题闪烁，但不会有系统弹窗。可在浏览器地址栏左侧的站点设置里重新允许。';
  } else if (perm === 'default') {
    el.textContent = '通知未开启';
  } else {
    el.textContent = '浏览器不支持通知';
    hint.hidden = false;
    hint.textContent = '当前浏览器不支持 Notification API：到点会响铃并闪烁标题。';
  }
}
function timerRequestNotify() {
  if (!('Notification' in window)) { timerNotifyRender(); toast('当前浏览器不支持系统通知'); return; }
  if (Notification.permission === 'granted') { timerNotifyRender(); toast('通知已开启'); return; }
  Notification.requestPermission().then(p => {
    timerNotifyRender();
    toast(p === 'granted' ? '通知已开启' : '通知未获得授权，到时改用响铃 + 标题闪烁');
  }).catch(() => {
    timerNotifyRender();
    toast('通知授权失败，到时改用响铃 + 标题闪烁');
  });
}

/* 初始化 */
function initPlan() {
  const view = $('#view-plan');
  if (!view || view.dataset.planReady === '1') return;
  view.dataset.planReady = '1';
  pageTitle = document.title;
  planLoadLocal();
  timerLoad();
  renderCalendar(); renderPlan(); renderTimer(); timerNotifyRender(); renderTokenState();

  $('#calPrev').addEventListener('click', () => { planMonth = new Date(planMonth.getFullYear(), planMonth.getMonth() - 1, 1); renderCalendar(); });
  $('#calNext').addEventListener('click', () => { planMonth = new Date(planMonth.getFullYear(), planMonth.getMonth() + 1, 1); renderCalendar(); });
  $('#calToday').addEventListener('click', () => {
    planSelected = planToday();
    planMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    planRange = 'day'; syncRangeTabs();
    renderCalendar(); renderPlan();
  });
  $('#calGrid').addEventListener('click', e => {
    const cell = e.target.closest('[data-cal-date]');
    if (!cell) return;
    planSelected = cell.dataset.calDate;
    planRange = 'day'; syncRangeTabs();
    renderCalendar(); renderPlan();
  });
  $$('[data-plan-range]').forEach(b => b.addEventListener('click', () => {
    planRange = b.dataset.planRange; syncRangeTabs(); renderPlan();
  }));

  $('#planAdd').addEventListener('click', () => openPlanForm(null));
  $('#planCancel').addEventListener('click', closePlanForm);
  $('#planForm').addEventListener('submit', e => {
    e.preventDefault();
    const date = $('#planDate').value, start = $('#planStart').value, title = $('#planTitle').value.trim();
    if (!date || !start || !title) { toast('日期、开始时间和任务名都要填'); return; }
    const end = $('#planEnd').value, status = $('#planStatus').value, id = $('#planEditId').value;
    if (id) {
      const it = planItems.find(x => x.id === id);
      if (it) Object.assign(it, { date, start, end, title, status });
    } else {
      planItems.push({ id: newPlanId(), date, start, end, title, status, note: '' });
    }
    planSelected = date;
    planMonth = new Date(parseYmd(date).getFullYear(), parseYmd(date).getMonth(), 1);
    closePlanForm();
    markPlanEdited(); renderPlan();
    toast(planIsDirty() ? '已保存到本地，尚未发布' : '已保存');
  });
  $('#planList').addEventListener('click', e => {
    if (!isOwner()) return;
    const st = e.target.closest('[data-plan-status]');
    if (st) {
      const it = planItems.find(x => x.id === st.dataset.planStatus);
      if (!it) return;
      it.status = it.status === 'todo' ? 'doing' : (it.status === 'doing' ? 'done' : 'todo');
      markPlanEdited(); renderPlan();
      return;
    }
    const ed = e.target.closest('[data-plan-edit]');
    if (ed) { openPlanForm(ed.dataset.planEdit); return; }
    const del = e.target.closest('[data-plan-del]');
    if (del) {
      const it = planItems.find(x => x.id === del.dataset.planDel);
      if (!it) return;
      if (!confirm('删除「' + it.title + '」？')) return;
      planItems = planItems.filter(x => x.id !== it.id);
      markPlanEdited(); renderPlan();
      toast('已删除（本地）' + (planIsDirty() ? '，尚未发布' : ''));
    }
  });
  $('#planExport').addEventListener('click', exportPlan);
  $('#planImport').addEventListener('click', () => $('#planImportFile').click());
  $('#planImportFile').addEventListener('change', e => { importPlanFile(e.target.files && e.target.files[0]); e.target.value = ''; });

  $('#planTokenSave').addEventListener('click', () => {
    const t = ($('#planToken').value || '').trim();
    if (!t) { toast('请先粘贴 token'); return; }
    planTokenSet(t);
    $('#planToken').value = '';
    renderTokenState();
    toast('token 已保存到本机浏览器');
  });
  $('#planTokenClear').addEventListener('click', () => {
    planTokenSet('');
    $('#planToken').value = '';
    renderTokenState();
    setPublish('idle', '已清除 token；本地计划仍可编辑，但无法发布。');
    toast('已清除 token');
  });
  $('#planPublish').addEventListener('click', publishPlan);

  $('#timerToggle').addEventListener('click', () => {
    if (timerState.running) timerPause(); else timerStart();
  });
  $('#timerReset').addEventListener('click', () => {
    timerStop(timerState.mode === 'down' ? timerState.duration : 0);
    renderTimer();
  });
  $$('[data-timer-mode]').forEach(b => b.addEventListener('click', () => {
    if (timerState.mode === b.dataset.timerMode) return;
    timerState.mode = b.dataset.timerMode;
    timerStop(timerState.mode === 'down' ? timerState.duration : 0);
    renderTimer();
  }));
  $$('#timerPresets [data-min]').forEach(b => b.addEventListener('click', () => {
    const ms = +b.dataset.min * 60000;
    timerState.mode = 'down';
    timerState.duration = ms;
    timerStop(ms); renderTimer();
  }));
  $('#timerCustomSet').addEventListener('click', () => {
    const m = Math.floor(+($('#timerCustom').value || 0));
    if (!(m >= 1 && m <= 600)) { toast('请输入 1–600 分钟'); return; }
    timerState.mode = 'down';
    timerState.duration = m * 60000;
    timerStop(timerState.duration); renderTimer();
    toast('已设为 ' + m + ' 分钟');
  });
  $('#timerNotifyBtn').addEventListener('click', timerRequestNotify);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) stopTitleFlash(); });
  setInterval(timerTick, 500);
  setPublish('idle');
}
function newPlanId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ---------------- 启动 ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  applyTheme(currentTheme());
  initOwner();

  window.addEventListener('hashchange', route);
  window.addEventListener('scroll', onScroll, { passive: true });

  $('#themeToggle').addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });

  $('#menuToggle').addEventListener('click', () => {
    const open = document.body.classList.toggle('mobile-open');
    $('#drawerMask').hidden = !open;
  });
  $('#drawerMask').addEventListener('click', () => {
    document.body.classList.remove('mobile-open');
    $('#drawerMask').hidden = true;
  });
  $('#mainNav').addEventListener('click', e => {
    if (e.target.closest('a')) {
      document.body.classList.remove('mobile-open');
      $('#drawerMask').hidden = true;
    }
  });

  $('#searchOpen').addEventListener('click', () => openSearch(''));
  $('#searchClose').addEventListener('click', closeSearch);
  $('#searchPanel').addEventListener('click', e => {
    if (e.target === $('#searchPanel')) closeSearch();
  });
  $('#searchInput').addEventListener('input', e => paintSearch(e.target.value));
  $('#searchInput').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSearchCursor(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveSearchCursor(-1); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      activateSearchHit(searchHits[searchCursor] || searchHits[0]);
    }
    if (e.key === 'Escape') closeSearch();
  });
  $('#searchResults').addEventListener('click', e => {
    const a = e.target.closest('[data-kind]');
    if (a) { e.preventDefault(); activateSearchHit(a); }
  });
  $('#heroSearch').addEventListener('focus', () => openSearch($('#heroSearch').value));
  $('#heroSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter') openSearch($('#heroSearch').value);
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); openSearch('');
    }
    if (e.key === 'Escape') { closeSearch(); closeLightbox(); closeBookDrawer(); closeTerm(); }
  });

  const notesModeCards = $('#notesModeCards');
  if (notesModeCards) {
    notesModeCards.addEventListener('click', () => setGraphMode(false));
    $('#notesModeGraph').addEventListener('click', () => setGraphMode(true));
    $('#graphReset').addEventListener('click', () => {
      if (!graphMode) return;
      graphView = { x: 0, y: 0, k: 1 };
      applyGraphTransform();
      renderGraph();
      startGraphSim();
    });
    $('#graphList').addEventListener('click', e => {
      const b = e.target.closest('.graph-rel');
      if (b) openDoc(+b.dataset.i);
    });
    const canvas = $('#graphCanvas');
    let gDrag = null, gPan = null;
    canvas.addEventListener('wheel', e => {
      if (!graphMode) return;
      e.preventDefault();
      graphView.k = Math.max(0.5, Math.min(2.6, graphView.k * Math.exp(-e.deltaY * 0.0012)));
      applyGraphTransform();
    }, { passive: false });
    canvas.addEventListener('pointerdown', e => {
      if (!graphMode) return;
      canvas.setPointerCapture(e.pointerId);
      const nodeEl = e.target.closest('.graph-node');
      if (nodeEl) {
        const n = graphData.nodes.find(x => x.el === nodeEl);
        if (n) {
          n.pinned = true;
          gDrag = { n: n, moved: false, sx: e.clientX, sy: e.clientY };
        }
      } else {
        gPan = { sx: e.clientX, sy: e.clientY, vx: graphView.x, vy: graphView.y };
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (gDrag) {
        const p = graphPoint(e);
        gDrag.n.x = p.x;
        gDrag.n.y = p.y;
        if (Math.abs(e.clientX - gDrag.sx) + Math.abs(e.clientY - gDrag.sy) > 6) gDrag.moved = true;
        drawGraph();
      } else if (gPan) {
        graphView.x = gPan.vx + (e.clientX - gPan.sx);
        graphView.y = gPan.vy + (e.clientY - gPan.sy);
        applyGraphTransform();
      }
    });
    canvas.addEventListener('pointerup', () => {
      if (gDrag) {
        const n = gDrag.n;
        n.pinned = false;
        if (!gDrag.moved) openDoc(n.index);
        gDrag = null;
      }
      gPan = null;
    });
    canvas.addEventListener('pointercancel', () => {
      if (gDrag) gDrag.n.pinned = false;
      gDrag = null;
      gPan = null;
    });
  }

  const bookGrid = $('#bookGrid');
  if (bookGrid) {
    bookGrid.addEventListener('click', e => {
      const card = e.target.closest('.book-card');
      if (!card) return;
      const b = shelfItems(shelfKey)[+card.dataset.i];
      if (b) openBookDrawer(b);
    });
    bookGrid.addEventListener('keydown', e => {
      const card = e.target.closest('.book-card');
      if (card && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        const b = shelfItems(shelfKey)[+card.dataset.i];
        if (b) openBookDrawer(b);
      }
    });
  }
  $$('.shelf-tab').forEach(btn => btn.addEventListener('click', () => {
    shelfKey = btn.dataset.shelf === 'films' ? 'films' : 'books';
    renderBooks();
  }));
  $('#bookClose').addEventListener('click', closeBookDrawer);
  $('#bookMask').addEventListener('click', closeBookDrawer);

  const gSearch = $('#glossarySearch');
  if (gSearch) {
    gSearch.addEventListener('input', e => { termQuery = e.target.value; renderGlossary(); });
    gSearch.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveTermCursor(1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveTermCursor(-1); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        const t = termResults[termCursor >= 0 ? termCursor : 0];
        if (t) openTerm(t.id);
      }
      if (e.key === 'Escape') { e.target.value = ''; termQuery = ''; renderGlossary(); }
    });
  }
  const gClear = $('#glossaryClear');
  if (gClear) gClear.addEventListener('click', () => {
    if (gSearch) gSearch.value = '';
    termQuery = '';
    renderGlossary();
    if (gSearch) gSearch.focus();
  });
  const gCourses = $('#glossaryCourses');
  if (gCourses) gCourses.addEventListener('click', e => {
    const btn = e.target.closest('[data-course]');
    if (!btn) return;
    termCourse = btn.dataset.course;
    renderGlossary();
  });
  const gList = $('#glossaryList');
  if (gList) gList.addEventListener('click', e => {
    const item = e.target.closest('.term-item');
    if (item) openTerm(item.dataset.id);
  });
  const termClose = $('#termClose');
  if (termClose) termClose.addEventListener('click', closeTerm);
  const termMask = $('#termMask');
  if (termMask) termMask.addEventListener('click', closeTerm);
  const termBody = $('#termDrawerBody');
  if (termBody) {
    const zoomFigure = box => {
      const svg = box.querySelector('svg');
      if (svg) openDiagramLightbox(svg.outerHTML, box.dataset.caption || '');
    };
    termBody.addEventListener('click', e => {
      const rel = e.target.closest('[data-term]');
      if (rel) { openTerm(rel.dataset.term); return; }
      const fig = e.target.closest('.term-figure-box');
      if (fig) { zoomFigure(fig); return; }
      if (e.target.closest('#termCopy') && termOpenId) {
        const url = location.origin + location.pathname + termHref(termOpenId);
        copyText(url).then(ok => toast(ok ? '已复制术语链接' : url));
      }
    });
    termBody.addEventListener('keydown', e => {
      const fig = e.target.closest('.term-figure-box');
      if (fig && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); zoomFigure(fig); }
    });
  }

  const mmGrid = $('#mindmapGrid');
  if (mmGrid) mmGrid.addEventListener('click', e => {
    const card = e.target.closest('[data-mm]');
    if (!card || !mindmapData) return;
    const m = (mindmapData.maps || []).find(x => x.id === card.dataset.mm);
    if (m && mindmapsVisible()) openMapViewer(m);
  });
  initMapViewer();
  /* 思维导图：启动即拉取元数据（几 KB），决定首页卡片与入口是否显示 */
  ensureMindmaps().then(updateMindmapGate);

  const rssCopy = $('#rssCopy');
  if (rssCopy) rssCopy.addEventListener('click', () => {
    const url = new URL('feed.xml', location.href).href;
    copyText(url).then(ok => toast(ok ? '已复制订阅链接' : url));
  });

  $('#photoMore').addEventListener('click', appendPhotos);
  $('#lightbox').addEventListener('click', e => {
    if (e.target.id === 'lightbox' || e.target.id === 'lbClose') closeLightbox();
  });

  initDiaryDraft();
  initCustomize();
  initToc();
  initFx();
  bootstrap();
});
