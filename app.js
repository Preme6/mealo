"use strict";
// app.js – Mealo Klick-Prototyp
// Ablauf: splash → login → setup (8 Schritte) → home → dish → plan → list
// Alles liegt im Speicher (kein Backend). Rendern = HTML-Strings,
// Klicks laufen zentral über data-a="aktion" data-v="wert" in act().

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const ONE = 'Einzeln'; // Pseudo-Tag für einzelne Gerichte außerhalb der Woche
const GROUP_LABEL = { familie: 'Familie', single: 'Nur ich', athlet: 'Training' };
const CATS = ['Obst & Gemüse', 'Fleisch & Fisch', 'Kühlregal', 'Brot & Backwaren', 'Trocken & Konserven', 'Tiefkühl', 'Getränke'];
const DEFAULT_BUDGET = { single: 45, familie: 120, athlet: 65 };
const SLOTS = ['Heute 18–20 Uhr', 'Morgen 08–10 Uhr', 'Morgen 18–20 Uhr'];
const MEAT = ['schwein', 'rind', 'lamm', 'gefluegel'], SEA = ['fisch', 'krebs', 'weich'];

const DIETS = [['alles', 'Alles'], ['vegetarisch', 'Vegetarisch'], ['vegan', 'Vegan'], ['pescetarisch', 'Pescetarisch'], ['keto', 'Keto'],
  ['halal', 'Halal'], ['ohne_schwein', 'Ohne Schwein'], ['ohne_rind', 'Ohne Rind'], ['ohne_lamm', 'Ohne Lamm'], ['ohne_saat', 'Ohne Saatenöle']];
const QUICK = ['Fisch', 'Meeresfrüchte', 'Oliven', 'Gurken', 'Zwiebeln', 'Knoblauch', 'Pilze', 'Koriander', 'Paprika', 'Tomaten', 'Ingwer', 'Avocado'];
const GOALS = [['lowcarb', 'Low Carb'], ['lowfat', 'Wenig Fett'], ['lowsugar', 'Weniger Zucker'], ['protein', 'High Protein'],
  ['kalarm', 'Kalorienarm'], ['schnell', 'Schnell (unter 20 Min)'], ['guenstig', 'Günstig']];
const GOAL_LABEL = Object.fromEntries(GOALS);

// Halal: Wer "Halal" wählt, sieht bei jedem Fleisch (Rind, Lamm, Geflügel) "Halal-" vor dem Namen –
// in Einkaufsliste, Rezept und Zutaten. Ohne Halal-Auswahl bleibt alles wie bisher.
// TODO: Halal-Fleisch ist oft teurer → Preise später eigene Halal-Preise geben.
const HALAL_MEAT = ['rind', 'lamm', 'gefluegel'];
Object.values(ING).forEach(i => {
  if (!i.kd.some(x => HALAL_MEAT.includes(x)) || i.kd.includes('schwein')) return;
  const base = i.n;
  Object.defineProperty(i, 'n', { get: () => (state.setup.diet.includes('halal') ? 'Halal-' : '') + base, enumerable: true });
});

// Preise je Laden: Aldi/Lidl = Discounter-Preis (ing()), REWE/Edeka = Supermarkt-Preis (PRICE_S in data.js).
// Alles Richtpreise (Stand Dez. 2026) – exakte Preise kommen später direkt von den Märkten.
const STORES = [['aldi', 'Aldi'], ['lidl', 'Lidl'], ['rewe', 'REWE'], ['edeka', 'Edeka']];
const SUPERMARKT = ['rewe', 'edeka'];
const PRICE_NOTE = 'Richtpreise, Stand Dez. 2026 – im Markt kann es abweichen, Angebote nicht eingerechnet. Lidl wird wie Aldi gerechnet, Edeka wie REWE.';
Object.values(ING).forEach(i => {
  const pd = i.price;
  Object.defineProperty(i, 'price', { get: () => (SUPERMARKT.includes(state.setup.store) && i.ps ? i.ps : pd), enumerable: true });
});
const storeName = () => STORES.find(x => x[0] === state.setup.store)[1];

// ---------------------------------------------------------------- State
const state = {
  cookI: 0, timers: [], tmOpen: null, tmSeq: 0, lock: null,
  screen: 'splash',
  anim: true,
  setup: {
    step: 0, page: null, who: 'single', people: 4, budget: 45, days: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
    diet: [],              // leer = "Alles"
    store: 'aldi',         // Preisbasis: aldi | lidl | rewe | edeka
    allergy: 'nein', allergens: [],
    dislikes: [],          // Suchwörter in Kleinbuchstaben, z.B. 'zwiebeln'
    goals: [],
    meals: ['abend'],      // Mahlzeiten pro Tag: fruehstueck, mittag, abend, snack (Standard wie bisher: nur Abend)
    basics: false,         // Basics (Milch, Brot, Eier, Obst, Wasser) mit auf die Liste
    tools: ['herd', 'backofen', 'airfryer', 'mikrowelle', 'mixer', 'wasserkocher']
  },
  mode: 'liefern',      // 'selbst' = Checkliste zum Selber-Einkaufen, 'liefern' = Warenkorb + Bestellung (gespeichert in localStorage)
  filter: 'alle',
  cuisine: 'alle',      // Filter "Küche" auf der Startseite (zeigt Gerichte aus allen Profilen)
  pantry: false,        // "Vorrat mitrechnen" (Salz, Öl ...) im Portionspreis
  listDishes: [],       // direkt "Auf die Liste" gesetzte Gerichte (gleiches Format wie Plan-Einträge)
  plan: [],             // Einträge: {id, day, dishId, variant, portions, off:[], on:[]}
  nextId: 1,
  draft: null,          // Konfiguration, die gerade auf der Gericht-Seite bearbeitet wird
  editing: null,        // Plan-Eintrag-ID, falls aus dem Plan geöffnet
  shopOff: {},          // Zutaten, die der Nutzer aus dem Warenkorb nimmt (hat er schon)
  shopPantry: {},       // Vorrats-Zutaten, die doch gekauft werden
  sheet: null,
  slot: 0,
  orderDone: false,
  orderNo: ''
};

// ---------------------------------------------------------------- Helfer
const app = document.getElementById('app');
const eur = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const ca = n => 'ca. ' + eur(n);   // Richtpreis-Anzeige
// TikTok: am Handy direkt die App mit Suchwort (am iPhone getestet, Test A), am Laptop die Website.
// Bewusst ein normaler Link ohne Weiterleitung – sonst springt Safari während der Abfrage "In TikTok öffnen?" zur Website.
const IS_PHONE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const ttLink = q => IS_PHONE ? 'snssdk1233://search?keyword=' + encodeURIComponent(q) : 'https://www.tiktok.com/search?q=' + encodeURIComponent(q);
const APP_VERSION = 29;   // bei jedem Update zusammen mit ?v= in index.html erhöhen
const num = n => Math.round(n).toLocaleString('de-DE');
const dishOf = id => DISHES.find(d => d.id === id);
const clone = o => JSON.parse(JSON.stringify(o));
const who = () => state.setup.who || 'familie';
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };

// Menge schön ausgeben: 5er-Schritte bei g/ml, Brüche bei Stück
function fmtQty(q, u) {
  if (u === 'g' || u === 'ml') {
    const r = q < 20 ? Math.round(q * 2) / 2 : Math.round(q / 5) * 5;
    if (r >= 1000) return (r / 1000).toLocaleString('de-DE', { maximumFractionDigits: 2 }) + (u === 'g' ? ' kg' : ' l');
    return r.toLocaleString('de-DE') + ' ' + u;
  }
  const r = Math.max(0.25, Math.round(q * 4) / 4), w = Math.floor(r);
  const f = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[r - w];
  const unit = u === 'Zehe' ? (r > 1 ? 'Zehen' : 'Zehe') : 'Stk';
  return (w ? w : '') + f + ' ' + unit;
}

// ---------------------------------------------------------------- Regeln (Ernährung, Allergien, Abneigungen)
let rKey = '', rCache = null, resCache = {};
function R() {
  const s = state.setup;
  const key = JSON.stringify([s.diet, s.allergy, s.allergens, s.dislikes]);
  if (key !== rKey) {
    rKey = key; resCache = {};
    const kinds = new Set(), al = new Set();
    let carb = false, saat = false;
    const ADD = {
      vegetarisch: MEAT.concat(SEA), vegan: MEAT.concat(SEA, ['ei', 'milch', 'honig']), pescetarisch: MEAT,
      halal: ['schwein', 'alk'], ohne_schwein: ['schwein'], ohne_rind: ['rind'], ohne_lamm: ['lamm']
    };
    s.diet.forEach(d => { (ADD[d] || []).forEach(x => kinds.add(x)); if (d === 'keto') carb = true; if (d === 'ohne_saat') saat = true; });
    if (s.allergy === 'ja') s.allergens.forEach(a => al.add(a));
    rCache = { kinds, al, carb, saat, dis: s.dislikes.slice() };
  }
  return rCache;
}

// Einfache Wortstämme, damit "Gurken" auch "Salatgurke/Gurke" findet
const stem = w => w.toLowerCase().trim().replace(/(en|n|e|s)$/, '');
function matches(k, tok) {
  const i = ING[k];
  if (tok === 'fisch') return i.kd.includes('fisch');
  if (tok === 'meeresfrüchte') return i.kd.includes('krebs') || i.kd.includes('weich');
  const t = tok.split(/\s+/).filter(Boolean).map(stem);
  return t.length > 0 && t.every(x => x.length > 1 && i.w.some(w => stem(w) === x));
}
// '' = ok, 'rule' = Allergie/Ernährung verletzt, 'dislike' = mag der Nutzer nicht
function reason(k) {
  const i = ING[k], r = R();
  if (i.al.some(a => r.al.has(a)) || i.kd.some(x => r.kinds.has(x)) || (r.carb && i.carb) || (r.saat && i.saat)) return 'rule';
  if (r.dis.some(t => matches(k, t))) return 'dislike';
  return '';
}
// Eine Zeile prüfen: ok / weglassen / tauschen / Gericht unmöglich
function fixLine(k, q, opt) {
  const why = reason(k);
  if (!why) return { ok: true, use: k, q };
  if (why === 'dislike' && opt) return { drop: true };            // Abneigung + weglassbar → einfach weg
  for (const a of ING[k].alt || []) {                             // sonst Ersatz suchen (z.B. Hähnchen → Pute/Rind/Tofu)
    const ak = Array.isArray(a) ? a[0] : a, f = Array.isArray(a) ? a[1] : 1;
    if (!reason(ak)) return { ok: true, use: ak, q: q * f };
  }
  if (opt) return { drop: true };
  return { ok: false };                                           // nicht lösbar → Gericht wird nicht gezeigt
}
// Gericht + Variante für diesen Nutzer auflösen (gecacht)
function resolve(d, vid) {
  R();
  const key = d.id + '|' + vid;
  if (resCache[key]) return resCache[key];
  const v = d.variants ? d.variants.find(x => x.id === vid) : null;
  const out = { ok: true, lines: [], omitted: [], swaps: [], extras: [], variant: v };
  for (const [k, q, f] of d.base.concat(v ? v.ing : [])) {
    const opt = f === 'opt', x = fixLine(k, q, opt);
    if (x.drop) { out.omitted.push(k); continue; }
    if (!x.ok) { out.ok = false; break; }
    out.lines.push({ k, use: x.use, q: x.q, opt, extra: false });
    if (x.use !== k) out.swaps.push([k, x.use]);
  }
  // Extras: nur anbieten, was keine Regel verletzt
  out.extras = d.extras.filter(a => !reason(a[0])).map(a => ({ k: a[0], use: a[0], q: a[1], opt: true, extra: true }));
  resCache[key] = out;
  return out;
}
const okVariants = d => d.variants ? d.variants.filter(v => resolve(d, v.id).ok) : (resolve(d, null).ok ? [null] : []);
const toolsOk = d => d.eq.some(set => set.every(t => state.setup.tools.includes(t)));
const avail = d => toolsOk(d) && okVariants(d).length > 0;
const timeOf = (d, vid) => { const v = d.variants ? d.variants.find(x => x.id === vid) : null; return v ? v.time : d.time; };
const minTime = d => Math.min(...okVariants(d).map(v => timeOf(d, v ? v.id : null)));
const variantOf = (d, cfg) => d.variants ? d.variants.find(v => v.id === cfg.variant) : null;
function entryName(e) { const d = dishOf(e.dishId), v = variantOf(d, e); return d.name + (v ? ' ' + v.name : ''); }

// ---------------------------------------------------------------- Rechenlogik
// Aktive Zeilen = aufgelöste Basis minus vom Nutzer abgewählt, plus gewählte Extras
function activeLines(d, cfg) {
  const res = resolve(d, cfg.variant);
  return res.lines.filter(l => !cfg.off.includes(l.k)).concat(res.extras.filter(l => cfg.on.includes(l.k)));
}
// Anteilspreis pro Portion (Packpreis anteilig); Vorrat zählt nur, wenn aktiviert
function lineCost(l) {
  const i = ING[l.use];
  return (i.pantry && !state.pantry) ? 0 : i.price * l.q / i.pack;
}
function calc(d, cfg) {
  let cost = 0, prot = 0, kcal = 0;
  activeLines(d, cfg).forEach(l => {
    const i = ING[l.use];
    cost += lineCost(l); prot += i.prot * l.q / i.per; kcal += i.kcal * l.q / i.per;
  });
  return { cost, prot, kcal, total: cost * cfg.portions };
}
// Abgeleitete Tags eines Gerichts (Ernährung, Allergene, Ziele)
function info(d, cfg) {
  const lines = activeLines(d, cfg), c = calc(d, cfg), kd = new Set(), al = new Set();
  lines.forEach(l => { ING[l.use].kd.forEach(x => kd.add(x)); ING[l.use].al.forEach(a => al.add(a)); });
  const meat = MEAT.some(x => kd.has(x)), fish = SEA.some(x => kd.has(x));
  const diet = meat ? 'Fleisch' : fish ? 'Fisch' : (kd.has('ei') || kd.has('milch') || kd.has('honig')) ? 'Vegetarisch' : 'Vegan';
  const goals = [];
  if (!lines.some(l => ING[l.use].carb)) goals.push('lowcarb');
  if (c.prot >= 30) goals.push('protein');
  if (c.kcal <= 550) goals.push('kalarm');
  if (minTime(d) <= 20) goals.push('schnell');
  if (c.cost <= 2.2) goals.push('guenstig');
  (d.goals || []).forEach(g => goals.push(g));
  return { diet, meat, fish, al: [...al], goals, c };
}

function defaultConfig(d) {
  const ok = okVariants(d);
  return { dishId: d.id, variant: ok.length && ok[0] ? ok[0].id : null, portions: who() === 'familie' ? state.setup.people : 1, off: [], on: [] };
}

// ---------------------------------------------------------------- Wochenplan
const MEAL_ORDER = ['fruehstueck', 'mittag', 'snack', 'abend'];
const sortedPlan = () => state.plan.slice().sort((a, b) => (DAYS.indexOf(a.day) + 1 || 99) - (DAYS.indexOf(b.day) + 1 || 99) || MEAL_ORDER.indexOf(mealOf(a)) - MEAL_ORDER.indexOf(mealOf(b)) || a.id - b.id);

function swapEntry(e, dishId) {
  const cfg = defaultConfig(dishOf(dishId));
  Object.assign(e, { dishId, variant: cfg.variant, off: [], on: [] });
}

// Plan aus den Setup-Antworten bauen: nur passende Gerichte, bewerten, auf Tage verteilen, Budget prüfen
// Welche Gerichte passen zu einer Mahlzeit? Frühstück/Snack: eigene Gerichte; Mittag/Abend: Hauptgerichte des Profils
function mealPool(meal) {
  const s = state.setup;
  if (meal === 'fruehstueck' || meal === 'snack') return DISHES.filter(d => d.meal === meal && avail(d));
  let pool = DISHES.filter(d => d.group === s.who && !d.meal && avail(d));
  if (!pool.length) pool = DISHES.filter(d => d.group !== 'trend' && !d.meal && avail(d)); // Notlösung: auch andere Profile
  return pool;
}
const mealOf = e => e.meal || 'abend';
const slotFor = d => d.meal || 'abend';
function ranked(meal, shuffle) {
  const s = state.setup, info0 = mealPool(meal).map(d => { const cfg = defaultConfig(d); return { d, cfg, i: info(d, cfg) }; });
  if (!info0.length) return info0;
  const costs = info0.map(x => x.i.c.cost), mn = Math.min(...costs), mx = Math.max(...costs);
  info0.forEach((x, n) => {
    let sc = shuffle ? Math.random() * 1.5 : 0;
    s.goals.forEach(g => { if (x.i.goals.includes(g)) sc += 2; });   // jedes erfüllte Ziel zählt
    sc += mx === mn ? 0 : (1 - (costs[n] - mn) / (mx - mn)) * 0.3;   // bei Gleichstand: lieber günstig
    x.score = sc - n * 0.001;
  });
  return info0.sort((a, b) => b.score - a.score);
}
// Einträge für eine Mahlzeit über alle gewählten Tage; Mittag und Abend teilen sich die Hauptgerichte (keine Doppelten)
function genMeal(meal, shuffle, offset) {
  const days = DAYS.filter(d => state.setup.days.includes(d)), r = ranked(meal, shuffle);
  if (!r.length) return [];
  return days.map((day, n) => Object.assign({ id: state.nextId++, day, meal }, clone(r[(n + (offset || 0)) % r.length].cfg)));
}
function buildPlan(shuffle) {
  const s = state.setup, meals = MEALS.map(m => m[0]).filter(m => s.meals.includes(m));
  const nDays = DAYS.filter(d => s.days.includes(d)).length;
  state.plan = [];
  meals.forEach(m => { state.plan = state.plan.concat(genMeal(m, shuffle, m === 'mittag' && meals.includes('abend') ? nDays : 0)); });
  fitBudget();
}
// Budget: teuerstes Gericht so lange durch das günstigste derselben Mahlzeit ersetzen, bis es passt
function fitBudget() {
  const s = state.setup;
  for (let n = 0; n < 40 && shopping(true).total > s.budget; n++) {
    const byCost = state.plan.slice().sort((a, b) => calc(dishOf(b.dishId), b).total - calc(dishOf(a.dishId), a).total);
    let done = false;
    for (const cand of byCost) {
      // günstigere Alternative derselben Mahlzeit; nicht schon am selben Tag, möglichst selten im Plan
      const curCost = calc(dishOf(cand.dishId), defaultConfig(dishOf(cand.dishId))).cost;
      const sameDay = new Set(state.plan.filter(e => e.day === cand.day && e !== cand).map(e => e.dishId));
      const uses = id => state.plan.filter(e => e.dishId === id).length;
      const alt = ranked(mealOf(cand)).filter(x => x.i.c.cost < curCost - 0.01 && !sameDay.has(x.d.id))
        .sort((a, b) => uses(a.d.id) - uses(b.d.id) || a.i.c.cost - b.i.c.cost)[0];
      if (alt) { swapEntry(cand, alt.d.id); done = true; break; }
    }
    if (!done) break;
  }
}
// Vorschlag: eine Mahlzeit zum bestehenden Plan dazunehmen, ohne die übrigen Einträge anzufassen
function addMeal(meal) {
  const s = state.setup;
  if (!s.meals.includes(meal)) s.meals.push(meal);
  state.plan = state.plan.filter(e => mealOf(e) !== meal);
  const used = new Set(state.plan.map(e => e.dishId));
  let add = genMeal(meal, false);
  if (meal === 'mittag' || meal === 'abend') {   // möglichst andere Hauptgerichte als schon im Plan
    const r = ranked(meal).filter(x => !used.has(x.d.id));
    if (r.length) add = add.map((e, n) => Object.assign(e, clone(r[n % r.length].cfg), { id: e.id, day: e.day, meal }));
  }
  state.plan = state.plan.concat(add);
}

// ---------------------------------------------------------------- Einkaufsliste
// Alle Plan-Einträge zusammenführen (nach tatsächlich genutzter Zutat), auf echte Packungen aufrunden.
// Weggelassene Zutaten kommen gar nicht erst vor → Liste und Preis passen sich an.
function shopping(planOnly) {
  const need = {};
  (planOnly ? state.plan : state.plan.concat(state.listDishes)).forEach(e => activeLines(dishOf(e.dishId), e).forEach(l => { need[l.use] = (need[l.use] || 0) + l.q * e.portions; }));
  if (state.setup.basics) {   // Basics pro Person und Woche
    const n = who() === 'familie' ? state.setup.people : 1;
    BASICS.forEach(([k, q]) => { need[k] = (need[k] || 0) + q * n; });
  }
  const items = Object.keys(need).map(k => {
    const i = ING[k], q = need[k], packs = Math.max(1, Math.ceil(q / i.pack - 1e-6));
    const inCart = i.pantry ? !!state.shopPantry[k] : !state.shopOff[k];
    return { k, i, q, packs, price: packs * i.price, used: q / i.pack * i.price, inCart };
  });
  const cart = items.filter(x => x.inCart);
  return { items, total: cart.reduce((a, x) => a + x.price, 0), used: cart.reduce((a, x) => a + x.used, 0), count: cart.length };
}
const deliveryFee = total => total >= 60 || total === 0 ? 0 : 4.9;

function listText() {
  const sh = shopping();
  if (state.mode === 'selbst') {
    const tk = ticked(), out = ['Mealo Einkaufsliste', ''];
    CATS.concat(['Vorrat']).forEach(c => {
      const rows = sh.items.filter(x => c === 'Vorrat' ? x.i.pantry : !x.i.pantry && x.i.cat === c);
      if (!rows.length) return;
      out.push(c.toUpperCase());
      rows.forEach(x => out.push((tk[x.k] ? '[x] ' : '[ ] ') + x.i.n + ': ' + fmtQty(x.q, x.i.u) + (x.i.pantry ? ' (Vorrat prüfen)' : '')));
      out.push('');
    });
    const own = ownItems();
    if (own.length) { out.push('EIGENE ARTIKEL'); own.forEach(o => out.push((o.done ? '[x] ' : '[ ] ') + o.t)); }
    return out.join('\n').trim();
  }
  const out = ['Mealo Einkaufsliste', ''];
  CATS.forEach(c => {
    const rows = sh.items.filter(x => !x.i.pantry && x.i.cat === c && x.inCart);
    if (!rows.length) return;
    out.push(c.toUpperCase());
    rows.forEach(x => out.push('- ' + x.i.n + ': ' + fmtQty(x.q, x.i.u) + ' (' + x.packs + ' × ' + fmtQty(x.i.pack, x.i.u) + ', ' + eur(x.price) + ')'));
    out.push('');
  });
  const pan = sh.items.filter(x => x.i.pantry && x.inCart);
  if (pan.length) { out.push('VORRAT'); pan.forEach(x => out.push('- ' + x.i.n + ' (' + eur(x.price) + ')')); out.push(''); }
  out.push('Summe: ' + ca(sh.total) + ' (Preise wie bei ' + storeName() + ', Richtwerte)');
  return out.join('\n');
}

// ---------------------------------------------------------------- Views
const logoHTML = cls => `<div class="logo ${cls || ''}">mealo<i class="dot"></i></div>`;

function vSplash() {
  return `<div class="screen splash enter"><div class="splash-mid">${logoHTML('big')}<p class="tag">Vom Gericht zum Preis in zwei Tippern.</p></div></div>`;
}

function vLogin() {
  return `<div class="screen enter"><div class="scroll pad">
      ${logoHTML('mt dark')}
      <h1>Willkommen.</h1>
      <p class="lead">Melde dich an – oder tipp einfach irgendwas ein. Das hier ist ein Prototyp.</p>
      <label class="fld">E-Mail<input type="email" placeholder="du@beispiel.de" autocomplete="off"></label>
      <label class="fld">Passwort<input type="password" placeholder="••••••••" autocomplete="off"></label>
      <button class="btn block" data-a="login">Anmelden</button>
      <button class="link" data-a="login">Weiter ohne Konto</button>
    </div></div>`;
}

// Setup: 3 Pflicht-Screens (0 who, 1 budget, 2 allergy), dann 3 = "Fertig!", 4 = "Mehr anpassen".
// Die Detail-Seiten (days, diet, dis, goals, tools) öffnen sich aus "Mehr anpassen" (setup.page).
// Vorschau für den "Fertig!"-Screen: Plan wie gewohnt bauen, Ergebnis lesen, State zurücksetzen
function previewPlan() {
  const keep = state.plan, id = state.nextId;
  buildPlan(false);
  const plan = sortedPlan(), total = shopping(true).total;
  state.plan = keep; state.nextId = id;
  return { plan, total };
}
const STEP_COUNT = 5, REQ = ['who', 'meals', 'budget', 'allergy', 'mode', 'done', 'more'];
const DONE = REQ.indexOf('done'), MORE = REQ.indexOf('more');
function setupSummary() {
  const s = state.setup;
  return {
    diet: s.diet.length ? s.diet.map(k => DIETS.find(d => d[0] === k)[1]).join(', ') : 'Alles',
    dis: s.dislikes.length ? s.dislikes.map(cap).join(', ') : 'Nichts ausgeschlossen',
    goals: s.goals.length ? s.goals.map(g => GOAL_LABEL[g].replace(' (unter 20 Min)', '')).join(', ') : 'Nichts gewählt',
    tools: s.tools.length === Object.keys(TOOLS).length ? 'Alles vorhanden' : (s.tools.map(t => TOOLS[t]).join(', ') || 'Nichts gewählt'),
    days: s.days.length === 7 ? 'Alle 7 Tage' : (s.days.join(', ') || 'Kein Tag'),
    store: storeName(),
    meals: MEALS.filter(m => s.meals.includes(m[0])).map(m => m[1]).join(', ') + (s.basics ? ' + Basics' : ''),
    mode: state.mode === 'selbst' ? 'Selber einkaufen (Checkliste)' : 'Liefern lassen',
    market: market().phone || market().email ? market().name : 'Noch nicht eingerichtet'
  };
}
// Eingabefeld; Änderungen landen über data-f im input-Listener direkt in localStorage (ohne Neu-Rendern)
const fld = (f, label, val, ph, type) => `<label class="fld">${label}<input data-f="${f}" type="${type || 'text'}" value="${esc(val || '')}" placeholder="${ph || ''}" autocomplete="off"></label>`;
function vSetup() {
  const s = state.setup, page = s.page || REQ[s.step];
  const opt = (a, v, on, t, sub) => `<button class="opt ${on ? 'on' : ''}" data-a="${a}" data-v="${v}"><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</button>`;
  const chip = (a, v, on, t) => `<button class="chip ${on ? 'on' : ''}" data-a="${a}" data-v="${v}">${t}</button>`;
  let q = '', body = '', ok = true, kicker = '', foot = '', mid = '<span class="hdr-title">Einrichten</span>', back = 'prev';

  if (page === 'who') {
    q = 'Für wen kochst du?';
    body = opt('who', 'single', s.who === 'single', 'Nur ich', 'Eine Portion, schnell gemacht')
      + opt('who', 'familie', s.who === 'familie', 'Familie', 'Mehrere Personen am Tisch')
      + opt('who', 'athlet', s.who === 'athlet', 'Ich trainiere', 'Protein und Kalorien im Blick');
    if (s.who === 'familie') {
      body += `<div class="stepper-row"><span>Anzahl Personen</span><div class="stepper">
        <button data-a="people" data-v="-1">−</button><b>${s.people}</b><button data-a="people" data-v="1">+</button></div></div>`;
    }
  } else if (page === 'budget') {
    q = 'Wie viel darf die Woche kosten?';
    body = `<div class="big-num"><span id="bval">${num(s.budget)}</span> €</div>
      <input type="range" id="budget" min="20" max="300" step="5" value="${s.budget}">
      <div class="range-lbl"><span>20 €</span><span id="bhint">≈ ${eur(s.budget / 7)} pro Tag</span><span>300 €</span></div>`;
  } else if (page === 'allergy') {
    q = 'Hast du Allergien?'; ok = s.allergy === 'nein' || s.allergens.length > 0;
    body = opt('allergy', 'nein', s.allergy === 'nein', 'Nein', '') + opt('allergy', 'ja', s.allergy === 'ja', 'Ja', 'Gerichte mit dem Allergen werden nie gezeigt – außer es gibt einen sicheren Tausch');
    if (s.allergy === 'ja') {
      body += '<div class="chips">' + Object.keys(ALLERGENS).map(a => chip('alg', a, s.allergens.includes(a), ALLERGENS[a])).join('') + '</div>'
        + '<p class="hint">Prototyp: Allergen-Angaben sind Schätzwerte, nicht medizinisch verlässlich. Prüfe immer die Packung.</p>';
    }
  } else if (page === 'meals') {
    q = 'Welche Mahlzeiten planst du?'; ok = s.meals.length > 0;
    const sub = { fruehstueck: 'Einfache Ideen wie Oats, Rührei, Pancakes', mittag: 'Ein zweites warmes Gericht', abend: 'Das Hauptgericht des Tages', snack: 'Kleinigkeiten für zwischendurch' };
    body = MEALS.map(([k, t]) => opt('meal', k, s.meals.includes(k), t, sub[k])).join('')
      + `<button class="opt ${s.basics ? 'on' : ''}" data-a="basicsT"><b>+ Basics für die Woche</b><span>Milch, Brot, Eier, Obst, Wasser – passend für ${who() === 'familie' ? s.people + ' Personen' : '1 Person'}</span></button>`
      + '<p class="hint">Mehrfachauswahl. Mindestens eine Mahlzeit.</p>';
    if (s.page) { back = 'closePage'; foot = `<div class="foot"><button class="btn block" data-a="closePage" ${ok ? '' : 'disabled'}>Fertig</button></div>`; }
  } else if (page === 'mode') {
    q = 'Wie willst du einkaufen?';
    body = opt('mode', 'selbst', state.mode === 'selbst', '🛒 Selber einkaufen', 'Du bekommst eine Checkliste für den Laden – abhaken, eigene Artikel dazuschreiben')
      + opt('mode', 'liefern', state.mode === 'liefern', '🚚 Liefern lassen', 'Mealo stellt den Warenkorb zusammen und schickt die Bestellung an deinen Markt')
      + '<p class="hint">Kannst du jederzeit unter „Angaben“ oder oben in der Liste ändern.</p>';
    if (s.page) { back = 'closePage'; foot = `<div class="foot"><button class="btn block" data-a="closePage">Fertig</button></div>`; }
  } else if (page === 'done') {
    const pv = previewPlan(), top3 = pv.plan;
    const whoTxt = { single: 'Nur ich', familie: 'Familie · ' + s.people + ' Personen', athlet: 'Ich trainiere' }[s.who];
    const alg = s.allergy === 'ja' ? s.allergens.map(a => ALLERGENS[a]).join(', ') : 'Keine';
    const over = pv.total > s.budget, pct = Math.min(100, pv.total / s.budget * 100);
    const rows = top3.map(e => {
      const d = dishOf(e.dishId), c = calc(d, e);
      return `<div class="mini"><div class="thumb" style="--h:${d.hue}">${d.emoji}</div>
        <div class="mt2"><small>${e.day}${state.setup.meals.length > 1 ? ' · ' + MEAL_LABEL[mealOf(e)] : ''}</small><b>${entryName(e)}</b></div><div class="price"><strong>${ca(c.total)}</strong></div></div>`;
    }).join('');
    q = '';
    body = `<div class="done-hero"><svg class="check" viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><path d="M24 41 l11 11 l21 -23"/></svg>
        <h1>Fertig!</h1><p class="lead big">Dein Wochenplan steht.</p></div>
      <div class="sumcard rise" style="--d:.5s">
        <div><small>Für wen</small><b>${whoTxt}</b></div>
        <div><small>Budget pro Woche</small><b>${eur(s.budget)}</b></div>
        <div><small>Allergien</small><b>${alg}</b></div></div>
      ${top3.length ? `<div class="prevcard rise" style="--d:.65s">
        <div class="pt"><span>Dein Wochenplan</span><span class="deal ${over ? 'bad' : ''}"><b>${ca(pv.total)}</b> von ${eur(s.budget)}</span></div>
        <div class="bar"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></div>
        <div class="minilist">${rows}</div></div>`
        : '<p class="hint">Mit diesen Angaben passt noch kein Gericht – über „Mehr anpassen“ kannst du Einstellungen lockern.</p>'}`;
    foot = `<div class="foot stack"><button class="btn big block" data-a="build">Plan anzeigen</button>
      <button class="btn ghost big block second" data-a="more">Mehr anpassen</button></div>`;
  } else if (page === 'more') {
    const m = setupSummary();
    q = 'Mehr anpassen';
    const row = (p, t) => `<button class="opt link-row" data-a="openPage" data-v="${p}"><b>${t}</b><span>${m[p]}</span></button>`;
    body = row('meals', 'Mahlzeiten pro Tag') + row('mode', 'Wie kaufst du ein?') + row('market', 'Markt für Bestellungen') + row('store', 'Wo kaufst du ein?') + row('diet', 'Ernährung') + row('dis', 'Was magst du nicht') + row('goals', 'Worauf achtest du') + row('tools', 'Küche') + row('days', 'Tage')
      + `<button class="link" data-a="basics">Für wen, Budget oder Allergien ändern</button><p class="ver">Mealo Version ${APP_VERSION}</p>`;
    foot = `<div class="foot"><button class="btn block" data-a="build">${state.plan.length ? 'Plan neu erstellen' : 'Plan anzeigen'}</button></div>`;
  } else {
    back = 'closePage';
    if (page === 'market') {
      const m = market(), n = orderCount(m.name);
      q = 'Markt für Bestellungen';
      body = '<p class="lead">An diesen Markt schickt Mealo deine Bestellung (per WhatsApp oder Mail). Die Daten bleiben nur auf diesem Gerät.</p>'
        + fld('mname', 'Name des Markts', m.name, 'z. B. REWE Musterstraße', 'text')
        + fld('mphone', 'WhatsApp-Nummer', m.phone, 'z. B. 0151 23456789', 'tel')
        + fld('mmail', 'E-Mail (optional)', m.email, 'bestellung@markt.de', 'email')
        + `<p class="hint">Bisher über Mealo gesendet: <b>${n}</b> ${n === 1 ? 'Bestellung' : 'Bestellungen'} an diesen Markt.</p>`;
    } else if (page === 'store') {
      q = 'Wo kaufst du meistens ein?';
      body = '<div class="chips big">' + STORES.map(([k, t]) => chip('store', k, s.store === k, t)).join('') + '</div>'
        + `<p class="hint">${PRICE_NOTE}</p>`;
    } else if (page === 'days') {
      q = 'An welchen Tagen kochst du?'; ok = s.days.length > 0;
      body = '<div class="chips big">' + DAYS.map(d => chip('day', d, s.days.includes(d), d)).join('') + '</div>'
        + `<p class="hint">${s.days.length} ${s.days.length === 1 ? 'Tag' : 'Tage'} ausgewählt</p>`;
    } else if (page === 'diet') {
      q = 'Wie ernährst du dich?';
      body = '<div class="chips">' + DIETS.map(([k, t]) => chip('diet', k, k === 'alles' ? !s.diet.length : s.diet.includes(k), t)).join('') + '</div>'
        + '<p class="hint">Mehrfachauswahl möglich. Halal = kein Schwein, kein Alkohol – das Fleisch musst du selbst als halal kaufen, das prüft Mealo nicht.</p>';
    } else if (page === 'dis') {
      q = 'Was magst du nicht?';
      const quick = QUICK.map(t => t.toLowerCase()), custom = s.dislikes.filter(t => !quick.includes(t));
      body = '<div class="chips">' + QUICK.map(t => chip('dis', t.toLowerCase(), s.dislikes.includes(t.toLowerCase()), t)).join('') + '</div>'
        + `<div class="search"><input id="dsearch" type="text" placeholder="Andere Zutat suchen, z.B. Rosinen" autocomplete="off"><button class="btn small" data-a="dsubmit">+</button></div>`
        + '<div id="sugg" class="sugg"></div>'
        + (custom.length ? '<div class="chips">' + custom.map(t => `<button class="chip on" data-a="dis" data-v="${t}">${cap(t)} ✕</button>`).join('') + '</div>' : '')
        + '<p class="hint">Zutaten werden weggelassen (und aus Einkaufsliste und Preis gestrichen). Fleisch, Fisch und Hauptzutaten werden getauscht.</p>';
    } else if (page === 'goals') {
      q = 'Worauf achtest du?';
      body = '<div class="chips">' + GOALS.map(([k, t]) => chip('goal', k, s.goals.includes(k), t)).join('') + '</div>'
        + '<p class="hint">Optional. Passende Gerichte kommen im Wochenplan zuerst.</p>';
    } else {
      q = 'Was hast du in der Küche?'; ok = s.tools.length > 0;
      body = '<div class="chips">' + Object.keys(TOOLS).map(t => chip('tool', t, s.tools.includes(t), TOOLS[t])).join('') + '</div>'
        + '<p class="hint">Nur Gerichte, die damit funktionieren, werden gezeigt. Mindestens ein Gerät muss gewählt sein.</p>';
    }
    foot = `<div class="foot"><button class="btn block" data-a="closePage" ${ok ? '' : 'disabled'}>Fertig</button></div>`;
  }
  if (!s.page && REQ.indexOf(page) >= 0 && REQ.indexOf(page) < STEP_COUNT) {
    const st = s.step;
    mid = '<div class="prog">' + Array.from({ length: STEP_COUNT }, (_, i) => `<i class="${i <= st ? 'on' : ''}"></i>`).join('') + '</div>';
    kicker = `<p class="step-n">Schritt ${st + 1} von ${STEP_COUNT}</p>`;
    foot = `<div class="foot"><button class="btn block" data-a="next" ${ok ? '' : 'disabled'}>Weiter</button></div>`;
  }
  return `<div class="screen enter setup"><header class="hdr"><button class="icon" data-a="${back}" aria-label="Zurück">←</button>${mid}<span class="spacer"></span></header>
    <div class="scroll pad">${kicker}${q ? `<h1>${q}</h1>` : ''}${body}</div>${foot}</div>`;
}

function tabbar(active) {
  const n = state.plan.length, c = shopping().count;
  const t = (k, l, badge) => `<button class="${active === k ? 'on' : ''}" data-a="tab" data-v="${k}">${l}${badge ? `<b>${badge}</b>` : ''}</button>`;
  return `<nav class="tabs">${t('home', 'Gerichte')}${t('plan', 'Wochenplan', n)}${t('list', 'Liste', c)}</nav>`;
}

const photo = d => `<div class="photo" style="--h:${d.hue}"><span class="emo">${d.emoji}</span><em>Foto folgt</em></div>`;
const swapText = res => res.swaps.map(([a, b]) => ING[a].n + ' → ' + ING[b].n);
const omitText = res => res.omitted.map(k => ING[k].n);

function vHome() {
  const g = who(), f = state.filter, cu = state.cuisine;
  const mealF = f === 'fruehstueck' || f === 'snack';
  const all = mealF ? DISHES.filter(d => d.meal === f) : cu === 'alle' ? DISHES.filter(d => d.group === g) : DISHES.filter(d => d.cuisine === cu), ok = all.filter(avail);
  const rows = ok.map(d => { const cfg = defaultConfig(d); return { d, cfg, res: resolve(d, cfg.variant), i: info(d, cfg) }; });
  const list = rows.filter(x => {
    if (f === 'alle' || mealF) return true;
    if (f === 'schnell') return minTime(x.d) <= 20;
    if (f === 'fleisch') return x.i.meat;
    if (f === 'veggie') return x.i.diet === 'Vegan' || x.i.diet === 'Vegetarisch';
    if (f === 'fisch') return x.i.fish;
    return x.d.tags.includes(f);
  });
  const chips = [['alle', 'Alle'], ['pasta', 'Pasta'], ['reis', 'Reis'], ['fleisch', 'Fleisch'], ['veggie', 'Veggie'], ['fisch', 'Fisch'], ['schnell', 'Schnell'], ['fruehstueck', 'Frühstück'], ['snack', 'Snacks']]
    .map(([k, t]) => `<button class="chip ${f === k ? 'on' : ''}" data-a="filter" data-v="${k}">${t}</button>`).join('');
  const cchips = [['alle', 'Alle Küchen']].concat(CUISINES)
    .map(([k, t]) => `<button class="chip ${cu === k ? 'on' : ''}" data-a="cuisine" data-v="${k}">${t}</button>`).join('');
  const seg = Object.keys(GROUP_LABEL).map(k => `<button class="${g === k ? 'on' : ''}" data-a="profile" data-v="${k}">${GROUP_LABEL[k]}</button>`).join('');
  const card = ({ d, res, i }) => {
    const c = i.c, sw = swapText(res), om = omitText(res), hit = i.goals.filter(x => state.setup.goals.includes(x));
    return `<article class="card" data-a="openDish" data-v="${d.id}">
      <div class="ph-wrap">${photo(d)}<b class="badge ${i.diet.toLowerCase()}">${i.diet}</b>
        <button class="plus" data-a="quickAdd" data-v="${d.id}" aria-label="Zum Wochenplan hinzufügen">+</button></div>
      <div class="cbody"><div class="cl"><h3>${d.name}</h3><p>${d.sub}</p>
        <div class="rlabel">📖 Rezept · ${minTime(d)} Min. · ${(() => { const r = RECIPES[d.id]; return r.diff || Object.values(r.variants || {}).map(x => x.diff).sort()[0] || 'Leicht'; })()}</div>
        <div class="meta"><span>${minTime(d)} Min.</span>${d.cuisine ? `<span>${CUISINE_LABEL[d.cuisine]}</span>` : ''}${g === 'athlet' ? `<span class="strong">${num(c.prot)} g Protein</span><span>${num(c.kcal)} kcal</span>` : ''}
          ${hit.map(x => `<span class="goal">✓ ${GOAL_LABEL[x].replace(' (unter 20 Min)', '')}</span>`).join('')}</div>
        ${sw.length ? `<div class="notes">${sw.map(t => `<span class="note swap">⇄ ${t}</span>`).join('')}</div>` : ''}
        ${om.length ? `<div class="notes"><span class="note">ohne ${om.join(', ')}</span></div>` : ''}</div>
        <div class="price"><strong>${ca(c.cost)}</strong><small>pro Portion</small></div></div>
      <button class="tolist" data-a="toList" data-v="${d.id}">🛒 Auf die Liste</button>
    </article>`;
  };
  const cards = list.map(card).join('');
  const trends = cu !== 'alle' ? '' : DISHES.filter(d => d.group === 'trend' && avail(d))
    .map(d => { const cfg = defaultConfig(d); return card({ d, cfg, res: resolve(d, cfg.variant), i: info(d, cfg) }); }).join('');
  const hidden = all.length - ok.length;
  const none = !ok.length
    ? `<div class="emptybox"><p>Mit deinen Angaben (Ernährung, Allergien, Küche) passt hier gerade nichts.</p><button class="btn" data-a="editSetup">Angaben ändern</button></div>`
    : !list.length ? '<p class="empty">Keine Gerichte für diesen Filter.</p>' : '';
  return `<div class="screen enter"><header class="hdr">${logoHTML()}<button class="hdr-btn" data-a="editSetup">Angaben</button></header>
    <div class="scroll"><div class="pad-s">
      <div class="seg">${seg}</div>
      ${trends ? `<div class="sec-h"><h2>🔥 Trends</h2><small>seitlich wischen</small></div><div class="trends" data-sx="trends">${trends}</div><div class="sec-h"><h2>Gerichte</h2></div>` : ''}
      <div class="chips scroll-x" data-sx="filter">${chips}</div>
      <div class="sec-h"><h2>Küche</h2>${cu !== 'alle' ? '<small>Gerichte aus allen Profilen</small>' : ''}</div>
      <div class="chips scroll-x" id="cuisineRow" data-sx="cuisine">${cchips}</div>
      <div class="cards${state.fadeCards ? ' fade' : ''}">${cards}</div>${none}
      ${hidden > 0 && ok.length ? `<p class="hiddennote">${hidden} ${hidden === 1 ? 'Gericht ist' : 'Gerichte sind'} ausgeblendet (Allergie, Ernährung oder Küche).</p>` : ''}</div></div>${tabbar('home')}</div>`;
}

// Menge für den Fließtext: "200 g Reis", "2 Eier", "1 Zehe Knoblauch"
const ONE_NAME = { 'Eier': 'Ei', 'Tortilla-Wraps': 'Tortilla-Wrap', 'Cheddar-Scheiben': 'Scheibe Cheddar', 'Frühlingszwiebeln': 'Frühlingszwiebel', 'Burger-Brötchen': 'Burger-Brötchen', 'Kochbananen': 'Kochbanane' };
function inText(q, u, name) {
  const amt = fmtQty(q, u);
  if (u !== 'Stk') return amt + ' ' + name;
  const num_ = amt.replace(' Stk', '');
  return num_ + ' ' + (q <= 1 ? (ONE_NAME[name] || name) : name);
}
const HEAT = {
  a: 'Höchste Hitze, Stufe 9 von 9',
  h: 'Hohe Hitze, Stufe 7–8 von 9',
  m: 'Mittlere Hitze, Stufe 5–6 von 9',
  k: 'Kleine Hitze, Stufe 2–3 von 9',
  r: 'Zum Aufkochen Stufe 9 von 9, dann kleine Hitze, Stufe 2–3 von 9'
};
// Herdstufe aus dem Schritt-Text ableiten ('' = kein Herd). 4. Feld im Rezept überschreibt.
function heatOf(t) {
  if (/Ofen|Airfryer \(|backen|vorheizen|Mikrowelle|auftauen|antauen/.test(t) && !/Pfanne|Topf/.test(t)) return '';
  if (/Reis nach Packungsangabe|Langkornreis nach|reis nach Packungsangabe/i.test(t)) return 'r';
  if (/Wasser aufkochen|Salzwasser/.test(t)) return 'a';
  if (/köcheln|kleiner Hitze|stocken|schmelzen|ziehen lassen/.test(t)) return 'k';
  if (/stark|sehr heiß|scharf|kräftig/.test(t)) return 'h';
  if (/braten|brät|erhitzen|rösten|anschwitzen|dämpfen|\bkochen|mitkochen|garen|erwärmen|einkochen|aufkochen|mitrösten/i.test(t)) return 'm';
  return '';
}

// ---------------------------------------------------------------- Rezept (aus recipes.js, passt sich an Tausch/Weglassen/Portionen an)
function recipeOf(d, cfg) {
  const base = RECIPES[d.id], v = variantOf(d, cfg), vr = v && base.variants ? base.variants[v.id] : null;
  const n = cfg.portions, map = {};
  activeLines(d, cfg).forEach(l => { map[l.k] = l; });
  const nameOf = l => ING[l.use].n.replace(/ \(.*?\)/, '');
  const chip = k => ({ name: nameOf(map[k]), qty: fmtQty(map[k].q * n, ING[map[k].use].u), swap: map[k].use !== k });
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1];
  const raw = [];
  base.steps.forEach(x => { if (x === '@') { if (vr) vr.steps.forEach(y => raw.push(y)); } else raw.push(x); });
  const steps = [];
  raw.forEach(([text, u, min, heat]) => {
    const keys = [], said = new Set();
    let dropped = false;
    const render = str => {                       // null = eine Zutat fehlt
      let miss = false; const loc = [];
      const out = str.replace(/\{(~?)([a-z_+0-9]+)\}/g, (m, tilde, body) => {
        if (tilde) return fmtQty(+body * n, 'ml');
        const have = body.split('+').filter(k => map[k]);
        if (!have.length) { miss = true; return ''; }
        have.forEach(k => loc.push(k));
        const dash = str.charAt(str.indexOf(m) + m.length) === '-';   // "Joghurt-Sauce": ohne Menge
        return list(have.map(k => {
          if (dash || said.has(k)) return nameOf(map[k]);
          said.add(k); return inText(map[k].q * n, ING[map[k].use].u, nameOf(map[k]));
        }));
      });
      return miss ? null : { text: out, keys: loc };
    };
    let t = text.replace(/\(\((.*?)\)\)/g, (m, f) => {
      const r = render(f);
      if (!r) { dropped = true; return ''; }
      r.keys.forEach(k => keys.push(k)); return r.text;
    });
    const r = render(t);
    if (!r) return;                               // Pflicht-Zutat fehlt → Schritt entfällt
    r.keys.forEach(k => keys.push(k));
    (u ? u.split(',') : []).forEach(k => { if (map[k]) keys.push(k); });
    t = r.text.replace(/\s+/g, ' ').replace(/ ([,.!])/g, '$1').replace(/^[\s,.]+/, '').trim();
    if (!/[A-Za-zÄÖÜäöü]/.test(t)) return;
    t = t.charAt(0).toUpperCase() + t.slice(1);
    // Öl und Salz stehen oft als Wort im Satz → Menge davorsetzen
    [['oel', 'Öl'], ['salz', 'Salz'], ['olivenoel', 'Öl']].forEach(([k, w]) => {
      if (!map[k] || said.has(k) || !keys.includes(k)) return;
      const re = new RegExp('(?<![\\p{L}])(?:([Ee]twas|[Rr]eichlich) )?' + w + '(?![\\p{L}])', 'u');
      if (!re.test(t) || t.includes('Prise ' + w)) return;
      t = t.replace(re, fmtQty(map[k].q * n, ING[map[k].use].u) + ' ' + (map[k].use === k ? w : nameOf(map[k]))); said.add(k);
    });
    const h = heat != null ? heat : heatOf(t);
    if (h) t += ' ' + HEAT[h] + '.';
    steps.push({ text: t, min: dropped ? 0 : (min || 0), chips: [...new Set(keys)].map(chip) });
  });
  const ex = activeLines(d, cfg).filter(l => l.extra);   // vom Nutzer dazugebuchte Extras
  if (ex.length) steps.push({ text: 'Zum Schluss dazugeben: ' + list(ex.map(l => inText(l.q * n, ING[l.use].u, nameOf(l)))) + '.', min: 0, chips: ex.map(l => chip(l.k)) });
  return { prep: vr && vr.prep != null ? vr.prep : base.prep, cook: vr && vr.cook != null ? vr.cook : base.cook, diff: base.diff, steps };
}

function vDish() {
  const cfg = state.draft, d = dishOf(cfg.dishId), c = calc(d, cfg), res = resolve(d, cfg.variant), v = variantOf(d, cfg), n = cfg.portions, inf = info(d, cfg);
  const t = timeOf(d, cfg.variant);
  const vs = okVariants(d);
  const variants = d.variants ? '<div class="chips">' + vs.map(x =>
    `<button class="chip ${x.id === cfg.variant ? 'on' : ''}" data-a="variant" data-v="${x.id}">${x.name}</button>`).join('') + '</div>' : '';
  const sw = swapText(res), om = omitText(res);

  const baseRows = res.lines.map(l => {
    const i = ING[l.use], on = !cfg.off.includes(l.k), price = lineCost(l) * n;
    return `<button class="row ${on ? '' : 'off'}" data-a="line" data-v="${l.k}">
      <span class="chk ${on ? 'on' : ''}"></span>
      <span class="rt"><b>${i.n}</b>${l.use !== l.k ? `<em class="swp">Tausch für ${ING[l.k].n}</em>` : ''}${i.pantry ? '<em class="pan">hast du wahrscheinlich</em>' : ''}</span>
      <span class="rq">${fmtQty(l.q * n, i.u)}</span>
      <span class="rp">${!on ? '' : (i.pantry && !state.pantry ? '<i>Vorrat</i>' : eur(price))}</span></button>`;
  }).join('');

  const extraRows = res.extras.map(l => {
    const i = ING[l.k], on = cfg.on.includes(l.k), dc = lineCost(l), dp = i.prot * l.q / i.per;
    return `<button class="row extra ${on ? 'ison' : ''}" data-a="line" data-v="${l.k}">
      <span class="chk add ${on ? 'on' : ''}"></span>
      <span class="rt"><b>${i.n}</b><em>${(on ? '' : '+') + eur(dc)} / Portion${dp >= 1 ? ' · +' + num(dp) + ' g Protein' : ''}</em></span>
      <span class="rq">${fmtQty(l.q * n, i.u)}</span></button>`;
  }).join('');

  const rc = recipeOf(d, cfg);
  const steps = rc.steps.map((s, i) => `<li><b>${i + 1}</b><span>${s.text}${s.min ? ` <em class="tm">⏱ ${s.min} Min.</em>` : ''}</span></li>`).join('');
  const editing = !!state.editing;
  const eqSet = d.eq.find(set => set.every(x => state.setup.tools.includes(x))) || d.eq[0];
  const eqText = eqSet.length ? eqSet.map(x => TOOLS[x]).join(' + ') : 'kein Gerät nötig';
  const adapted = (sw.length || om.length) ? `<div class="adapt"><b>Angepasst an dich</b>
      ${sw.map(x => `<span class="note swap">⇄ ${x}</span>`).join('')}${om.map(x => `<span class="note">ohne ${x}</span>`).join('')}</div>` : '';
  return `<div class="screen enter"><header class="hdr"><button class="icon" data-a="back" aria-label="Zurück">←</button>
      <span class="hdr-title">${d.name}</span><span class="spacer"></span></header>
    <div class="scroll"><div class="hero">${photo(d)}<span class="pricebadge"><b>${ca(c.cost)}</b> / Portion</span></div>
      <div class="pad-s">
        <h1 class="dish-h">${d.name}${v ? ' <span>' + v.name + '</span>' : ''}</h1>
        <div class="tagchips"><span class="tchip ${inf.diet.toLowerCase()}">${inf.diet}</span><span class="tchip">${editing ? 'Plan: ' + state.plan.find(e => e.id === state.editing).day : GROUP_LABEL[d.group] || 'Trend'}</span><span class="tchip">${rc.diff}</span>${d.cuisine ? `<span class="tchip">${CUISINE_LABEL[d.cuisine]}</span>` : ''}${inf.goals.map(g => `<span class="tchip goal">${GOAL_LABEL[g].replace(' (unter 20 Min)', '')}</span>`).join('')}</div>
        ${adapted}
        ${variants}
        <div class="stepper-row"><span>Portionen</span><div class="stepper">
          <button data-a="portion" data-v="-1">−</button><b>${n}</b><button data-a="portion" data-v="1">+</button></div></div>
        <div class="stats"><div><span>🍽️</span><b>${n}</b><small>${n === 1 ? 'Portion' : 'Portionen'}</small></div><div><span>⏱️</span><b>${rc.prep + rc.cook} Min.</b><small>Zeit</small></div><div><span>🔥</span><b>${num(c.kcal)}</b><small>kcal</small></div><div><span>💪</span><b>${num(c.prot)} g</b><small>Protein</small></div></div>
        ${d.tt ? `<a class="ttbtn" href="${ttLink(d.tt)}"${IS_PHONE ? '' : ' target="_blank" rel="noopener noreferrer"'}>▶ Auf TikTok ansehen</a>` : ''}
        <button class="seehint" data-a="jump" data-v="sec-rezept">Rezept ansehen ↓</button>
        <nav class="dtabs"><button data-a="jump" data-v="sec-zutaten">Zutaten</button>${extraRows ? '<button data-a="jump" data-v="sec-extras">Extras</button>' : ''}<button data-a="jump" data-v="sec-rezept">Rezept</button></nav>
        <div class="tagbox">
          <p><small>Enthält</small>${inf.al.length ? inf.al.map(a => ALLERGENS[a]).join(', ') : 'keine der 14 Hauptallergene (geschätzt)'}</p>
          <p><small>Küche</small>${eqText}</p>
          <p><small>Ziele</small>${inf.goals.length ? inf.goals.map(g => GOAL_LABEL[g].replace(' (unter 20 Min)', '')).join(' · ') : '–'}</p></div>

        <div class="sec-h" id="sec-zutaten"><h2>Zutaten</h2>
          <button class="switch ${state.pantry ? 'on' : ''}" data-a="pantry"><i></i><span>Vorrat mitrechnen</span></button></div>
        <div class="rows">${baseRows}</div>
        ${extraRows ? `<div class="sec-h" id="sec-extras"><h2>Extras</h2><small>tippen zum Hinzufügen</small></div><div class="rows">${extraRows}</div>` : ''}
        <div class="sec-h" id="sec-rezept"><h2>Rezept</h2></div>
        <div class="times"><div><small>Vorbereiten</small><b>${rc.prep} Min.</b></div><div><small>Kochen</small><b>${rc.cook} Min.</b></div><div><small>Level</small><b>${rc.diff}</b></div></div>
        <ol class="steps">${steps}</ol>
        <button class="cookcard" data-a="cook"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 12c0-5 4-8 10-8s10 3 10 8c3 1 4 4 3 7H11c-1-3 0-6 3-7z"/><path d="M13 19h22v6a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4z"/><path d="M15 41h18M24 29v12"/></svg>
          <span><b>Jetzt kochen</b><small>Schritt für Schritt mit Timer</small></span><i>›</i></button><div class="sec-h" id="sec-bew"><h2>Bewertungen</h2></div>
        ${(() => { const rv = reviewsOf(d.id); if (!rv.length) return '<p class="muted norev">Noch keine Bewertungen. Nach dem Kochen kannst du eine abgeben.</p>';
          const avg = rv.reduce((x, y) => x + y.s, 0) / rv.length;
          return `<div class="avg"><b>${num(Math.round(avg * 10) / 10)}</b><span class="stars">${stars(avg)}</span><small>${rv.length} ${rv.length === 1 ? 'Bewertung' : 'Bewertungen'}</small></div>`
            + rv.filter(x => x.c).slice(-5).reverse().map(x => `<div class="rvitem"><span class="stars">${stars(x.s)}</span><p>${esc(x.c)}</p></div>`).join(''); })()}
        <div class="gap"></div>
      </div></div>
    <div class="cta"><div class="ctaprice"><small>${n} ${n === 1 ? 'Portion' : 'Portionen'} · </small><strong>${ca(c.total)}</strong></div>
      <div class="ctabtns">${editing
        ? `<button class="btn ghost" data-a="draftToList">Auf die Liste</button><button class="btn" data-a="doneEdit">Fertig</button>`
        : `<button class="btn" data-a="draftToList">Auf die Liste</button><button class="btn ghost" data-a="addPlan">Zum Wochenplan</button>`}</div></div>${tabbar(editing ? 'plan' : 'home')}</div>`;
}

// Bleibt viel Budget übrig, Mahlzeiten oder Basics vorschlagen (nur was noch fehlt)
function planHint(total, budget) {
  const s = state.setup, free = budget - total;
  if (!state.plan.length || free < budget * 0.3) return '';
  const miss = MEALS.filter(m => !s.meals.includes(m[0])).map(([k, t]) => `<button class="chip" data-a="addMeal" data-v="${k}">+ ${t}</button>`);
  if (!s.basics) miss.push('<button class="chip" data-a="addBasics">+ Basics</button>');
  if (!miss.length) return '';
  return `<div class="plhint"><b>Noch ${eur(free)} frei.</b> Willst du mehr für die Woche einplanen?<div class="chips">${miss.join('')}</div></div>`;
}

function vPlan() {
  // Budget zählt alles, was gekauft wird: Wochenplan + direkt auf die Liste gesetzte Gerichte
  const sh = shopping(), b = state.setup.budget, over = sh.total - b, pct = Math.min(100, sh.total / b * 100);
  const extraN = state.listDishes.length;
  const rows = sortedPlan().map(e => {
    const d = dishOf(e.dishId), c = calc(d, e), res = resolve(d, e.variant), sw = swapText(res), om = omitText(res);
    return `<div class="dcard"><div class="dtop"><span class="dlab">${e.day === ONE ? 'Einzeln' : e.day}${state.setup.meals.length > 1 || mealOf(e) !== 'abend' ? ' · ' + MEAL_LABEL[mealOf(e)] : ''}</span>
        <button class="swapbtn" data-a="swapOpen" data-v="${e.id}">⇄ Tauschen</button></div>
      <div class="dmain tapcard" data-a="openEntry" data-v="${e.id}"><div class="dthumb" style="--h:${d.hue}">${d.emoji}</div>
        <div class="dinfo"><h3>${entryName(e)}</h3><p>⏱ ${timeOf(d, e.variant)} Min. · ${e.portions} ${e.portions === 1 ? 'Portion' : 'Portionen'}</p>
          ${sw.length || om.length ? `<div class="notes">${sw.map(t => `<span class="note swap">⇄ ${t}</span>`).join('')}${om.map(t => `<span class="note">ohne ${t}</span>`).join('')}</div>` : ''}</div>
        <div class="price"><strong>${ca(c.total)}</strong><i class="chev">›</i></div></div>
      <div class="acts"><button data-a="remove" data-v="${e.id}">Entfernen</button></div></div>`;
  }).join('');
  const body = state.plan.length ? rows : `<div class="emptybox"><p>Noch nichts geplant.</p><button class="btn" data-a="regen">Plan vorschlagen</button></div>`;
  return `<div class="screen enter"><header class="hdr"><span class="hdr-title big">Wochenplan</span></header>
    <div class="scroll"><div class="pad-s">
      <div class="meter"><div class="mt"><span>Budget genutzt</span><b>${ca(sh.total)}</b><span>von ${eur(b)}</span></div>
        <div class="bar"><i class="${over > 0 ? 'over' : ''}" style="width:${pct}%"></i></div>
        ${planHint(sh.total, b)}
        <p class="${over > 0 ? 'bad' : ''}">${over > 0 ? eur(over) + ' mehr als dein Budget' : eur(-over) + ' unter dem Budget'} · davon verbraucht ${eur(sh.used)} (Rest bleibt im Schrank)${extraN ? ` · inkl. ${extraN} ${extraN === 1 ? 'Gericht' : 'Gerichte'} direkt auf der Liste` : ''}</p></div>
      <div class="entries">${body}</div>
      <div class="two"><button class="btn ghost" data-a="regen">Neu vorschlagen</button><button class="btn ghost" data-a="tab" data-v="home">+ Gericht</button></div>
      <div class="gap"></div></div></div>
    <div class="foot tight"><button class="btn block" data-a="tab" data-v="list" ${state.plan.length ? '' : 'disabled'}>Zur Einkaufsliste</button></div>${tabbar('plan')}</div>`;
}

const modeSeg = () => `<div class="seg mode"><button class="${state.mode === 'selbst' ? 'on' : ''}" data-a="mode" data-v="selbst">🛒 Selber einkaufen</button><button class="${state.mode === 'liefern' ? 'on' : ''}" data-a="mode" data-v="liefern">🚚 Liefern lassen</button></div>`;

// Selber einkaufen: Checkliste nach Bereichen, ohne Preise und ohne Bestellen
function vCheck() {
  const sh = shopping(), tk = ticked(), own = ownItems();
  const row = x => `<div class="row ckrow ${tk[x.k] ? 'checked' : ''}"><button class="ckbtn" data-a="tick" data-v="${x.k}">
      <span class="chk ${tk[x.k] ? 'on' : ''}"></span>
      <span class="rt"><b>${x.i.n}</b><em>${fmtQty(x.q, x.i.u)}${x.i.pantry ? ' · hast du vielleicht schon' : ` · ${x.packs} × ${fmtQty(x.i.pack, x.i.u)}`}</em></span></button>
      <a class="rewe" href="${reweLink(x.i.n)}" target="_blank" rel="noopener noreferrer" aria-label="Bei REWE suchen">REWE ↗</a></div>`;
  let html = '';
  CATS.forEach(c => {
    const rows = sh.items.filter(x => !x.i.pantry && x.i.cat === c);
    if (rows.length) html += `<div class="sec-h"><h2>${c}</h2></div><div class="rows">${rows.map(row).join('')}</div>`;
  });
  const pan = sh.items.filter(x => x.i.pantry);
  if (pan.length) html += `<div class="sec-h"><h2>Vorrat</h2><small>kurz zu Hause prüfen</small></div><div class="rows">${pan.map(row).join('')}</div>`;
  html += `<div class="sec-h"><h2>Eigene Artikel</h2></div><div class="rows">${own.map(o => `<div class="row ckrow ${o.done ? 'checked' : ''}">
      <button class="ckbtn" data-a="ownTick" data-v="${o.id}"><span class="chk ${o.done ? 'on' : ''}"></span><span class="rt"><b>${esc(o.t)}</b></span></button>
      <button class="rx" data-a="ownDel" data-v="${o.id}" aria-label="Entfernen">✕</button></div>`).join('')}</div>
    <div class="search own"><input id="ownin" type="text" placeholder="z. B. Spülmittel, Brot, Äpfel" autocomplete="off"><button class="btn small" data-a="ownAdd">+</button></div>`;
  const all = sh.items.length + own.length, done = sh.items.filter(x => tk[x.k]).length + own.filter(o => o.done).length;
  return `<div class="screen enter"><header class="hdr"><span class="hdr-title big">Einkaufsliste</span></header>
    <div class="scroll"><div class="pad-s">${modeSeg()}
      ${sh.items.length ? `<div class="meter"><div class="mt"><span>Abgehakt</span><b>${done} von ${all}</b><span></span></div>
        <div class="bar"><i style="width:${all ? done / all * 100 : 0}%"></i></div></div>` : '<p class="muted">Noch keine Gerichte geplant. Eigene Artikel kannst du trotzdem notieren.</p>'}
      <div class="two"><button class="btn ghost" data-a="copy">Kopieren</button><button class="btn ghost" data-a="share">Teilen</button></div>
      ${html}<div class="gap"></div></div></div>
    <div class="foot tight"><button class="btn ghost block" data-a="tickReset" ${done ? '' : 'disabled'}>Haken zurücksetzen</button></div>${tabbar('list')}</div>`;
}

function vList() {
  if (state.mode === 'selbst') return vCheck();
  const sh = shopping(), fee = deliveryFee(sh.total);
  const itemRow = x => `<button class="row ${x.inCart ? '' : 'off'}" data-a="shop" data-v="${x.k}">
      <span class="chk ${x.inCart ? 'on' : ''}"></span>
      <span class="rt"><b>${x.i.n}</b><em>Bedarf ${fmtQty(x.q, x.i.u)} → ${x.packs} × ${fmtQty(x.i.pack, x.i.u)}</em></span>
      <span class="rp">${eur(x.price)}</span></button>`;
  let html = '';
  CATS.forEach(c => {
    const rows = sh.items.filter(x => !x.i.pantry && x.i.cat === c);
    if (rows.length) html += `<div class="sec-h"><h2>${c}</h2></div><div class="rows">${rows.map(itemRow).join('')}</div>`;
  });
  const pan = sh.items.filter(x => x.i.pantry);
  if (pan.length) html += `<div class="sec-h"><h2>Vorrat</h2><small>hast du wahrscheinlich – nur ankreuzen, wenn nicht</small></div><div class="rows">${pan.map(itemRow).join('')}</div>`;
  const empty = !sh.items.length;
  return `<div class="screen enter"><header class="hdr"><span class="hdr-title big">Liste</span></header>
    <div class="scroll"><div class="pad-s">${modeSeg()}
      ${empty ? '<div class="emptybox"><p>Deine Liste ist leer. Tippe bei einem Gericht auf „Auf die Liste“ oder plane die Woche.</p><button class="btn" data-a="tab" data-v="home">Gerichte ansehen</button></div>' : `
      <div class="sum"><div><small>Warenkorb</small><b>${ca(sh.total)}</b></div><div><small>davon verbraucht</small><b>${eur(sh.used)}</b></div><div><small>${sh.count} Artikel</small><b>${fee ? '+ ' + eur(fee) : 'Lieferung frei'}</b></div></div>
      <div class="storebar"><small>Preise wie bei</small><div class="chips">${STORES.map(([k, t]) => `<button class="chip ${state.setup.store === k ? 'on' : ''}" data-a="store" data-v="${k}">${t}</button>`).join('')}</div>
        <p class="pnote">${PRICE_NOTE}</p></div>
      <div class="two"><button class="btn ghost" data-a="copy">Kopieren</button><button class="btn ghost" data-a="share">Teilen</button></div>
      ${state.listDishes.length ? `<div class="sec-h"><h2>Direkt hinzugefügt</h2><small>tippen zum Entfernen</small></div>
        <div class="chips">${state.listDishes.map(e => `<button class="chip" data-a="unlist" data-v="${e.id}">${entryName(e)} · ${e.portions}× ✕</button>`).join('')}</div>` : ''}
      ${html}`}<div class="gap"></div></div></div>
    <div class="foot tight stack2"><button class="btn block" data-a="sendOpen" ${empty ? 'disabled' : ''}>Bestellung an Markt senden</button>
      <button class="btn ghost block" data-a="orderOpen" ${empty ? 'disabled' : ''}>Demo-Bestellung · ${eur(sh.total + fee)}</button></div>${tabbar('list')}</div>`;
}

// ---------------------------------------------------------------- Bewertungen (nur Test: localStorage)
const lsGet = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// ---------------------------------------------------------------- Selber einkaufen & Bestellung an Markt (nur auf diesem Gerät gespeichert)
// Bewusst KEINE Telefonnummer im Code: Repo und Seite sind öffentlich. Die Nummer trägt der Nutzer in den Angaben ein.
state.mode = lsGet('mealo_mode', 'liefern');
const market = () => Object.assign({ name: 'Test-Markt', phone: '', email: '' }, lsGet('mealo_market', {}));
const orderCount = name => lsGet('mealo_orders', {})[name] || 0;
const ticked = () => lsGet('mealo_ticked', {});            // abgehakte Zutaten (Schlüssel aus ING)
const ownItems = () => lsGet('mealo_own', []);             // eigene Artikel: {id, t, done}
const form = () => lsGet('mealo_form', {});                // Name, Adresse, Wunschzeit, Code für die Bestellung
const reweLink = name => 'https://shop.rewe.de/productList?search=' + encodeURIComponent(name.replace(/ \(.*?\)/, ''));
// Telefonnummer für wa.me: nur Ziffern, deutsche 0 am Anfang → 49
function waNumber(p) {
  let d = String(p || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '49' + d.slice(1);
  return d.replace(/\D/g, '');
}
// Text der Bestellung an den Markt (Mengen in Packungen, Preise nur als Richtwert)
function orderText() {
  const sh = shopping(), f = form(), out = ['Neue Bestellung über Mealo', ''];
  out.push('Name: ' + (f.name || '').trim());
  out.push('Adresse: ' + (f.addr || '').trim());
  out.push('Wunschzeit: ' + (f.time || '').trim());
  if ((f.code || '').trim()) out.push('Influencer-Code: ' + f.code.trim());
  out.push('');
  CATS.concat(['Vorrat']).forEach(c => {
    const rows = sh.items.filter(x => x.inCart && (c === 'Vorrat' ? x.i.pantry : !x.i.pantry && x.i.cat === c));
    if (!rows.length) return;
    out.push(c.toUpperCase());
    rows.forEach(x => out.push('- ' + x.packs + ' × ' + x.i.n + ' (' + fmtQty(x.i.pack, x.i.u) + ')'));
    out.push('');
  });
  out.push(sh.count + ' Artikel · Richtwert ' + ca(sh.total));
  return out.join('\n');
}
const reviewsOf = id => lsGet('mealo_reviews', {})[id] || [];
const askedRecently = id => Date.now() - (lsGet('mealo_asked', {})[id] || 0) < 864e5;   // 1 Tag
function askReview(id) {
  if (!id || askedRecently(id)) return false;
  state.sheet = { type: 'review', id, stars: 0, text: '' };
  return true;
}
function stars(avg) { const r = Math.round(avg); return '★'.repeat(r) + '☆'.repeat(5 - r); }
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SWAP_FILTERS = [['schnell', 'Schnell'], ['guenstig', 'Günstig'], ['protein', 'Viel Protein']];

// ---------------------------------------------------------------- Bottom Sheets
function vSheet() {
  const s = state.sheet;
  if (!s) return '';
  let inner = '';
  if (s.type === 'day') {
    const days = state.setup.days.length ? DAYS.filter(d => state.setup.days.includes(d)) : DAYS;
    const rows = days.concat([ONE]).map(day => {
      const here = state.plan.filter(e => e.day === day).map(e => dishOf(e.dishId).name);
      return `<button class="srow" data-a="sheetDay" data-v="${day}"><b>${day === ONE ? 'Einzelgericht' : day}</b>
        <span>${here.length ? 'schon: ' + here.join(', ') : day === ONE ? 'nur dieses eine Mal kaufen' : 'frei'}</span></button>`;
    }).join('');
    inner = `<h2>Für welchen Tag?</h2><p class="muted">${entryName(s.cfg)} · ${s.cfg.portions} ${s.cfg.portions === 1 ? 'Portion' : 'Portionen'}</p>${rows}`;
  } else if (s.type === 'swap') {
    const cur = state.plan.find(e => e.id === s.id), curD = dishOf(cur.dishId), curC = calc(curD, defaultConfig(curD)).cost;
    const ath = who() === 'athlet';
    const pool = mealPool(mealOf(cur));   // wie beim Plan-Bau, passend zur Mahlzeit
    const all = pool.map(d => ({ d, c: calc(d, defaultConfig(d)), t: minTime(d) }));
    const sorted = all.map(x => x.c.cost).sort((p, q) => p - q), med = sorted[Math.floor((sorted.length - 1) / 2)];
    const f = s.f || [];
    const shown = all.filter(x => (!f.includes('schnell') || x.t <= 20) && (!f.includes('guenstig') || x.c.cost <= med) && (!f.includes('protein') || x.c.prot >= 30));
    const chips = SWAP_FILTERS.map(([k, t]) => `<button class="chip ${f.includes(k) ? 'on' : ''}" data-a="swapF" data-v="${k}">${t}</button>`).join('');
    const cards = shown.map(({ d, c, t }) => {
      const diff = c.cost - curC, isCur = d.id === curD.id;
      const badge = isCur ? '<span class="sbadge cur">aktuell</span>' : Math.abs(diff) < 0.005 ? '<span class="sbadge eq">gleich teuer</span>'
        : diff < 0 ? '<span class="sbadge cheap">günstiger</span>' : `<span class="sbadge more">+${eur(diff)}</span>`;
      return `<button class="scard ${isCur ? 'cur' : ''} ${s.picked === d.id ? 'picked' : ''}" data-a="swapPick" data-v="${d.id}">
        <span class="sthumb" style="--h:${d.hue}">${d.emoji}</span>
        <span class="sinfo"><b>${d.name}</b><small>⏱ ${t} Min.${ath ? ` · ${num(c.kcal)} kcal · ${num(c.prot)} g Protein` : ''}</small>${badge}</span>
        <span class="sprice"><strong>${ca(c.cost)}</strong><small>pro Portion</small></span></button>`;
    }).join('') || '<p class="muted">Kein Gericht passt zu diesem Filter.</p>';
    inner = `<h2>Gericht tauschen</h2><p class="muted">Aktuell: ${curD.name} · ${cur.day === ONE ? 'Einzeln' : cur.day}</p>
      <div class="chips swapchips">${chips}</div><div class="scards">${cards}</div>`;
  } else if (s.type === 'review') {
    const d = dishOf(s.id);
    inner = `<div class="review"><h2>Wie war's?</h2><p class="muted">${d.name}</p>
      <div class="starrow">${[1, 2, 3, 4, 5].map(n => `<button class="star ${n <= s.stars ? 'on' : ''}" data-a="star" data-v="${n}" aria-label="${n} Sterne">★</button>`).join('')}</div>
      <textarea id="rvc" rows="3" maxlength="200" placeholder="Kommentar (optional)">${esc(s.text)}</textarea>
      <div class="two"><button class="btn ghost" data-a="rvLater">Später</button><button class="btn" data-a="rvSend" ${s.stars ? '' : 'disabled'}>Senden</button></div></div>`;
  } else if (s.type === 'send') {
    const m = market(), f = form(), sh = shopping(), n = orderCount(m.name), ready = !!(waNumber(m.phone) || m.email);
    inner = `<h2>Bestellung an Markt senden</h2>
      <p class="muted">Mealo schickt deine Liste (${sh.count} Artikel, ${ca(sh.total)}) an den Markt. Der Markt bestätigt dir Preis und Lieferung selbst.</p>
      <button class="srow on" data-a="marketEdit"><b>${esc(m.name)}<small>${ready ? ' · ' + esc(m.phone || m.email) : ''}</small></b><span>ändern</span></button>
      ${ready ? '' : '<p class="warn">Für diesen Markt ist noch keine WhatsApp-Nummer oder E-Mail eingetragen. Tippe oben auf „ändern“.</p>'}
      ${fld('name', 'Dein Name', f.name, 'Vor- und Nachname')}
      ${fld('addr', 'Lieferadresse', f.addr, 'Straße, Hausnummer, PLZ, Ort')}
      ${fld('time', 'Wunschzeit', f.time, 'z. B. Morgen 18–20 Uhr')}
      ${fld('code', 'Influencer-Code (optional)', f.code, 'z. B. ANNA5')}
      <div class="two"><button class="btn" data-a="sendWa" ${waNumber(m.phone) ? '' : 'disabled'}>Per WhatsApp</button><button class="btn ghost" data-a="sendMail" ${m.email ? '' : 'disabled'}>Per Mail</button></div>
      <p class="hint">Bisher über Mealo gesendet: ${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'} an ${esc(m.name)} (nur auf diesem Gerät gezählt).</p>`;
  } else if (s.type === 'order') {
    const sh = shopping(), fee = deliveryFee(sh.total);
    if (state.orderDone) {
      inner = `<div class="done"><div class="tick">✓</div><h2>Bestellung eingegangen</h2>
        <p class="muted">Demo – es wurde nichts bestellt und nichts bezahlt.<br>Bestellnummer ${state.orderNo} · ${SLOTS[state.slot]}</p>
        <button class="btn block" data-a="orderClose">Zurück zu Mealo</button></div>`;
    } else if (!s.pantryOk && sh.items.some(x => x.i.pantry)) {
      // Vorrats-Check vor dem Bestellen: Salz, Öl, Butter & Co. werden fürs Rezept gebraucht, sind aber nicht im Warenkorb
      const pan = sh.items.filter(x => x.i.pantry);
      inner = `<h2>Hast du das zu Hause?</h2>
        <p class="muted">Das brauchst du noch für deine Gerichte. Tippe an, was du mitbestellen willst.</p>
        ${pan.map(x => `<button class="srow ${x.inCart ? 'on' : ''}" data-a="shop" data-v="${x.k}"><b>${x.i.n}<small> · ${fmtQty(x.q, x.i.u)}</small></b>
          <span>${x.inCart ? '+ ' + eur(x.price) : 'hab ich'}</span></button>`).join('')}
        <button class="btn block" data-a="pantryOk">Weiter</button>`;
    } else {
      inner = `<h2>Lieferung</h2>
        <p class="muted">Frankfurt am Main · Musterstraße 1 (Demo)</p>
        ${SLOTS.map((t, i) => `<button class="srow ${state.slot === i ? 'on' : ''}" data-a="slot" data-v="${i}"><b>${t}</b><span>${state.slot === i ? '●' : '○'}</span></button>`).join('')}
        <div class="sumrows"><div><span>Warenkorb (${sh.count} Artikel)</span><b>${eur(sh.total)}</b></div>
          <div><span>Lieferung${fee ? ' (frei ab 60 €)' : ''}</span><b>${fee ? eur(fee) : 'gratis'}</b></div>
          <div class="tot"><span>Gesamt</span><b>${eur(sh.total + fee)}</b></div></div>
        <button class="btn block" data-a="orderGo">Jetzt bestellen (Demo)</button>`;
    }
  }
  return `<div class="back" data-a="${state.orderDone ? 'orderClose' : 'closeSheet'}"></div><div class="sheet">${inner}</div>`;
}

// Optionaler Kochmodus: ein Schritt pro Screen, mit Zutaten, Timer und wachem Bildschirm.
// Das volle Rezept steht immer schon auf der Gericht-Seite.
const mmss = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function vCook() {
  const cfg = state.draft, d = dishOf(cfg.dishId), rc = recipeOf(d, cfg), list = rc.steps;
  const i = Math.min(state.cookI, list.length - 1), st = list[i], last = i === list.length - 1;
  const need = st.chips.length ? `<div class="need"><small>Das brauchst du</small>${st.chips.map(c =>
    `<div class="nrow"><span>${c.swap ? '⇄ ' : ''}${c.name}</span><b>${c.qty}</b></div>`).join('')}</div>` : '';
  let timer = '';
  if (st.min) {
    const mine = state.timers.find(t => t.i === i && t.dish === d.id);
    timer = mine
      ? `<p class="tnote">⏰ Timer für diesen Schritt ${mine.done ? 'ist fertig' : mine.paused ? 'pausiert' : 'läuft'} – oben antippen.</p>`
      : `<button class="btn ghost block timerbtn" data-a="tstart" data-v="${st.min}" data-i="${i}">⏱ Timer starten · ${st.min} Min.</button>`;
  }
  const bar = state.timers.length ? `<div class="tbar">${state.timers.map(t => {
    const open = state.tmOpen === t.id && !t.done;
    return `<div class="tcard ${t.done ? 'done' : t.paused ? 'paused' : ''}">
      <button class="thead" data-a="tap" data-v="${t.id}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M5 4 2.5 6.5M19 4l2.5 2.5"/></svg>
        <span class="tl">${t.done ? t.label + ' ist fertig!' : t.label}</span>
        <b id="tm-${t.id}">${t.done ? 'Tippen' : mmss(t.paused ? t.left : t.end - Date.now())}</b></button>
      <button class="treset" data-a="treset" data-v="${t.id}" aria-label="Timer zurücksetzen">↺ Reset</button>
      ${open ? `<div class="tmenu"><button data-a="tpause" data-v="${t.id}">${t.paused ? '▶ Weiter' : '⏸ Pause'}</button><button data-a="tcancel" data-v="${t.id}">✕ Abbrechen</button></div>` : ''}</div>`;
  }).join('')}</div>` : '';
  return `<div class="screen enter setup cook"><header class="hdr"><button class="icon" data-a="cookEnd" aria-label="Beenden">←</button>
      <span class="hdr-title">${d.name}</span><span class="spacer"></span></header>
    ${bar}
    <div class="scroll pad"><p class="step-n">Schritt ${i + 1} von ${list.length}${state.lock ? ' · Display bleibt an' : ''}</p>
      <div class="cprog">${list.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
      <h1 class="cooktxt">${st.text}</h1>${timer}${need}</div>
    <div class="foot stack">
      <button class="btn big block" data-a="${last ? 'cookDone' : 'cookNext'}">${last ? 'Fertig – guten Appetit!' : 'Weiter'}</button>
      ${i > 0 ? '<button class="btn ghost big block second" data-a="cookPrev">Zurück</button>' : ''}</div></div>`;
}
// Bildschirm wach halten (Wake Lock); wenn der Browser es nicht kann, einfach ignorieren
async function lockOn() {
  try {
    if (navigator.wakeLock && !state.lock) {
      state.lock = await navigator.wakeLock.request('screen');
      state.lock.addEventListener('release', () => { state.lock = null; });
      if (state.screen === 'cook') render();
    }
  } catch (e) { /* nicht unterstützt oder abgelehnt → egal */ }
}
function lockOff() { try { if (state.lock) state.lock.release(); } catch (e) {} state.lock = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.screen === 'cook') lockOn(); });

// Timer: beliebig viele gleichzeitig; laufen weiter beim Schrittwechsel und beim Verlassen des Kochmodus
let tickId = 0;
function beep() {
  try {
    if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35].forEach(dt => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.value = 0.15;
      o.start(ac.currentTime + dt); o.stop(ac.currentTime + dt + 0.25);
    });
  } catch (e) {}
}
function tick() {
  let ended = false;
  state.timers.forEach(t => {
    if (t.done || t.paused) return;
    const left = t.end - Date.now();
    if (left <= 0) { t.done = true; ended = true; return; }
    const el = document.getElementById('tm-' + t.id); if (el) el.textContent = mmss(left);
  });
  if (ended) { beep(); render(); }
  if (!state.timers.some(t => !t.done && !t.paused)) { clearInterval(tickId); tickId = 0; }
}
function timerStart(min, i) {
  const d = dishOf(state.draft.dishId), st = recipeOf(d, state.draft).steps[i];
  const label = st.chips.length ? st.chips[0].name : 'Schritt ' + (i + 1);
  state.timers.push({ id: ++state.tmSeq, dish: d.id, i, label, dur: min * 60000, end: Date.now() + min * 60000, left: min * 60000, paused: false, done: false });
  if (!tickId) tickId = setInterval(tick, 250);
}
function timerPause(id) {
  const t = state.timers.find(x => x.id === id); if (!t || t.done) return;
  if (t.paused) { t.end = Date.now() + t.left; t.paused = false; if (!tickId) tickId = setInterval(tick, 250); }
  else { t.left = Math.max(0, t.end - Date.now()); t.paused = true; }
}
function timerReset(id) {
  const t = state.timers.find(x => x.id === id); if (!t) return;
  Object.assign(t, { end: Date.now() + t.dur, left: t.dur, paused: false, done: false });
  if (!tickId) tickId = setInterval(tick, 250);
}
function timerCancel(id) { state.timers = state.timers.filter(t => t.id !== id); if (state.tmOpen === id) state.tmOpen = null; }
function timersClear() { state.timers = []; state.tmOpen = null; clearInterval(tickId); tickId = 0; }

// ---------------------------------------------------------------- Rendern
let lastKey = '', lastSheet = '';
function render() {
  const sc0 = document.querySelector('.scroll'), top = sc0 ? sc0.scrollTop : 0;
  // seitliche Leisten (Trends, Chips) behalten ihre Position, z. B. nach "Auf die Liste"
  const sideL = [...app.querySelectorAll('.trends, .chips')].map((e, i) => [e.dataset.sx || i, e.scrollLeft]);
  const views = { splash: vSplash, login: vLogin, setup: vSetup, home: vHome, dish: vDish, cook: vCook, plan: vPlan, list: vList };
  const key = state.screen + ':' + state.setup.step + ':' + state.setup.page + ':' + (state.draft && state.screen === 'dish' ? state.draft.dishId : '');
  let html = views[state.screen]();
  if (!state.anim) html = html.replace(/ enter(?=[ "])/, ''); // Animation nur beim Screenwechsel
  else if (state.back) html = html.replace(/ enter(?=[ "])/, ' enter back'); // zurück = von links einblenden
  state.back = false;
  state.anim = false;
  // Sheet nur beim Öffnen animieren (sonst flackert es bei jedem Klick darin)
  let sheet = vSheet();
  const sk = state.sheet ? state.sheet.type + (state.orderDone ? ':done' : '') : '';
  if (sheet && sk !== lastSheet) sheet = sheet.replace('class="back"', 'class="back in"').replace('class="sheet"', 'class="sheet in"');
  lastSheet = sk;
  const toasts = [...app.querySelectorAll('.toast')]; // Hinweise beim Neuzeichnen behalten
  app.innerHTML = html + sheet;
  toasts.forEach(t => app.appendChild(t));
  const sc = document.querySelector('.scroll');
  if (sc && key === lastKey) {
    sc.scrollTop = top;
    const m = new Map(sideL);
    app.querySelectorAll('.trends, .chips').forEach((e, i) => { const x = m.get(e.dataset.sx || i); if (x) e.scrollLeft = x; });
  }
  lastKey = key;
  if (state.screen === 'splash') setTimeout(() => { if (state.screen === 'splash') go('login'); }, 1700);
}
function go(screen) { state.screen = screen; state.anim = true; state.sheet = null; render(); }

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; app.appendChild(t);
  setTimeout(() => t.remove(), 1900);
}

// ---------------------------------------------------------------- Aktionen
function copyText(text) {
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Liste kopiert ✓'); } catch (e) { toast('Kopieren nicht möglich'); }
    ta.remove();
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => toast('Liste kopiert ✓'), fallback);
  else fallback();
}

function addToPlan(day, cfg) { state.listDishes = state.listDishes.filter(e => e.dishId !== cfg.dishId); state.plan.push(Object.assign(clone(cfg), { id: state.nextId++, day, meal: slotFor(dishOf(cfg.dishId)) })); }

// Abneigung per Suchfeld hinzufügen
// Gleiches Gericht nochmal → Eintrag ersetzen (nimmt neue Extras/Abwahlen mit), nicht doppelt zählen
function addToList(cfg) {
  if (state.plan.some(e => e.dishId === cfg.dishId)) { toast('Steht schon im Wochenplan'); return; }
  state.listDishes = state.listDishes.filter(e => !(e.dishId === cfg.dishId && e.variant === cfg.variant));
  state.listDishes.push(Object.assign(clone(cfg), { id: state.nextId++ }));
  toast('Auf die Liste gesetzt');
}
function addDislike(text) {
  const t = (text || '').trim().toLowerCase();
  if (t.length > 1 && !state.setup.dislikes.includes(t)) state.setup.dislikes.push(t);
  render();
  const el = document.getElementById('dsearch'); if (el) el.focus();
}
// Vorschläge fürs Suchfeld (Zutatennamen)
function suggest(text) {
  const t = text.trim().toLowerCase();
  if (t.length < 2) return [];
  const seen = new Set(), out = [];
  Object.keys(ING).forEach(k => {
    const i = ING[k], w = i.w.find(x => x.startsWith(t));
    if (!w && !i.n.toLowerCase().includes(t)) return;
    const token = w || i.w[0];
    if (!seen.has(token)) { seen.add(token); out.push({ token, label: i.n }); }
  });
  return out.slice(0, 6);
}

function act(a, v) {
  const s = state.setup;
  switch (a) {
    // --- Login / Setup
    case 'login': go('setup'); return;
    case 'who': s.who = v; s.budget = DEFAULT_BUDGET[v]; break;
    case 'people': s.people = Math.min(8, Math.max(2, s.people + +v)); break;
    case 'day': toggle(s.days, v); break;
    case 'diet': if (v === 'alles') s.diet = []; else toggle(s.diet, v); break;
    case 'store': s.store = v; break;
    case 'meal': if (s.meals.includes(v)) { if (s.meals.length > 1) s.meals = s.meals.filter(x => x !== v); } else s.meals.push(v); break;
    case 'basicsT': s.basics = !s.basics; break;
    case 'addMeal': addMeal(v); toast(MEAL_LABEL[v] + ' ergänzt'); break;
    case 'addBasics': s.basics = true; toast('Basics auf der Liste'); break;
    case 'mode': state.mode = v; lsSet('mealo_mode', v); break;
    case 'allergy': s.allergy = v; if (v === 'nein') s.allergens = []; break;
    case 'alg': toggle(s.allergens, v); break;
    case 'dis': toggle(s.dislikes, v); break;
    case 'dadd': addDislike(v); return;
    case 'dsubmit': addDislike((document.getElementById('dsearch') || {}).value); return;
    case 'goal': toggle(s.goals, v); break;
    case 'tool': toggle(s.tools, v); break;
    case 'prev':
      state.anim = true; state.back = true;
      if (s.page) { s.page = null; s.step = MORE; break; }
      if (s.step === 0) { go(state.plan.length ? 'home' : 'login'); return; }
      if (s.step === MORE) { if (state.plan.length) { go('home'); return; } s.step = DONE; break; }
      s.step--; break;
    case 'next': s.step++; state.anim = true; break;                         // 0 -> 1 -> 2 -> 3 ("Fertig!")
    case 'more': s.step = MORE; s.page = null; state.anim = true; break;
    case 'openPage': s.page = v; state.anim = true; break;
    case 'closePage':
      if (state.returnTo) { const r = state.returnTo; state.returnTo = null; s.page = null; go(r); state.sheet = { type: 'send' }; render(); return; }
      s.page = null; s.step = MORE; state.anim = true; break;
    case 'basics': s.step = 0; s.page = null; state.anim = true; break;
    case 'build': s.step = 0; s.page = null; buildPlan(false); state.filter = 'alle'; state.cuisine = 'alle'; go('home'); return;
    case 'editSetup': s.step = MORE; s.page = null; go('setup'); return;

    // --- Home
    case 'filter': state.filter = v; break;
    case 'cuisine': {
      // Weicher Wechsel: Küchen-Leiste bleibt an derselben Stelle am Bildschirm (die Trends darüber fallen weg),
      // die Karten blenden kurz ein statt zu springen
      if (state.cuisine === v) return;
      const row0 = document.getElementById('cuisineRow'), top0 = row0 ? row0.getBoundingClientRect().top : null;
      state.cuisine = v; state.fadeCards = true; render(); state.fadeCards = false;
      const row1 = document.getElementById('cuisineRow'), sc = document.querySelector('.scroll');
      if (row1 && sc && top0 != null) sc.scrollTop = Math.max(0, sc.scrollTop + row1.getBoundingClientRect().top - top0);
      return;
    }
    case 'profile': s.who = v; state.filter = 'alle'; state.cuisine = 'alle'; break;
    case 'tab': go(v); return;
    case 'openDish': state.draft = defaultConfig(dishOf(v)); state.editing = null; go('dish'); return;
    case 'toList': addToList(defaultConfig(dishOf(v))); break;
    case 'draftToList': addToList(state.draft); break;
    case 'unlist': state.listDishes = state.listDishes.filter(e => e.id !== +v); break;
    case 'quickAdd': state.sheet = { type: 'day', cfg: defaultConfig(dishOf(v)) }; break;

    // --- Gericht-Seite
    case 'jump': { const el = document.getElementById(v); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    case 'cook': state.cookI = 0; lockOn(); go('cook'); return;
    case 'tstart': timerStart(+v, state.cookI); break;
    case 'tap': { const t = state.timers.find(x => x.id === +v); if (t && t.done) timerCancel(+v); else state.tmOpen = state.tmOpen === +v ? null : +v; break; }
    case 'tpause': timerPause(+v); state.tmOpen = null; break;
    case 'treset': timerReset(+v); state.tmOpen = null; break;
    case 'tcancel': timerCancel(+v); break;
    case 'cookNext': state.cookI++; state.anim = true; break;
    case 'cookPrev': state.cookI = Math.max(0, state.cookI - 1); state.anim = true; state.back = true; break;
    case 'cookDone': timersClear(); lockOff(); go('dish'); if (askReview(state.draft.dishId)) render(); return;
    case 'star': state.sheet.stars = +v; break;
    case 'rvLater': { const m = lsGet('mealo_asked', {}); m[state.sheet.id] = Date.now(); lsSet('mealo_asked', m); state.sheet = null; break; }
    case 'rvSend': {
      const id = state.sheet.id, m = lsGet('mealo_asked', {}), r = lsGet('mealo_reviews', {});
      m[id] = Date.now(); lsSet('mealo_asked', m);
      (r[id] = r[id] || []).push({ s: state.sheet.stars, c: state.sheet.text.trim(), t: Date.now() }); lsSet('mealo_reviews', r);
      state.sheet = null; break;
    }
    case 'swapF': { const sh = state.sheet; sh.f = sh.f || []; sh.f = sh.f.includes(v) ? sh.f.filter(x => x !== v) : sh.f.concat(v); break; }
    case 'cookEnd': lockOff(); go('dish'); return;
    case 'back': go(state.editing ? 'plan' : 'home'); return;
    case 'variant': state.draft.variant = v; state.draft.off = []; break;
    case 'portion': state.draft.portions = Math.min(12, Math.max(1, state.draft.portions + +v)); break;
    case 'line': {
      const d = dishOf(state.draft.dishId), isExtra = resolve(d, state.draft.variant).extras.some(l => l.k === v);
      toggle(isExtra ? state.draft.on : state.draft.off, v); break;
    }
    case 'pantry': state.pantry = !state.pantry; break;
    case 'addPlan': state.sheet = { type: 'day', cfg: clone(state.draft), fromDish: true }; break;
    case 'doneEdit': go('plan'); return;

    // --- Sheets
    case 'closeSheet': state.sheet = null; break;
    case 'sheetDay': {
      const sh = state.sheet; addToPlan(v, sh.cfg); state.sheet = null;
      if (sh.fromDish) { go('plan'); toast('Zu ' + (v === ONE ? 'Einzelgerichten' : v) + ' hinzugefügt'); return; }
      toast('Zu ' + (v === ONE ? 'Einzelgerichten' : v) + ' hinzugefügt'); break;
    }

    // --- Plan
    case 'openEntry': state.draft = state.plan.find(e => e.id === +v); state.editing = +v; go('dish'); return;
    case 'swapOpen': state.sheet = { type: 'swap', id: +v }; break;
    case 'swapPick': {
      const sh = state.sheet; if (sh.picked) return;
      sh.picked = v; render();                       // kurze Auswahl-Animation, dann tauschen
      setTimeout(() => { if (state.sheet === sh) { swapEntry(state.plan.find(e => e.id === sh.id), v); state.sheet = null; render(); } }, 380);
      return;
    }
    case 'remove': state.plan = state.plan.filter(e => e.id !== +v); break;
    case 'regen': buildPlan(true); toast('Neuer Vorschlag'); break;

    // --- Einkaufsliste
    case 'shop': { const x = ING[v]; if (x.pantry) state.shopPantry[v] = !state.shopPantry[v]; else state.shopOff[v] = !state.shopOff[v]; break; }
    case 'copy': copyText(listText()); return;
    case 'share':
      if (navigator.share) navigator.share({ title: 'Mealo Einkaufsliste', text: listText() }).catch(() => {});
      else copyText(listText());
      return;
    case 'tick': { const t = ticked(); t[v] = !t[v]; lsSet('mealo_ticked', t); break; }
    case 'tickReset': lsSet('mealo_ticked', {}); lsSet('mealo_own', ownItems().map(o => Object.assign(o, { done: false }))); toast('Haken zurückgesetzt'); break;
    case 'ownAdd': {
      const el = document.getElementById('ownin'), t = ((el || {}).value || '').trim();
      if (!t) return;
      lsSet('mealo_own', ownItems().concat({ id: Date.now(), t: t.slice(0, 60), done: false })); render();
      const e2 = document.getElementById('ownin'); if (e2) e2.focus(); return;
    }
    case 'ownTick': lsSet('mealo_own', ownItems().map(o => o.id === +v ? Object.assign(o, { done: !o.done }) : o)); break;
    case 'ownDel': lsSet('mealo_own', ownItems().filter(o => o.id !== +v)); break;
    case 'sendOpen': state.sheet = { type: 'send' }; break;
    case 'marketEdit': state.returnTo = 'list'; s.step = MORE; s.page = 'market'; go('setup'); return;
    case 'sendWa': case 'sendMail': {
      const f = form(), m = market();
      if (!(f.name || '').trim() || !(f.addr || '').trim()) { toast('Bitte Name und Adresse eintragen'); return; }
      const text = orderText();
      if (a === 'sendWa') window.open('https://wa.me/' + waNumber(m.phone) + '?text=' + encodeURIComponent(text), '_blank');
      else location.href = 'mailto:' + encodeURIComponent(m.email).replace('%40', '@') + '?subject=' + encodeURIComponent('Bestellung über Mealo – ' + f.name.trim()) + '&body=' + encodeURIComponent(text);
      const c = lsGet('mealo_orders', {}); c[m.name] = (c[m.name] || 0) + 1; lsSet('mealo_orders', c);
      state.sheet = null; render(); toast('Bestellung an ' + m.name + ' übergeben'); return;
    }
    case 'orderOpen': state.sheet = { type: 'order' }; state.orderDone = false; break;
    case 'pantryOk': state.sheet.pantryOk = true; break;
    case 'slot': state.slot = +v; break;
    case 'orderGo': state.orderDone = true; state.orderNo = '#MEA-' + (1000 + Math.floor(Math.random() * 9000)); break;
    case 'orderClose': {
      state.sheet = null; state.orderDone = false;
      const e = state.plan.find(x => !askedRecently(x.dishId)); if (e) askReview(e.dishId);
      break;
    }
  }
  render();
}

app.addEventListener('click', e => {
  const t = e.target.closest('[data-a]');
  if (t && !t.disabled) act(t.dataset.a, t.dataset.v);
});

// Eingaben live behandeln, ohne neu zu rendern (sonst verliert das Feld den Fokus bzw. der Regler springt)
app.addEventListener('input', e => {
  if (e.target.id === 'budget') {
    state.setup.budget = +e.target.value;
    document.getElementById('bval').textContent = num(state.setup.budget);
    document.getElementById('bhint').textContent = '≈ ' + eur(state.setup.budget / 7) + ' pro Tag';
  } else if (e.target.dataset && e.target.dataset.f) {
    const k = e.target.dataset.f, val = e.target.value;
    if (k[0] === 'm' && ['mname', 'mphone', 'mmail'].includes(k)) {
      const m = lsGet('mealo_market', {}); m[{ mname: 'name', mphone: 'phone', mmail: 'email' }[k]] = k === 'mname' ? (val.trim() || 'Test-Markt') : val.trim(); lsSet('mealo_market', m);
    } else { const f = form(); f[k] = val; lsSet('mealo_form', f); }
  } else if (e.target.id === 'rvc') {
    state.sheet.text = e.target.value;
  } else if (e.target.id === 'dsearch') {
    document.getElementById('sugg').innerHTML = suggest(e.target.value)
      .map(x => `<button class="chip" data-a="dadd" data-v="${x.token}">${x.label}</button>`).join('');
  }
});
app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'dsearch') { e.preventDefault(); addDislike(e.target.value); }
  if (e.key === 'Enter' && e.target.id === 'ownin') { e.preventDefault(); act('ownAdd'); }
});

// Test-Abkürzung: index.html#demo springt direkt in die App (Familie, Mo–Fr)
if (location.hash === '#demo') {
  state.setup.who = 'familie';
  buildPlan(false);
  state.screen = 'home';
}
render();
