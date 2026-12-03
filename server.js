require("dotenv").config();

const dns = require("dns");
dns.setServers(["1.1.1.1", "8.8.8.8"]);

const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;
const DB_NAME = process.env.DB_NAME || "RapidExpress";
let db;

function asObjectId(value) {
  return ObjectId.isValid(value) ? new ObjectId(value) : value;
}
function safeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function accentInsensitiveRegex(value) {
  const escaped = safeRegex(value);
  return escaped
    .replace(/[aá]/gi, "[aá]")
    .replace(/[eé]/gi, "[eé]")
    .replace(/[ií]/gi, "[ií]")
    .replace(/[oó]/gi, "[oó]")
    .replace(/[uúü]/gi, "[uúü]");
}
function toNumberOrUndefined(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}
function handleError(res, error) {
  console.error(error);
  res.status(500).json({ error: "Error interno del servidor", detalle: error.message });
}
function collection(name) { return db.collection(name); }

// Estado de salud y conexión
app.get("/api/health", (req, res) => res.json({
  ok: true, mensaje: "API RapidExpress funcionando", baseDatos: DB_NAME
}));

function normalizeDocument(collectionName, doc, { isUpdate = false } = {}) {
  const normalized = { ...doc };
  delete normalized._id;
  if (collectionName === "envios") {
    for (const refKey of ["idCliente", "idRepartidor", "idRuta"]) {
      if (!(refKey in normalized)) continue;
      const val = normalized[refKey];
      if (val === "" || val === null || val === undefined) {
        if (!isUpdate) delete normalized[refKey];
        else normalized[refKey] = null;
      } else {
        normalized[refKey] = asObjectId(val);
      }
    }
    if ("fechaEnvio" in normalized) {
      if (!normalized.fechaEnvio) {
        if (!isUpdate) delete normalized.fechaEnvio;
        else normalized.fechaEnvio = null;
      } else {
        const parsed = new Date(normalized.fechaEnvio);
        if (!Number.isNaN(parsed.getTime())) normalized.fechaEnvio = parsed;
      }
    }
  }
  return normalized;
}

// CRUD reutilizable para una colección
function registerCrud(resource, collectionName) {
  const route = `/api/${resource}`;

  app.get(route, async (req, res) => {
    try {
      const page = Math.max(parseInt(req.query.page || "1", 10), 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit || "100", 10), 1), 500);
      const docs = await collection(collectionName).find({}).sort({ _id: -1 })
        .skip((page - 1) * limit).limit(limit).toArray();
      const total = await collection(collectionName).countDocuments();
      res.json({ data: docs, total, page, limit });
    } catch (e) { handleError(res, e); }
  });

  app.get(`${route}/:id`, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: "ID inválido" });
      const doc = await collection(collectionName).findOne({ _id: new ObjectId(req.params.id) });
      if (!doc) return res.status(404).json({ error: "Registro no encontrado" });
      res.json(doc);
    } catch (e) { handleError(res, e); }
  });

  app.post(route, async (req, res) => {
    try {
      const documento = normalizeDocument(collectionName, req.body);
      const result = await collection(collectionName).insertOne(documento);
      res.status(201).json({ mensaje: "Registro creado correctamente", data: await collection(collectionName).findOne({ _id: result.insertedId }) });
    } catch (e) { handleError(res, e); }
  });

  app.put(`${route}/:id`, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: "ID inválido" });
      const cambios = normalizeDocument(collectionName, req.body, { isUpdate: true });
      const result = await collection(collectionName).updateOne(
        { _id: new ObjectId(req.params.id) }, { $set: cambios }
      );
      if (!result.matchedCount) return res.status(404).json({ error: "Registro no encontrado" });
      res.json({ mensaje: "Registro actualizado correctamente", data: await collection(collectionName).findOne({ _id: new ObjectId(req.params.id) }) });
    } catch (e) { handleError(res, e); }
  });

  app.delete(`${route}/:id`, async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) return res.status(400).json({ error: "ID inválido" });
      const result = await collection(collectionName).deleteOne({ _id: new ObjectId(req.params.id) });
      if (!result.deletedCount) return res.status(404).json({ error: "Registro no encontrado" });
      res.json({ mensaje: "Registro eliminado correctamente" });
    } catch (e) { handleError(res, e); }
  });
}
registerCrud("clientes", "clientes");
registerCrud("repartidores", "repartidores");
registerCrud("envios", "envios");

// Catálogo de rutas (solo lectura para selectores de envíos)
app.get("/api/rutas", async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit || "200", 10), 1), 500);
    const docs = await collection("rutas").find({}).sort({ nombre: 1, _id: -1 }).limit(limit).toArray();
    res.json({ data: docs, total: docs.length });
  } catch (e) { handleError(res, e); }
});

// 1. Envíos pendientes/en ruta, departamento y rango de costo
app.get("/api/busquedas/envios", async (req, res) => {
  try {
    const filtro = {};
    if (req.query.estado) filtro.estado = { $regex: accentInsensitiveRegex(req.query.estado), $options: "i" };
    else filtro.estado = { $in: [/pendiente/i, /en ruta/i, /en tránsito/i, /en transito/i] };
    if (req.query.departamento) {
      const rx = { $regex: accentInsensitiveRegex(req.query.departamento), $options: "i" };
      filtro.$or = [{ "destino.departamento": rx }, { departamento: rx }];
    }
    const min = toNumberOrUndefined(req.query.costoMin);
    const max = toNumberOrUndefined(req.query.costoMax);
    if (min !== undefined || max !== undefined) {
      filtro.costo = {};
      if (min !== undefined) filtro.costo.$gte = min;
      if (max !== undefined) filtro.costo.$lte = max;
    }
    const data = await collection("envios").find(filtro).sort({ fechaEnvio: -1 }).toArray();
    res.json({ total: data.length, data });
  } catch (e) { handleError(res, e); }
});

// 2. Repartidores disponibles por zona asignada
app.get("/api/busquedas/repartidores", async (req, res) => {
  try {
    const filtro = {};
    if (req.query.disponibilidad === "disponible") {
      filtro.$or = [{ disponible: true }, { disponibilidad: /disponible/i }, { estado: /disponible/i }];
    } else if (req.query.disponibilidad === "no-disponible") {
      filtro.$or = [{ disponible: false }, { disponibilidad: /no disponible/i }, { estado: /ocupado|no disponible/i }];
    }
    if (req.query.zona) {
      const rx = { $regex: accentInsensitiveRegex(req.query.zona), $options: "i" };
      filtro.$and = (filtro.$and || []).concat([{ $or: [
        { zonasAsignadas: rx }, { zonasAsignadas: { $elemMatch: rx } },
        { zona: rx }, { departamentos: rx }, { zonas: rx }
      ] }]);
    }
    const data = await collection("repartidores").find(filtro).toArray();
    res.json({ total: data.length, data });
  } catch (e) { handleError(res, e); }
});

// 3. Pagos que requieren revisión por estado, monto y método
app.get("/api/busquedas/pagos", async (req, res) => {
  try {
    const filtro = {};
    if (req.query.estado) filtro.estado = { $regex: accentInsensitiveRegex(req.query.estado), $options: "i" };
    else filtro.estado = { $in: [/pendiente/i, /revision/i, /revisión/i, /rechazado/i, /fallido/i] };
    if (req.query.metodoPago) {
      const rx = { $regex: accentInsensitiveRegex(req.query.metodoPago), $options: "i" };
      filtro.$or = [{ metodoPago: rx }, { metodo_pago: rx }];
    }
    const min = toNumberOrUndefined(req.query.montoMin);
    const max = toNumberOrUndefined(req.query.montoMax);
    if (min !== undefined || max !== undefined) {
      filtro.monto = {};
      if (min !== undefined) filtro.monto.$gte = min;
      if (max !== undefined) filtro.monto.$lte = max;
    }
    const data = await collection("pagos").find(filtro).sort({ fecha: -1 }).toArray();
    res.json({ total: data.length, data });
  } catch (e) { handleError(res, e); }
});

// 4. Clientes con mayor cantidad de envíos y costo acumulado
app.get("/api/busquedas/clientes-top", async (req, res) => {
  try {
    const data = await collection("clientes").aggregate([
      { $lookup: {
        from: "envios",
        let: { cid: "$_id", cidStr: { $toString: "$_id" } },
        pipeline: [
          { $match: { $expr: { $or: [
            { $eq: ["$idCliente", "$$cid"] },
            { $eq: ["$idCliente", "$$cidStr"] }
          ] } } }
        ],
        as: "envios"
      }},
      { $addFields: {
        cantidadEnvios: { $size: "$envios" },
        costoAcumulado: { $sum: "$envios.costo" }
      }},
      { $project: { envios: 0 } },
      { $sort: { cantidadEnvios: -1, costoAcumulado: -1 } },
      { $limit: Math.min(Math.max(parseInt(req.query.limite || "50", 10), 1), 200) }
    ]).toArray();
    res.json({ total: data.length, data });
  } catch (e) { handleError(res, e); }
});

// 5. Repartidores con alto volumen de entregas completadas
app.get("/api/busquedas/repartidores-top", async (req, res) => {
  try {
    const minimo = toNumberOrUndefined(req.query.minimo) ?? 1;
    const data = await collection("repartidores").aggregate([
      { $lookup: {
        from: "envios",
        let: { rid: "$_id", ridStr: { $toString: "$_id" } },
        pipeline: [
          { $match: { $expr: { $or: [
            { $eq: ["$idRepartidor", "$$rid"] },
            { $eq: ["$idRepartidor", "$$ridStr"] }
          ] } } }
        ],
        as: "envios"
      }},
      { $addFields: {
        entregasRealizadas: { $size: { $filter: { input: "$envios", as: "e",
          cond: { $in: [{ $toLower: { $ifNull: ["$$e.estado", ""] } }, ["entregado", "entregada", "completado", "completada"]] }
        } } }
      }},
      { $project: { envios: 0 } },
      { $match: { entregasRealizadas: { $gte: minimo } } },
      { $sort: { entregasRealizadas: -1 } }
    ]).toArray();
    res.json({ total: data.length, data });
  } catch (e) { handleError(res, e); }
});

// Ruta raíz
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("Falta MONGODB_URI. Crea el archivo .env a partir de .env.example");
    process.exit(1);
  }
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  db = client.db(DB_NAME);
  console.log(`Conectado a MongoDB Atlas: ${DB_NAME}`);
  app.listen(PORT, () => console.log(`RapidExpress disponible en http://localhost:${PORT}`));
}
start().catch(err => { console.error("No se pudo iniciar la API:", err); process.exit(1); });
