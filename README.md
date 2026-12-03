# RapidExpress — Parcial 3 PBD

Proyecto de ejemplo para la Evaluación Parcial 3 de Programación de Base de Datos.

## Tecnologías
- HTML, CSS y JavaScript (frontend)
- Node.js + Express (API REST)
- MongoDB Atlas y el driver oficial `mongodb`
- Variables de entorno con `dotenv`

## Colecciones utilizadas
La base de datos configurada por defecto es `rapidexpress_db`. El proyecto trabaja con las colecciones existentes:

- `clientes`: CRUD completo.
- `repartidores`: CRUD completo.
- `envios`: CRUD completo.
- `pagos`: utilizada en la búsqueda filtrada de pagos.
- `rutas`: permanece disponible en la base de datos y se referencia desde los envíos mediante `idRuta`.

Los campos del proyecto siguen el modelo trabajado para RapidExpress: `clientes` usa `nombre`, `telefono`, `direccion`; `envios` usa `codigoRastreo`, `idCliente`, `idRepartidor`, `idRuta`, `fechaEnvio`, `destino.departamento`, `destino.municipio`, `pesoKg`, `costo`, `estado`; `pagos` usa `idEnvio`, `monto`, `metodoPago`, `fecha`, `estado`. Los documentos pueden conservar campos adicionales.

## Requisitos previos
1. Instalar Node.js LTS.
2. Tener la base `rapidexpress_db` creada en MongoDB Atlas.
3. En Atlas, agregar la IP desde la que se ejecutará el proyecto en **Network Access**.
4. Crear un usuario de base de datos en **Database Access**.

## Configuración
1. Descomprime el proyecto y abre la carpeta `rapidexpress-parcial3` en Visual Studio Code.
2. Abre una terminal dentro de esa carpeta.
3. Instala dependencias:

   ```bash
   npm install
   ```

4. Copia `.env.example` y renombra la copia a `.env`.
5. En `.env`, reemplaza `MONGODB_URI` por el connection string de tu clúster Atlas. Sustituye usuario, contraseña y host por los datos reales. Si la contraseña contiene caracteres especiales, codifícala para URL.
6. Confirma que `DB_NAME=rapidexpress_db`.

## Ejecutar
```bash
npm run dev
```
También puedes usar `npm start`.

Abre en el navegador: **http://localhost:3000**

## Endpoints de la API

### CRUD de clientes
- `GET /api/clientes`
- `GET /api/clientes/:id`
- `POST /api/clientes`
- `PUT /api/clientes/:id`
- `DELETE /api/clientes/:id`

### CRUD de repartidores
- `GET /api/repartidores`
- `GET /api/repartidores/:id`
- `POST /api/repartidores`
- `PUT /api/repartidores/:id`
- `DELETE /api/repartidores/:id`

### CRUD de envíos
- `GET /api/envios`
- `GET /api/envios/:id`
- `POST /api/envios`
- `PUT /api/envios/:id`
- `DELETE /api/envios/:id`

### Cinco búsquedas solicitadas
1. `GET /api/busquedas/envios?estado=Pendiente&departamento=San%20Miguel&costoMin=1&costoMax=20`
2. `GET /api/busquedas/repartidores?disponibilidad=disponible&zona=San%20Miguel`
3. `GET /api/busquedas/pagos?estado=Pendiente&metodoPago=Efectivo&montoMin=1&montoMax=100`
4. `GET /api/busquedas/clientes-top?limite=20`
5. `GET /api/busquedas/repartidores-top?minimo=2`

También se puede omitir cualquiera de los filtros para consultar el conjunto predeterminado.

## Consideraciones para adaptar a tu Atlas
- Los nombres de las colecciones deben coincidir exactamente con los de Atlas: `clientes`, `repartidores`, `envios` y `pagos`.
- Las búsquedas de los reportes 4 y 5 relacionan `clientes._id` con `envios.idCliente`, y `repartidores._id` con `envios.idRepartidor`. Para que los totales coincidan, guarda esas referencias como `ObjectId`, no como texto.
- La búsqueda de repartidores reconoce campos comunes `disponible`, `disponibilidad`, `estado`, `zonasAsignadas`, `zona` y `departamentos`. Si tu documento usa otros nombres, ajusta la consulta en `server.js`.
- La búsqueda de envíos utiliza `destino.departamento` y `costo`; la búsqueda de pagos utiliza `estado`, `monto` y `metodoPago`.
- El formulario de envíos permite registrar los identificadores de cliente, repartidor y ruta. Introduce los ObjectId existentes.
- Nunca compartas ni subas el archivo `.env` a GitHub. El archivo `.env.example` no contiene credenciales reales.

## Estructura
```text
rapidexpress-parcial3/
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── .env.example
├── .gitignore
├── package.json
├── server.js
└── README.md
```
