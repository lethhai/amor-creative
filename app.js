{
'use strict';
const $ = i => document.getElementById(i), main = $('main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('gt2-' + k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem('gt2-' + k, JSON.stringify(v)) } catch {} } };
let D, Q = null, key, me = mem.get('me', ''), rows = mem.get('rows', {}), queue = mem.get('queue', []), timer, dl = null, busy = false, syncMsg = '';

/* ---------- mở dữ liệu ---------- */
const buf = async p => { const r = await fetch(p); if (!r.ok) throw new Error(p); return r.arrayBuffer() };
const dec = (k, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12));
const aes = b => crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['decrypt']);
const json = b => JSON.parse(new TextDecoder().decode(b)), b64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
// mã team mở phần gen, mã quản lý mở thêm phân task
async function unlock(pw) {
  const m = await (await fetch('lock.json', { cache: 'no-cache' })).json(), raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(m.salt), iterations: m.iter, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let v; for (const d of m.doors) try { v = json(await dec(k, b64(d))); break } catch {}
  if (!v) throw new Error('pw');
  key = await aes(b64(v.k)); const d = json(await dec(key, await buf('f/' + v.d + '.bin')));
  Q = v.q ? json(await dec(await aes(b64(v.kq)), await buf('f/' + v.q + '.bin'))) : null;
  return d;
}
const blobs = {};
const file = p => blobs[p] ??= CFG.enc ? buf('f/' + D.files[p] + '.bin').then(b => dec(key, b)).then(b => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))) : CFG.goi ? goi(p[0] === 't' ? 'th' : p.split('/')[1].split('_')[0]).then(g => 'data:image/jpeg;base64,' + g[p]) : Promise.resolve(p);
const gois = {}, goi = n => gois[n] ??= fetch('goi/' + n + '.json').then(r => r.json()); // bản xem thử: ảnh gói theo sản phẩm
const fill = root => root.querySelectorAll('img[data-src]').forEach(i => { file(i.dataset.src).then(u => i.src = u, () => i.alt = 'Không mở được ảnh'); i.removeAttribute('data-src') });

/* ---------- tiện ích ---------- */
function say(m) { $('say').textContent = m; $('say').classList.add('on'); clearTimeout(timer); timer = setTimeout(() => $('say').classList.remove('on'), 2200) }
async function copy(t, b) {
  let ok = true;
  try { await navigator.clipboard.writeText(t) } catch { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove() }
  if (!ok) return say('Trình duyệt chặn chép. Mở "Đọc prompt" rồi chép tay.');
  const l = b.dataset.l ??= b.textContent; b.textContent = 'Đã chép'; b.classList.add('hit'); setTimeout(() => { b.textContent = l; b.classList.remove('hit') }, 1500);
}
let texts = [];
const cp = (t, l, c = '') => `<button class="${c}" data-t="${texts.push(t) - 1}">${l}</button>`;
const lead = () => !!Q;
const people = () => (R('NGUOI').note ?? D.people.join(', ')).split(',').map(x => x.trim()).filter(Boolean);
const day = s => s ? s.split('-').reverse().slice(0, 2).join('/') : '';
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-') };

/* ---------- trạng thái dùng chung ---------- */
const R = id => rows[id] || {};
const T = t => ({ designer: '', deadline: '', note: '', ...R(t.code), status: R(t.code).status || 'pending' });
const STATUS = { pending: 'Pending', doing: 'Doing', done: 'Done' }, mo = t => T(t).status !== 'pending', hien = t => T(t).status === 'doing'; // tab Task chỉ hiện doing; designer không mở được trang pending
function put(id, patch, draw = true) {
  patch = { ...patch, by: lead() ? 'Quản lý' : me, at: new Date().toISOString() };
  rows[id] = { ...R(id), ...patch }; mem.set('rows', rows);
  if (D.api) { queue.push({ id, patch, ...(lead() && { ql: Q.key }) }); mem.set('queue', queue); sync() }
  if (draw) render(true);
}
async function sync() {
  if (!D.api || busy) return; busy = true;
  const before = JSON.stringify(rows);
  try {
    while (queue.length) {
      const r = await fetch(D.api, { method: 'POST', body: JSON.stringify({ key: D.key, ...queue[0] }) }), j = await r.json();
      if (!j.ok) throw new Error(j.error); queue.shift(); mem.set('queue', queue);
    }
    const j = await (await fetch(D.api + '?key=' + encodeURIComponent(D.key))).json(); if (!j.ok) throw new Error(j.error);
    if (!queue.length) { rows = j.rows; mem.set('rows', rows) } syncMsg = '';
  } catch { syncMsg = queue.length ? `Chưa gửi được ${queue.length} thay đổi. Trang sẽ tự thử lại, đừng xóa dữ liệu trình duyệt.` : 'Chưa tải được trạng thái mới nhất. Trang sẽ tự thử lại.' }
  busy = false; banner(); if (queue.length && !syncMsg) sync(); // thay đổi vừa bấm trong lúc đang tải thì gửi luôn, không chờ lượt sau
  if (before !== JSON.stringify(rows)) { if (!main.contains(document.activeElement) || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) render(true) }
}
function banner() { const m = D.api ? syncMsg : 'Bản xem trước: phân task và đánh dấu xong chỉ lưu trên máy này, người khác chưa thấy.'; $('sync').textContent = m; $('sync').hidden = !m }

const doneOf = t => t.scenes.filter(s => R(`${t.code}/${s.code}`).done === '1').length;
const cover = t => `<div class="cover"><img data-src="th/${t.cover}.jpg" alt="Artwork ${esc(t.name)}"></div>`;
const fig = (t, n) => `<figure><button data-zoom="img/${n}.jpg" aria-label="Phóng to ${esc(t.imgs[n])}"><img data-src="th/${n}.jpg" alt="${esc(t.imgs[n])}"></button><figcaption>${n.replace('_', '_<wbr>')}</figcaption></figure>`;
const bar = t => { const n = doneOf(t); return `<div class="bar" role="img" aria-label="Xong ${n} trên ${t.scenes.length} cảnh"><i style="width:${100 * n / t.scenes.length}%"></i></div>` };

/* ---------- trang ---------- */
const hash = () => location.hash.slice(1) || (lead() ? 'giao' : 'task');
const cur = () => { const m = hash().match(/^t-([A-Z0-9]+)/); return m && D.tasks.find(t => t.code === m[1] && (lead() || mo(t))) };

const CHUA = '-', mine = () => D.tasks.filter(t => !me || (me === CHUA ? !T(t).designer : T(t).designer === me));
const nguoi = t => T(t).designer ? esc(T(t).designer) : 'Chưa giao';
function pTasks() {
  const list = mine().filter(hien);
  return `<h1>${!me ? 'Tất cả task' : me === CHUA ? 'Task chưa giao' : `Task của ${esc(me)}`}</h1><p class="mute">${list.length} sản phẩm</p>
  <div class="tasks">${list.map(t => { const x = T(t), n = doneOf(t);
    return `<article class="task"><a href="#t-${t.code}" tabindex="-1" aria-hidden="true">${cover(t)}</a><h2><a href="#t-${t.code}">${esc(t.name)}</a></h2><p class="mute">${t.code}</p>${bar(t)}<p>Xong ${n}/${t.scenes.length} cảnh</p><p>${nguoi(t)}${x.deadline ? `, <span class="${x.deadline < today() && n < t.scenes.length ? 'late' : ''}">deadline ${day(x.deadline)}</span>` : ''}</p></article>` }).join('') || `<p>${lead() ? 'Chưa có task nào ở đây. Vào tab Phân task, đổi status sang Doing để task hiện ra.' : 'Chưa có task nào cần làm.'}</p>`}</div>`;
}
function pGiao() {
  return `<h1>Phân task</h1><label class="f team">Danh sách designer, cách nhau bằng dấu phẩy<input id="nguoi" data-f="note" data-id="NGUOI" data-ve="1" value="${esc(people().join(', '))}"></label>
  <p class="mute">Tab Task chỉ hiện sản phẩm Doing. Chuyển sang Done thì ẩn, đổi lại Doing thì hiện lại, tiến độ giữ nguyên. Đang có ${D.tasks.filter(t => T(t).status === 'doing').length} Doing, ${D.tasks.filter(t => T(t).status === 'done').length} Done, ${D.tasks.filter(t => !mo(t)).length} Pending.</p>
  <div class="giao">${mine().map(t => { const x = T(t), ds = people(); if (x.designer && !ds.includes(x.designer)) ds.push(x.designer);
    return `<article><img data-src="th/${t.cover}.jpg" alt=""><div><h2><a href="#t-${t.code}">${esc(t.name)}</a></h2><p class="mute">${t.code}, ${esc(t.group)}</p><p class="mute">Xong ${doneOf(t)}/${t.scenes.length} cảnh</p></div>
    <label class="f">Status<select id="s-${t.code}" class="st ${x.status}" data-f="status" data-ve="1" data-id="${t.code}">${Object.entries(STATUS).map(([v, l]) => `<option value="${v}" ${v === x.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f">Người làm<select id="d-${t.code}" data-f="designer" data-id="${t.code}"><option value="">Chưa giao</option>${ds.map(p => `<option ${p === x.designer ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
    <label class="f">Deadline<input id="l-${t.code}" type="date" data-f="deadline" data-id="${t.code}" value="${esc(x.deadline)}"></label>
    <label class="f">Lời nhắn<textarea id="n-${t.code}" rows="2" data-f="note" data-id="${t.code}">${esc(x.note)}</textarea></label></article>` }).join('') || '<p>Không có sản phẩm nào khớp bộ lọc.</p>'}</div>${Q.cho?.length ? `<h2>Chờ mã camp và artwork</h2><p>${Q.cho.map(esc).join(', ')}. Các sản phẩm này chưa viết được kịch bản.</p>` : ''}`;
}
function pKich() {
  const c = hash().split('-')[1], t = D.tasks.find(x => x.code === c) || D.tasks[0];
  return `<div class="kb"><nav aria-label="Sản phẩm">${D.tasks.map(x => `<a href="#k-${x.code}" ${x === t ? 'aria-current="page"' : ''}>${esc(x.name)}<span>${x.code}</span></a>`).join('')}</nav><article><p class="mute">${t.code}</p><h1>${esc(t.name)}</h1>${lead() || mo(t) ? `<p><a href="#t-${t.code}">Mở trang gen của sản phẩm này</a></p>` : ''}${lead() || mo(t) ? D.kb[t.code] : D.kb[t.code].replace(/<a href="#[^>]*>(.*?)<\/a>/g, '$1')}</article></div>`;
}

const prompts = a => `<div class="row">${a.map(([l, x]) => cp(x, l, 'go')).join('')}</div>`;
// prompt dự phòng: chỉ hiện ở cảnh có dữ liệu "du"
const duPhong = (t, s, id) => !s.du?.length ? '' : `<details class="du" data-keep="${id}-du"><summary>Prompt dự phòng, dùng khi Flow báo lỗi</summary>${s.du.map(d => `<section><h4>${esc(d.ten)}</h4>${d.ghi ? `<p>${esc(d.ghi)}</p>` : ''}${d.refs?.length ? `<div class="refs">${d.refs.map(n => fig(t, n)).join('')}</div>` : ''}${prompts(d.img || [])}${prompts(d.vid || [])}<details data-keep="${id}-du-${esc(d.ten)}"><summary>Đọc prompt</summary>${[...d.img || [], ...d.vid || []].map(([l, x]) => `<h5>${esc(l)}</h5><pre>${esc(x)}</pre>`).join('')}</details></section>`).join('')}</details>`;
const scene = (t, s) => { const id = `${t.code}/${s.code}`, ok = R(id).done === '1';
  return `<article class="scene ${ok ? 'ok' : ''}" id="s-${s.code}"><div><h3>${s.so}. ${esc(s.title)}</h3><p>${esc(s.start)}.</p><p><b>Chuyển động:</b> ${esc(s.move)}.</p>${!s.say ? '' : s.say[0].startsWith('Không có lời') ? `<p><b>Lời nói:</b> ${esc(s.say[0][0].toLowerCase() + s.say[0].slice(1))}.</p>` : `<p><b>${s.vo ? 'Voiceover khi edit, không gen tiếng:' : 'Lời nói:'}</b> “${esc(s.say[0])}”<br><span class="mute">${t.it ? `IT: “${esc(s.say[1])}”<br>` : ''}Nghĩa: ${esc(s.say[2])}</span></p>`}<div class="names"><b>Tên file footage đã chốt, dùng khi lưu về máy</b>${s.files.map(f => `<span class="mute">${tenFile(f)}</span>${cp(f, f)}`).join('')}</div></div>
  <div class="refs">${s.refs.map(n => fig(t, n)).join('')}</div>
  <div class="do">${prompts(s.img)}${prompts(s.vid)}<details data-keep="${id}"><summary>Đọc prompt</summary>${[...s.img, ...s.vid].map(([l, x]) => `<h4>${l}</h4><pre>${esc(x)}</pre>`).join('')}</details>${duPhong(t, s, id)}<label class="done"><input type="checkbox" id="c-${s.code}" data-done="${id}" ${ok ? 'checked' : ''}>Xong${s.n > 1 ? ' cả ES và IT' : ''}</label></div></article>` };
const chup = (n, alt) => `<img class="chup" data-src="img/FLOW_${n}.jpg" alt="${alt}">`;
const tenFile = f => /_ES-IT_v\d+$/.test(f) ? 'Dùng chung ES và IT' : /_IT_v\d+$/.test(f) ? 'Bản IT' : 'Bản ES';
// task giao trước ngày đổi mẫu: báo đúng những gì cần làm lại trong project Flow đang mở
const doi = t => t.doi ? `<div class="msg doi"><b>${esc(t.doi.dau)}</b><ul>${(t.doi.them || []).map(x => `<li><b>${esc(x)}</b></li>`).join('')}<li>Tải ${t.doi.anh.length} ảnh mới, kéo vào folder reference.</li>${t.doi.mem.length ? `<li>Trong Memory, thay nội dung mục ${t.doi.mem.join(', ')} bằng bản mới bên dưới.</li>` : ''}<li>Chép lại prompt của các cảnh chưa xong: ${t.doi.canh.filter(([c]) => R(`${t.code}/${c}`).done !== '1').map(([c, n]) => `<a href="#t-${t.code}-${c}">${n}</a>`).join(', ')}. Cảnh nào đã gen theo prompt cũ thì giữ file và báo quản lý.</li></ul><div class="row"><button class="go" data-zip="${t.code}" data-moi="1">Tải ảnh mới (.zip)</button></div></div>` : '';
function pTask(t) {
  const x = T(t), names = Object.keys(t.imgs), a = t.scenes.filter(s => !s.say), b = t.scenes.filter(s => s.say);
  return `<p class="mute top">${t.code}, ${x.designer ? esc(x.designer) + ' làm' : 'chưa giao'}${x.deadline ? `, deadline ${day(x.deadline)}` : ''}</p><h1>${esc(t.name)}</h1>${x.note ? `<div class="msg"><b>Quản lý nhắn:</b> ${esc(x.note)}</div>` : ''}${doi(t)}
  <nav class="jump" aria-label="Các phần"><a href="#sp" data-to="sp">Sản phẩm</a><a href="#flow" data-to="flow">Mở project</a><a href="#canh" data-to="canh">Cảnh (${doneOf(t)}/${t.scenes.length})</a></nav>
  <section id="sp" class="prod">${cover(t)}<div><p class="big">${esc(t.what)}</p><dl>${t.specs.map(([p, q]) => `<div><dt>${esc(p)}</dt><dd>${esc(q)}</dd></div>`).join('')}</dl>
  <div class="half"><div><h3>Sản phẩm đúng</h3><ul>${t.must.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div><div><h3>Cần tránh</h3><ul>${t.never.map(q => `<li>${esc(q)}</li>`).join('')}</ul></div></div>
  ${t.real.length ? `<h3>Hàng thật</h3><p class="mute">Xem chất liệu và độ dày, hình in là mẫu khác.</p><div class="refs">${t.real.map(n => fig(t, n)).join('')}</div>` : t.warn ? `<p class="mute">${esc(t.warn)}</p>` : ''}
  <p class="row"><a href="${t.es}" target="_blank" rel="noopener">Trang bán ES</a>${t.it ? `<a href="${t.it}" target="_blank" rel="noopener">Trang bán IT</a>` : ''}</p></div></section>
  <section id="flow"><h2>Mở project trên Flow</h2><p>Mỗi sản phẩm một project, chỉ làm phần này một lần. Sau đó Flow đã biết sẵn sản phẩm, bạn chỉ còn gen cảnh.</p><div class="setup">
  <div><h3>Tạo folder reference</h3><p>Bấm dấu + cạnh All media để tạo folder, đặt tên <b>reference</b>. Tải ${names.length} ảnh mẫu về máy, giải nén rồi kéo vào folder này, giữ nguyên tên file.</p>${chup('media', 'Dấu + cạnh All media và folder reference đã có đủ ảnh mẫu')}<div class="row"><button class="go" data-zip="${t.code}">Tải ảnh mẫu (.zip)</button></div></div>
  <div><h3>Lưu thông tin sản phẩm vào Memory</h3><p>Bấm bánh răng ở góc dưới bên trái, chọn Memory. Với mỗi nút bên dưới, bấm Add new, dán nội dung, ghi Title giống tên nút, rồi bấm Add reference để gắn ảnh ghi bên cạnh.</p>${chup('memory', 'Cửa sổ Settings của Flow: mục Memory, nút Add new và nút Add reference')}${t.mem.map(m => `<div class="mem">${cp(m.x, m.title)}<span>${m.img ? m.img : 'Không gắn ảnh'}</span></div>`).join('')}</div>
  <div><h3>Cài đặt cho Flow</h3><p>Bấm nút cạnh mũi tên gửi trong ô chat. Ảnh chọn Nano Banana 3, 9:16. Video chọn Omni 1.2 Flash, 9:16.</p>${chup('caidat', 'Bảng cài đặt của Flow: Image defaults và Video defaults')}</div></div></section>
  <section id="canh"><h2>Cảnh cần gen</h2><ul class="cach"><li>Mỗi cảnh mở một chat mới bằng dấu + cạnh Chats, gen cả ảnh và video của cảnh đó trong cùng chat.</li><li>Gen ảnh trước, chọn ảnh bạn ưng nhất, gắn vào chat rồi dán prompt video.</li><li>Prompt là điểm bắt đầu, bạn cứ chỉnh theo mắt mình.</li><li>Ảnh và video gen ra tự nằm ở All media, không cần chia folder.</li></ul>${chup('chat', 'Dấu + cạnh Chats để mở chat mới')}
  <h3 class="grp">Cảnh thường, ${a.length} cảnh</h3>${a.map(s => scene(t, s)).join('')}<h3 class="grp">Cảnh UGC, ${b.length} cảnh, quay kiểu điện thoại</h3>${b.map(s => scene(t, s)).join('')}</section>`;
}
/* ---------- vẽ và bắt sự kiện ---------- */
function render(keep) {
  if (!D) return; texts = [];
  const h = hash(), tab = lead() && h === 'giao' ? 'giao' : h[0] === 'k' ? 'kich' : 'task', ds = people(); if (me && me !== CHUA && !ds.includes(me)) me = '';
  $('who').innerHTML = `<option value="">Tất cả</option><option value="${CHUA}">Chưa giao</option>` + ds.map(p => `<option>${esc(p)}</option>`).join(''); $('who').value = me; $('top').hidden = false;
  $('tabs').innerHTML = [...(lead() ? [['giao', 'Phân task']] : []), ['task', 'Task'], ['kich', 'Kịch bản']].map(([i, l]) => `<a href="#${i}" ${i === tab ? 'aria-current="page"' : ''}>${l}</a>`).join(''); $('ql').hidden = !CFG.enc; $('ql').textContent = lead() ? 'Thoát quản lý' : 'Quản lý';
  const t = cur(), foc = document.activeElement?.id, y = scrollY, opened = [...main.querySelectorAll('details[open]')].map(d => d.dataset.keep);
  main.innerHTML = tab === 'giao' ? pGiao() : tab === 'kich' ? pKich() : t ? pTask(t) : pTasks();
  main.querySelectorAll('details').forEach(d => d.open = keep === true && opened.includes(d.dataset.keep));
  fill(main); banner();
  if (keep) { scrollTo(0, y); if (foc) $(foc)?.focus({ preventScroll: true }) } else { const s = hash().split('-')[2]; s && $('s-' + s) ? $('s-' + s).scrollIntoView() : scrollTo(0, 0) }
}
document.addEventListener('click', async e => {
  const z = e.target.closest('.zoom'); if (z) return z.remove();
  const l = e.target.closest('[data-to]'); if (l) { e.preventDefault(); return $(l.dataset.to).scrollIntoView() }
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.t) return copy(texts[d.t], b);
  if (d.zoom) { const v = document.createElement('button'); v.className = 'zoom'; v.setAttribute('aria-label', 'Đóng ảnh'); v.innerHTML = '<img alt="Ảnh phóng to">'; document.body.append(v); v.focus(); v.onkeydown = q => { if (q.key === 'Escape') { v.remove(); b.focus() } }; v.firstChild.src = await file(d.zoom); return }
  if (d.zip) { const t = D.tasks.find(t => t.code === d.zip); return d.moi ? zip(t, t.doi.anh, 'AnhMoi') : zip(t) }
});
main.addEventListener('change', e => {
  const x = e.target, d = x.dataset;
  if (d.done) put(d.done, { done: x.checked ? '1' : '' });
  else if (d.f) put(d.id, { [d.f]: x.value.trim() }, !!d.ve); // không vẽ lại, để không mất ô đang bấm sang
});
$('who').addEventListener('change', e => { me = e.target.value; mem.set('me', me); if (cur() || hash()[0] === 'k') location.hash = 'task'; else render() });
$('ql').addEventListener('click', () => { if (lead()) { mem.set('pw', mem.get('team', '')); return location.reload() } gate('', true) });
addEventListener('hashchange', () => render());

/* ---------- file zip ảnh mẫu, đóng gói ngay trên trình duyệt ---------- */
const TB = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n });
const crc = u => { let c = ~0; for (const x of u) c = TB[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0 };
function pack(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, u] of files) {
    const n = new TextEncoder().encode(name), c = crc(u), h = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(12, 33, true); h.setUint32(14, c, true); h.setUint32(18, u.length, true); h.setUint32(22, u.length, true); h.setUint16(26, n.length, true);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(14, 33, true); d.setUint32(16, c, true); d.setUint32(20, u.length, true); d.setUint32(24, u.length, true); d.setUint16(28, n.length, true); d.setUint32(42, off, true);
    parts.push(h, n, u); dir.push(d, n); off += 30 + n.length + u.length;
  }
  const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e], { type: 'application/zip' });
}
async function zip(t, ns = Object.keys(t.imgs), ten = 'AnhMau') {
  say('Đang gom ảnh…');
  try {
    const fs = await Promise.all(ns.map(async n => [`${n}.jpg`, new Uint8Array(await (await fetch(await file(`img/${n}.jpg`))).arrayBuffer())])), name = `${t.code}_${ten}.zip`, b = pack(fs);
    if (dl) await dl.save({ filename: name, data: b }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove() }
    say('Đã tải ảnh mẫu');
  } catch { say('Chưa tải được. Bấm vào từng ảnh rồi lưu.') }
}

/* ---------- báo có bản mới, không tự tải lại ---------- */
const BAN = document.documentElement.dataset.ban; let lanXem = 0;
async function xemBan() {
  if (!BAN || document.hidden || !$('moi').hidden || Date.now() - lanXem < 20000) return; lanXem = Date.now();
  try {
    const j = await (await fetch('ban.json?t=' + lanXem, { cache: 'no-store' })).json(); if (!j.ban || j.ban === BAN) return;
    $('moi').innerHTML = '<span>Web có bản mới.</span><button type="button">Tải lại</button>'; $('moi').hidden = false; document.body.classList.add('co-moi');
    $('moi').lastChild.onclick = async e => { e.target.textContent = 'Đang tải…'; e.target.disabled = true; try { await fetch(location.pathname, { cache: 'reload' }) } catch {} location.reload() };
  } catch {}
}
if (BAN) { xemBan(); setInterval(xemBan, 180000); addEventListener('focus', xemBan); document.addEventListener('visibilitychange', xemBan) }

/* ---------- khởi động ---------- */
let tick;
function start(d) { D = d; if (D.api) syncMsg = 'Đang tải trạng thái mới nhất…'; render(); banner(); if (D.api) { sync(); if (!tick) { tick = setInterval(() => document.hidden || sync(), 30000); addEventListener('focus', sync) } } }
function gate(msg = '', ql = false) {
  main.innerHTML = `<form class="gate"><h1>${ql ? 'Dành cho quản lý' : 'Amor1970s Footage'}</h1><label for="pw">${ql ? 'Mã quản lý' : 'Mã truy cập'}</label><input id="pw" type="password" autocomplete="current-password" required><p class="late">${msg}</p><div class="row"><button class="go">Mở trang</button>${ql ? '<button type="button" id="back">Quay lại</button>' : ''}</div></form>`;
  if (ql) $('back').onclick = () => render();
  main.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const p = $('pw').value.trim(); main.querySelector('.go').textContent = 'Đang mở…';
    try { const d = await unlock(p); if (ql && !Q) return gate('Đây là mã của team, không phải mã quản lý.', true); if (!Q) mem.set('team', p); mem.set('pw', p); if (ql) history.replaceState(null, '', '#giao'); start(d) }
    catch (x) { gate(x.message === 'pw' ? 'Mã chưa đúng.' : 'Không tải được dữ liệu. Kiểm tra mạng rồi thử lại.', ql) }
  };
  $('pw').focus();
}
(async () => {
  window.claude?.use?.('downloads').then(x => dl = x, () => {});
  if (!CFG.enc) { Q = await (await fetch('ql.json')).json(); return start(await (await fetch('data.json')).json()) }
  const p = mem.get('pw', ''); if (p) { try { return start(await unlock(p)) } catch {} } gate();
})().catch(() => { main.innerHTML = '<p class="load">Không tải được dữ liệu. Tải lại trang giúp tôi.</p>' });
}
