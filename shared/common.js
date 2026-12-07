/* Lecturio Messe-Games – gemeinsame Helfer: Screens, lokaler Highscore, Endscreen */
(function () {
  const Lec = {};

  Lec.$ = (sel, root = document) => root.querySelector(sel);
  Lec.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  Lec.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  Lec.vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* ignore */ } };

  Lec.show = (id) => {
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    const s = document.getElementById(id);
    if (s) s.scrollTop = 0;
    const t = document.getElementById("toast");
    if (t) t.classList.remove("show");
  };

  let toastTimer;
  Lec.toast = (html, kind = "good", ms = 1600) => {
    let t = Lec.$("#toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; Lec.$(".app").appendChild(t); }
    t.innerHTML = html;
    t.className = "toast " + kind;
    requestAnimationFrame(() => t.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), ms);
  };

  /* ---------- Highscore (Prototyp: localStorage auf dem Gerät) ---------- */
  const key = (id) => "lec_lb_" + id;
  Lec.getLB = (id) => { try { return JSON.parse(localStorage.getItem(key(id))) || []; } catch (e) { return []; } };
  Lec.addScore = (id, name, score) => {
    const lb = Lec.getLB(id);
    const entry = { name: name.slice(0, 16), score: Math.round(score), ts: Date.now() };
    lb.push(entry);
    lb.sort((a, b) => b.score - a.score || a.ts - b.ts);
    localStorage.setItem(key(id), JSON.stringify(lb.slice(0, 100)));
    return lb.findIndex((e) => e.ts === entry.ts && e.name === entry.name);
  };
  Lec.renderLB = (el, id, meIdx = -1, top = 10) => {
    const lb = Lec.getLB(id);
    if (!lb.length) { el.innerHTML = '<div class="empty">Noch keine Einträge – sei die/der Erste!</div>'; return; }
    const row = (e, i) => `<li class="${i === meIdx ? "me" : ""}"><span class="rk">${i + 1}.</span><span class="nm">${Lec.esc(e.name)}</span><span class="sc">${e.score.toLocaleString("de-DE")}</span></li>`;
    let html = lb.slice(0, top).map(row).join("");
    if (meIdx >= top) html += '<li class="gap">…</li>' + row(lb[meIdx], meIdx);
    el.innerHTML = `<ol class="lb">${html}</ol>`;
  };
  Lec.lastName = (v) => { if (v !== undefined) localStorage.setItem("lec_name", v); return localStorage.getItem("lec_name") || ""; };

  /* ---------- Endscreen-Baustein ----------
     opts: { gameId, score, headline, sub, detailsHTML, ctaTitle, ctaText, onReplay } */
  Lec.renderEnd = (container, opts) => {
    container.innerHTML = `
      <div class="topbar"><div class="brand">lecturi<span class="o"></span></div><a class="back" href="../index.html">Alle Spiele</a></div>
      <h2 style="margin-top:18px">${opts.headline}</h2>
      <div class="bigscore" id="endScore">0</div>
      <div class="muted small">${opts.sub || "Punkte"}</div>
      <div class="card-box">
        <b>In die Bestenliste eintragen</b>
        <form class="nameform" id="nameForm" autocomplete="off">
          <input id="nameInput" maxlength="16" placeholder="Dein Nickname" value="${Lec.esc(Lec.lastName())}" required>
          <button class="btn small" type="submit">Speichern</button>
        </form>
        <div class="small muted">Nur Nickname – keine personenbezogenen Daten nötig.</div>
        <div id="endLB" style="margin-top:8px"></div>
      </div>
      ${opts.detailsHTML || ""}
      <div class="cta">
        <h3>${opts.ctaTitle || "Fit für die KI-Verordnung?"}</h3>
        <p>${opts.ctaText || "Die Lecturio-Unterweisung „KI-Anwendungen im Unternehmen“ macht Ihr Team in 40 Minuten KI-kompetent – inkl. Teilnahmebescheinigung als Nachweis nach Art. 4 KI-Verordnung."}</p>
      </div>
      <div class="btnrow" style="margin:8px 0 4px">
        <button class="btn" id="replayBtn">Nochmal spielen</button>
      </div>`;
    // Score hochzählen
    const sEl = Lec.$("#endScore", container);
    const target = Math.round(opts.score);
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 900); sEl.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toLocaleString("de-DE"); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);

    const lbEl = Lec.$("#endLB", container);
    Lec.renderLB(lbEl, opts.gameId, -1, 5);
    Lec.$("#nameForm", container).addEventListener("submit", (e) => {
      e.preventDefault();
      const name = Lec.$("#nameInput", container).value.trim();
      if (!name) return;
      Lec.lastName(name);
      const idx = Lec.addScore(opts.gameId, name, target);
      Lec.renderLB(lbEl, opts.gameId, idx, 5);
      e.target.querySelectorAll("input,button").forEach((x) => (x.disabled = true));
      Lec.toast(`Platz ${idx + 1}! 🎉`, "good");
    });
    Lec.$("#replayBtn", container).addEventListener("click", opts.onReplay);
  };

  /* Kapitel der Unterweisung „KI-Anwendungen im Unternehmen“ */
  Lec.CHAPTERS = {
    k1: "Warum der EU AI Act wichtig ist",
    k2: "Sicheres Prompten",
    k3: "Risikoklassen & verbotene Praktiken",
    k4: "Chancen & Risiken",
    k5: "Ethik & Recht",
    k6: "Handlungsempfehlungen & Richtlinien",
  };

  window.Lec = Lec;
})();
