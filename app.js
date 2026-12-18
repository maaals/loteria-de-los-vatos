/* La Lotería de los Vatos — lógica de la app */
(() => {
  'use strict';
  const CFG = window.VATOS_CONFIG;
  const DB = (CFG.FIREBASE_URL || '').trim().replace(/\/+$/, '');
  const FECHA = new Date(CFG.FECHA_SORTEO);
  const MAX = CFG.MAX_DECIMOS;
  const LS = 'vatos-estado-v1';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const euros = (n) => n.toLocaleString('es-ES') + ' €';
  const cinco = (n) => String(n).replace(/\D/g, '').padStart(5, '0').slice(-5);

  // Premios por décimo (20 €) del Sorteo de Navidad
  const P = { gordo: 400000, segundo: 125000, tercero: 50000, cuarto: 20000, quinto: 6000, pedrea: 100,
    aprox1: 2000, aprox2: 1250, aprox3: 960, centena: 100, dosCifras: 100, reintegro: 20 };

  let estado = { decimos: {}, sorteo: null };
  let ensayo = null;          // sorteo simulado (solo en este móvil)
  let celebrado = new Set();  // décimos por los que ya se ha tirado confeti

  /* ═════════ Datos compartidos ═════════ */
  const guardaLocal = () => { try { localStorage.setItem(LS, JSON.stringify(estado)); } catch {} };
  const cargaLocal = () => { try { const e = JSON.parse(localStorage.getItem(LS)); if (e) estado = { decimos: e.decimos || {}, sorteo: e.sorteo || null }; } catch {} };

  async function api(ruta, metodo = 'GET', cuerpo) {
    const r = await fetch(`${DB}/vatos/${ruta}.json`, {
      method: metodo,
      headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    if (!r.ok) throw new Error('Error de sincronización (' + r.status + ')');
    return r.json();
  }

  async function sincroniza() {
    if (!DB) return;
    try {
      const [d, s] = await Promise.all([api('decimos'), api('sorteo')]);
      estado = { decimos: d || {}, sorteo: s || null };
      guardaLocal();
      $('#sync').textContent = 'Sincronizado · ' + new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      $('#sync').textContent = 'Sin conexión: mostrando los últimos datos guardados';
    }
    pinta();
  }

  function escuchaCambios() {
    if (!DB || !window.EventSource) return;
    let t;
    const es = new EventSource(`${DB}/vatos.json`);
    const alCambiar = () => { clearTimeout(t); t = setTimeout(sincroniza, 300); };
    es.addEventListener('put', alCambiar);
    es.addEventListener('patch', alCambiar);
  }

  async function guardaDecimo(d) {
    estado.decimos[d.id] = d; guardaLocal();
    if (DB) await api('decimos/' + d.id, 'PUT', d);
  }
  async function borraDecimo(id) {
    delete estado.decimos[id]; guardaLocal();
    if (DB) await api('decimos/' + id, 'DELETE');
  }
  async function guardaSorteo(s) {
    estado.sorteo = s; guardaLocal();
    if (DB) await api('sorteo', s ? 'PUT' : 'DELETE', s || undefined);
  }

  const lista = () => Object.values(estado.decimos).sort((a, b) => a.ts - b.ts);
  const sorteoActivo = () => ensayo || estado.sorteo;

  /* ═════════ Cálculo de premios ═════════ */
  function premioCalculado(num, s) {
    const m = s.main || {};
    const n = +num, es = (x) => x != null && x !== '' && cinco(x) === num;
    const en = (arr) => (arr || []).some(es);
    if (es(m.gordo)) return { importe: P.gordo, motivo: '¡¡EL GORDO!!' };
    if (es(m.segundo)) return { importe: P.segundo, motivo: '2º premio' };
    if (es(m.tercero)) return { importe: P.tercero, motivo: '3º premio' };
    if (en(m.cuartos)) return { importe: P.cuarto, motivo: 'Cuarto premio' };
    if (en(m.quintos)) return { importe: P.quinto, motivo: 'Quinto premio' };
    const cand = [];
    const tiene = (x) => x != null && x !== '';
    const junto = (x) => tiene(x) && Math.abs(+x - n) === 1;
    const cent = (x) => tiene(x) && Math.floor(+x / 100) === Math.floor(n / 100);
    const dos = (x) => tiene(x) && +x % 100 === n % 100;
    if (junto(m.gordo)) cand.push([P.aprox1, 'Aproximación al Gordo']);
    if (junto(m.segundo)) cand.push([P.aprox2, 'Aproximación al 2º']);
    if (junto(m.tercero)) cand.push([P.aprox3, 'Aproximación al 3º']);
    if ((s.pedrea || []).some(es)) cand.push([P.pedrea, 'Pedrea']);
    if ([m.gordo, m.segundo, m.tercero, ...(m.cuartos || [])].some(cent)) cand.push([P.centena, 'Centena']);
    if ([m.gordo, m.segundo, m.tercero].some(dos)) cand.push([P.dosCifras, 'Dos últimas cifras']);
    if (tiene(m.gordo) && +m.gordo % 10 === n % 10) cand.push([P.reintegro, 'Reintegro']);
    cand.sort((a, b) => b[0] - a[0]);
    return cand.length ? { importe: cand[0][0], motivo: cand[0][1] } : { importe: 0, motivo: '' };
  }

  // Devuelve null si aún no hay nada que decir sobre ese número
  function resultado(num) {
    const s = sorteoActivo();
    if (!s) return null;
    const calc = premioCalculado(num, s);
    const oficial = s.premios && s.premios[num];
    if (oficial != null) return { importe: +oficial, motivo: calc.importe === +oficial ? calc.motivo : 'Premio', firme: true };
    if (calc.importe > 0) return { ...calc, firme: true };
    // Sin premio conocido: solo es definitivo si el sorteo ha terminado
    return s.status >= 2 ? { importe: 0, motivo: '', firme: true } : null;
  }

  /* ═════════ Resultados oficiales (automático) ═════════ */
  const FUENTE = 'https://api.elpais.com/ws/LoteriaNavidadPremiados?n=';
  const VIAS = [
    (u) => u,
    (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    (u) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
  ];
  let viaBuena = 0;

  async function pide(n) {
    let ultimo;
    for (let k = 0; k < VIAS.length; k++) {
      const i = (viaBuena + k) % VIAS.length;
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 9000);
        const r = await fetch(VIAS[i](FUENTE + n + '&_=' + Date.now()), { signal: ctl.signal, cache: 'no-store' });
        clearTimeout(t);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const txt = await r.text();
        const json = JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
        if (json.error) throw new Error('La fuente devolvió un error');
        viaBuena = i;
        return json;
      } catch (e) { ultimo = e; }
    }
    throw ultimo || new Error('Sin respuesta');
  }

  async function compruebaOficial() {
    const res = await pide('resumen');
    const st = +res.status || 0;
    if (st === 0) return { status: 0 };
    const num = (k) => (res[k] != null && +res[k] >= 0 && res[k] !== -1 ? cinco(res[k]) : null);
    const s = {
      status: st, fuente: 'auto', updated: Date.now(),
      main: {
        gordo: num('numero1'), segundo: num('numero2'), tercero: num('numero3'),
        cuartos: [num('numero4'), num('numero5')].filter(Boolean),
        quintos: [6, 7, 8, 9, 10, 11, 12, 13].map((i) => num('numero' + i)).filter(Boolean),
      },
      pedrea: (estado.sorteo && estado.sorteo.pedrea) || [],
      premios: {},
    };
    const nums = [...new Set(lista().map((d) => d.numero))];
    await Promise.all(nums.map(async (n) => {
      try { const r = await pide(+n); if (r.premio != null) s.premios[n] = +r.premio; } catch {}
    }));
    return s;
  }

  let comprobando = false;
  async function comprobar(manual) {
    if (comprobando) return;
    comprobando = true;
    const b = $('#b-comprobar'); b.disabled = true; b.textContent = 'Comprobando…';
    try {
      if (ensayo) { ensayo = null; }
      const s = await compruebaOficial();
      if (s.status === 0) {
        if (manual) toast(Date.now() < FECHA ? 'El sorteo todavía no ha empezado. ¡Paciencia, vato!' : 'Aún no hay resultados publicados. Se volverá a intentar.');
      } else {
        await guardaSorteo(s);
        if (manual) toast('Resultados actualizados ✔');
      }
    } catch (e) {
      if (manual) toast('No se han podido consultar los resultados ahora mismo. Podéis introducirlos a mano más abajo.');
    }
    comprobando = false; b.disabled = false; b.textContent = 'Comprobar ahora';
    pinta();
  }

  function autoComprobacion() {
    const tic = () => {
      const s = estado.sorteo;
      const enVentana = Date.now() >= FECHA.getTime() && Date.now() < FECHA.getTime() + 5 * 864e5;
      const terminado = s && s.status >= 3 && s.fuente === 'auto';
      const manual = s && s.fuente === 'manual';
      if (enVentana && !terminado && !manual && !ensayo && navigator.onLine !== false) comprobar(false);
    };
    tic();
    setInterval(tic, 3 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { sincroniza(); tic(); } });
  }

  /* ═════════ Dibujo del décimo ═════════ */
  const ARTE = `<svg viewBox="0 0 120 150" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1b46"/><stop offset=".65" stop-color="#27478f"/><stop offset="1" stop-color="#e8a04a"/></linearGradient>
      <radialGradient id="halo"><stop offset="0" stop-color="#fff8d0"/><stop offset=".3" stop-color="#ffd76a" stop-opacity=".8"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="120" height="150" fill="url(#cielo)"/>
    <g fill="#fff" opacity=".9"><circle cx="14" cy="18" r=".9"/><circle cx="34" cy="40" r=".7"/><circle cx="98" cy="14" r="1"/><circle cx="106" cy="52" r=".7"/><circle cx="22" cy="66" r=".8"/><circle cx="86" cy="74" r=".6"/><circle cx="50" cy="12" r=".6"/><circle cx="10" cy="92" r=".6"/></g>
    <circle cx="70" cy="36" r="30" fill="url(#halo)"/>
    <path d="M70 8 L73 31 L96 36 L73 40 L70 100 L67 40 L44 36 L67 31 Z" fill="#fff6c8"/>
    <path d="M70 22 L76 30 L84 36 L76 41 L70 50 L64 41 L56 36 L64 30 Z" fill="#ffd76a"/>
    <path d="M0 122 Q30 100 62 116 T120 108 V150 H0 Z" fill="#3a2a5c"/>
    <path d="M0 134 Q40 116 80 130 T120 126 V150 H0 Z" fill="#1c1430"/>
    <g fill="#120c22"><path d="M48 132 V112 L70 98 L92 112 V132 Z"/><rect x="44" y="110" width="52" height="3" transform="rotate(-0.5 70 111)"/></g>
    <path d="M62 132 V120 Q70 112 78 120 V132 Z" fill="#ffcf5a"/>
    <g fill="#120c22"><circle cx="67" cy="124" r="2"/><path d="M64.5 132 Q67 124 69.500 132Z"/><circle cx="74" cy="125" r="1.8"/><path d="M71.500 132 Q74 125 76.500 132Z"/></g>
    <g fill="#120c22"><path d="M14 136 q2 -14 6 -14 q4 0 5 8 l6 -3 l1 9 Z"/><circle cx="20" cy="119" r="2.200"/><path d="M104 138 v-16 m0 0 q-8 -6 -12 0 m12 0 q8 -6 12 0 m-12 0 q-2 -9 -8 -8 m8 8 q2 -9 8 -8" stroke="#120c22" stroke-width="1.6" fill="none"/></g>
  </svg>`;

  function barras(num) {
    let x = 0; const p = [];
    const sem = (num + '7391' + num).split('').map(Number);
    sem.forEach((d, i) => {
      const w = 1 + (d % 3), g = 1 + ((d + i) % 2);
      p.push(`#1d2a4d ${x}px ${x + w}px, transparent ${x + w}px ${x + w + g}px`);
      x += w + g;
    });
    return `background: linear-gradient(90deg, ${p.join(',')}); background-size: ${x}px 100%;`;
  }

  function htmlDecimo(d, conSello = true) {
    const num = d.numero || '·····';
    const r = conSello && d.numero ? resultado(d.numero) : null;
    let clase = '', sello = '';
    if (r && r.importe > 0) { clase = ' gana'; sello = `<div class="d-stamp"><small>PREMIADO</small>${euros(r.importe)}</div>`; }
    else if (r && r.firme) { clase = ' pierde'; sello = `<div class="d-stamp">NO PREMIADO</div>`; }
    const serie = d.serie ? `Serie ${esc(d.serie)}ª` : 'Serie —';
    const frac = d.fraccion ? `Fracción ${esc(d.fraccion)}ª` : 'Fracción —';
    return `<div class="decimo${clase}" data-id="${esc(d.id || '')}">
      <div class="d-art">${ARTE}</div>
      <div class="d-body">
        <div class="d-top"><span class="logo">LOTERÍA DE LOS VATOS</span><span class="precio">20 €</span></div>
        <div class="d-sorteo">Sorteo de Navidad ${CFG.ANIO}</div>
        <div class="d-num">${esc(num)}</div>
        <div class="d-fecha">22 DE DICIEMBRE DE ${CFG.ANIO}</div>
        <div class="d-foot"><div class="d-serie">${serie}<br>${frac}</div><div class="d-bar" style="${barras(d.numero || '00000')}"></div></div>
      </div>
      <div class="d-owner">${esc(d.nombre || 'Tu nombre')}</div>
      ${sello}
    </div>`;
  }

  /* ═════════ Pintar pantallas ═════════ */
  function pinta() {
    const ds = lista();
    // Billete
    let h = ds.slice(0, MAX).map((d) => `<div>${htmlDecimo(d)}</div>`).join('');
    for (let i = ds.length; i < MAX; i++) h += `<button class="hueco" data-subir><span><b>＋</b>DÉCIMO LIBRE</span></button>`;
    $('#hoja').innerHTML = h;
    $('#billete-info').textContent = `${Math.min(ds.length, MAX)} / ${MAX} décimos`;

    // Marcador
    const s = sorteoActivo();
    const res = ds.map((d) => ({ d, r: resultado(d.numero) }));
    const total = res.reduce((a, x) => a + (x.r ? x.r.importe : 0), 0);
    const m = $('#marcador');
    if (s && ds.length) {
      m.hidden = false;
      const pref = ensayo ? '🎬 ENSAYO · ' : '';
      if (total > 0) { m.className = 'marcador'; m.innerHTML = `${pref}¡Los vatos llevan ganados<big>${euros(total)}</big>`; }
      else { m.className = 'marcador nada'; m.innerHTML = pref + (s.status >= 2 ? 'Este año no ha tocado nada… ¡salud, que es lo importante! 🥂' : 'Sorteo en marcha: de momento nada, pero queda bombo 🤞'); }
    } else m.hidden = true;

    // Sorteo: estado
    const e = $('#estado');
    e.className = 'estado' + (ensayo ? ' ensayo' : '');
    if (ensayo) e.innerHTML = '<b>🎬 Ensayo general.</b> Estos resultados son inventados para probar la app. Pulsa «Comprobar ahora» o «Terminar ensayo» para volver a la realidad.';
    else if (!s) e.innerHTML = Date.now() < FECHA
      ? `El sorteo es el <b>22 de diciembre a las 9:00</b>. Ese día la app comprobará sola vuestros décimos cada pocos minutos mientras la tengáis abierta.`
      : `Buscando resultados… Si tarda, pulsa <b>Comprobar ahora</b> o introducid los premios a mano.`;
    else {
      const txt = { 1: 'Sorteo <b>en directo</b>: los premios van saliendo.', 2: 'Sorteo terminado. Resultados <b>provisionales</b>.', 3: 'Sorteo terminado. Lista oficial publicada.', 4: 'Sorteo terminado. <b>Resultados oficiales</b>.' }[s.status] || '';
      const cuando = s.updated ? new Date(s.updated).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      e.innerHTML = `${txt}<br><small>${s.fuente === 'manual' ? 'Premios introducidos a mano' : 'Comprobación automática'} · ${cuando}. Verificad siempre los premios en una administración o en la lista oficial.</small>`;
    }
    $('#b-ensayo').textContent = ensayo ? '⏹ Terminar ensayo' : '🎬 Ensayo general (simular sorteo)';

    // Sorteo: bolas principales
    const mm = (s && s.main) || {};
    const bola = (t, v, g) => `<div class="bola${g ? ' g' : ''}"><small>${t}</small><b>${v ? esc(v) : '?????'}</b></div>`;
    $('#premios-gordos').innerHTML = bola('El Gordo · 400.000 €', mm.gordo, 1) + bola('2º · 125.000 €', mm.segundo) + bola('3º · 50.000 €', mm.tercero)
      + bola('4º · 20.000 €', (mm.cuartos || [])[0]);

    // Sorteo: lista
    $('#lista').innerHTML = ds.length ? res.map(({ d, r }) => {
      let rr = '<span class="r">Pendiente</span>', c = '';
      if (r && r.importe > 0) { c = ' gana'; rr = `<span class="r">${euros(r.importe)}<small>${esc(r.motivo)}</small></span>`; }
      else if (r) rr = '<span class="r">Nada 😢</span>';
      return `<div class="linea${c}" data-id="${esc(d.id)}"><span class="n">${esc(d.numero)}</span><span class="q">${esc(d.nombre)}</span>${rr}</div>`;
    }).join('') : '<p class="vacio">Todavía no hay décimos. ¡Sube el tuyo!</p>';

    // Confeti para premios nuevos
    const nuevos = res.filter((x) => x.r && x.r.importe > 0 && !celebrado.has(x.d.id + ':' + x.r.importe));
    if (nuevos.length) {
      nuevos.forEach((x) => celebrado.add(x.d.id + ':' + x.r.importe));
      confeti(Math.max(...nuevos.map((x) => x.r.importe)) >= 1000 ? 260 : 120);
      if (navigator.vibrate) navigator.vibrate([80, 40, 160]);
    }
  }

  function cuentaAtras() {
    const el = $('#cuenta');
    const tic = () => {
      const f = FECHA - Date.now();
      const s = estado.sorteo;
      if (f <= 0) {
        el.innerHTML = s && s.status >= 2
          ? '<span class="mensaje">Sorteo celebrado</span>'
          : '<span class="mensaje pulso">🔴 ¡El sorteo está en marcha!</span>';
        return;
      }
      const d = Math.floor(f / 864e5), h = Math.floor(f / 36e5) % 24, m = Math.floor(f / 6e4) % 60, sg = Math.floor(f / 1e3) % 60;
      const c = (v, t) => `<div class="caja"><b>${String(v).padStart(2, '0')}</b><small>${t}</small></div>`;
      el.innerHTML = c(d, 'días') + c(h, 'horas') + c(m, 'min') + c(sg, 'seg');
    };
    tic(); setInterval(tic, 1000);
  }

  /* ═════════ Navegación, modal y avisos ═════════ */
  function ir(v) {
    document.querySelectorAll('.vista').forEach((x) => x.classList.toggle('activa', x.id === 'v-' + v));
    document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('activa', b.dataset.v === v));
    window.scrollTo({ top: 0 });
  }

  let tToast;
  function toast(msg) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div'); t.id = 'toast';
      t.style.cssText = 'position:fixed;z-index:70;left:50%;bottom:110px;transform:translateX(-50%);max-width:88vw;background:#fff;color:#1d2a4d;font-weight:600;font-size:14px;padding:12px 18px;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.5);text-align:center;transition:opacity .3s;pointer-events:none';
      document.body.appendChild(t);
    }
    t.textContent = msg; t.style.opacity = 1;
    clearTimeout(tToast); tToast = setTimeout(() => (t.style.opacity = 0), 3800);
  }

  function abre(id) {
    const d = estado.decimos[id]; if (!d) return;
    const r = resultado(d.numero);
    let txt = 'A la espera del sorteo del 22 de diciembre. 🤞';
    if (r && r.importe > 0) txt = `<big>${euros(r.importe)}</big>${esc(r.motivo)} · premio por décimo`;
    else if (r) txt = 'Este décimo no ha sido premiado. Otro año será.';
    else if (sorteoActivo()) txt = 'Todavía sin premio… pero el sorteo sigue. 🤞';
    $('#modal-cont').innerHTML = `
      <div class="grande" id="grande">${htmlDecimo(d)}</div>
      <div class="ficha"><b>${esc(d.nombre)}</b> juega el <b>${esc(d.numero)}</b><br>${txt}
        ${d.foto ? `<img src="${esc(d.foto)}" alt="Foto del décimo de ${esc(d.nombre)}">` : ''}</div>
      <button class="btn fino" id="m-compartir">Compartir</button>
      <button class="btn peligro" id="m-borrar">Quitar este décimo del billete</button>`;
    $('#modal').hidden = false;
    $('#m-borrar').onclick = async () => {
      if (!confirm(`¿Quitar el décimo ${d.numero} de ${d.nombre}?`)) return;
      try { await borraDecimo(id); } catch (e) { toast(e.message); }
      $('#modal').hidden = true; pinta();
    };
    $('#m-compartir').onclick = () => {
      const t = `🎟️ ${d.nombre} juega el ${d.numero} en La Lotería de los Vatos` + (r && r.importe ? ` y ha ganado ${euros(r.importe)} 🤑` : '');
      if (navigator.share) navigator.share({ title: 'La Lotería de los Vatos', text: t, url: location.href }).catch(() => {});
      else navigator.clipboard?.writeText(t + ' ' + location.href).then(() => toast('Copiado al portapapeles'));
    };
    // Inclinación 3D al mover el dedo
    const g = $('#grande');
    g.onpointermove = (ev) => {
      const b = g.getBoundingClientRect();
      const x = (ev.clientX - b.left) / b.width - .5, y = (ev.clientY - b.top) / b.height - .5;
      g.style.transform = `perspective(700px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg)`;
    };
    g.onpointerleave = () => (g.style.transform = '');
  }

  /* ═════════ Formulario de subida ═════════ */
  let fotoData = '';
  function previa() {
    $('#previa').innerHTML = htmlDecimo({
      nombre: $('#f-nombre').value.trim(), numero: $('#f-numero').value.padEnd(5, '·'),
      serie: $('#f-serie').value, fraccion: $('#f-fraccion').value,
    }, false);
  }

  function reduceFoto(file) {
    return new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        ok(c.toDataURL('image/jpeg', .68));
      };
      img.onerror = mal;
      img.src = URL.createObjectURL(file);
    });
  }

  function iniciaFormulario() {
    const soloCifras = (el) => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, ''); previa(); });
    ['#f-numero', '#f-serie', '#f-fraccion'].forEach((s) => soloCifras($(s)));
    $('#f-nombre').addEventListener('input', previa);
    $('#f-nombre').value = localStorage.getItem('vatos-nombre') || '';
    $('#f-foto').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { fotoData = await reduceFoto(f); $('#foto-txt').textContent = '✅ Foto añadida (toca para cambiarla)'; }
      catch { toast('No se ha podido leer la foto'); }
    });
    $('#form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#f-error'); err.textContent = '';
      const nombre = $('#f-nombre').value.trim(), numero = $('#f-numero').value;
      if (!nombre) return (err.textContent = 'Pon tu nombre, vato.');
      if (!/^\d{5}$/.test(numero)) return (err.textContent = 'El número tiene que tener 5 cifras (con los ceros de delante).');
      if (lista().length >= MAX) return (err.textContent = `El billete ya está completo (${MAX} décimos).`);
      if (lista().some((d) => d.numero === numero && d.nombre.toLowerCase() === nombre.toLowerCase())) return (err.textContent = 'Ese décimo ya está en el billete.');
      const d = { id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre, numero, ts: Date.now() };
      if ($('#f-serie').value) d.serie = $('#f-serie').value;
      if ($('#f-fraccion').value) d.fraccion = $('#f-fraccion').value;
      if (fotoData) d.foto = fotoData;
      const b = e.submitter || $('#form button[type=submit]'); b.disabled = true;
      try {
        await guardaDecimo(d);
        toast(`¡Décimo ${numero} añadido! Suerte, ${nombre} 🍀`);
      } catch (ex) { toast('Guardado en este móvil, pero no se ha podido sincronizar: ' + ex.message); }
      b.disabled = false;
      localStorage.setItem('vatos-nombre', nombre);
      $('#f-numero').value = ''; $('#f-serie').value = ''; $('#f-fraccion').value = ''; $('#f-foto').value = '';
      fotoData = ''; $('#foto-txt').textContent = '📷 Añadir foto del décimo real (opcional)';
      previa(); pinta(); ir('billete'); confeti(50);
    });
    previa();
  }

  /* ═════════ Premios a mano y ensayo ═════════ */
  function iniciaManual() {
    const f = $('#form-manual');
    const trozos = (v) => (v.match(/\d{1,5}/g) || []).map(cinco);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const uno = (x) => (trozos(x)[0] || null);
      const s = {
        status: 2, fuente: 'manual', updated: Date.now(),
        main: { gordo: uno(v.gordo), segundo: uno(v.segundo), tercero: uno(v.tercero), cuartos: trozos(v.cuartos), quintos: trozos(v.quintos) },
        pedrea: trozos(v.pedrea),
      };
      if (!s.main.gordo && !s.main.segundo && !s.main.tercero && !s.main.cuartos.length && !s.main.quintos.length && !s.pedrea.length)
        return toast('Escribe al menos un número premiado');
      ensayo = null;
      try { await guardaSorteo(s); toast('Premios guardados ✔'); } catch (ex) { toast(ex.message); }
      pinta();
    });
    $('#b-borrar-sorteo').addEventListener('click', async () => {
      if (!confirm('¿Borrar los resultados guardados para todos?')) return;
      try { await guardaSorteo(null); } catch (ex) { toast(ex.message); }
      celebrado = new Set(); pinta();
    });
    $('#b-ensayo').addEventListener('click', () => {
      if (ensayo) { ensayo = null; celebrado = new Set(); pinta(); return; }
      const ds = lista();
      if (!ds.length) return toast('Sube algún décimo primero para poder ensayar');
      const azar = () => cinco(Math.floor(Math.random() * 100000));
      const suerte = ds[Math.floor(Math.random() * ds.length)].numero;
      const otro = ds[Math.floor(Math.random() * ds.length)].numero;
      ensayo = {
        status: 2, fuente: 'ensayo', updated: Date.now(),
        main: { gordo: suerte, segundo: azar(), tercero: azar(), cuartos: [azar(), azar()], quintos: Array.from({ length: 8 }, azar) },
        pedrea: otro !== suerte ? [otro] : [],
      };
      celebrado = new Set(); pinta(); ir('billete');
    });
  }

  /* ═════════ Nieve y confeti ═════════ */
  function nieve() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('#nieve'), x = c.getContext('2d'); let W, H;
    const ajusta = () => { W = c.width = innerWidth; H = c.height = innerHeight; };
    ajusta(); addEventListener('resize', ajusta);
    const copos = Array.from({ length: 55 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 2 + .6, v: Math.random() * .0009 + .0004, f: Math.random() * 6 }));
    (function paso(t) {
      x.clearRect(0, 0, W, H);
      for (const p of copos) {
        p.y += p.v; if (p.y > 1.02) { p.y = -.02; p.x = Math.random(); }
        x.globalAlpha = .25 + p.r / 5;
        x.fillStyle = p.r > 2.1 ? '#f3c95b' : '#fff';
        x.beginPath(); x.arc((p.x + Math.sin(t / 1800 + p.f) * .012) * W, p.y * H, p.r, 0, 7); x.fill();
      }
      requestAnimationFrame(paso);
    })(0);
  }

  function confeti(n = 150) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('#confeti'), x = c.getContext('2d');
    c.width = innerWidth; c.height = innerHeight;
    const col = ['#f3c95b', '#fff1b5', '#c8102e', '#ffffff', '#1f7a4d', '#b8862b'];
    const ps = Array.from({ length: n }, () => ({
      x: c.width / 2 + (Math.random() - .5) * 80, y: c.height * .35,
      vx: (Math.random() - .5) * 16, vy: -Math.random() * 16 - 4,
      s: Math.random() * 7 + 4, a: Math.random() * 6, c: col[Math.floor(Math.random() * col.length)],
    }));
    let vivo = 0;
    (function paso() {
      x.clearRect(0, 0, c.width, c.height);
      for (const p of ps) {
        p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += .2;
        x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c;
        x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore();
      }
      if (++vivo < 190) requestAnimationFrame(paso); else x.clearRect(0, 0, c.width, c.height);
    })();
  }

  /* ═════════ Arranque ═════════ */
  function arranca() {
    document.querySelectorAll('.js-anio').forEach((e) => (e.textContent = CFG.ANIO));
    cargaLocal();
    if (!DB) {
      const a = $('#aviso'); a.hidden = false;
      a.textContent = 'Modo local: los décimos solo se guardan en este móvil. Falta conectar la base de datos compartida (ver README).';
      $('#sync').textContent = 'Modo local (sin sincronizar)';
    }
    document.querySelector('.nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ir(b.dataset.v); });
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-subir]')) return ir('subir');
      if (e.target.closest('[data-cerrar]')) return ($('#modal').hidden = true);
      const el = e.target.closest('#hoja .decimo, .linea');
      if (el && el.dataset.id) abre(el.dataset.id);
    });
    $('#b-comprobar').addEventListener('click', () => comprobar(true));
    iniciaFormulario(); iniciaManual(); cuentaAtras(); nieve(); pinta();
    sincroniza().then(autoComprobacion);
    escuchaCambios();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  arranca();
})();
