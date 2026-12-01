// Sistema de pedidos de Paches - prototipo sin dependencias (Node 18+)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  DIAS_ANTICIPACION, MAX_CANTIDAD, hoy, fechaMinima, entrega, fechaTemporada, disponible, visibleCatalogo,
  cliente: validarCliente, telefono: validarTelefono, texto, nombreProducto, precio,
  cantidadMinima, anticipoPedido, codigoSeguimiento,
} = require('./public/validacion');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'abuela123';
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const PUBLIC = path.join(__dirname, 'public');
const MAX_IMAGEN = 350 * 1024;
const MAX_BODY = 512 * 1024;

const CONFIG = {
  diasMinimosAnticipacion: DIAS_ANTICIPACION,
  moneda: 'Q',
  instruccionesPago: 'Deposita o transfiere el anticipo a la cuenta Banrural 0000-000000-0 a nombre de (titular de la cuenta) y envía la foto del comprobante por WhatsApp indicando tu número de pedido.',
};

// ---------- Base de datos (archivo JSON) ----------
function cargarDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const inicial = {
      siguientePedido: 1,
      productos: [
        { id: id(), nombre: 'Pache de papa', descripcion: 'El tradicional, envuelto en hoja de mashán.', ingredientes: 'Papa, recado de tomate, carne de cerdo, chile pimiento, especias', precio: 10, activo: true, desde: null, hasta: null },
        { id: id(), nombre: 'Pache de arroz', descripcion: 'Suavecito, con recado colorado.', ingredientes: 'Arroz, recado, pollo, especias', precio: 10, activo: true, desde: null, hasta: null },
        { id: id(), nombre: 'Pache dulce navideño', descripcion: 'Edición de temporada, solo en diciembre.', ingredientes: 'Masa de papa, pasas, ciruela, azúcar, canela', precio: 12, activo: true, desde: '2026-12-01', hasta: '2026-12-31' },
      ],
      pedidos: [],
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(inicial, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
function guardarDB(db) { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
function id() { return crypto.randomBytes(6).toString('hex'); }

function configuracion(db) {
  return { ...CONFIG, instruccionesPago: db.configuracion?.instruccionesPago ?? CONFIG.instruccionesPago, fechaMinima: fechaMinima() };
}

function aplicarProducto(producto, datos) {
  const p = { ...producto };
  if ('nombre' in datos) p.nombre = nombreProducto(datos.nombre);
  if ('descripcion' in datos) p.descripcion = texto(datos.descripcion, 'Descripción', 700);
  if ('ingredientes' in datos) p.ingredientes = texto(datos.ingredientes, 'Ingredientes', 700);
  if ('precio' in datos) p.precio = precio(datos.precio);
  if ('cantidadMinima' in datos) p.cantidadMinima = cantidadMinima(datos.cantidadMinima);
  if ('activo' in datos) {
    if (typeof datos.activo !== 'boolean') throw new Error('El estado del producto no es válido.');
    p.activo = datos.activo;
  }
  for (const campo of ['desde', 'hasta']) {
    if (campo in datos) p[campo] = fechaTemporada(datos[campo], producto[campo]);
  }
  if (('desde' in datos || 'hasta' in datos) && p.desde && p.hasta && p.desde > p.hasta) {
    throw new Error('La fecha de fin de temporada debe ser igual o posterior a la de inicio.');
  }
  if ('imagen' in datos) p.imagen = validarImagen(datos.imagen);
  return p;
}

// ---------- Sesiones admin ----------
const sesiones = new Set();
const esAdmin = (req) => sesiones.has((req.headers.authorization || '').replace('Bearer ', ''));

// ---------- Lógica de pedidos ----------
function crearPedido(db, body, origen) {
  const cliente = validarCliente(body.cliente);
  const telefono = validarTelefono(body.telefono);
  const notas = texto(body.notas ?? '', 'Notas', 500);
  const { items } = body;
  if (!Array.isArray(items) || !items.length) throw new Error('Agrega al menos un producto.');
  const vistos = new Set();
  const actual = hoy();
  const productos = items.map(it => {
    const cant = it?.cantidad;
    if (!Number.isInteger(cant) || cant < 1 || cant > MAX_CANTIDAD) {
      throw new Error('Las cantidades deben ser números enteros entre 1 y ' + MAX_CANTIDAD + '.');
    }
    const p = db.productos.find((x) => x.id === it.productoId);
    if (!p) throw new Error('Producto no encontrado.');
    if (vistos.has(p.id)) throw new Error('Cada producto debe aparecer una sola vez por pedido.');
    const minimo = p.cantidadMinima ?? 1;
    if (cant < minimo) throw new Error('«' + p.nombre + '» requiere un mínimo de ' + minimo + ' unidades.');
    vistos.add(p.id);
    return { p, cant };
  });
  const unidades = productos.reduce((suma, { cant }) => suma + cant, 0);
  const fechaEntrega = entrega(body.fechaEntrega, unidades, actual);
  const lineas = productos.map(({ p, cant }) => {
    if ((origen === 'web' && !disponible(p, actual)) || !disponible(p, fechaEntrega)) {
      throw new Error('«' + p.nombre + '» no está disponible para esa fecha.');
    }
    return { productoId: p.id, nombre: p.nombre, precio: p.precio, cantidad: cant };
  });
  const total = Number(lineas.reduce((s, l) => s + l.precio * l.cantidad, 0).toFixed(2));
  if ('totalEsperado' in body && body.totalEsperado !== total) {
    const error = new Error('El total cambió. Revisa el importe antes de confirmar nuevamente.');
    error.codigo = 'importe_actualizado';
    throw error;
  }
  const anticipo = anticipoPedido(body.anticipo, total);
  const pedido = {
    id: crypto.randomBytes(8).toString('hex'),
    numero: db.siguientePedido++,
    cliente,
    telefono,
    fechaEntrega,
    notas,
    items: lineas,
    total,
    anticipo,
    origen, // 'web' (WhatsApp) o 'manual'
    estado: anticipo === 0 || (origen === 'manual' && body.anticipoPagado === true) ? 'confirmado' : 'pendiente_anticipo',
    creado: new Date().toISOString(),
  };
  db.pedidos.push(pedido);
  return pedido;
}

// ---------- HTTP ----------
function enviar(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function leerBody(req) {
  const partes = [];
  let bytes = 0;
  for await (const parte of req) {
    bytes += parte.length;
    if (bytes <= MAX_BODY) partes.push(parte);
  }
  if (bytes > MAX_BODY) throw new Error('Los datos enviados superan el tamaño permitido.');
  const datos = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('Los datos enviados no son válidos.');
  return datos;
}

function validarImagen(imagen) {
  if (imagen === null) return null;
  const prefijo = 'data:image/jpeg;base64,';
  if (typeof imagen !== 'string' || !imagen.startsWith(prefijo)) throw new Error('La imagen debe estar en formato JPEG.');
  const datos = Buffer.from(imagen.slice(prefijo.length), 'base64');
  if (datos.length > MAX_IMAGEN) throw new Error('La imagen procesada supera los 350 KB.');
  if (datos.length < 5 || datos.readUIntBE(0, 3) !== 0xffd8ff || datos.readUInt16BE(datos.length - 2) !== 0xffd9) {
    throw new Error('No se pudo leer la imagen JPEG.');
  }
  return prefijo + datos.toString('base64');
}
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ruta = url.pathname;
  const m = req.method;

  if (!ruta.startsWith('/api/')) {
    if (ruta === '/' || ruta === '/index.html' || ruta === '/tienda') {
      res.writeHead(302, { Location: '/tienda/' + url.search, 'Cache-Control': 'no-cache' });
      return res.end();
    }
    const f = ruta === '/tienda/' ? '/index.html' : ruta === '/admin' ? '/admin.html' : ruta;
    const archivo = path.join(PUBLIC, path.normalize(f));
    if (!archivo.startsWith(PUBLIC) || !fs.existsSync(archivo)) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(archivo)] || 'text/plain', 'Cache-Control': 'no-cache' });
    return fs.createReadStream(archivo).pipe(res);
  }

  try {
    const body = ['POST', 'PUT'].includes(m) ? await leerBody(req) : {};
    const db = cargarDB();
    // ---- Público ----
    if (ruta === '/api/config' && m === 'GET')
      return enviar(res, 200, configuracion(db));

    if (ruta === '/api/productos' && m === 'GET') {
      const actual = hoy();
      const fecha = url.searchParams.has('fecha') ? entrega(url.searchParams.get('fecha'), 0, actual) : null;
      const productos = db.productos.filter(p => visibleCatalogo(p, actual, fecha));
      return enviar(res, 200, productos);
    }
    if (ruta === '/api/pedidos' && m === 'POST') {
      const p = crearPedido(db, body, 'web'); guardarDB(db);
      return enviar(res, 201, { ...p, instruccionesPago: p.anticipo ? configuracion(db).instruccionesPago : '' });
    }
    if (ruta === '/api/seguimiento' && m === 'POST') {
      const codigo = codigoSeguimiento(body.codigo);
      if (!codigo) return enviar(res, 400, { error: 'Ingresa el código de seguimiento de tu pedido.' });
      const pedido = db.pedidos.find(p => p.id === codigo);
      if (!pedido) return enviar(res, 404, { error: 'No encontramos un pedido con ese código.' });
      return enviar(res, 200, { estado: pedido.estado, fechaEntrega: pedido.fechaEntrega });
    }
    if (ruta === '/api/login' && m === 'POST') {
      if (body.password !== ADMIN_PASSWORD) return enviar(res, 401, { error: 'Contraseña incorrecta' });
      const t = id() + id(); sesiones.add(t); return enviar(res, 200, { token: t });
    }

    // ---- Admin ----
    if (!esAdmin(req)) return enviar(res, 401, { error: 'No autorizado' });

    if (ruta === '/api/admin/config' && m === 'PUT') {
      db.configuracion = {
        instruccionesPago: 'instruccionesPago' in body
          ? texto(body.instruccionesPago, 'Instrucciones de pago', 700)
          : configuracion(db).instruccionesPago,
      };
      guardarDB(db);
      return enviar(res, 200, configuracion(db));
    }

    if (ruta === '/api/admin/productos' && m === 'GET') return enviar(res, 200, db.productos);
    if (ruta === '/api/admin/productos' && m === 'POST') {
      const p = aplicarProducto({ id: id(), descripcion: '', ingredientes: '', activo: true, desde: null, hasta: null, cantidadMinima: 1 },
        { ...body, nombre: body.nombre, precio: body.precio });
      db.productos.push(p); guardarDB(db); return enviar(res, 201, p);
    }
    let mt = ruta.match(/^\/api\/admin\/productos\/(\w+)$/);
    if (mt && m === 'PUT') {
      const indice = db.productos.findIndex(x => x.id === mt[1]);
      if (indice === -1) return enviar(res, 404, { error: 'No existe' });
      const p = aplicarProducto(db.productos[indice], body);
      db.productos[indice] = p;
      guardarDB(db); return enviar(res, 200, p);
    }

    if (ruta === '/api/admin/pedidos' && m === 'GET') return enviar(res, 200, db.pedidos);
    if (ruta === '/api/admin/pedidos' && m === 'POST') {
      const p = crearPedido(db, body, 'manual'); guardarDB(db); return enviar(res, 201, p);
    }
    mt = ruta.match(/^\/api\/admin\/pedidos\/(\w+)$/);
    if (mt && m === 'PUT') {
      const p = db.pedidos.find((x) => x.id === mt[1]); if (!p) return enviar(res, 404, { error: 'No existe' });
      const validos = ['pendiente_anticipo', 'confirmado', 'entregado', 'cancelado'];
      if (!validos.includes(body.estado)) throw new Error('Estado inválido');
      p.estado = body.estado; p[body.estado + 'En'] = new Date().toISOString();
      guardarDB(db); return enviar(res, 200, p);
    }
    enviar(res, 404, { error: 'Ruta no encontrada' });
  } catch (e) {
    if (e.codigo === 'importe_actualizado') return enviar(res, 409, { error: e.message, codigo: e.codigo });
    enviar(res, 400, { error: e.message });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Tienda:  http://localhost:${PORT}/`);
  console.log(`Admin:   http://localhost:${PORT}/admin  (contraseña: ${ADMIN_PASSWORD === 'abuela123' ? 'abuela123' : '*****'})`);
});
