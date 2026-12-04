'use strict';
/* 大人の休日ガチャ 本格版（開発版） Phase 1
データは data/regions.json + 地域別JSON から読み込む。
抽選はアフィリエイト報酬等に一切影響されない純粋なランダム。 */

// === LOGIC START ===
function todayStr() {
const d = new Date();
const m = String(d.getMonth() + 1).padStart(2, '0');
const day = String(d.getDate()).padStart(2, '0');
return d.getFullYear() + '-' + m + '-' + day;
}

// 条件でプランを絞り込む（指示書§4のルール）
function filterPlans(plans, cond, today) {
return plans.filter(function (p) {
if (p.status!== 'approved' && p.status!== 'dev') return false;
// 情報の有効期限切れは除外
if (p.recheckBy && p.recheckBy < today) return false;
// 予算を超えるプランは表示しない（0=指定なし）
if (cond.budget > 0 && p.perPerson.total > cond.budget) return false;
// 人数条件に合わないプランは除外
if (cond.people < p.peopleMin || cond.people > p.peopleMax) return false;
// 移動手段に対応しないプランは除外
if (p.transport.indexOf(cond.transport) === -1) return false;
// 車の場合は飲酒前提プランを除外
if (cond.transport === 'car' && p.alcohol) return false;
// 過ごし方（おまかせは全て可）
if (cond.category!== 'おまかせ' && p.category!== cond.category) return false;
// 雨天対応指定時は雨天対応プランのみ
if (cond.rainOnly &&!p.rainOk) return false;
return true;
});
}

// 直前と同じプランを可能な限り避けて1件選ぶ
function pickPlan(candidates, lastPlanId, randomFn) {
const rnd = randomFn || Math.random;
let pool = candidates;
if (candidates.length > 1 && lastPlanId) {
const without = candidates.filter(function (p) { return p.id!== lastPlanId;});
if (without.length > 0) pool = without;
}
return pool[Math.floor(rnd() * pool.length)];
}
// === LOGIC END ===

const FAV_KEY = 'otona-gacha-honkaku-favs';
let regionData = {}; // regionId -> {plans, regionName}
let regionNames = {}; // regionId -> 表示名
let lastPlanId = null;
let currentPlan = null;
let currentRegionId = null;

function yen(n) { return n.toLocaleString('ja-JP') + '円';}

async function loadData() {
const res = await fetch('data/regions.json');
if (!res.ok) throw new Error('regions load failed');
const idx = await res.json();
const chips = document.getElementById('region-chips');
for (const r of idx.regions) {
regionNames[r.id] = r.name;
const label = document.createElement('label');
label.className = 'chip';
label.innerHTML = '<input type="radio" name="region" value="' + r.id + '"><span>' + r.name + '</span>';
chips.appendChild(label);
const res2 = await fetch(r.dataFile);
if (!res2.ok) throw new Error('region load failed: ' + r.id);
const data = await res2.json();
regionData[r.id] = data;
}
const first = chips.querySelector('input');
if (first) first.checked = true;
}

function readConditions() {
const region = document.querySelector('input[name="region"]:checked');
const budget = parseInt(document.querySelector('input[name="budget"]:checked').value, 10);
const peopleSel = document.querySelector('input[name="people"]:checked').value;
let people = parseInt(peopleSel, 10);
if (peopleSel === '3') {
const c = parseInt(document.getElementById('people-count').value, 10);
if (!isNaN(c) && c >= 3) people = c;
}
return {
regionId: region? region.value: null,
budget: budget,
people: people,
transport: document.querySelector('input[name="transport"]:checked').value,
category: document.querySelector('input[name="category"]:checked').value,
rainOnly: document.getElementById('rain-only').checked
};
}

function draw() {
const cond = readConditions();
const data = regionData[cond.regionId];
const noResult = document.getElementById('no-result');
const result = document.getElementById('result');
if (!data) return;
const candidates = filterPlans(data.plans, cond, todayStr());
if (candidates.length === 0) {
result.hidden = true;
noResult.hidden = false;
noResult.scrollIntoView({ behavior: 'smooth', block: 'start'});
return;
}
noResult.hidden = true;
const plan = pickPlan(candidates, lastPlanId);
lastPlanId = plan.id;
currentPlan = plan;
currentRegionId = cond.regionId;
renderResult(plan, cond, candidates.length);
}

function renderResult(plan, cond, candidateCount) {
const result = document.getElementById('result');
document.getElementById('single-note').hidden = candidateCount!== 1;
document.getElementById('r-name').textContent = plan.name;
document.getElementById('r-intro').textContent = plan.intro;
document.getElementById('r-region').textContent = regionNames[currentRegionId] || '';
document.getElementById('r-duration').textContent = plan.durationText;
document.getElementById('r-perperson').textContent = '約' + yen(plan.perPerson.total);
document.getElementById('r-group').textContent =
'約' + yen(plan.perPerson.total * cond.people) + '（' + cond.people + '人分）';
document.getElementById('r-costwarn').hidden = plan.perPerson.confirmed;
const bd = document.getElementById('r-breakdown');
bd.innerHTML = '';
plan.perPerson.breakdown.forEach(function (b) {
const li = document.createElement('li');
li.textContent = b.label + '：' + yen(b.amount);
bd.appendChild(li);
});
const stops = document.getElementById('r-stops');
stops.innerHTML = '';
plan.stops.slice().sort(function (a, b) { return a.order - b.order;}).forEach(function (s, i, arr) {
const li = document.createElement('li');
li.className = 'stop';
let html = '<div class="stop-name">' + (i + 1) + '. ' + escapeHtml(s.name) + '</div>';
html += '<div class="stop-meta">' + escapeHtml(s.address || '') + '／滞在 約' + s.stayMin + '分</div>';
html += '<div class="stop-links">';
if (s.mapUrl) html += '<a href="' + s.mapUrl + '" target="_blank" rel="noopener">地図</a>';
if (s.officialUrl) html += '<a href="' + s.officialUrl + '" target="_blank" rel="noopener">公式サイト</a>';
html += '</div>';
li.innerHTML = html;
stops.appendChild(li);
if (i < arr.length - 1 && s.moveMinToNext) {
const mv = document.createElement('li');
mv.className = 'move';
mv.textContent = '↓ 移動 約' + s.moveMinToNext + '分';
stops.appendChild(mv);
}
});
const ra = document.getElementById('r-rainalt');
if (plan.rainAlt) {
ra.hidden = false;
document.getElementById('r-rainalt-text').textContent = plan.rainAlt;
} else {
ra.hidden = true;
}
document.getElementById('r-checked').textContent = plan.lastChecked || '未確認（開発用仮データ）';
document.getElementById('r-source').textContent = plan.source || '';
const first = plan.stops[0];
const mapBtn = document.getElementById('r-map');
if (first && first.mapUrl) { mapBtn.href = first.mapUrl; mapBtn.hidden = false;}
else mapBtn.hidden = true;
// 予約ボタンは有効な予約先が確認できている場合のみ表示
const reserveUrls = plan.stops.map(function (s) { return s.reservationUrl;}).filter(Boolean);
const reserveBtn = document.getElementById('r-reserve');
if (reserveUrls.length > 0) { reserveBtn.href = reserveUrls[0]; reserveBtn.hidden = false;}
else reserveBtn.hidden = true;
document.getElementById('share-msg').hidden = true;
result.hidden = false;
result.scrollIntoView({ behavior: 'smooth', block: 'start'});
}

function escapeHtml(s) {
return String(s).replace(/[&<>"']/g, function (c) {
return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
});
}

/* お気に入り（LocalStorage、この端末内のみ） */
function loadFavs() {
try {
const raw = localStorage.getItem(FAV_KEY);
return raw? JSON.parse(raw): [];
} catch (e) { return [];}
}
function saveFavs(favs) {
try { localStorage.setItem(FAV_KEY, JSON.stringify(favs));} catch (e) {}
}
function addFav() {
if (!currentPlan) return;
const favs = loadFavs();
const key = currentRegionId + ':' + currentPlan.id;
if (!favs.some(function (f) { return f.key === key;})) {
favs.push({ key: key, regionId: currentRegionId, plan: currentPlan, savedAt: todayStr()});
saveFavs(favs);
}
renderFavs();
const msg = document.getElementById('share-msg');
msg.textContent = 'お気に入りに保存しました。「お気に入り」タブから見返せます。';
msg.hidden = false;
}
function removeFav(key) {
saveFavs(loadFavs().filter(function (f) { return f.key!== key;}));
renderFavs();
}
function renderFavs() {
const favs = loadFavs();
const list = document.getElementById('fav-list');
const empty = document.getElementById('fav-empty');
list.innerHTML = '';
empty.style.display = favs.length? 'none': '';
favs.forEach(function (f) {
const li = document.createElement('li');
li.className = 'fav-item';
const h = document.createElement('h3');
h.textContent = f.plan.name;
const p = document.createElement('p');
p.textContent = (regionNames[f.regionId] || '') + '／' + f.plan.durationText +
'／1人あたり約' + yen(f.plan.perPerson.total) + '（保存日 ' + f.savedAt + '）';
const row = document.createElement('div');
row.className = 'row';
const viewBtn = document.createElement('button');
viewBtn.type = 'button'; viewBtn.className = 'sub-btn'; viewBtn.textContent = '表示する';
viewBtn.addEventListener('click', function () {
currentPlan = f.plan; currentRegionId = f.regionId; lastPlanId = f.plan.id;
showView('gacha');
renderResult(f.plan, readConditions(), 2);
});
const delBtn = document.createElement('button');
delBtn.type = 'button'; delBtn.className = 'sub-btn'; delBtn.textContent = '削除する';
delBtn.addEventListener('click', function () { removeFav(f.key);});
row.appendChild(viewBtn); row.appendChild(delBtn);
li.appendChild(h); li.appendChild(p); li.appendChild(row);
list.appendChild(li);
});
}

/* 共有（Web Share API、なければテキストをコピー） */
async function sharePlan() {
if (!currentPlan) return;
const text = '【大人の休日ガチャ】' + currentPlan.name + '\n' + currentPlan.intro +
'\n所要時間：' + currentPlan.durationText + '／1人あたり約' + yen(currentPlan.perPerson.total);
const url = location.href;
const msg = document.getElementById('share-msg');
if (navigator.share) {
try { await navigator.share({ title: '大人の休日ガチャ', text: text, url: url }); return; }
catch (e) {
if (e && e.name === 'AbortError') return;
}
}
const lineUrl = 'https://social-plugins.line.me/lineit/share?url=' +
encodeURIComponent(url) + '&text=' + encodeURIComponent(text);
const w = window.open(lineUrl, '_blank', 'noopener');
msg.textContent = w
? 'LINEの共有画面を開きました。'
: '共有画面を開けませんでした。ブラウザのポップアップ設定を確認してください。';
msg.hidden = false;
}

/* 画面切替 */
function showView(name) {
document.querySelectorAll('.tab').forEach(function (t) {
t.classList.toggle('is-active', t.dataset.view === name);
});
document.getElementById('view-gacha').hidden = name!== 'gacha';
document.getElementById('view-favorites').hidden = name!== 'favorites';
document.getElementById('view-about').hidden = name!== 'about';
window.scrollTo({ top: 0});
}

document.addEventListener('DOMContentLoaded', function () {
document.querySelectorAll('input[name="people"]').forEach(function (r) {
r.addEventListener('change', function () {
document.getElementById('people-count-row').hidden = r.value!== '3' ||!r.checked;
});
});
document.querySelectorAll('.tab').forEach(function (t) {
t.addEventListener('click', function () { showView(t.dataset.view);});
});
document.getElementById('cond-form').addEventListener('submit', function (e) {
e.preventDefault();
draw();
});
document.getElementById('r-again').addEventListener('click', draw);
document.getElementById('r-change').addEventListener('click', function () {
document.getElementById('result').hidden = true;
window.scrollTo({ top: 0, behavior: 'smooth'});
});
document.getElementById('no-result-top').addEventListener('click', function () {
document.getElementById('no-result').hidden = true;
window.scrollTo({ top: 0, behavior: 'smooth'});
});
document.getElementById('r-fav').addEventListener('click', addFav);
document.getElementById('r-share').addEventListener('click', sharePlan);
loadData().then(function () {
renderFavs();
}).catch(function () {
document.getElementById('load-error').hidden = false;
document.getElementById('draw-btn').disabled = true;
});
});
