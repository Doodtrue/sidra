const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = n => (Math.round(n * 100) / 100 + 0).toLocaleString("en") + " ج";
const qtyFmt = n => (Math.round((+n || 0) * 1000) / 1000).toLocaleString("en");
const qtyLtr = n => `<span dir="ltr">${qtyFmt(n)}</span>`;
const iso = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => iso(new Date());
const arDate = d => d ? d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4) : "";
const sum = (a, f) => a.reduce((t, x) => t + Number(f(x)), 0);
let db, P = [], E = [], page = "home", charts = [];
var repFrom = "", repTo = "";
let typeId = null, ptEdit = false;
const arMonths = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const arMonth = m => m ? arMonths[+m.slice(5, 7) - 1] + " " + m.slice(0, 4) : "";

const pages = { home: "🏠 الرئيسية", sales: "🧾 البيع", buy: "🛒 الشراء", stock: "📦 المخزون", types: "🍯 جرد المنتجات", cash: "💰 الخزنة", debts: "👥 لينا وعلينا", reports: "📊 التقارير" };
const names = { sale: "بيع", purchase: "شراء", expense: "مصروف", capital: "إيداع", withdraw: "سحب", collect: "تحصيل", pay: "سداد", waste: "هالك", adjust: "تعبئة/جرد", close: "تقفيل" };

const prod = id => P.find(p => p.id == id);
const stock = id => Math.round(sum(E.filter(e => e.product_id == id), e => e.type == "sale" || e.type == "waste" ? -e.qty : e.qty) * 1000) / 1000;
const flow = e => ["sale", "capital", "collect"].includes(e.type) ? +e.paid : ["purchase", "expense", "withdraw", "pay"].includes(e.type) ? -e.paid : 0;
function stats(list) {
    const of = t => list.filter(e => e.type == t);
    const s = sum(of("sale"), e => e.total), x = sum(of("expense"), e => e.total);
    return {
        sales: s, buys: sum(of("purchase"), e => e.total), exp: x,
        profit: s - sum(of("sale"), e => e.cost) - x - sum(of("waste"), e => e.cost)
    };
}
function balances(a, b) {
    const m = {};
    E.forEach(e => {
        const v = e.type == a ? e.total - e.paid : e.type == b ? -e.paid : 0;
        if (v) m[e.party] = (m[e.party] || 0) + v;
    });
    return Object.entries(m).filter(x => Math.abs(x[1]) > 0.009);
}

/* ===================== جرد المنتج ===================== */
const ptAll = () => E.filter(e => e.type == "ptype").slice().sort((a, b) => a.id - b.id);
const ptRow = id => E.find(e => e.type == "ptype" && String(e.id) === String(id));
const ptHas = id => id !== null && id !== undefined && id !== "" && String(id) !== "null";
function ptCfg(row) {
    let o = {};
    try { o = JSON.parse(row.note || "{}") || {}; } catch (e) { o = {}; }
    return {
        name: row.party || "", tin: +o.tin || 0, pack: +o.pack || 0, print: +o.print || 0,
        budget: +o.budget || 0, jarsPerTin: +o.jarsPerTin || 0, cycleFrom: +o.cycleFrom || 0,
        kg: +o.kg || 0, kgPrice: +o.kgPrice || 0,
        tinId: ptHas(o.tinId) ? o.tinId : null, jarId: ptHas(o.jarId) ? o.jarId : null,
        cycleStart: o.cycleStart || ""
    };
}
function ptTinPrice(c, tinProd) {
    if (c.kg > 0 && c.kgPrice > 0) return Math.round(c.kg * c.kgPrice * 100) / 100;
    if (c.tin > 0) return c.tin;
    return tinProd ? +tinProd.cost : 0;
}
const ptProdIds = c => [c.tinId, c.jarId].filter(ptHas);
const ptIn = (e, c) => ptProdIds(c).some(id => String(id) === String(e.product_id));
const ptPurchases = c => E.filter(e => e.type == "purchase" && ptIn(e, c));
const ptSales = c => E.filter(e => e.type == "sale" && ptIn(e, c));
const ptWaste = c => E.filter(e => e.type == "waste" && ptIn(e, c));
const ptMoves = c => E.filter(e => ["purchase", "sale", "adjust", "waste"].includes(e.type) && ptIn(e, c));
const ptSpent = c => sum(ptPurchases(c).filter(e => !c.cycleFrom || +e.id > c.cycleFrom), e => +e.total);
const ptStock = (c, which) => {
    const id = which == "tin" ? c.tinId : c.jarId;
    return ptHas(id) ? Math.max(stock(id), 0) : 0;
};
const ptStockAll = c => ptStock(c, "tin") + ptStock(c, "jar");
function ptState(c) {
    const budget = c.budget, spent = ptSpent(c), left = budget - spent;
    const pct = budget > 0 ? Math.min(100, Math.max(0, Math.round(spent / budget * 100))) : 0;
    const st = ptStockAll(c);
    if (!ptProdIds(c).length)
        return { k: "none", pct: 0, left: 0, spent: spent, badge: "badge-none", short: "مش مربوط", title: "النوع مش مربوط بأصناف", msg: "اختاري الصفيحة والعبوة من «تعديل النوع» عشان الحساب يشتغل." };
    if (budget <= 0)
        return { k: "none", pct: 0, left: 0, spent: spent, badge: "badge-none", short: "مفيش ميزانية", title: "مفيش ميزانية محددة", msg: "حددي ميزانية النوع من «تعديل النوع» عشان النظام ينبهك قبل ما تخلص." };
    if (spent < budget)
        return { k: "ok", pct: pct, left: left, spent: spent, badge: "badge-ok", short: "شغال", title: "الميزانية مظبوطة — كمّلي شراء", msg: "صرفت " + money(spent) + " من " + money(budget) + "، فاضل " + money(left) + " تقدري تشتري بيهم." };
    if (st > 0)
        return { k: "stop", pct: pct, left: left, spent: spent, badge: "badge-stop", short: "وقّفي الشراء", title: "الميزانية خلصت — وقّفي الشراء", msg: "صرفت " + money(spent) + " من " + money(budget) + " وفاضل بضاعة " + qtyFmt(st) + ". بطّلي شراء لحد ما المخزون يخلص." };
    return { k: "again", pct: pct, left: left, spent: spent, badge: "badge-again", short: "تقدري تشتري", title: "المخزون خلص — تقدري تشتري تاني", msg: "مفيش بضاعة باقية، ابدأي دورة جديدة بميزانية " + money(budget) + "." };
}
function ptDays(c) {
    const ids = ptProdIds(c).map(String);
    const rows = E.filter(e => ids.includes(String(e.product_id)) && ["purchase", "sale", "adjust", "waste"].includes(e.type));
    const byDay = {};
    rows.forEach(e => { (byDay[e.day] = byDay[e.day] || []).push(e); });
    const tin = ptHas(c.tinId) ? prod(c.tinId) : null, jar = ptHas(c.jarId) ? prod(c.jarId) : null;
    let runTin = 0, runJar = 0;
    const dayKeys = Object.keys(byDay).sort();
    // أول سعر شراء معروف للصفائح/العبوات (الأقدم) هو بداية السعر، وبعد كده بيتحرك مع كل شراء
    const firstPrice = pid => {
        const b = E.filter(e => e.type == "purchase" && String(e.product_id) == String(pid) && +e.qty > 0)
            .sort((a, b) => a.day == b.day ? a.id - b.id : (a.day < b.day ? -1 : 1))[0];
        return b ? +b.total / +b.qty : 0;
    };
    let lastTin = firstPrice(c.tinId) || ptTinPrice(c, tin);
    let lastJar = firstPrice(c.jarId) || (jar ? +jar.cost : 0);
    return dayKeys.map(day => {
        const list = byDay[day].slice().sort((a, b) => a.id - b.id);
        let tQ = 0, tT = 0, jQ = 0, jT = 0, sales = 0, profit = 0, hasSale = false;
        list.forEach(e => {
            const isTin = String(e.product_id) == String(c.tinId);
            const isJar = String(e.product_id) == String(c.jarId);
            if (e.type == "purchase") {
                if (isTin) { tQ += +e.qty; tT += +e.total; }
                if (isJar) { jQ += +e.qty; jT += +e.total; }
            }
            if (e.type == "sale") { hasSale = true; sales += +e.total; profit += +e.total - +e.cost; }
            const d = (e.type == "sale" || e.type == "waste") ? -(+e.qty) : +e.qty;
            if (isTin) runTin += d;
            if (isJar) runJar += d;
        });
        if (tQ > 0) lastTin = tT / tQ;
        if (jQ > 0) lastJar = jT / jQ;
        const r2 = x => Math.round(x * 1000) / 1000;
        return { day: day, tQ: tQ, tT: tT, jQ: jQ, jT: jT, tinStock: r2(runTin), jarStock: r2(runJar),
            tinPrice: lastTin, jarPrice: lastJar, sales: sales, profit: profit, hasSale: hasSale };
    });
}
function ptTable(c) {
    const days = ptDays(c);
    const tin = ptHas(c.tinId) ? prod(c.tinId) : null, jar = ptHas(c.jarId) ? prod(c.jarId) : null;
    const curTin = ptStock(c, "tin"), curJar = ptStock(c, "jar");
    const n = x => `<span dir="ltr">${qtyFmt(x)}</span>`;
    const m = x => `<span dir="ltr">${money(x)}</span>`;
    const D = `<span class="dash">—</span>`;
    const head = ["التاريخ", "ثمن الصفيحة", "عدد الصفائح المشتراة", "إجمالي ثمن الصفائح", "صفائح في المخزن",
        "ثمن العبوة الواحدة", "عدد العبوات المشتراة", "إجمالي ثمن العبوات", "عبوات في المخزن",
        "تعبئة ونقل", "جملة الصفيحة", "قطاعي الصفيحة", "جملة العبوة", "قطاعي العبوة", "المبيعات", "الأرباح"];
    const body = days.slice().reverse().map(r => `<tr>
      <td>${arDate(r.day)}</td>
      <td>${m(r.tinPrice)}</td>
      <td>${r.tQ > 0 ? n(r.tQ) : D}</td>
      <td>${r.tQ > 0 ? m(r.tT) : D}</td>
      <td>${n(r.tinStock)}</td>
      <td>${m(r.jarPrice)}</td>
      <td>${r.jQ > 0 ? n(r.jQ) : D}</td>
      <td>${r.jQ > 0 ? m(r.jT) : D}</td>
      <td>${n(r.jarStock)}</td>
      <td>${c.pack ? m(c.pack) : D}</td>
      <td>${tin ? m(+tin.wholesale) : D}</td>
      <td>${tin ? m(+tin.retail) : D}</td>
      <td>${jar ? m(+jar.wholesale) : D}</td>
      <td>${jar ? m(+jar.retail) : D}</td>
      <td>${r.hasSale ? `<span class="pos">${m(r.sales)}</span>` : D}</td>
      <td>${r.hasSale ? `<span class="${r.profit < 0 ? "neg" : "pos"}">${m(r.profit)}</span>` : D}</td>
    </tr>`).join("");
    const tinT = sum(days, r => r.tT), jarT = sum(days, r => r.jT);
    const tinQ = sum(days, r => r.tQ), jarQ = sum(days, r => r.jQ);
    const sT = sum(days, r => r.sales), pT = sum(days, r => r.profit);
    const foot = `<tr>
      <td>الإجمالي</td>
      <td>${m(days.length ? days[days.length - 1].tinPrice : 0)}</td>
      <td>${n(tinQ)}</td>
      <td>${m(tinT)}</td>
      <td>${n(curTin)}</td>
      <td>${m(days.length ? days[days.length - 1].jarPrice : 0)}</td>
      <td>${n(jarQ)}</td>
      <td>${m(jarT)}</td>
      <td>${n(curJar)}</td>
      <td>${c.pack ? m(c.pack) : D}</td>
      <td>${tin ? m(+tin.wholesale) : D}</td>
      <td>${tin ? m(+tin.retail) : D}</td>
      <td>${jar ? m(+jar.wholesale) : D}</td>
      <td>${jar ? m(+jar.retail) : D}</td>
      <td><span class="pos">${m(sT)}</span></td>
      <td><span class="${pT < 0 ? "neg" : "pos"}">${m(pT)}</span></td>
    </tr>`;
    const sumLine = `<div class="qsum">
      <span>إجمالي المشتريات <b>${money(tinT + jarT)}</b></span>
      <span>إجمالي المبيعات <b>${money(sT)}</b></span>
      <span>إجمالي الأرباح <b class="${pT < 0 ? "neg" : ""}">${money(pT)}</b></span>
      <span>المخزون الحالي <b>${qtyFmt(curTin)} صفيحة + ${qtyFmt(curJar)} عبوة</b></span>
    </div>`;
    return `${sumLine}
    <div class="tt-wrap"><table class="tt">
      <thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead>
      <tbody>${body || `<tr><td colspan="16" class="empty">لسه مفيش حركات للنوع ده — سجّلي أول شراء من الفورم فوق.</td></tr>`}</tbody>
      ${days.length ? `<tfoot>${foot}</tfoot>` : ""}
    </table></div>`;
}

const tile = (ic, lb, num, sub, cls = "") => `<div class="tile ${cls}"><div class="ic">${ic}</div><div class="num">${num}</div><div class="lb">${lb}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;

function ptCard(t) {
    const c = ptCfg(t), s = ptState(c);
    const jars = ptStock(c, "jar"), tins = ptStock(c, "tin");
    const m = today().slice(0, 7);
    const salesM = sum(ptSales(c).filter(e => e.day.slice(0, 7) == m), e => +e.total);
    const big = s.k == "none" ? money(salesM) : s.k == "ok" ? money(s.left) : money(s.spent);
    const bigLabel = s.k == "none" ? "مبيعات الشهر" : s.k == "ok" ? "فاضل من الميزانية" : "اتصرف من الميزانية";
    return `<div class="tcard ${s.k}" data-type="${t.id}" role="button" tabindex="0">
      <div class="tcard-top"><span class="tname">${esc(c.name || "بدون اسم")}</span><span class="badge ${s.badge}">${s.short}</span></div>
      <div class="tbig">${big}</div>
      <div class="tlabel">${bigLabel}</div>
      <div class="bar ${s.k}"><i style="width:${s.k == "none" ? 0 : s.pct}%"></i></div>
      <div class="tmeta"><span>🥫 صفايح <b>${qtyFmt(tins)}</b></span><span>🫙 عبوات <b>${qtyFmt(jars)}</b></span><span>💵 الشهر <b>${money(salesM)}</b></span></div>
    </div>`;
}
function ptCards(head = true) {
    const list = ptAll();
    const headHtml = `<div class="sec-head"><h3>🧾 جرد المنتجات</h3><button class="btn-line" data-newtype="1">＋ نوع جديد</button></div>`;
    const grid = list.length
        ? `<div class="typegrid">${list.map(ptCard).join("")}</div>`
        : `<p class="empty">لسه مفيش أنواع. اضغطي «＋ نوع جديد» وحددي الصفيحة والعبوة والميزانية.</p>`;
    return `<section class="pt-sec">${head ? headHtml : ""}${grid}</section>`;
}
function prodOpts(sel) {
    return `<option value="">— بدون —</option>` + P.filter(p => !p.hidden).map(p => `<option value="${p.id}" ${String(p.id) === String(sel) ? "selected" : ""}>${esc(p.name)} (${esc(p.unit)})</option>`).join("");
}
function ptForm(t) {
    const c = t ? ptCfg(t) : { name: "", tin: 0, pack: 0, print: 0, budget: 0, jarsPerTin: 0, tinId: null, jarId: null };
    const jar = ptHas(c.jarId) ? prod(c.jarId) : null;
    const tin = ptHas(c.tinId) ? prod(c.tinId) : null;
    return `<form class="f" id="ptype">
      <input type="hidden" name="rowid" value="${t ? t.id : ""}">
      <label class="wide">اسم النوع<input name="name" type="text" value="${esc(c.name)}" placeholder="عسل أسود"></label>
      <label>الصفيحة (الخام)<select name="tinId">${prodOpts(c.tinId)}</select></label>
      <label>العبوة (اللي بتتباع)<select name="jarId">${prodOpts(c.jarId)}</select></label>
      ${input("kg", "وزن الصفيحة (كجم)", "number", c.kg || "")}
      ${input("kgPrice", "سعر الكيلو", "number", c.kgPrice || "")}
      ${input("tin", "ثمن الصفيحة (اختياري لو مش هتكتبي الوزن وسعر الكيلو)", "number", c.tin || "")}
      ${input("jarsPerTin", "بتطلع كام عبوة من الصفيحة", "number", c.jarsPerTin || "")}
      ${input("pack", "تعبئة ونقل (للعبوة)", "number", c.pack || "")}
      ${input("print", "طباعة (للعبوة)", "number", c.print || "")}
      ${input("tinWholesale", "سعر جملة الصفيحة", "number", tin ? tin.wholesale : "")}
      ${input("tinRetail", "سعر قطاعي الصفيحة", "number", tin ? tin.retail : "")}
      ${input("wholesale", "سعر جملة العبوة", "number", jar ? jar.wholesale : "")}
      ${input("retail", "سعر قطاعي العبوة", "number", jar ? jar.retail : "")}
      <label class="wide">ميزانية النوع (حد الشراء)<input name="budget" type="number" step="any" min="0" value="${esc(c.budget || "")}"></label>
      <button>💾 حفظ النوع</button>
    </form>`;
}
function ptNewView() {
    return `<div class="pt-head"><div><button class="btn-line" data-page="types">→ رجوع</button><h2 class="pt-title">➕ نوع جديد</h2><p class="pt-sub">اختاري الصفيحة (الخام) والعبوة (اللي بتتباع)، وحددي الميزانية والأسعار.</p></div></div>
    <section class="narrow-box">${ptForm(null)}</section>`;
}

async function all(table) {
    let out = [];
    for (let i = 0; ; i += 1000) {
        const { data, error } = await db.from(table).select("*").order("id").range(i, i + 999);
        if (error) throw error;
        out = out.concat(data);
        if (data.length < 1000) return out;
    }
}
async function load() {
    try { [P, E] = await Promise.all([all("products"), all("entries")]); render(); }
    catch (e) { alert("مشكلة في تحميل البيانات: " + e.message); }
}
async function save(table, row, id) {
    const q = db.from(table);
    const { error } = await (id ? q.update(row).eq("id", id) : q.insert(row));
    if (error) alert("ما اتحفظش: " + error.message);
    return !error;
}

const table = (head, rows) => `<table><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") || "<tr><td>لا توجد بيانات</td></tr>"}</table>`;
const box = (t, body) => `<section><h3>${t}</h3>${body}</section>`;
const card = (t, v, ic = "", cls = "") => `<div class="card ${cls}">${ic ? ic + " " : ""}${t}<b>${money(v)}</b></div>`;
const input = (n, l, type = "number", val = "") => `<label>${l}<input name="${n}" type="${type}" value="${esc(val)}" ${type == "number" ? 'step="any" min="0"' : ""}></label>`;
const select = (n, l, opts) => `<label>${l}<select name="${n}">${opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join("")}</select></label>`;
const form = (id, body, btn = "حفظ") => `<form class="f" id="${id}">${body}<button>${btn}</button></form>`;
const items = () => P.filter(p => !p.hidden).map(p => [p.id, `${p.name} (${p.unit}) - متاح ${stock(p.id)}`]);
const methods = () => select("method", "طريقة الدفع", ["كاش", "InstaPay", "فودافون كاش", "بنك"].map(x => [x, x]));
const history = types => `<div class="hist">${table(["التاريخ", "النوع", "البيان", "الكمية", "الإجمالي", "المدفوع", ""],
    E.filter(e => types.includes(e.type)).reverse().slice(0, 100).map(e => [arDate(e.day), names[e.type],
    esc([prod(e.product_id)?.name, e.party, e.note].filter(Boolean).join(" - ")), e.qty || "", money(e.total), money(e.paid),
    `<button data-del="${e.id}">إلغاء</button>`]))}</div>`;

const views = {
    home() {
        const m = stats(E.filter(e => e.day.slice(0, 7) == today().slice(0, 7)));
        const w = new Date(); w.setDate(w.getDate() - (w.getDay() + 1) % 7);
        const low = P.filter(p => !p.hidden && stock(p.id) <= p.min_qty || (p.expiry && new Date(p.expiry) - Date.now() < 30 * 864e5));
        return `<div class="cards">${card("مبيعات اليوم", stats(E.filter(e => e.day == today())).sales, "💵", "ok")}${card("ربح الأسبوع", stats(E.filter(e => e.day >= iso(w))).profit, "📈")}${card("ربح الشهر", m.profit, "📊")}${card("مصاريف الشهر", m.exp, "🧾", "gold")}${card("الخزنة (كاش)", sum(E.filter(e => e.method == "كاش"), flow), "💰")}${card("لينا", sum(balances("sale", "collect"), x => x[1]), "🤝", "blue")}${card("علينا", sum(balances("purchase", "pay"), x => x[1]), "📤", "bad")}</div>
    ${ptCards()}
    <div class="grid">${box("المبيعات والمصاريف والربح (6 شهور)", '<canvas id="c1"></canvas>')}${box("مصاريف الشهر راحت فين", E.some(e => e.type == "expense" && e.day.slice(0, 7) == today().slice(0, 7)) ? '<canvas id="c2"></canvas>' : '<p class="empty">مفيش مصاريف متسجلة الشهر ده</p>')}${box("نواقص وقرب انتهاء", table(["الصنف", "المتاح", "الصلاحية"], low.map(p => [`<span class="low">${esc(p.name)}</span>`, stock(p.id), p.expiry || ""])))}</div>`;
    },
    sales: () => `<div class="grid2">${box("فاتورة بيع", form("sale", select("product_id", "الصنف", items()) + input("qty", "الكمية") + select("kind", "السعر", [["retail", "قطاعي"], ["wholesale", "جملة"]]) + input("discount", "خصم") + input("party", "العميل (لازم للآجل)", "text") + input("paid", "المدفوع (فاضي = الكل)") + methods()))}${box("فواتير البيع", history(["sale"]))}</div>`,
    buy: () => `<div class="grid2">${box("فاتورة شراء", form("purchase", select("product_id", "الصنف", items()) + input("qty", "الكمية") + input("price", "سعر الوحدة") + input("party", "المورد", "text") + input("paid", "المدفوع (فاضي = الكل)") + methods()))}${box("فواتير الشراء", history(["purchase"]))}</div>`,
    stock: () => `<div class="grid g3">${box("صنف (اكتبي نفس الاسم للتعديل)", form("product", input("name", "الاسم", "text") + select("unit", "الوحدة", ["كجم", "جم", "عبوة", "صفيحة"].map(x => [x, x])) + input("drawer", "الدرج / الرف", "text") + input("expiry", "الصلاحية", "date") + input("cost", "تكلفة شراء الوحدة") + input("extra", "طباعة+عبوة+نقل+عمالة") + input("retail", "سعر القطاعي") + input("wholesale", "سعر الجملة") + input("min_qty", "حد الطلب")))}
    ${box("تعبئة من الخام", form("pack", select("from", "الخام", items()) + input("used", "الكمية المسحوبة") + select("to", "المعبأ", items()) + input("made", "عدد العبوات"), "تعبئة"))}
    ${box("هالك", form("waste", select("product_id", "الصنف", items()) + input("qty", "الكمية") + input("note", "السبب", "text")))}</div>
    <div class="grid stack">${box("المخزون", table(["الصنف", "الدرج", "المتاح", "التكلفة", "قطاعي", "جملة", ""], P.filter(p => !p.hidden).map(p => [esc(p.name), esc(p.drawer), `${stock(p.id)} ${p.unit}`, money(+p.cost + +p.extra), money(p.retail), money(p.wholesale), `<button data-hide="${p.id}">حذف</button>`])))}</div>
    <div class="grid stack">${box("حركة التعبئة والهالك", history(["adjust", "waste"]))}</div>`,
    cash() {
        const c = l => sum(l.filter(e => e.method == "كاش"), flow);
        const day = today();
        const opening = c(E.filter(e => e.day < day));
        const d = E.filter(e => e.day == day);
        const tin = sum(d.filter(e => e.method == "كاش" && flow(e) > 0), flow);
        const tout = -sum(d.filter(e => e.method == "كاش" && flow(e) < 0), flow);
        const expected = c(E);
        const closed = E.find(e => e.type == "close" && e.day == day);
        const diff = closed ? +closed.paid - +closed.total : 0;
        const close = table(["البند", "المبلغ"], [
            ["رصيد أول اليوم", money(opening)],
            ["داخل اليوم", money(tin)],
            ["خارج اليوم", money(tout)],
            ["<b>المفروض في الدرج</b>", "<b>" + money(expected) + "</b>"],
            ["اللي عدّيته", closed ? money(closed.paid) : "لسه"],
            ["الفرق", closed ? (Math.abs(diff) < 0.01 ? "مظبوط" : money(diff)) : "—"]
        ]) + (closed ? "" : form("close", input("paid", "الكاش اللي عدّيته") + `<input type="hidden" name="expected" value="${expected}">`, "احفظي التقفيل"));
        return `<div class="cards">${["كاش", "InstaPay", "فودافون كاش", "بنك"].map(k => card(k, sum(E.filter(e => e.method == k), flow))).join("")}</div><div class="grid">${box("تقفيل اليوم", close)}${box("مصروف / إيداع / سحب", form("money", select("type", "النوع", [["expense", "مصروف"], ["capital", "إيداع / رأس مال"], ["withdraw", "سحب"]]) + input("paid", "المبلغ") + input("note", "البند (إيجار، كهربا...)", "text") + methods()))}</div><div class="grid stack">${box("الحركات", history(["expense", "capital", "withdraw", "collect", "pay", "close"]))}</div>`;
    },

    debts: () => `<div class="grid">${box("لينا عند العملاء", table(["العميل", "المبلغ"], balances("sale", "collect").map(x => [esc(x[0]), money(x[1])])))}${box("علينا للموردين", table(["المورد", "المبلغ"], balances("purchase", "pay").map(x => [esc(x[0]), money(x[1])])))}${box("تحصيل أو سداد", form("debt", select("who", "الاسم", balances("sale", "collect").map(x => ["collect|" + x[0], "تحصيل من " + x[0]]).concat(balances("purchase", "pay").map(x => ["pay|" + x[0], "سداد لـ " + x[0]]))) + input("paid", "المبلغ") + methods()))}</div>`,
    reports() {
        const from = repFrom || today().slice(0, 8) + "01", to = repTo || today();
        const list = E.filter(e => e.day >= from && e.day <= to);
        const s = stats(list);
        const cogs = sum(list.filter(e => e.type == "sale"), e => e.cost);
        const waste = sum(list.filter(e => e.type == "waste"), e => e.cost);
        const stmt = table(["البند", "المبلغ"], [
            ["المبيعات", money(s.sales)],
            ["تكلفة المبيعات", "(" + money(cogs) + ")"],
            ["<b>إجمالي الربح</b>", "<b>" + money(s.sales - cogs) + "</b>"],
            ["المصاريف", "(" + money(s.exp) + ")"],
            ["الهالك", "(" + money(waste) + ")"],
            ["<b>صافي الربح</b>", "<b>" + money(s.sales - cogs - s.exp - waste) + "</b>"]
        ]);
        const months = [...new Set(list.map(e => e.day.slice(0, 7)))].sort().reverse();
        const monthly = table(["الشهر", "مبيعات", "تكلفة المبيعات", "إجمالي الربح", "مصاريف", "صافي الربح"], months.map(m => {
            const l = list.filter(e => e.day.startsWith(m)), ms = stats(l);
            const mc = sum(l.filter(e => e.type == "sale"), e => e.cost), mw = sum(l.filter(e => e.type == "waste"), e => e.cost);
            return [arMonth(m), money(ms.sales), money(mc), money(ms.sales - mc), money(ms.exp), money(ms.sales - mc - ms.exp - mw)];
        }));
        return `<div class="cards"><label>من<input id="from" type="date" value="${from}"></label><label>إلى<input id="to" type="date" value="${to}"></label><button id="csv">تصدير Excel</button><button id="backup">نسخة احتياطية</button></div><div class="grid stack">${box("قايمة الدخل", `<div class="narrow">${stmt}</div>` + (list.length ? "" : '<p class="empty">مفيش حركات في الفترة دي</p>'))}${box("شهري", monthly)}</div>`;
    },

    types: () => `<div class="sec-head"><h3>كل الأنواع</h3><button class="btn-line" data-newtype="1">＋ نوع جديد</button></div>${ptCards(false)}<div class="grid stack">${box("ملخص المخزون والميزانية لكل نوع", ptAll().length ? table(["النوع", "صفايح", "عبوات", "الميزانية", "اتصرف", "فاضل", "الحالة"], ptAll().map(t => {
        const c = ptCfg(t), s = ptState(c);
        return [esc(c.name), qtyFmt(ptStock(c, "tin")), qtyFmt(ptStock(c, "jar")), money(c.budget), money(s.spent), money(c.budget - s.spent), `<span class="badge ${s.badge}">${s.short}</span>`];
    })) : '<p class="empty">لسه مفيش أنواع. اضغطي «＋ نوع جديد».</p>')}</div>`,

    type() {
        const t = typeId ? ptRow(typeId) : null;
        if (!t) {
            if (typeId) return `<div class="grid stack">${box("النوع مش موجود", '<p class="empty">النوع ده اتحذف أو مش موجود.</p><button class="btn-line" data-page="types">رجوع لجرد المنتجات</button>')}</div>`;
            return ptNewView();
        }
        const c = ptCfg(t), s = ptState(c);
        const tin = ptHas(c.tinId) ? prod(c.tinId) : null, jar = ptHas(c.jarId) ? prod(c.jarId) : null;
        const tins = ptStock(c, "tin"), jars = ptStock(c, "jar");
        const buys = ptPurchases(c);
        const tinBuys = buys.filter(e => String(e.product_id) == String(c.tinId));
        const jarBuys = buys.filter(e => String(e.product_id) == String(c.jarId));
        const tinQty = sum(tinBuys, e => +e.qty), tinTot = sum(tinBuys, e => +e.total), tinPaid = sum(tinBuys, e => +e.paid);
        const jarQty = sum(jarBuys, e => +e.qty), jarTot = sum(jarBuys, e => +e.total), jarPaid = sum(jarBuys, e => +e.paid);
        const lastTin = tinBuys.slice().sort((a, b) => b.id - a.id)[0];
        const sales = ptSales(c).slice().sort((a, b) => a.day == b.day ? (b.id - a.id) : (a.day < b.day ? 1 : -1));
        const waste = ptWaste(c);
        const salesTot = sum(sales, e => +e.total), cogs = sum(sales, e => +e.cost), wasteCost = sum(waste, e => +e.cost);
        const soldQty = sum(sales, e => +e.qty);
        const profit = salesTot - cogs - wasteCost;
        const tinPrice = ptTinPrice(c, tin);
        const jarCost = c.jarsPerTin > 0 ? tinPrice / c.jarsPerTin + c.pack + c.print : (jar ? +jar.cost + +jar.extra : 0);
        const retail = jar ? +jar.retail : 0, wholesale = jar ? +jar.wholesale : 0;
        const moves = ptMoves(c).slice().sort((a, b) => b.id - a.id).slice(0, 80).map(e => [
            arDate(e.day), names[e.type] || e.type, esc([prod(e.product_id)?.name, e.party, e.note].filter(Boolean).join(" - ")),
            qtyLtr(e.qty), e.total ? money(e.total) : "—", e.paid ? money(e.paid) : "—", `<button data-del="${e.id}">إلغاء</button>`
        ]);

        const acts = [
            tin ? `<option value="tinbuy">شراء صفائح</option>` : "",
            jar ? `<option value="jarbuy">شراء عبوات</option>` : "",
            jar ? `<option value="sale">بيع عبوات</option>` : "",
            tin && jar ? `<option value="pack">تعبئة صفائح ← عبوات</option>` : ""
        ].join("");

        const quick = `<form class="qf" id="ptquick" data-tid="${t.id}" data-act="tinbuy">
          <input type="hidden" name="tid" value="${t.id}">
          <label class="q-day">التاريخ<input name="day" type="date" value="${today()}"></label>
          <label class="q-act">الحركة<select name="act">${acts}</select></label>
          <label class="q-qty">العدد<input name="qty" type="number" step="any" min="0" required></label>
          <label class="q-price">السعر<input name="price" type="number" step="any" min="0"></label>
          <label class="q-kind">السعر<select name="kind"><option value="retail">قطاعي</option><option value="wholesale">جملة</option></select></label>
          <label class="q-paid">المدفوع<input name="paid" type="number" step="any" min="0" placeholder="= الإجمالي"></label>
          <label class="q-name">الاسم<input name="party" type="text" placeholder="مورد / عميل"></label>
          <label class="q-method">طريقة الدفع<select name="method"><option>كاش</option><option>InstaPay</option><option>فودافون كاش</option><option>بنك</option></select></label>
          <button>➕ سجّل</button>
          <div class="q-hint"></div>
        </form>`;

        return `<div class="pt-head">
      <div>
        <button class="btn-line" data-page="types">→ رجوع</button>
        <h2 class="pt-title">🍯 ${esc(c.name || "بدون اسم")}</h2>
        <p class="pt-sub">جرد النوع: كل يوم في صف — المشتريات، المخزون، التكاليف والأسعار، المبيعات والأرباح.</p>
        <div class="pt-chips">
          <span class="chip">🥫 ثمن الصفيحة <b>${money(tinPrice)}</b>${c.kg > 0 && c.kgPrice > 0 ? ` <i>= ${qtyFmt(c.kg)} كجم × ${money(c.kgPrice)}/كجم</i>` : ""}</span>
          <span class="chip">🫙 تكلفة العبوة <b>${money(jarCost)}</b></span>
          <span class="chip">📦 المتاح <b>${qtyFmt(tins)} صفيحة + ${qtyFmt(jars)} عبوة</b></span>
        </div>
      </div>
      <div class="pt-actions"><button class="btn-line" data-ptedit="1">⚙️ تعديل النوع</button></div>
    </div>

    <div class="banner ${s.k}">
      <div class="bic">${s.k == "ok" ? "✅" : s.k == "stop" ? "🛑" : s.k == "again" ? "🔄" : "⚪"}</div>
      <div class="bbody">
        <div class="bt">${s.title}</div>
        <div class="bm">${s.msg}</div>
        <div class="bar ${s.k}"><i style="width:${s.pct}%"></i></div>
        <div class="brow"><span>الميزانية <b>${money(c.budget)}</b></span><span>اتصرف <b>${money(s.spent)}</b></span>${c.budget - s.spent < 0 ? `<span>زيادة عن الميزانية <b>${money(s.spent - c.budget)}</b></span>` : `<span>فاضل <b>${money(c.budget - s.spent)}</b></span>`}<span>${c.cycleStart ? "الدورة بدأت " + arDate(c.cycleStart) : "المصروف على كل مشتريات النوع"}</span></div>
        ${s.k == "again" ? `<button class="btn-solid" data-ptcycle="${t.id}">🔄 ابدأي دورة جديدة</button>` : ""}
      </div>
    </div>

    ${quick}
    ${ptTable(c)}
    <p class="mini">تكلفة العبوة = ${c.jarsPerTin > 0 ? `${money(tinPrice)} ÷ ${qtyFmt(c.jarsPerTin)} عبوة` : "ثمن الصفيحة ÷ عدد العبوات (حدديه من «تعديل النوع»)"} + ${money(c.pack)} تعبئة ونقل + ${money(c.print)} طباعة = <b>${money(jarCost)}</b> · ربح العبوة قطاعي <b>${money(retail - jarCost)}</b> وجملة <b>${money(wholesale - jarCost)}</b>.</p>

    <details class="moves"><summary>كل الحركات والإلغاء (${ptMoves(c).length})</summary>
      ${table(["التاريخ", "الحركة", "البيان", "العدد", "الإجمالي", "المدفوع", ""], moves)}
    </details>

    ${ptEdit ? `<section class="narrow-box" id="ptsettings"><h3>⚙️ تعديل النوع</h3>${ptForm(t)}<button class="btn-danger-line" data-ptdel="${t.id}">🗑 حذف النوع</button></section>` : ""}`;
    },

};

function draw() {
    const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return iso(d).slice(0, 7); });
    const s = months.map(m => stats(E.filter(e => e.day.startsWith(m))));
    charts.push(new Chart($("#c1"), {
        data: {
            labels: months, datasets: [
                { type: "bar", label: "المبيعات", data: s.map(x => x.sales), backgroundColor: "#1f4d3a" },
                { type: "bar", label: "المصاريف", data: s.map(x => x.exp), backgroundColor: "#a9c4b5" },
                { type: "line", label: "صافي الربح", data: s.map(x => x.profit), borderColor: "#bf8c3e" }]
        }
    }));
    if (!$("#c2")) return;
    const x = {};
    E.filter(e => e.type == "expense" && e.day.startsWith(months[5])).forEach(e => x[e.note || "أخرى"] = (x[e.note || "أخرى"] || 0) + +e.total);
    charts.push(new Chart($("#c2"), { type: "doughnut", data: { labels: Object.keys(x), datasets: [{ data: Object.values(x), backgroundColor: ["#1f4d3a", "#bf8c3e", "#6f9a84", "#a9c4b5", "#a9503a", "#e0c89a"] }] } }));
}
function drawType() {
    const el = $("#ct"); if (!el) return;
    const t = typeId ? ptRow(typeId) : null; if (!t) return;
    const c = ptCfg(t);
    const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return iso(d).slice(0, 7); });
    const sales = ptSales(c);
    const tot = months.map(m => sum(sales.filter(e => e.day.startsWith(m)), e => +e.total));
    const prof = months.map(m => sum(sales.filter(e => e.day.startsWith(m)), e => +e.total - +e.cost));
    charts.push(new Chart(el, {
        data: {
            labels: months, datasets: [
                { type: "bar", label: "مبيعات النوع", data: tot, backgroundColor: "#1f4d3a" },
                { type: "line", label: "الربح", data: prof, borderColor: "#bf8c3e" }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { font: { family: "Cairo" }, boxWidth: 12 } } }, scales: { y: { beginAtZero: true, grid: { color: "#eee8d8" } }, x: { grid: { display: false } } } }
    }));
}
function qSync() {
    const f = document.getElementById("ptquick");
    if (!f) return;
    const t = ptRow(f.dataset.tid);
    if (!t) return;
    const c = ptCfg(t);
    const act = f.querySelector('[name="act"]').value;
    f.dataset.act = act;
    const hint = f.querySelector(".q-hint"), price = f.querySelector('[name="price"]');
    const tin = ptHas(c.tinId) ? prod(c.tinId) : null, jar = ptHas(c.jarId) ? prod(c.jarId) : null;
    const tp = ptTinPrice(c, tin);
    if (act == "tinbuy") {
        if (price) price.value = tp || "";
        hint.textContent = tin
            ? "شراء " + tin.name + (c.kg > 0 && c.kgPrice > 0 ? " — الصفيحة " + qtyFmt(c.kg) + " كجم × " + money(c.kgPrice) + " للكيلو = " + money(tp) : "") + " · متاح دلوقتي " + qtyFmt(ptStock(c, "tin")) + " " + tin.unit
            : "";
    } else if (act == "jarbuy") {
        if (price) price.value = jar ? (jar.cost || "") : "";
        hint.textContent = jar ? "شراء " + jar.name + " — متاح دلوقتي " + qtyFmt(ptStock(c, "jar")) : "";
    } else if (act == "sale") {
        hint.textContent = jar ? "بيع " + jar.name + " — قطاعي " + money(+jar.retail) + " · جملة " + money(+jar.wholesale) + " · متاح " + qtyFmt(ptStock(c, "jar")) : "";
    } else {
        hint.textContent = c.jarsPerTin > 0
            ? "كل صفيحة بتطلع " + qtyFmt(c.jarsPerTin) + " عبوة — متاح " + qtyFmt(ptStock(c, "tin")) + " صفيحة"
            : "حددي «كام عبوة بتطلع من الصفيحة» من «تعديل النوع» الأول";
    }
}
function render() {
    charts.forEach(c => c.destroy()); charts = [];
    $("#nav").innerHTML = Object.entries(pages).map(([k, v]) => `<button data-page="${k}" class="${k == page ? "on" : ""}">${v}</button>`).join("");
    const dp = $("#today"); if (dp) dp.textContent = "📅 " + arDate(today());
    $("#main").innerHTML = (pages[page] ? `<h2>${pages[page]}</h2>` : "") + views[page]();
    if (page == "home") draw();
    if (page == "type") qSync();
}
function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + text]));
    a.download = name; a.click();
}

async function submit(id, f) {
    const n = k => Number(f[k] || 0), p = prod(f.product_id);
    const base = { day: today(), type: id, method: f.method };
    const fail = m => (alert(m), false);
    if (id == "product") {
        if (!f.name.trim()) return fail("اكتبي اسم الصنف");
        const old = P.find(x => x.name == f.name.trim());
        return save("products", { name: f.name.trim(), unit: f.unit, drawer: f.drawer, expiry: f.expiry || null, cost: n("cost"), extra: n("extra"), retail: n("retail"), wholesale: n("wholesale"), min_qty: n("min_qty"), hidden: false }, old?.id);
    } if (id == "close") {
        if (f.paid === "") return fail("اكتبي الكاش اللي عدّيته");
        return save("entries", { ...base, type: "close", paid: n("paid"), total: n("expected"), method: "كاش" });
    }
    if (id == "money") return n("paid") > 0 ? save("entries", { ...base, type: f.type, note: f.note, paid: n("paid"), total: n("paid") }) : fail("اكتبي المبلغ");
    if (id == "debt") {
        if (!f.who || n("paid") <= 0) return fail("اختاري الاسم واكتبي المبلغ");
        const i = f.who.indexOf("|");
        return save("entries", { ...base, type: f.who.slice(0, i), party: f.who.slice(i + 1), paid: n("paid"), total: n("paid") });
    }
    if (id == "ptype") {
        const name = (f.name || "").trim();
        if (!name) return fail("اكتبي اسم النوع");
        const old = f.rowid ? ptRow(f.rowid) : ptAll().find(x => (x.party || "").trim() == name);
        const prev = old ? ptCfg(old) : {};
        const cfg = {
            tin: n("tin"), pack: n("pack"), print: n("print"), budget: n("budget"), jarsPerTin: n("jarsPerTin"),
            kg: n("kg"), kgPrice: n("kgPrice"),
            tinId: f.tinId ? +f.tinId : null, jarId: f.jarId ? +f.jarId : null,
            cycleStart: prev.cycleStart || "", cycleFrom: prev.cycleFrom || 0
        };
        if (cfg.tinId && cfg.jarId && cfg.tinId == cfg.jarId) return fail("الصفيحة والعبوة لازم يكونوا صنفين مختلفين");
        const ok = await save("entries", { day: today(), type: "ptype", party: name, qty: 0, price: 0, cost: 0, total: 0, paid: 0, method: null, note: JSON.stringify(cfg) }, old ? old.id : undefined);
        if (!ok) return false;
        if (cfg.jarId) await save("products", { retail: n("retail"), wholesale: n("wholesale") }, cfg.jarId);
        if (cfg.tinId) await save("products", { retail: n("tinRetail"), wholesale: n("tinWholesale") }, cfg.tinId);
        return true;
    }
    if (id == "ptbuy") {
        const t = ptRow(f.tid);
        if (!t) return fail("النوع مش موجود");
        const c = ptCfg(t);
        const lines = [];
        if (c.tinId && n("tqty") > 0) lines.push({ pid: c.tinId, qty: n("tqty"), price: n("tprice") });
        if (c.jarId && n("jqty") > 0) lines.push({ pid: c.jarId, qty: n("jqty"), price: n("jprice") });
        if (!lines.length) return fail("اكتبي عدد صفايح أو عدد عبوات");
        if (lines.some(l => l.price <= 0)) return fail("اكتبي سعر الصفيحة أو العبوة");
        const tot = lines.reduce((a, l) => a + l.qty * l.price, 0);
        let left = f.paid === "" || f.paid === undefined ? tot : n("paid");
        const party = (f.party || "").trim();
        if (left > tot) return fail("المدفوع أكبر من إجمالي الفاتورة");
        if (left < tot && !party) return fail("اكتبي اسم المورد عشان الباقي يتسجل");
        for (const l of lines) {
            const total = l.qty * l.price;
            const paid = Math.min(left, total);
            left = Math.round((left - paid) * 100) / 100;
            const pr = prod(l.pid);
            const avg = (Math.max(stock(l.pid), 0) * pr.cost + total) / (Math.max(stock(l.pid), 0) + l.qty);
            const ok = await save("entries", { day: today(), type: "purchase", method: f.method, product_id: l.pid, party, qty: l.qty, price: l.price, total, paid, cost: 0 });
            if (!ok) return false;
            await save("products", { cost: avg }, l.pid);
        }
        return true;
    }
    if (id == "ptquick") {
        const t = ptRow(f.tid);
        if (!t) return fail("النوع مش موجود");
        const c = ptCfg(t);
        const day = f.day || today();
        const qty = n("qty");
        if (!(qty > 0)) return fail("اكتبي العدد");
        if (f.act == "pack") {
            if (!c.tinId || !c.jarId) return fail("اربطي الصفيحة والعبوة الأول");
            if (!(c.jarsPerTin > 0)) return fail("حددي كام عبوة بتطلع من الصفيحة من «تعديل النوع»");
            if (qty > ptStock(c, "tin")) return fail("الصفايح المتاحة أقل من كده");
            const made = Math.round(qty * c.jarsPerTin * 1000) / 1000;
            const ok1 = await save("entries", { day: day, type: "adjust", product_id: c.tinId, qty: -qty, note: "تعبئة" });
            if (!ok1) return false;
            return save("entries", { day: day, type: "adjust", product_id: c.jarId, qty: made, note: "تعبئة" });
        }
        const pid = f.act == "tinbuy" ? c.tinId : c.jarId;
        const p = prod(pid);
        if (!p) return fail("اربطي الصنف بالنوع الأول");
        const price = f.act == "sale" ? +p[f.kind || "retail"] : n("price");
        if (!(price > 0)) return fail("اكتبي السعر");
        const total = price * qty;
        const paid = f.paid === "" || f.paid === undefined ? total : n("paid");
        const party = (f.party || "").trim();
        if (paid > total) return fail("المدفوع أكبر من الإجمالي");
        if (paid < total && !party) return fail("اكتبي الاسم عشان الباقي يتسجل");
        if (f.act == "sale") {
            if (qty > ptStock(c, "jar")) return fail("العبوات المتاحة أقل من كده");
            const unitCost = +p.cost + +p.extra;
            return save("entries", { day: day, type: "sale", method: f.method, product_id: pid, party: party, qty: qty, price: price, total: total, paid: paid, cost: unitCost * qty });
        }
        const avg = (Math.max(stock(pid), 0) * p.cost + total) / (Math.max(stock(pid), 0) + qty);
        const ok2 = await save("entries", { day: day, type: "purchase", method: f.method, product_id: pid, party: party, qty: qty, price: price, total: total, paid: paid, cost: 0 });
        if (!ok2) return false;
        await save("products", { cost: avg }, pid);
        return true;
    }
    if (id == "pack") {
        const a = prod(f.from), b = prod(f.to);
        if (!a || !b || a == b || n("used") <= 0 || n("made") <= 0 || n("used") > stock(a.id)) return fail("راجعي الأصناف والكميات");
        return save("entries", [{ day: today(), type: "adjust", product_id: a.id, qty: -n("used") }, { day: today(), type: "adjust", product_id: b.id, qty: n("made") }]);
    }
    if (!p || n("qty") <= 0) return fail("اختاري الصنف واكتبي الكمية");
    if (id != "purchase" && n("qty") > stock(p.id)) return fail("الكمية مش متاحة في المخزون");
    const unitCost = +p.cost + +p.extra;
    if (id == "waste") return save("entries", { ...base, product_id: p.id, qty: n("qty"), note: f.note, cost: unitCost * n("qty") });
    const price = id == "sale" ? +p[f.kind] : n("price");
    const total = price * n("qty") - n("discount");
    const paid = f.paid === "" ? total : n("paid");
    const party = (f.party || "").trim();
    if (total < 0 || paid > total) return fail("راجعي الخصم والمدفوع");
    if (paid < total && !party) return fail("اكتبي الاسم عشان الباقي يتسجل");
    const avg = (Math.max(stock(p.id), 0) * p.cost + total) / (Math.max(stock(p.id), 0) + n("qty"));
    const ok = await save("entries", { ...base, product_id: p.id, party, qty: n("qty"), price, total, paid, cost: id == "sale" ? unitCost * n("qty") : 0 });
    if (ok && id == "purchase") await save("products", { cost: avg }, p.id);
    return ok;
}

document.addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target)), btn = ev.target.querySelector("button");
    btn.disabled = true;
    if (ev.target.id == "login") {
        const { error } = await db.auth.signInWithPassword(f);
        if (error) alert("الإيميل أو كلمة السر غلط"); else await start();
    } else if (await submit(ev.target.id, f)) {
        await load();
        if (ev.target.id == "ptype") {
            const t = ptAll().find(x => (x.party || "").trim() == (f.name || "").trim());
            if (t) { typeId = t.id; ptEdit = false; render(); window.scrollTo({ top: 0 }); }
        }
    }
    btn.disabled = false;
});
document.addEventListener("click", async ev => {
    const tc = ev.target.closest("[data-type]");
    if (tc) { typeId = +tc.dataset.type; ptEdit = false; page = "type"; render(); return; }
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.page) { page = b.dataset.page; ptEdit = false; render(); }
    if (b.dataset.newtype) { typeId = null; ptEdit = false; page = "type"; render(); }
    if (b.dataset.ptedit) {
        ptEdit = !ptEdit; render();
        const box = document.getElementById("ptsettings");
        if (box) box.scrollIntoView({ block: "center" });
    }
    if (b.dataset.ptcycle) {
        const t = ptRow(b.dataset.ptcycle); if (!t) return;
        const c = ptCfg(t);
        if (confirm("تبدأي دورة جديدة؟ المصروف هيبدأ من صفر من تاريخ النهاردة.")) {
            c.cycleStart = today();
            c.cycleFrom = Math.max(0, ...E.map(e => +e.id || 0));
            if (await save("entries", { note: JSON.stringify(c) }, t.id)) await load();
        }
    }
    if (b.dataset.ptdel) {
        if (!confirm("تحذفي النوع ده؟ الفواتير والحركات هتفضل في الحسابات.")) return;
        const { error } = await db.from("entries").delete().eq("id", b.dataset.ptdel);
        if (error) return alert(error.message);
        typeId = null; page = "home"; await load();
    }
    if (b.dataset.del && confirm("تلغي العملية دي؟")) {
        const row = E.find(e => e.id == b.dataset.del);
        const { error } = await db.from("entries").delete().eq("id", b.dataset.del);
        if (error) return alert(error.message);
        if (row && row.type == "purchase" && row.product_id) {
            const left = E.filter(e => e.id != row.id && e.type == "purchase" && e.product_id == row.product_id && +e.qty > 0);
            const q = sum(left, e => e.qty);
            await save("products", { cost: q > 0 ? sum(left, e => e.total) / q : 0 }, row.product_id);
        }
        await load();
    }
    if (b.dataset.hide) {
        const p = prod(b.dataset.hide);
        if (confirm(`تحذفي "${p.name}"؟ المتاح منه ${stock(p.id)}. الفواتير القديمة هتفضل محفوظة.`) && await save("products", { hidden: true }, p.id)) await load();
    }
    if (b.id == "out") { await db.auth.signOut(); location.reload(); }
    if (b.id == "backup") download(`sidra-${today()}.json`, JSON.stringify({ products: P, entries: E }));
    if (b.id == "csv") download(`sidra-${today()}.csv`, ["التاريخ,النوع,الصنف,الاسم,الكمية,الإجمالي,المدفوع"].concat(E.filter(e => e.type != "ptype").map(e => [e.day, names[e.type], prod(e.product_id)?.name, e.party, e.qty, e.total, e.paid].map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))).join("\n"));
});
document.addEventListener("change", ev => {
    if (ev.target.id == "from") { repFrom = ev.target.value; render(); }
    if (ev.target.id == "to") { repTo = ev.target.value; render(); }
});

document.addEventListener("change", ev => {
    if (ev.target.closest("#ptquick")) qSync();
});

async function start() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    await load();
}
if (SUPABASE_URL.startsWith("PUT_")) document.body.innerHTML = "<h2>حطي الرابط والمفتاح في ملف config.js الأول</h2>";
else { db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY); start(); }
