(function () {
  const NOMBRE_DB = 'paches_gestion_db';
  const VERSION_DB = 1;
  let promesaDB = null;

  function generarId(bytes = 6) {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }

  function peticion(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Error en la base de datos local.'));
    });
  }

  function esperarTx(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('No se pudo guardar en IndexedDB.'));
      tx.onabort = () => reject(tx.error || new Error('Operación cancelada en IndexedDB.'));
    });
  }

  function productosIniciales() {
    return [
      {
        id: generarId(6),
        nombre: 'Pache de papa',
        descripcion: 'El tradicional, envuelto en hoja de mashán.',
        ingredientes: 'Papa, recado de tomate, carne de cerdo, chile pimiento, especias',
        precio: 10,
        cantidadMinima: 1,
        activo: true,
        desde: null,
        hasta: null,
        imagen: null,
      },
      {
        id: generarId(6),
        nombre: 'Pache de arroz',
        descripcion: 'Suavecito, con recado colorado.',
        ingredientes: 'Arroz, recado, pollo, especias',
        precio: 10,
        cantidadMinima: 1,
        activo: true,
        desde: null,
        hasta: null,
        imagen: null,
      },
      {
        id: generarId(6),
        nombre: 'Pache dulce navideño',
        descripcion: 'Edición de temporada.',
        ingredientes: 'Masa de papa, pasas, ciruela, azúcar, canela',
        precio: 12,
        cantidadMinima: 1,
        activo: true,
        desde: null,
        hasta: null,
        imagen: null,
      },
    ];
  }

  function abrirDB() {
    if (!('indexedDB' in window)) {
      return Promise.reject(new Error('Este navegador no soporta IndexedDB.'));
    }
    if (promesaDB) return promesaDB;

    promesaDB = new Promise((resolve, reject) => {
      const req = indexedDB.open(NOMBRE_DB, VERSION_DB);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('productos')) {
          db.createObjectStore('productos', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('pedidos')) {
          const store = db.createObjectStore('pedidos', { keyPath: 'id' });
          store.createIndex('numero', 'numero', { unique: false });
          store.createIndex('estado', 'estado', { unique: false });
          store.createIndex('fechaEntrega', 'fechaEntrega', { unique: false });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'clave' });
        }
      };
      req.onsuccess = async () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          promesaDB = null;
        };
        db.onclose = () => {
          promesaDB = null;
        };
        try {
          await inicializarSiVacio(db);
          resolve(db);
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = () => {
        promesaDB = null;
        reject(req.error || new Error('No se pudo abrir la base de datos local.'));
      };
    });

    return promesaDB;
  }

  async function inicializarSiVacio(db) {
    const tx = db.transaction(['meta', 'productos'], 'readwrite');
    const metaStore = tx.objectStore('meta');
    const prodStore = tx.objectStore('productos');

    const [inicializado, sig, cfg, productosExistentes] = await Promise.all([
      peticion(metaStore.get('inicializado')),
      peticion(metaStore.get('siguientePedido')),
      peticion(metaStore.get('configuracion')),
      peticion(prodStore.getAll()),
    ]);

    if (!sig) {
      metaStore.put({ clave: 'siguientePedido', valor: 1 });
    }
    if (!cfg) {
      metaStore.put({ clave: 'configuracion', moneda: 'Q', nombreNegocio: "D' papa y arroz" });
    }
    if (!inicializado && productosExistentes.length === 0) {
      for (const prod of productosIniciales()) {
        prodStore.put(prod);
      }
      metaStore.put({ clave: 'inicializado', valor: true });
    } else if (!inicializado) {
      metaStore.put({ clave: 'inicializado', valor: true });
    }

    await esperarTx(tx);
  }

  async function obtenerTodo() {
    const db = await abrirDB();
    const tx = db.transaction(['productos', 'pedidos', 'meta'], 'readonly');
    const [productos, pedidos, sigMeta, cfgMeta] = await Promise.all([
      peticion(tx.objectStore('productos').getAll()),
      peticion(tx.objectStore('pedidos').getAll()),
      peticion(tx.objectStore('meta').get('siguientePedido')),
      peticion(tx.objectStore('meta').get('configuracion')),
    ]);
    await esperarTx(tx);

    return {
      productos: productos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      pedidos: pedidos.sort((a, b) => b.numero - a.numero),
      siguientePedido: sigMeta?.valor ?? 1,
      configuracion: {
        moneda: cfgMeta?.moneda || 'Q',
        nombreNegocio: cfgMeta?.nombreNegocio || "D' papa y arroz",
      },
    };
  }

  function aplicarCamposProducto(base, datos) {
    const p = { ...base };
    if ('nombre' in datos) p.nombre = validacion.nombreProducto(datos.nombre);
    if ('descripcion' in datos) p.descripcion = validacion.texto(datos.descripcion ?? '', 'Descripción', 700);
    if ('ingredientes' in datos) p.ingredientes = validacion.texto(datos.ingredientes ?? '', 'Ingredientes', 700);
    if ('precio' in datos) p.precio = validacion.precio(datos.precio);
    if ('cantidadMinima' in datos) p.cantidadMinima = validacion.cantidadMinima(datos.cantidadMinima);
    if ('activo' in datos) {
      if (typeof datos.activo !== 'boolean') throw new Error('El estado del producto no es válido.');
      p.activo = datos.activo;
    }
    for (const campo of ['desde', 'hasta']) {
      if (campo in datos) p[campo] = validacion.fechaTemporada(datos[campo], base[campo] ?? null);
    }
    if (p.desde && p.hasta && p.desde > p.hasta) {
      throw new Error('La fecha de fin de temporada debe ser igual o posterior a la de inicio.');
    }
    if ('imagen' in datos) {
      p.imagen = datos.imagen || null;
    }
    return p;
  }

  async function guardarProducto(id, datos) {
    const db = await abrirDB();
    const tx = db.transaction(['productos'], 'readwrite');
    const store = tx.objectStore('productos');

    let producto;
    if (id) {
      const existente = await peticion(store.get(id));
      if (!existente) throw new Error('El producto no existe.');
      producto = aplicarCamposProducto(existente, datos);
    } else {
      producto = aplicarCamposProducto(
        {
          id: generarId(6),
          descripcion: '',
          ingredientes: '',
          cantidadMinima: 1,
          activo: true,
          desde: null,
          hasta: null,
          imagen: null,
        },
        datos
      );
    }

    store.put(producto);
    await esperarTx(tx);
    return producto;
  }

  async function eliminarProducto(id) {
    const db = await abrirDB();
    const tx = db.transaction(['productos'], 'readwrite');
    tx.objectStore('productos').delete(id);
    await esperarTx(tx);
  }

  function construirLineasPedido(items, mapaProductos) {
    if (!Array.isArray(items) || !items.length) throw new Error('Agrega al menos un producto.');
    const vistos = new Set();
    return items.map(it => {
      const cant = it?.cantidad;
      if (!Number.isInteger(cant) || cant < 1 || cant > validacion.MAX_CANTIDAD) {
        throw new Error('Las cantidades deben ser números enteros entre 1 y ' + validacion.MAX_CANTIDAD + '.');
      }
      const p = mapaProductos.get(it.productoId);
      if (!p) throw new Error('Producto no encontrado.');
      if (vistos.has(p.id)) throw new Error('Cada producto debe aparecer una sola vez por pedido.');
      vistos.add(p.id);
      return { productoId: p.id, nombre: p.nombre, precio: p.precio, cantidad: cant };
    });
  }

  async function crearPedido(datos) {
    const cliente = validacion.cliente(datos.cliente);
    const telefono = validacion.telefonoOpcional(datos.telefono ?? '');
    const notas = validacion.texto(datos.notas ?? '', 'Notas', 500);
    const canal = validacion.canalPedido(datos.canal ?? 'WhatsApp');
    const fechaEntrega = validacion.entregaAdmin(datos.fechaEntrega);

    const db = await abrirDB();
    const tx = db.transaction(['meta', 'productos', 'pedidos'], 'readwrite');
    const metaStore = tx.objectStore('meta');
    const prodStore = tx.objectStore('productos');
    const pedStore = tx.objectStore('pedidos');

    const [sigMeta, productos] = await Promise.all([
      peticion(metaStore.get('siguientePedido')),
      peticion(prodStore.getAll()),
    ]);

    const mapaProductos = new Map(productos.map(p => [p.id, p]));
    const lineas = construirLineasPedido(datos.items, mapaProductos);
    const total = Number(lineas.reduce((s, l) => s + l.precio * l.cantidad, 0).toFixed(2));
    const anticipo = validacion.anticipoPedido(datos.anticipo ?? 0, total);
    const numero = sigMeta?.valor ?? 1;

    const estado = anticipo === 0 || datos.anticipoPagado === true ? 'confirmado' : 'pendiente_anticipo';
    const ahora = new Date().toISOString();

    const pedido = {
      id: generarId(8),
      numero,
      cliente,
      telefono,
      canal,
      fechaEntrega,
      notas,
      items: lineas,
      total,
      anticipo,
      origen: 'manual',
      estado,
      creado: ahora,
    };
    if (estado === 'confirmado') pedido.confirmadoEn = ahora;

    metaStore.put({ clave: 'siguientePedido', valor: numero + 1 });
    pedStore.put(pedido);
    await esperarTx(tx);
    return pedido;
  }

  async function actualizarPedido(id, datos) {
    const db = await abrirDB();
    const tx = db.transaction(['productos', 'pedidos'], 'readwrite');
    const prodStore = tx.objectStore('productos');
    const pedStore = tx.objectStore('pedidos');

    const [existente, productos] = await Promise.all([
      peticion(pedStore.get(id)),
      peticion(prodStore.getAll()),
    ]);
    if (!existente) throw new Error('El pedido no existe.');

    const cliente = validacion.cliente(datos.cliente);
    const telefono = validacion.telefonoOpcional(datos.telefono ?? '');
    const notas = validacion.texto(datos.notas ?? '', 'Notas', 500);
    const canal = validacion.canalPedido(datos.canal ?? existente.canal ?? 'WhatsApp');
    const fechaEntrega = validacion.fechaValida(datos.fechaEntrega)
      ? (datos.fechaEntrega >= validacion.hoy() || datos.fechaEntrega === existente.fechaEntrega
        ? datos.fechaEntrega
        : validacion.entregaAdmin(datos.fechaEntrega))
      : validacion.entregaAdmin(datos.fechaEntrega);

    const mapaProductos = new Map(productos.map(p => [p.id, p]));
    // Keep price snapshot if product still exists or fallback to existing line item price
    for (const item of existente.items || []) {
      if (!mapaProductos.has(item.productoId)) {
        mapaProductos.set(item.productoId, { id: item.productoId, nombre: item.nombre, precio: item.precio });
      }
    }
    const lineas = construirLineasPedido(datos.items, mapaProductos);
    const total = Number(lineas.reduce((s, l) => s + l.precio * l.cantidad, 0).toFixed(2));
    const anticipo = validacion.anticipoPedido(datos.anticipo ?? 0, total);

    let estado = existente.estado;
    if (estado === 'confirmado' || estado === 'pendiente_anticipo') {
      estado = anticipo === 0 || datos.anticipoPagado === true ? 'confirmado' : 'pendiente_anticipo';
    }

    const actualizado = {
      ...existente,
      cliente,
      telefono,
      canal,
      fechaEntrega,
      notas,
      items: lineas,
      total,
      anticipo,
      estado,
      actualizadoEn: new Date().toISOString(),
    };
    if (estado === 'confirmado' && !actualizado.confirmadoEn) {
      actualizado.confirmadoEn = new Date().toISOString();
    }

    pedStore.put(actualizado);
    await esperarTx(tx);
    return actualizado;
  }

  async function cambiarEstadoPedido(id, estado) {
    const validos = ['pendiente_anticipo', 'confirmado', 'entregado', 'cancelado'];
    if (!validos.includes(estado)) throw new Error('Estado inválido.');

    const db = await abrirDB();
    const tx = db.transaction(['pedidos'], 'readwrite');
    const store = tx.objectStore('pedidos');
    const pedido = await peticion(store.get(id));
    if (!pedido) throw new Error('El pedido no existe.');

    pedido.estado = estado;
    pedido[estado + 'En'] = new Date().toISOString();
    store.put(pedido);
    await esperarTx(tx);
    return pedido;
  }

  async function eliminarPedido(id) {
    const db = await abrirDB();
    const tx = db.transaction(['pedidos'], 'readwrite');
    tx.objectStore('pedidos').delete(id);
    await esperarTx(tx);
  }

  async function guardarConfiguracion(datos) {
    const nombreNegocio = validacion.texto(datos.nombreNegocio || "D' papa y arroz", 'Nombre del negocio', 80);
    if (!nombreNegocio) throw new Error('Ingresa un nombre para el negocio.');
    const moneda = validacion.texto(datos.moneda || 'Q', 'Símbolo de moneda', 5) || 'Q';

    const db = await abrirDB();
    const tx = db.transaction(['meta'], 'readwrite');
    const cfg = { clave: 'configuracion', nombreNegocio, moneda };
    tx.objectStore('meta').put(cfg);
    await esperarTx(tx);
    return { nombreNegocio, moneda };
  }

  async function exportarRespaldo() {
    const todo = await obtenerTodo();
    return {
      version: 1,
      app: 'paches-gestion',
      exportadoEn: new Date().toISOString(),
      siguientePedido: todo.siguientePedido,
      configuracion: todo.configuracion,
      productos: todo.productos,
      pedidos: todo.pedidos,
    };
  }

  async function importarRespaldo(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('El archivo de respaldo no tiene un formato JSON válido.');
    }
    if (!Array.isArray(raw.productos) || !Array.isArray(raw.pedidos)) {
      throw new Error('El respaldo debe incluir listas válidas de productos y pedidos.');
    }

    const productos = raw.productos.map(p => {
      if (!p || typeof p.id !== 'string' || typeof p.nombre !== 'string') {
        throw new Error('Uno de los productos del respaldo no es válido.');
      }
      return {
        id: p.id,
        nombre: p.nombre,
        descripcion: typeof p.descripcion === 'string' ? p.descripcion : '',
        ingredientes: typeof p.ingredientes === 'string' ? p.ingredientes : '',
        precio: Number(p.precio) || 0,
        cantidadMinima: Number.isInteger(p.cantidadMinima) && p.cantidadMinima > 0 ? p.cantidadMinima : 1,
        activo: typeof p.activo === 'boolean' ? p.activo : true,
        desde: p.desde || null,
        hasta: p.hasta || null,
        imagen: typeof p.imagen === 'string' ? p.imagen : null,
      };
    });

    let maxNumero = 0;
    const pedidos = raw.pedidos.map(o => {
      if (!o || typeof o.id !== 'string' || typeof o.cliente !== 'string' || !Array.isArray(o.items)) {
        throw new Error('Uno de los pedidos del respaldo no es válido.');
      }
      const num = Number(o.numero) || 0;
      if (num > maxNumero) maxNumero = num;
      return {
        ...o,
        numero: num || ++maxNumero,
        telefono: typeof o.telefono === 'string' ? o.telefono : '',
        canal: o.canal || (o.origen === 'web' ? 'WhatsApp' : 'En persona'),
        notas: typeof o.notas === 'string' ? o.notas : '',
        total: Number(o.total) || 0,
        anticipo: Number(o.anticipo) || 0,
        estado: ['pendiente_anticipo', 'confirmado', 'entregado', 'cancelado'].includes(o.estado) ? o.estado : 'confirmado',
      };
    });

    const siguientePedido = Math.max(Number(raw.siguientePedido) || 1, maxNumero + 1);
    const configuracion = {
      clave: 'configuracion',
      moneda: raw.configuracion?.moneda || 'Q',
      nombreNegocio: raw.configuracion?.nombreNegocio || "D' papa y arroz",
    };

    const db = await abrirDB();
    const tx = db.transaction(['productos', 'pedidos', 'meta'], 'readwrite');
    const prodStore = tx.objectStore('productos');
    const pedStore = tx.objectStore('pedidos');
    const metaStore = tx.objectStore('meta');

    await Promise.all([
      peticion(prodStore.clear()),
      peticion(pedStore.clear()),
    ]);

    for (const p of productos) prodStore.put(p);
    for (const o of pedidos) pedStore.put(o);
    metaStore.put({ clave: 'siguientePedido', valor: siguientePedido });
    metaStore.put(configuracion);
    metaStore.put({ clave: 'inicializado', valor: true });

    await esperarTx(tx);
    return { productos: productos.length, pedidos: pedidos.length };
  }

  async function estadoAlmacenamiento() {
    const resultado = {
      soportado: Boolean(navigator.storage && navigator.storage.persisted),
      persistente: false,
      usoBytes: null,
      cuotaBytes: null,
    };
    try {
      if (navigator.storage?.persisted) {
        resultado.persistente = await navigator.storage.persisted();
      }
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        resultado.usoBytes = est.usage ?? null;
        resultado.cuotaBytes = est.quota ?? null;
      }
    } catch {}
    return resultado;
  }

  async function solicitarPersistencia() {
    try {
      if (navigator.storage?.persist) {
        const concedido = await navigator.storage.persist();
        return { soportado: true, persistente: concedido };
      }
    } catch {}
    return { soportado: false, persistente: false };
  }

  window.dbLocal = {
    abrirDB,
    obtenerTodo,
    guardarProducto,
    eliminarProducto,
    crearPedido,
    actualizarPedido,
    cambiarEstadoPedido,
    eliminarPedido,
    guardarConfiguracion,
    exportarRespaldo,
    importarRespaldo,
    estadoAlmacenamiento,
    solicitarPersistencia,
  };
})();
