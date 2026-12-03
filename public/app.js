const API = "/api";
const labels = { clientes: "Cliente", repartidores: "Repartidor", envios: "Envío" };
const catalogs = { clientes: [], repartidores: [], rutas: [] };

const fields = {
  clientes: [
    { key: "nombre", label: "Nombre completo", placeholder: "Ej. Juan Pérez", required: true },
    { key: "telefono", label: "Teléfono", placeholder: "Ej. 7777-1111" },
    { key: "direccion", label: "Dirección", placeholder: "Ej. San Miguel", full: true }
  ],
  repartidores: [
    { key: "nombre", label: "Nombre completo", placeholder: "Nombre", required: true },
    { key: "telefono", label: "Teléfono", placeholder: "Teléfono" },
    { key: "disponible", label: "¿Está disponible?", type: "select", options: [["true", "Sí"], ["false", "No"]] },
    { key: "zonasAsignadas", label: "Zonas asignadas (departamentos)", type: "geo-zonas", full: true }
  ],
  envios: [
    { key: "codigoRastreo", label: "Código de rastreo", placeholder: "Ej. RE001", required: true },
    { key: "idCliente", label: "Cliente", type: "lookup", resource: "clientes", placeholder: "Buscar por nombre o teléfono...", required: true },
    { key: "idRepartidor", label: "Repartidor", type: "lookup", resource: "repartidores", placeholder: "Buscar repartidor por nombre o zona..." },
    { key: "idRuta", label: "Ruta", type: "lookup", resource: "rutas", placeholder: "Buscar ruta por nombre o depto..." },
    { key: "departamento", label: "Departamento destino", type: "geo-depto" },
    { key: "municipio", label: "Municipio destino", type: "geo-municipio" },
    { key: "costo", label: "Costo de envío", type: "number", placeholder: "0.00" },
    { key: "pesoKg", label: "Peso (kg)", type: "number", placeholder: "0.00" },
    { key: "estado", label: "Estado", type: "select", options: [["Pendiente", "Pendiente"], ["En ruta", "En ruta"], ["En tránsito", "En tránsito"], ["Entregado", "Entregado"], ["Cancelado", "Cancelado"]] },
    { key: "fechaEnvio", label: "Fecha de envío", type: "date" }
  ]
};

let currentResource = null, currentId = null, currentRows = {};
const $ = id => document.getElementById(id);

async function request(url, options = {}) {
  const res = await fetch(API + url, { headers: { "Content-Type": "application/json" }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Error en la solicitud");
  return data;
}

function toast(msg, error = false) {
  const el = $("toast");
  el.textContent = msg;
  el.className = "toast show" + (error ? " error" : "");
  setTimeout(() => { el.className = "toast"; }, 2800);
}

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatLookupItem(resource, item) {
  if (!item) return { title: "", subtitle: "", searchText: "" };
  if (resource === "clientes") {
    const title = item.nombre || "Sin nombre";
    const subtitle = [item.telefono, item.direccion].filter(Boolean).join(" · ");
    const searchText = `${title} ${item.telefono || ""} ${item.direccion || ""}`.toLowerCase();
    return { title, subtitle, searchText };
  }
  if (resource === "repartidores") {
    const disp = item.disponible === true ? "Disponible" : item.disponible === false ? "No disponible" : (item.disponibilidad || item.estado || "");
    const zonas = Array.isArray(item.zonasAsignadas) ? item.zonasAsignadas.join(", ") : (item.zonasAsignadas || item.zona || item.departamentos || "");
    const title = item.nombre || "Sin nombre";
    const subtitle = [disp, zonas, item.telefono].filter(Boolean).join(" · ");
    const searchText = `${title} ${item.telefono || ""} ${disp} ${zonas}`.toLowerCase();
    return { title, subtitle, searchText };
  }
  const deptos = Array.isArray(item.departamentos) ? item.departamentos.join(", ") : (item.departamentos || "");
  const municipios = Array.isArray(item.municipios) ? item.municipios.join(" ") : (item.municipios || "");
  const km = item.kilometraje_aproximado ? `${item.kilometraje_aproximado} km` : "";
  const title = item.nombre || "Ruta sin nombre";
  const subtitle = [deptos, item.tiempo_estimado, km].filter(Boolean).join(" · ");
  const searchText = `${title} ${deptos} ${municipios} ${item.tiempo_estimado || ""}`.toLowerCase();
  return { title, subtitle, searchText };
}

function findCatalogItem(resource, id) {
  if (!id) return null;
  return (catalogs[resource] || []).find(item => String(item._id) === String(id)) || null;
}

async function loadCatalogs() {
  const keys = ["clientes", "repartidores", "rutas"];
  const results = await Promise.allSettled([
    request("/clientes?limit=500"),
    request("/repartidores?limit=500"),
    request("/rutas?limit=500")
  ]);
  results.forEach((result, index) => {
    if (result.status === "fulfilled") catalogs[keys[index]] = result.value.data || [];
  });
}

let activeQuery = "envios";

function selectQuery(type, autoRun = true) {
  activeQuery = type;
  document.querySelectorAll(".query-tab").forEach(btn => btn.classList.toggle("active", btn.dataset.query === type));
  document.querySelectorAll(".query-pane").forEach(pane => pane.classList.toggle("active", pane.dataset.queryPane === type));
  if (autoRun) search(type);
}

function resetQuery(type) {
  if (type === "envios") {
    $("eEstado").value = "";
    $("eDepto").value = "";
    $("eMin").value = "";
    $("eMax").value = "";
  } else if (type === "repartidores") {
    $("rDisponibilidad").value = "";
    $("rZona").value = "";
  } else if (type === "pagos") {
    $("pEstado").value = "";
    $("pMetodo").value = "";
    $("pMin").value = "";
    $("pMax").value = "";
  } else if (type === "clientes-top") {
    $("topClientesLimite").value = "50";
  } else if (type === "repartidores-top") {
    $("topRepartidoresMin").value = "1";
  }
  search(type);
}

document.querySelectorAll(".query-tab").forEach(btn => btn.addEventListener("click", () => selectQuery(btn.dataset.query)));
document.querySelectorAll(".query-pane input").forEach(inp => {
  inp.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      const pane = inp.closest(".query-pane");
      if (pane) search(pane.dataset.queryPane);
    }
  });
});

function showTab(id) {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === id));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active", p.id === id));
  if (["clientes", "repartidores", "envios"].includes(id)) loadCollection(id);
  if (id === "busquedas") search(activeQuery);
}

document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));

async function checkConnection() {
  try {
    await request("/health");
    $("connection").textContent = "● API conectada";
    $("connection").className = "status ok";
    await refreshStats();
  } catch {
    $("connection").textContent = "● API sin conexión";
    $("connection").className = "status bad";
  }
}

async function refreshStats() {
  for (const r of ["clientes", "repartidores", "envios"]) {
    try {
      const d = await request("/" + r);
      $("count" + r[0].toUpperCase() + r.slice(1)).textContent = d.total ?? d.data?.length ?? 0;
    } catch {
      $("count" + r[0].toUpperCase() + r.slice(1)).textContent = "—";
    }
  }
}

$("refreshStats").addEventListener("click", refreshStats);

async function loadCollection(resource) {
  const tbody = $("table" + resource[0].toUpperCase() + resource.slice(1));
  tbody.innerHTML = '<tr><td colspan="6" class="empty">Cargando registros...</td></tr>';
  try {
    const [result] = await Promise.all([
      request("/" + resource),
      resource === "envios" ? loadCatalogs() : Promise.resolve()
    ]);
    const rows = result.data || [];
    currentRows[resource] = rows;
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty">No hay registros en esta colección.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(d => {
      const id = esc(d._id);
      let cells = "";
      if (resource === "clientes") {
        cells = `<td>${esc(d.nombre)}</td><td>${esc(d.telefono)}</td><td>${esc(d.direccion)}</td>`;
      } else if (resource === "repartidores") {
        cells = `<td>${esc(d.nombre)}</td><td>${esc(d.telefono)}</td><td>${esc(d.disponible === true ? "Disponible" : d.disponible === false ? "No disponible" : d.disponibilidad || d.estado || "—")}</td><td>${esc(Array.isArray(d.zonasAsignadas) ? d.zonasAsignadas.join(", ") : d.zonasAsignadas || d.zona || d.departamentos || "—")}</td>`;
      } else if (resource === "envios") {
        const cliente = findCatalogItem("clientes", d.idCliente);
        const ruta = findCatalogItem("rutas", d.idRuta);
        const clienteCell = cliente
          ? `<td><strong>${esc(cliente.nombre)}</strong>${cliente.telefono ? `<div class="table-sub">${esc(cliente.telefono)}</div>` : ""}</td>`
          : d.idCliente
            ? '<td><span class="table-sub warn">Cliente no encontrado</span></td>'
            : "<td>—</td>";
        const destinoPrincipal = [d.destino?.departamento || d.departamento, d.destino?.municipio || d.municipio].filter(Boolean).join(", ") || d.direccion || "—";
        const destinoCell = `<td>${esc(destinoPrincipal)}${ruta ? `<div class="table-sub">Ruta: ${esc(ruta.nombre)}</div>` : ""}</td>`;
        cells = `<td>${esc(d.codigoRastreo || d.codigo)}</td>${clienteCell}${destinoCell}<td>${esc(d.estado)}</td><td>$${esc(d.costo ?? "0")}</td>`;
      }
      return `<tr>${cells}<td><div class="actions"><button class="action edit" onclick="editRecord('${resource}','${id}')">Editar</button><button class="action delete" onclick="deleteRecord('${resource}','${id}')">Eliminar</button></div></td></tr>`;
    }).join("");
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">${esc(e.message)}</td></tr>`;
    toast(e.message, true);
  }
}

async function openCreate(resource) {
  currentResource = resource;
  currentId = null;
  $("modalTitle").textContent = "Nuevo " + labels[resource].toLowerCase();
  $("recordForm").reset();
  if (resource === "envios") await loadCatalogs();
  renderFields(resource, {});
  $("modal").classList.remove("hidden");
}

async function editRecord(resource, id) {
  const doc = (currentRows[resource] || []).find(x => x._id === id);
  if (!doc) return;
  currentResource = resource;
  currentId = id;
  $("modalTitle").textContent = "Editar " + labels[resource].toLowerCase();
  if (resource === "envios") await loadCatalogs();
  renderFields(resource, doc);
  $("modal").classList.remove("hidden");
}

function renderLookupField(f, rawValue, cls) {
  const value = rawValue === null || rawValue === undefined ? "" : String(rawValue);
  const selected = findCatalogItem(f.resource, value);
  const formatted = selected ? formatLookupItem(f.resource, selected) : null;
  const displayValue = selected ? formatted.title : "";
  const metaText = selected
    ? formatted.subtitle
    : value
      ? "El registro asignado anteriormente no existe; selecciona uno."
      : "";
  const metaClass = value && !selected ? "lookup-meta warn" : "lookup-meta";
  return `
    <div class="${cls}">
      <label>${esc(f.label)}${f.required ? " *" : ""}</label>
      <div class="lookup-wrap" data-resource="${esc(f.resource)}" data-key="${esc(f.key)}">
        <input type="hidden" name="${esc(f.key)}" value="${esc(value)}">
        <div class="lookup-control">
          <input type="text" class="lookup-input" value="${esc(displayValue)}" placeholder="${esc(f.placeholder || "")}" autocomplete="off">
          <button type="button" class="lookup-clear${value ? "" : " hidden"}" title="Limpiar selección" aria-label="Limpiar">×</button>
        </div>
        <div class="lookup-menu hidden"></div>
        <small class="${metaClass}">${esc(metaText)}</small>
      </div>
    </div>`;
}

function bindLookupFields() {
  document.querySelectorAll(".lookup-wrap").forEach(wrap => {
    const resource = wrap.dataset.resource;
    const hiddenInput = wrap.querySelector('input[type="hidden"]');
    const searchInput = wrap.querySelector(".lookup-input");
    const clearBtn = wrap.querySelector(".lookup-clear");
    const menu = wrap.querySelector(".lookup-menu");
    const meta = wrap.querySelector(".lookup-meta");
    let activeIndex = -1;
    let currentMatches = [];

    function syncDisplayFromValue() {
      const val = hiddenInput.value;
      const item = findCatalogItem(resource, val);
      clearBtn.classList.toggle("hidden", !val && !searchInput.value);
      if (item) {
        const fmt = formatLookupItem(resource, item);
        searchInput.value = fmt.title;
        meta.textContent = fmt.subtitle;
        meta.className = "lookup-meta";
      } else if (val) {
        searchInput.value = "";
        meta.textContent = "El registro asignado anteriormente no existe; selecciona uno.";
        meta.className = "lookup-meta warn";
      } else {
        searchInput.value = "";
        meta.textContent = "";
        meta.className = "lookup-meta";
      }
    }

    function selectItem(item) {
      hiddenInput.value = String(item._id);
      searchInput.classList.remove("invalid");
      syncDisplayFromValue();
      closeMenu();
    }

    function renderMenu(filterText = "") {
      const items = catalogs[resource] || [];
      const q = filterText.trim().toLowerCase();
      currentMatches = items.filter(item => {
        if (!q) return true;
        return formatLookupItem(resource, item).searchText.includes(q);
      });
      activeIndex = currentMatches.findIndex(item => String(item._id) === String(hiddenInput.value));
      if (!currentMatches.length) {
        const emptyHint = items.length
          ? "Sin coincidencias."
          : `No hay ${resource} registrados todavía.`;
        menu.innerHTML = `<div class="lookup-empty">${esc(emptyHint)}</div>`;
      } else {
        menu.innerHTML = currentMatches.map((item, idx) => {
          const fmt = formatLookupItem(resource, item);
          const isActive = idx === activeIndex ? " active" : "";
          return `
            <button type="button" class="lookup-option${isActive}" data-index="${idx}">
              <span class="lookup-option-top">
                <strong>${esc(fmt.title)}</strong>
              </span>
              ${fmt.subtitle ? `<span class="lookup-option-sub">${esc(fmt.subtitle)}</span>` : ""}
            </button>`;
        }).join("");
        menu.querySelectorAll(".lookup-option").forEach(btn => {
          btn.addEventListener("mousedown", e => {
            e.preventDefault();
            const picked = currentMatches[Number(btn.dataset.index)];
            if (picked) selectItem(picked);
          });
        });
      }
      menu.classList.remove("hidden");
    }

    function closeMenu() {
      menu.classList.add("hidden");
      activeIndex = -1;
    }

    searchInput.addEventListener("focus", () => {
      renderMenu("");
    });

    searchInput.addEventListener("input", () => {
      searchInput.classList.remove("invalid");
      const raw = searchInput.value.trim();
      clearBtn.classList.toggle("hidden", !raw && !hiddenInput.value);
      if (!raw) {
        hiddenInput.value = "";
        meta.textContent = "";
        meta.className = "lookup-meta";
      }
      renderMenu(searchInput.value);
    });

    searchInput.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        closeMenu();
        syncDisplayFromValue();
        return;
      }
      if (menu.classList.contains("hidden")) {
        if (e.key === "ArrowDown") renderMenu("");
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (currentMatches.length) {
          activeIndex = (activeIndex + 1) % currentMatches.length;
          updateActiveOption();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (currentMatches.length) {
          activeIndex = (activeIndex - 1 + currentMatches.length) % currentMatches.length;
          updateActiveOption();
        }
      } else if (e.key === "Enter") {
        if (!menu.classList.contains("hidden") && currentMatches.length) {
          e.preventDefault();
          const idx = activeIndex >= 0 ? activeIndex : 0;
          selectItem(currentMatches[idx]);
        }
      }
    });

    function updateActiveOption() {
      const opts = menu.querySelectorAll(".lookup-option");
      opts.forEach((opt, idx) => opt.classList.toggle("active", idx === activeIndex));
      if (activeIndex >= 0 && opts[activeIndex]) {
        opts[activeIndex].scrollIntoView({ block: "nearest" });
      }
    }

    searchInput.addEventListener("blur", () => {
      closeMenu();
      const raw = searchInput.value.trim();
      if (!raw) {
        hiddenInput.value = "";
      }
      syncDisplayFromValue();
    });

    clearBtn.addEventListener("click", () => {
      hiddenInput.value = "";
      searchInput.value = "";
      searchInput.classList.remove("invalid");
      syncDisplayFromValue();
      searchInput.focus();
    });
  });
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getElSalvadorGeo() {
  return window.EL_SALVADOR_GEO || {};
}

function resolveDepartment(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const geo = getElSalvadorGeo();
  const target = normalizeText(raw);
  return Object.keys(geo).find(dep => normalizeText(dep) === target) || raw;
}

function resolveMunicipality(department, value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const geo = getElSalvadorGeo();
  const list = geo[department] || [];
  const target = normalizeText(raw);
  return list.find(m => normalizeText(m) === target) || raw;
}

function bindGeoFields(initialMunicipio = "") {
  const deptoSelect = document.querySelector('#formFields select[name="departamento"]');
  const muniSelect = document.querySelector('#formFields select[name="municipio"]');
  if (!deptoSelect || !muniSelect) return;

  function populateMunicipios(deptoValue, selectedMuni = "") {
    const geo = getElSalvadorGeo();
    const canonicalDepto = resolveDepartment(deptoValue);
    const list = geo[canonicalDepto] || [];
    const matchedMuni = resolveMunicipality(canonicalDepto, selectedMuni);

    if (!canonicalDepto) {
      if (matchedMuni) {
        muniSelect.disabled = false;
        muniSelect.innerHTML = `<option value="">Selecciona un municipio...</option><option value="${esc(matchedMuni)}" selected>${esc(matchedMuni)}</option>`;
      } else {
        muniSelect.disabled = true;
        muniSelect.innerHTML = '<option value="">Primero selecciona un departamento</option>';
      }
      return;
    }

    muniSelect.disabled = false;
    const options = [...list];
    if (matchedMuni && !options.includes(matchedMuni)) {
      options.unshift(matchedMuni);
    }
    muniSelect.innerHTML = [
      '<option value="">Selecciona un municipio...</option>',
      ...options.map(m => `<option value="${esc(m)}" ${m === matchedMuni ? "selected" : ""}>${esc(m)}</option>`)
    ].join("");
  }

  populateMunicipios(deptoSelect.value, initialMunicipio);
  deptoSelect.addEventListener("change", () => {
    populateMunicipios(deptoSelect.value, "");
  });
}

function populateDepartmentSelects() {
  const deptos = Object.keys(getElSalvadorGeo());
  const configs = [
    ["eDepto", "Todos los departamentos"],
    ["rZona", "Todas las zonas / departamentos"]
  ];
  configs.forEach(([id, placeholder]) => {
    const sel = $(id);
    if (!sel) return;
    sel.innerHTML = [
      `<option value="">${esc(placeholder)}</option>`,
      ...deptos.map(dep => `<option value="${esc(dep)}">${esc(dep)}</option>`)
    ].join("");
  });
}

function bindGeoZonas() {
  document.querySelectorAll(".zonas-wrap").forEach(wrap => {
    const hiddenInput = wrap.querySelector('input[type="hidden"]');
    const select = wrap.querySelector(".zonas-select");
    const chipsBox = wrap.querySelector(".zonas-chips");
    let zonas = hiddenInput.value
      ? hiddenInput.value.split(",").map(s => resolveDepartment(s)).filter(Boolean)
      : [];
    zonas = [...new Set(zonas)];

    function sync() {
      hiddenInput.value = zonas.join(", ");
      chipsBox.innerHTML = zonas.map((z, idx) =>
        `<span class="zona-chip">${esc(z)}<button type="button" data-idx="${idx}" aria-label="Quitar ${esc(z)}">×</button></span>`
      ).join("");
      chipsBox.querySelectorAll("button").forEach(btn => {
        btn.addEventListener("click", () => {
          zonas.splice(Number(btn.dataset.idx), 1);
          sync();
        });
      });
    }

    select.addEventListener("change", () => {
      const picked = select.value;
      if (picked && !zonas.some(z => normalizeText(z) === normalizeText(picked))) {
        zonas.push(picked);
        sync();
      }
      select.value = "";
    });

    sync();
  });
}

function renderFields(resource, doc) {
  const rawDepto = doc.destino?.departamento ?? doc.departamento ?? "";
  const rawMunicipio = doc.destino?.municipio ?? doc.municipio ?? "";

  $("formFields").innerHTML = fields[resource].map(f => {
    let v = doc[f.key] ?? "";
    if (f.key === "zonasAsignadas" && Array.isArray(v)) v = v.join(", ");
    if (f.key === "departamento") v = rawDepto;
    if (f.key === "municipio") v = rawMunicipio;
    if (f.key === "fechaEnvio" && v) v = new Date(v).toISOString().slice(0, 10);
    const cls = f.full ? "field full" : "field";
    if (f.type === "lookup") return renderLookupField(f, v, cls);
    if (f.type === "geo-depto") {
      const geo = getElSalvadorGeo();
      const canonical = resolveDepartment(v);
      const deptos = Object.keys(geo);
      if (canonical && !deptos.includes(canonical)) deptos.unshift(canonical);
      return `<div class="${cls}"><label>${esc(f.label)}</label><select name="${esc(f.key)}"><option value="">Selecciona un departamento...</option>${deptos.map(d => `<option value="${esc(d)}" ${canonical === d ? "selected" : ""}>${esc(d)}</option>`).join("")}</select></div>`;
    }
    if (f.type === "geo-municipio") {
      return `<div class="${cls}"><label>${esc(f.label)}</label><select name="${esc(f.key)}" disabled><option value="">Primero selecciona un departamento</option></select></div>`;
    }
    if (f.type === "geo-zonas") {
      const deptos = Object.keys(getElSalvadorGeo());
      return `<div class="${cls}"><label>${esc(f.label)}</label><div class="zonas-wrap"><input type="hidden" name="${esc(f.key)}" value="${esc(v)}"><select class="zonas-select"><option value="">Selecciona un departamento para agregar...</option>${deptos.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join("")}</select><div class="zonas-chips"></div></div></div>`;
    }
    if (f.type === "select") {
      return `<div class="${cls}"><label>${esc(f.label)}</label><select name="${esc(f.key)}">${f.options.map(o => `<option value="${esc(o[0])}" ${String(v) === o[0] ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select></div>`;
    }
    return `<div class="${cls}"><label>${esc(f.label)}</label><input name="${esc(f.key)}" type="${f.type || "text"}" value="${esc(v)}" placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""} ${f.type === "number" ? 'step="0.01" min="0"' : ""}></div>`;
  }).join("");
  bindLookupFields();
  bindGeoFields(rawMunicipio);
  bindGeoZonas();
}

function closeModal() {
  $("modal").classList.add("hidden");
}

$("recordForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = new FormData(e.target), doc = {};
  for (const f of fields[currentResource]) {
    let v = form.get(f.key);
    if (f.type === "lookup" && f.required && !String(v ?? "").trim()) {
      const wrap = document.querySelector(`.lookup-wrap[data-key="${f.key}"]`);
      const input = wrap?.querySelector(".lookup-input");
      if (input) {
        input.classList.add("invalid");
        input.focus();
      }
      toast(`Selecciona un ${f.label.toLowerCase()} de la lista`, true);
      return;
    }
    if (v === "" || v === null) {
      if (currentId && f.type === "lookup") doc[f.key] = null;
      continue;
    }
    if (f.type === "number") v = Number(v);
    if (f.key === "disponible") v = v === "true";
    if (f.key === "zonasAsignadas") v = v.split(",").map(s => s.trim()).filter(Boolean);
    doc[f.key] = v;
  }
  if (currentResource === "envios") {
    const departamento = doc.departamento, municipio = doc.municipio;
    delete doc.departamento;
    delete doc.municipio;
    if (departamento || municipio) {
      doc.destino = { ...(departamento ? { departamento } : {}), ...(municipio ? { municipio } : {}) };
    }
    if (doc.fechaEnvio) doc.fechaEnvio = new Date(doc.fechaEnvio);
  }
  try {
    const url = "/" + currentResource + (currentId ? "/" + currentId : "");
    await request(url, { method: currentId ? "PUT" : "POST", body: JSON.stringify(doc) });
    closeModal();
    toast(currentId ? "Registro actualizado" : "Registro creado correctamente");
    await loadCollection(currentResource);
    await refreshStats();
  } catch (err) {
    toast(err.message, true);
  }
});

async function deleteRecord(resource, id) {
  if (!confirm("¿Seguro que deseas eliminar este registro?")) return;
  try {
    await request("/" + resource + "/" + id, { method: "DELETE" });
    toast("Registro eliminado");
    await loadCollection(resource);
    await refreshStats();
  } catch (e) {
    toast(e.message, true);
  }
}

function queryString(obj) {
  return new URLSearchParams(Object.entries(obj).filter(([k, v]) => v !== "" && v !== null && v !== undefined)).toString();
}

function formatDateLabel(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("es-SV", { day: "2-digit", month: "short", year: "numeric" });
}

function formatMoney(value) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function badgeTone(text) {
  const s = normalizeText(text);
  if (["entregado", "entregada", "completado", "completada", "disponible", "aprobado", "pagado"].includes(s)) return "ok";
  if (["en ruta", "en transito"].includes(s)) return "info";
  if (["pendiente", "en revision", "revision"].includes(s)) return "warn";
  if (["cancelado", "cancelada", "rechazado", "fallido", "no disponible", "ocupado"].includes(s)) return "bad";
  return "neutral";
}

function renderResultCard({ rank, title, badge, badgeClass, items }) {
  const fieldsHtml = items
    .map(([label, value]) => `<div class="result-kv"><span>${esc(label)}</span><strong>${esc(value ?? "—")}</strong></div>`)
    .join("");
  const badgeHtml = badge ? `<span class="badge ${badgeClass || badgeTone(badge)}">${esc(badge)}</span>` : "";
  return `
    <article class="result-card">
      <div class="result-card-head">
        <div class="result-title"><span class="result-rank">#${rank}</span><span>${esc(title)}</span></div>
        ${badgeHtml}
      </div>
      <div class="result-kv-grid">${fieldsHtml}</div>
    </article>`;
}

const searchTitles = {
  "envios": "Envíos por filtros",
  "repartidores": "Repartidores disponibles",
  "pagos": "Pagos en revisión",
  "clientes-top": "Clientes con más envíos",
  "repartidores-top": "Repartidores con más entregas"
};

async function search(type) {
  let params = {}, url = "";
  if (type === "envios") { params = { estado: $("eEstado").value, departamento: $("eDepto").value, costoMin: $("eMin").value, costoMax: $("eMax").value }; url = "/busquedas/envios"; }
  if (type === "repartidores") { params = { disponibilidad: $("rDisponibilidad").value, zona: $("rZona").value }; url = "/busquedas/repartidores"; }
  if (type === "pagos") { params = { estado: $("pEstado").value, metodoPago: $("pMetodo").value, montoMin: $("pMin").value, montoMax: $("pMax").value }; url = "/busquedas/pagos"; }
  if (type === "clientes-top") { params = { limite: $("topClientesLimite").value }; url = "/busquedas/clientes-top"; }
  if (type === "repartidores-top") { params = { minimo: $("topRepartidoresMin").value }; url = "/busquedas/repartidores-top"; }
  $("searchResults").innerHTML = "Consultando base de datos...";
  try {
    const [result, , extraEnvios] = await Promise.all([
      request(url + (queryString(params) ? "?" + queryString(params) : "")),
      type === "envios" ? loadCatalogs() : Promise.resolve(),
      type === "pagos" ? request("/envios?limit=500").catch(() => ({ data: [] })) : Promise.resolve(null)
    ]);
    const enviosList = extraEnvios?.data || [];
    const rows = result.data || [];
    $("resultCount").textContent = `${searchTitles[type]} · ${result.total ?? rows.length} resultado(s)`;
    if (!rows.length) {
      $("searchResults").innerHTML = '<div class="empty">No se encontraron resultados con esos filtros.</div>';
      return;
    }
    const cardsHtml = rows.map((d, i) => {
      const rank = i + 1;
      if (type === "envios") {
        const cli = findCatalogItem("clientes", d.idCliente);
        const rep = findCatalogItem("repartidores", d.idRepartidor);
        const rut = findCatalogItem("rutas", d.idRuta);
        const destino = [d.destino?.departamento || d.departamento, d.destino?.municipio || d.municipio].filter(Boolean).join(", ") || d.direccion || "—";
        return renderResultCard({
          rank,
          title: `Envío ${d.codigoRastreo || d.codigo || "sin código"}`,
          badge: d.estado || "Sin estado",
          items: [
            ["Cliente", cli ? cli.nombre : "No asignado"],
            ["Repartidor", rep ? rep.nombre : "No asignado"],
            ["Ruta", rut ? rut.nombre : "No asignada"],
            ["Destino", destino],
            ["Costo", formatMoney(d.costo)],
            ["Peso", d.pesoKg !== undefined && d.pesoKg !== null ? `${d.pesoKg} kg` : "—"],
            ["Fecha de envío", formatDateLabel(d.fechaEnvio)]
          ]
        });
      }
      if (type === "repartidores") {
        const disp = d.disponible === true ? "Disponible" : d.disponible === false ? "No disponible" : (d.disponibilidad || d.estado || "Sin dato");
        const zonas = Array.isArray(d.zonasAsignadas) ? d.zonasAsignadas.join(", ") : (d.zonasAsignadas || d.zona || d.departamentos || "—");
        return renderResultCard({
          rank,
          title: d.nombre || "Repartidor",
          badge: disp,
          items: [
            ["Teléfono", d.telefono || "—"],
            ["Zonas asignadas", zonas]
          ]
        });
      }
      if (type === "pagos") {
        const pagoEnvioId = d.idEnvio || d.id_envio;
        const envio = enviosList.find(e => String(e._id) === String(pagoEnvioId));
        const metodo = d.metodoPago || d.metodo_pago || "—";
        return renderResultCard({
          rank,
          title: envio ? `Pago de envío ${envio.codigoRastreo || envio.codigo || ""}`.trim() : `Pago (${metodo})`,
          badge: d.estado || "Sin estado",
          items: [
            ["Envío", envio ? (envio.codigoRastreo || envio.codigo || "Asignado") : "No asociado"],
            ["Monto", formatMoney(d.monto)],
            ["Método de pago", metodo],
            ["Fecha", formatDateLabel(d.fecha)]
          ]
        });
      }
      if (type === "clientes-top") {
        return renderResultCard({
          rank,
          title: d.nombre || "Cliente",
          badge: `${d.cantidadEnvios ?? 0} envío(s)`,
          badgeClass: "info",
          items: [
            ["Teléfono", d.telefono || "—"],
            ["Dirección", d.direccion || "—"],
            ["Cantidad de envíos", String(d.cantidadEnvios ?? 0)],
            ["Costo acumulado", formatMoney(d.costoAcumulado)]
          ]
        });
      }
      const disp = d.disponible === true ? "Disponible" : d.disponible === false ? "No disponible" : (d.disponibilidad || d.estado || "—");
      const zonas = Array.isArray(d.zonasAsignadas) ? d.zonasAsignadas.join(", ") : (d.zonasAsignadas || d.zona || d.departamentos || "—");
      return renderResultCard({
        rank,
        title: d.nombre || "Repartidor",
        badge: `${d.entregasRealizadas ?? 0} entrega(s)`,
        badgeClass: "ok",
        items: [
          ["Teléfono", d.telefono || "—"],
          ["Disponibilidad", disp],
          ["Zonas asignadas", zonas],
          ["Entregas realizadas", String(d.entregasRealizadas ?? 0)]
        ]
      });
    }).join("");
    $("searchResults").innerHTML = `<div class="result-list">${cardsHtml}</div>`;
  } catch (e) {
    $("searchResults").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    toast(e.message, true);
  }
}

populateDepartmentSelects();
checkConnection();
