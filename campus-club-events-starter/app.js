(function () {
  let state = { clubs: [], events: [], rsvps: [] };
  let selectedClubFilter = "all";
  let inspectorOpen = false;

  const els = {
    statusPill: document.getElementById("status-pill"),
    alertBanner: document.getElementById("alert-banner"),
    alertText: document.getElementById("alert-text"),
    dismissAlertBtn: document.getElementById("dismiss-alert-btn"),
    clubCount: document.getElementById("club-count"),
    eventCount: document.getElementById("event-count"),
    clubsList: document.getElementById("clubs-list"),
    eventsList: document.getElementById("events-list"),
    clubForm: document.getElementById("club-form"),
    eventForm: document.getElementById("event-form"),
    eventClubSelect: document.getElementById("event-club"),
    clubFilter: document.getElementById("club-filter"),
    toggleInspectorBtn: document.getElementById("toggle-inspector-btn"),
    inspectorSection: document.getElementById("inspector-section"),
    inspectorMeta: document.getElementById("inspector-meta"),
    inspectorLog: document.getElementById("inspector-log"),
    inspectorTables: document.getElementById("inspector-tables"),
    refreshInspectorBtn: document.getElementById("refresh-inspector-btn"),
    closeInspectorBtn: document.getElementById("close-inspector-btn")
  };

  function esc(val) {
    if (val === null || val === undefined || val === "") return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showAlert(kind, text) {
    els.alertBanner.className = `banner ${kind}`;
    els.alertText.textContent = text;
  }

  function hideAlert() {
    els.alertBanner.className = "banner hidden";
  }

  function formatError(err) {
    if (!err) return "Database operation failed.";
    const code = err.code ? `[${err.code}] ` : "";
    const details = err.details ? ` (${err.details})` : "";
    return `${code}${err.message || "Unknown error"}${details}`;
  }

  function updateStatusPill() {
    const status = window.AppDB.getStatus();
    els.statusPill.className = `status-pill ${status.mode}`;
    if (status.mode === "supabase") {
      els.statusPill.textContent = "Live Supabase";
    } else if (status.mode === "offline") {
      els.statusPill.textContent = "Supabase Unreachable";
    } else {
      els.statusPill.textContent = "In-Memory Mock (resets on refresh)";
    }
  }

  function renderClubSelectors() {
    const prevEventClub = els.eventClubSelect.value;
    els.eventClubSelect.innerHTML =
      `<option value="">-- Select a club --</option>` +
      state.clubs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (#${esc(c.id)})</option>`).join("");
    if (state.clubs.some((c) => String(c.id) === String(prevEventClub))) {
      els.eventClubSelect.value = prevEventClub;
    }

    els.clubFilter.innerHTML =
      `<option value="all">All clubs</option>` +
      state.clubs.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
    els.clubFilter.value =
      selectedClubFilter === "all" || state.clubs.some((c) => String(c.id) === String(selectedClubFilter))
        ? selectedClubFilter
        : "all";
    selectedClubFilter = els.clubFilter.value;
  }

  function renderClubs() {
    els.clubCount.textContent = state.clubs.length;
    if (!state.clubs.length) {
      els.clubsList.innerHTML = `<div class="empty-state">No clubs yet. Add one below.</div>`;
      return;
    }

    els.clubsList.innerHTML = state.clubs
      .map((club) => {
        const count = state.events.filter((e) => String(e.club_id) === String(club.id)).length;
        const active = String(selectedClubFilter) === String(club.id) ? "active" : "";
        return `
          <div class="club-item ${active}" data-club-id="${esc(club.id)}">
            <div class="club-top">
              <div>
                <div class="club-name">${esc(club.name || "(unnamed)")}</div>
                <div class="meta">ID #${esc(club.id)} · ${esc(club.category || "No category")} · ${count} event${count === 1 ? "" : "s"}</div>
                <div class="meta">${esc(club.contact_email || "No email")}</div>
              </div>
            </div>
            <div class="actions">
              <button type="button" class="small" data-action="filter-club" data-id="${esc(club.id)}">View Events</button>
              <button type="button" class="small" data-action="rename-club" data-id="${esc(club.id)}">Rename</button>
              <button type="button" class="small danger" data-action="delete-club" data-id="${esc(club.id)}">Delete</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderEvents() {
    const visible =
      selectedClubFilter === "all"
        ? state.events
        : state.events.filter((e) => String(e.club_id) === String(selectedClubFilter));

    els.eventCount.textContent = visible.length;
    if (!visible.length) {
      els.eventsList.innerHTML = `<div class="empty-state">No events to show for this filter.</div>`;
      return;
    }

    const clubById = new Map(state.clubs.map((c) => [String(c.id), c]));

    els.eventsList.innerHTML = visible
      .map((ev) => {
        const club = clubById.get(String(ev.club_id));
        const eventRsvps = state.rsvps.filter((r) => String(r.event_id) === String(ev.id));
        const clubLabel = club
          ? `<span class="club-tag">${esc(club.name)} (club_id: ${esc(ev.club_id)})</span>`
          : `<span class="club-tag orphan">Missing Club (club_id: ${esc(ev.club_id ?? "null")})</span>`;

        const chips = eventRsvps.length
          ? eventRsvps
              .map(
                (r) => `
                <span class="rsvp-chip">
                  <span>${esc(r.student_name || "(no name)")} &lt;${esc(r.student_email || "no email")}&gt;</span>
                  <button type="button" title="Remove RSVP" data-action="delete-rsvp" data-id="${esc(r.id)}">&times;</button>
                </span>`
              )
              .join("")
          : `<span class="meta">No RSVPs yet.</span>`;

        return `
          <article class="event-card">
            <div class="event-top">
              <div>
                ${clubLabel}
                <h3 class="event-title">${esc(ev.title || "(untitled event)")}</h3>
                <div class="meta">
                  Event #${esc(ev.id)} · ${esc(ev.event_date || "No date")} · ${esc(ev.location || "No location")} · Capacity: ${esc(ev.capacity ?? "—")}
                </div>
              </div>
              <button type="button" class="small danger" data-action="delete-event" data-id="${esc(ev.id)}">Delete Event</button>
            </div>
            <div class="rsvp-section">
              <div class="meta"><strong>RSVPs (${eventRsvps.length})</strong></div>
              <div class="rsvp-list">${chips}</div>
              <form class="rsvp-inline-form" data-rsvp-event-id="${esc(ev.id)}" novalidate>
                <input name="student_name" placeholder="Student name" />
                <input name="student_email" type="email" placeholder="student@campus.edu" />
                <button type="submit" class="small primary">RSVP</button>
              </form>
            </div>
          </article>
        `;
      })
      .join("");
  }

  async function renderInspector() {
    if (!inspectorOpen) return;
    const snap = await window.AppDB.getInspectorSnapshot();
    const modeLabel =
      snap.mode === "supabase"
        ? "Live PostgreSQL via Supabase"
        : snap.mode === "offline"
        ? "Supabase unreachable (check if Free plan project is paused)"
        : "Browser memory (starter mock arrays)";
    els.inspectorMeta.textContent = `${modeLabel} · Last refreshed ${snap.syncedAt}`;

    const log = snap.lastLog || {};
    els.inspectorLog.className = `inspector-log ${log.ok === false ? "err" : ""}`;
    els.inspectorLog.textContent = `${log.at ? `[${log.at}] ` : ""}${log.action || "INFO"}: ${log.message || "Ready"}`;

    els.inspectorTables.innerHTML = (snap.tables || [])
      .map((tbl) => {
        const headers = tbl.columns
          .map((col) => {
            const badge = col.badge
              ? `<span class="key-badge ${col.badge.toLowerCase()}">${esc(col.badge)}</span>`
              : "";
            return `<th>${esc(col.key)}${badge}</th>`;
          })
          .join("");

        const rowsHtml = tbl.rows.length
          ? tbl.rows
              .map(
                (row) =>
                  `<tr>${tbl.columns
                    .map((col) => {
                      const cls = col.badge === "PK" ? "pk-cell" : col.badge === "FK" ? "fk-cell" : "";
                      const raw = row[col.key];
                      const display = raw === null || raw === undefined ? "NULL" : String(raw);
                      return `<td class="${cls}">${esc(display)}</td>`;
                    })
                    .join("")}</tr>`
              )
              .join("")
          : `<tr><td colspan="${tbl.columns.length}" style="color:#94a3b8;">(0 rows)</td></tr>`;

        return `
          <div class="db-table-wrap">
            <div class="db-table-title">
              <span>table: ${esc(tbl.name)}</span>
              <span>${tbl.rows.length} row${tbl.rows.length === 1 ? "" : "s"}</span>
            </div>
            <table class="db-table">
              <thead><tr>${headers}</tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
      })
      .join("");
  }

  async function refreshAll() {
    updateStatusPill();
    const res = await window.AppDB.getAll();
    if (!res.ok) {
      showAlert("error", formatError(res.error));
    } else {
      state = res.data;
    }
    renderClubSelectors();
    renderClubs();
    renderEvents();
    await renderInspector();
  }

  els.clubForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(els.clubForm);
    const res = await window.AppDB.createClub({
      name: fd.get("name"),
      category: fd.get("category"),
      contact_email: fd.get("contact_email")
    });
    if (!res.ok) {
      showAlert("error", `Could not add club: ${formatError(res.error)}`);
    } else {
      els.clubForm.reset();
      showAlert("success", `Added club "${res.data.name || "(unnamed)"}".`);
    }
    await refreshAll();
  });

  els.eventForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(els.eventForm);
    const res = await window.AppDB.createEvent({
      club_id: fd.get("club_id"),
      title: fd.get("title"),
      event_date: fd.get("event_date"),
      location: fd.get("location"),
      capacity: fd.get("capacity")
    });
    if (!res.ok) {
      showAlert("error", `Could not add event: ${formatError(res.error)}`);
    } else {
      els.eventForm.reset();
      showAlert("success", `Added event "${res.data.title || "(untitled)"}".`);
    }
    await refreshAll();
  });

  els.clubFilter.addEventListener("change", () => {
    selectedClubFilter = els.clubFilter.value;
    renderClubs();
    renderEvents();
  });

  els.clubsList.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "filter-club") {
      selectedClubFilter = String(selectedClubFilter) === String(id) ? "all" : id;
      els.clubFilter.value = selectedClubFilter;
      renderClubs();
      renderEvents();
    } else if (action === "rename-club") {
      const club = state.clubs.find((c) => String(c.id) === String(id));
      const next = window.prompt("New club name:", club ? club.name : "");
      if (next === null) return;
      const res = await window.AppDB.renameClub(id, next);
      if (!res.ok) {
        showAlert("error", `Rename failed: ${formatError(res.error)}`);
      } else {
        showAlert("success", `Renamed club #${id} to "${next}". Check its events and the DB Inspector.`);
      }
      await refreshAll();
    } else if (action === "delete-club") {
      const res = await window.AppDB.deleteClub(id);
      if (!res.ok) {
        showAlert("error", `Delete blocked by database: ${formatError(res.error)}`);
      } else {
        showAlert("info", `Deleted club #${id}. Check the events list and DB Inspector to see what happened to its events.`);
      }
      await refreshAll();
    }
  });

  els.eventsList.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "delete-event") {
      const res = await window.AppDB.deleteEvent(id);
      if (!res.ok) {
        showAlert("error", `Delete blocked by database: ${formatError(res.error)}`);
      } else {
        showAlert("info", `Deleted event #${id}. Open the DB Inspector to see what happened to its RSVPs.`);
      }
      await refreshAll();
    } else if (action === "delete-rsvp") {
      const res = await window.AppDB.deleteRsvp(id);
      if (!res.ok) {
        showAlert("error", `Could not remove RSVP: ${formatError(res.error)}`);
      }
      await refreshAll();
    }
  });

  els.eventsList.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-rsvp-event-id]");
    if (!form) return;
    e.preventDefault();
    const fd = new FormData(form);
    const res = await window.AppDB.createRsvp({
      event_id: form.dataset.rsvpEventId,
      student_name: fd.get("student_name"),
      student_email: fd.get("student_email")
    });
    if (!res.ok) {
      showAlert("error", `RSVP rejected: ${formatError(res.error)}`);
    } else {
      form.reset();
      showAlert("success", `RSVP saved for event #${form.dataset.rsvpEventId}.`);
    }
    await refreshAll();
  });

  function setInspectorOpen(open) {
    inspectorOpen = open;
    els.inspectorSection.classList.toggle("hidden", !open);
    els.toggleInspectorBtn.textContent = open ? "Hide Database" : "Inspect Database";
    if (open) {
      renderInspector();
      els.inspectorSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  els.toggleInspectorBtn.addEventListener("click", () => setInspectorOpen(!inspectorOpen));
  els.closeInspectorBtn.addEventListener("click", () => setInspectorOpen(false));
  els.refreshInspectorBtn.addEventListener("click", () => refreshAll());
  els.dismissAlertBtn.addEventListener("click", hideAlert);

  (async function boot() {
    const initRes = await window.AppDB.init();
    if (initRes.mode === "offline") {
      showAlert("error", initRes.message);
    } else if (initRes.mode === "mock") {
      showAlert("info", initRes.message);
    }
    await refreshAll();
  })();
})();
