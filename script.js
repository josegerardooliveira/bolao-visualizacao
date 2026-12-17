(function () {
  "use strict";

  /* ============================================================
     CONFIGURAÇÃO DO FIREBASE REALTIME DATABASE (SOMENTE LEITURA)
  ============================================================ */
  const firebaseConfig = {
    apiKey: "AIzaSyD-LW85lvoO1nnav2KIre7rHJAr4dt6pys",
    authDomain: "bolaomegasena-fa7f7.firebaseapp.com",
    databaseURL: "https://bolaomegasena-fa7f7-default-rtdb.firebaseio.com",
    projectId: "bolaomegasena-fa7f7",
    storageBucket: "bolaomegasena-fa7f7.firebasestorage.app",
    messagingSenderId: "927397469252",
    appId: "1:927397469252:web:29caac3f2648cce9937011"
  };

  const BOLAO_ID = "bolao_principal";
  const STORAGE_KEY = "bolao_mega_sena_readonly_v1";

  const defaultState = {
    quotaValue: 10.0,
    participants: [],
    games: [],
    result: []
  };

  let state = loadLocalCache();
  let dbRef = null;

  try {
    if (typeof firebase !== "undefined" && firebaseConfig.apiKey) {
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
      dbRef = firebase.database(app).ref(`boloes/${BOLAO_ID}`);
    }
  } catch (err) {
    console.warn("Firebase não inicializado:", err);
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function normalizeState(rawObj) {
    if (!rawObj || typeof rawObj !== "object") {
      return structuredClone(defaultState);
    }

    const quotaNum = Number(rawObj.quotaValue);
    const participants = Array.isArray(rawObj.participants)
      ? rawObj.participants
          .filter((p) => p && typeof p === "object")
          .map((p) => ({
            id: String(p.id || uid()),
            name: String(p.name || "").trim(),
            quotas: Math.max(1, parseInt(p.quotas, 10) || 1),
            paid: Boolean(p.paid)
          }))
          .filter((p) => p.name.length > 0)
      : [];

    const games = Array.isArray(rawObj.games)
      ? rawObj.games
          .filter((g) => g && typeof g === "object" && Array.isArray(g.numbers))
          .map((g) => {
            const cleanNums = Array.from(
              new Set(
                g.numbers
                  .map((n) => parseInt(n, 10))
                  .filter((n) => Number.isInteger(n) && n >= 1 && n <= 60)
              )
            ).sort((a, b) => a - b);

            const rawCost = Number(g.cost);
            return {
              id: String(g.id || uid()),
              numbers: cleanNums,
              cost: Number.isFinite(rawCost) && rawCost > 0 ? Math.round(rawCost * 100) / 100 : 0
            };
          })
          .filter((g) => g.numbers.length >= 6 && g.numbers.length <= 20)
      : [];

    const result = Array.isArray(rawObj.result)
      ? Array.from(
          new Set(
            rawObj.result
              .map((n) => parseInt(n, 10))
              .filter((n) => Number.isInteger(n) && n >= 1 && n <= 60)
          )
        ).slice(0, 6)
      : [];

    return {
      quotaValue: Number.isFinite(quotaNum) && quotaNum > 0 ? Math.round(quotaNum * 100) / 100 : 10.0,
      participants,
      games,
      result
    };
  }

  function writeLocalCache(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      document.getElementById("storageWarning").style.display = "block";
    }
  }

  function loadLocalCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      return normalizeState(JSON.parse(raw));
    } catch (err) {
      document.getElementById("storageWarning").style.display = "block";
      return structuredClone(defaultState);
    }
  }

  const brlFormatter = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  });

  function formatBRL(value) {
    return brlFormatter.format(Number(value) || 0);
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  function renderSummary() {
    const totalParticipants = state.participants.length;
    let totalQuotas = 0;
    let paidQuotas = 0;
    let paidCount = 0;

    for (const p of state.participants) {
      totalQuotas += p.quotas;
      if (p.paid) {
        paidQuotas += p.quotas;
        paidCount++;
      }
    }

    const totalValue = totalQuotas * state.quotaValue;
    const receivedValue = paidQuotas * state.quotaValue;
    const pendingValue = totalValue - receivedValue;

    document.getElementById("quotaValueDisplay").textContent = formatBRL(state.quotaValue);
    document.getElementById("kpiParticipants").textContent = totalParticipants;
    document.getElementById("kpiPaidCount").textContent = `${paidCount} pago(s)`;
    document.getElementById("kpiQuotas").textContent = totalQuotas;
    document.getElementById("kpiQuotaValueSub").textContent = `Cota: ${formatBRL(state.quotaValue)}`;
    document.getElementById("kpiTotalValue").textContent = formatBRL(totalValue);
    document.getElementById("kpiReceivedValue").textContent = formatBRL(receivedValue);
    document.getElementById("kpiPendingValue").textContent = formatBRL(pendingValue);
  }

  const searchInput = document.getElementById("searchParticipant");

  function renderParticipants() {
    const tbody = document.getElementById("participantsTableBody");
    const query = searchInput.value.trim().toLowerCase();

    const totalQuotas = state.participants.reduce((acc, p) => acc + p.quotas, 0);
    const filtered = state.participants.filter((p) =>
      p.name.toLowerCase().includes(query)
    );

    document.getElementById("participantCountLabel").textContent =
      query
        ? `Exibindo ${filtered.length} de ${state.participants.length} participante(s)`
        : `${state.participants.length} participante(s)`;

    if (state.participants.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum participante cadastrado no bolão ainda.</td></tr>`;
      return;
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum participante encontrado para "${escapeHTML(searchInput.value)}".</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((p, idx) => {
        const amount = p.quotas * state.quotaValue;
        const pct = totalQuotas > 0 ? ((p.quotas / totalQuotas) * 100).toFixed(1).replace(".", ",") : "0,0";
        const statusClass = p.paid ? "status-pago" : "status-pendente";
        const statusLabel = p.paid ? "Pago" : "Pendente";
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${escapeHTML(p.name)}</strong></td>
            <td class="text-center">
              ${p.quotas}
              <span class="pct-badge">(${pct}%)</span>
            </td>
            <td class="text-right">${formatBRL(amount)}</td>
            <td class="text-center">
              <span class="status-badge ${statusClass}">${statusLabel}</span>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  searchInput.addEventListener("input", renderParticipants);

  function renderResultBalls() {
    const container = document.getElementById("resultBallsDisplay");
    if (!state.result.length) {
      container.innerHTML = `<span class="muted-label">Resultado ainda não informado.</span>`;
      return;
    }
    container.innerHTML = state.result
      .map((n) => `<span class="ball hit">${pad2(n)}</span>`)
      .join("");
  }

  function renderGames() {
    const list = document.getElementById("gamesList");
    const footer = document.getElementById("gamesFooter");
    const resultSet = new Set(state.result);
    const hasResult = resultSet.size > 0;

    if (state.games.length === 0) {
      list.innerHTML = `<div class="empty-state">Nenhum jogo cadastrado no bolão ainda.</div>`;
      footer.style.display = "none";
      return;
    }

    let totalCost = 0;
    list.innerHTML = state.games
      .map((g, idx) => {
        totalCost += g.cost || 0;
        const hits = hasResult ? g.numbers.filter((n) => resultSet.has(n)).length : 0;
        let hitLabel = "";
        if (hasResult) {
          let premio = "";
          if (hits === 4) premio = " — QUADRA!";
          else if (hits === 5) premio = " — QUINA!";
          else if (hits === 6) premio = " — SENA!";
          const cls = hits >= 4 ? "hit-badge prize" : "hit-badge";
          hitLabel = `<span class="${cls}">${hits} acerto(s)${premio}</span>`;
        }

        const ballsHTML = g.numbers
          .map((n) => {
            const hitClass = hasResult && resultSet.has(n) ? " hit" : "";
            return `<span class="ball${hitClass}">${pad2(n)}</span>`;
          })
          .join("");

        const costText = g.cost > 0 ? ` • Aposta: ${formatBRL(g.cost)}` : "";

        return `
          <div class="game-item">
            <div>
              <div class="game-meta">
                <strong>Jogo ${idx + 1} (${g.numbers.length} dezenas)${costText}</strong>
                ${hitLabel}
              </div>
              <div class="balls-row">${ballsHTML}</div>
            </div>
          </div>
        `;
      })
      .join("");

    footer.style.display = "flex";
    document.getElementById("gamesTotalCount").textContent = `Total de jogos: ${state.games.length}`;
    document.getElementById("gamesTotalCost").textContent = `Total apostado: ${formatBRL(totalCost)}`;
  }

  function renderAll() {
    renderSummary();
    renderParticipants();
    renderResultBalls();
    renderGames();
  }

  let isFirstSnapshot = true;

  function startReadOnlySync() {
    if (!dbRef) return;

    dbRef.on(
      "value",
      (snapshot) => {
        const data = snapshot.val();
        state = data ? normalizeState(data) : structuredClone(defaultState);
        writeLocalCache(state);
        renderAll();

        if (!isFirstSnapshot) {
          showToast("Bolão atualizado em tempo real.");
        }
        isFirstSnapshot = false;
      },
      (err) => {
        console.error("Erro ao ler dados do Firebase:", err);
        showToast("Não foi possível carregar os dados do bolão.");
      }
    );
  }

  document.getElementById("btnPrint").addEventListener("click", () => {
    window.print();
  });

  renderAll();
  startReadOnlySync();
})();
