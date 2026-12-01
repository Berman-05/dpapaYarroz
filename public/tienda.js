const $ = id => document.getElementById(id);
const moneda = new Intl.NumberFormat('es-GT', { maximumFractionDigits: 2 });
const Q = n => (cfg?.moneda || 'Q') + moneda.format(n);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { MAX_CANTIDAD, UMBRAL_PEDIDO_GRANDE, DIAS_ANTICIPACION_PEDIDO_GRANDE, fechaVisible } = validacion;
let cfg;
let productos = [];
const cantidades = new Map();
let enviando = false;
const campoAnticipo = ['anticipo', $('anticipo'), valor => validacion.anticipoPedido(valor, totalPedido())];
const camposPedido = [
  ['fechaEntrega', $('fecha'), valor => validacion.entrega(valor, cantidadTotal())],
  ['cliente', $('cliente'), validacion.cliente],
  ['telefono', $('telefono'), validacion.telefono],
  ['notas', $('notas'), valor => validacion.texto(valor, 'Notas', 500)],
  campoAnticipo,
];
interfaz.vigilarCampos(camposPedido);

const minimoProducto = p => p.cantidadMinima ?? 1;
const cantidadTotal = () => [...cantidades.values()].reduce((suma, n) => suma + n, 0);

function temporada(p) {
  if (p.desde && p.hasta) return 'Del ' + fechaVisible(p.desde) + ' al ' + fechaVisible(p.hasta);
  if (p.desde) return 'Desde el ' + fechaVisible(p.desde);
  if (p.hasta) return 'Hasta el ' + fechaVisible(p.hasta);
  return '';
}

function pintarCatalogo() {
  const hoy = validacion.hoy();
  const minima = validacion.fechaMinima(0, hoy);
  const fecha = $('fecha').value;
  const filtrarFecha = validacion.fechaValida(fecha) && fecha >= minima;
  $('filtroFecha').classList.toggle('hidden', !filtrarFecha);
  $('fechaCatalogo').textContent = filtrarFecha ? 'Disponibles para el ' + fechaVisible(fecha) : '';
  const disponibles = productos.filter(p => validacion.visibleCatalogo(p, hoy, filtrarFecha ? fecha : null));
  $('productos').innerHTML = disponibles.length ? disponibles.map(p => {
    const cantidad = cantidades.get(p.id) || 0;
    const periodo = temporada(p);
    return `<div class="producto-celda"><article class="ficha-producto ${cantidad ? 'sel' : ''}" id="ficha-${esc(p.id)}">
      ${p.imagen ? `<img class="ficha-foto" src="${esc(p.imagen)}" alt="${esc(p.nombre)}" loading="lazy">`
        : '<div class="ficha-foto ficha-sin-foto" aria-hidden="true"><img src="/icons/paches-192.png" alt=""></div>'}
      <div class="ficha-info">
        ${periodo ? `<span class="tag">${esc(periodo)}</span>` : ''}
        <h3>${esc(p.nombre)}</h3>
        ${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}
        ${p.ingredientes ? `<p class="muted"><strong>Ingredientes</strong> · ${esc(p.ingredientes)}</p>` : ''}
        <span class="minimo-producto">Mínimo: ${minimoProducto(p)} ${minimoProducto(p) === 1 ? 'unidad' : 'unidades'}</span>
      </div>
      <div class="ficha-pie">
        <div class="precio">${Q(p.precio)} <span class="muted">c/u</span></div>
        ${interfaz.selectorCantidad(p, cantidad, 'catalogo-cantidad')}
      </div>
    </article></div>`;
  }).join('') : '<p class="catalogo-vacio muted" role="status">No hay productos disponibles para pedir.</p>';
}

function seleccionados() { return productos.filter(p => cantidades.has(p.id)); }
function totalPedido() {
  return Number(seleccionados().reduce((suma, p) => suma + p.precio * cantidades.get(p.id), 0).toFixed(2));
}

function pintarCarrito() {
  $('itemsCarrito').innerHTML = seleccionados().map(p => {
    const cantidad = cantidades.get(p.id);
    return `<div class="linea-carrito" id="linea-${esc(p.id)}">
      ${p.imagen ? `<img class="foto-producto" src="${esc(p.imagen)}" alt="">` : ''}
      <div class="linea-detalle"><strong>${esc(p.nombre)}</strong>
        <span class="muted">${Q(p.precio)} c/u · <span class="importe-linea">${Q(p.precio * cantidad)}</span></span>
        <span class="err fecha-producto hidden">Producto fuera de temporada para esta fecha.</span>
      </div>
      ${interfaz.selectorCantidad(p, cantidad, 'carrito-cantidad')}
    </div>`;
  }).join('') || '<p class="muted">Tu carrito está vacío.</p>';
  marcarDisponibilidad();
}

function marcarDisponibilidad() {
  const fecha = $('fecha').value;
  const hoy = validacion.hoy();
  const comprobar = validacion.fechaValida(fecha);
  let faltantes = false;
  for (const p of seleccionados()) {
    const falta = !validacion.disponible(p, hoy) || (comprobar && !validacion.disponible(p, fecha));
    $('linea-' + p.id)?.querySelector('.fecha-producto').classList.toggle('hidden', !falta);
    faltantes ||= Boolean(falta);
  }
  return faltantes;
}

function actualizarTotales() {
  const unidades = cantidadTotal();
  const total = totalPedido();
  const etiquetaUnidades = unidades + (unidades === 1 ? ' unidad' : ' unidades');
  $('unidades').textContent = etiquetaUnidades;
  $('unidadesCarrito').textContent = etiquetaUnidades;
  $('contadorCarrito').textContent = unidades;
  $('subtotalCatalogo').textContent = unidades ? Q(total) : '';
  $('total').textContent = Q(total);
  interfaz.revisarCampos([campoAnticipo]);
  actualizarSaldo();
  const minima = validacion.fechaMinima(unidades);
  if ($('fecha').min !== minima) {
    $('fecha').min = minima;
    interfaz.revisarCampos([camposPedido[0]]);
  }
  $('avisoFecha').textContent = 'Primera fecha disponible: ' + fechaVisible(minima) + '. Los pedidos de más de ' +
    UMBRAL_PEDIDO_GRANDE + ' unidades requieren ' + DIAS_ANTICIPACION_PEDIDO_GRANDE + ' días de anticipación.';
  $('irCarrito').disabled = !unidades;
  $('atajoCarrito').disabled = !unidades;
  $('enviar').disabled = !unidades || enviando;
  $('productos').inert = $('itemsCarrito').inert = enviando;
}

function actualizarSaldo() {
  const total = totalPedido();
  try {
    $('saldo').textContent = Q(total - validacion.anticipoPedido($('anticipo').value, total));
  } catch {
    $('saldo').textContent = '—';
  }
}

function guardarSeleccion() {
  try { sessionStorage.setItem('paches-carrito', JSON.stringify([...cantidades])); } catch {}
}

function cambiarCantidad(id, cantidad, editor, boton) {
  if (cantidad) cantidades.set(id, cantidad);
  else cantidades.delete(id);
  guardarSeleccion();

  editor.closest('.ficha-producto')?.classList.toggle('sel', cantidad > 0);
  const linea = editor.closest('.linea-carrito');
  if (linea) {
    const producto = productos.find(p => p.id === id);
    linea.querySelector('.importe-linea').textContent = Q(producto.precio * cantidad);
    if (!cantidad) linea.querySelector('.fecha-producto').classList.add('hidden');
    if (!cantidad && boton && linea.isConnected) {
      quitarLinea(linea);
      ($('itemsCarrito').querySelector('[data-cantidad]') || $('fecha')).focus();
    }
  }
  $('error').textContent = '';
  marcarDisponibilidad();
  actualizarTotales();
}

function quitarLinea(linea) {
  linea.remove();
  if (!$('itemsCarrito').children.length) pintarCarrito();
}

function mostrarVista(enfocar = true) {
  const carrito = location.hash === '#carrito';
  const seguimiento = location.hash === '#seguimiento';
  const catalogo = !carrito && !seguimiento;
  $('vitrina').classList.toggle('hidden', !catalogo);
  $('portada').classList.toggle('hidden', !catalogo);
  $('atajoCarrito').classList.toggle('hidden', carrito);
  $('carrito').classList.toggle('hidden', !carrito);
  $('seguimiento').classList.toggle('hidden', !seguimiento);
  if (seguimiento) $('atajoSeguimiento').setAttribute('aria-current', 'page');
  else $('atajoSeguimiento').removeAttribute('aria-current');
  $('listo').classList.add('hidden');
  if (carrito && cfg) pintarCarrito();
  if (catalogo && cfg) pintarCatalogo();
  if (enfocar) {
    const titulo = carrito ? 'carritoTitulo' : seguimiento ? 'seguimientoTitulo' : 'catalogoTitulo';
    $(titulo).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function json(url, opciones) {
  const respuesta = await fetch(url, opciones);
  const datos = await respuesta.json();
  if (!respuesta.ok) throw Object.assign(new Error(datos.error || 'No se pudo completar la solicitud.'), { codigo: datos.codigo });
  return datos;
}

$('irCarrito').onclick = $('atajoCarrito').onclick = $('cambiarFecha').onclick = () => {
  if ($('vitrina').classList.contains('hidden') || interfaz.cantidadesValidas($('productos'))) location.hash = 'carrito';
};
$('nuevoPedido').onclick = $('inicioTienda').onclick = evento => {
  evento.preventDefault();
  if (location.hash) location.hash = '';
  else mostrarVista();
};
$('verCatalogo').onclick = () => {
  $('catalogoTitulo').focus({ preventScroll: true });
  $('catalogoTitulo').scrollIntoView({ block: 'start' });
};
interfaz.editarCantidades($('productos'), cambiarCantidad);
interfaz.editarCantidades($('itemsCarrito'), cambiarCantidad);
$('itemsCarrito').addEventListener('focusout', evento => {
  const linea = evento.target.closest('.linea-carrito');
  const editor = evento.target.closest('[data-unidades]');
  if (linea && editor?.dataset.unidades === '0' && !linea.contains(evento.relatedTarget) &&
      !linea.querySelector('[aria-invalid="true"]')) quitarLinea(linea);
});
$('anticipo').oninput = actualizarSaldo;
window.addEventListener('hashchange', () => mostrarVista());

const estadosPedido = {
  pendiente_anticipo: ['Pendiente de anticipo', ''],
  confirmado: ['Confirmado', 'ok'],
  entregado: ['Entregado', 'ok'],
  cancelado: ['Cancelado', 'gris'],
};

function limpiarSeguimiento() {
  $('resultadoPedido').replaceChildren();
  $('errorCodigo').textContent = '';
  $('codigoPedido').removeAttribute('aria-invalid');
}

$('codigoPedido').oninput = limpiarSeguimiento;
$('buscarPedido').onsubmit = async evento => {
  evento.preventDefault();
  if ($('consultarPedido').disabled) return;
  limpiarSeguimiento();
  const campo = $('codigoPedido');
  const codigo = validacion.codigoSeguimiento(campo.value);
  if (!codigo) {
    campo.setAttribute('aria-invalid', 'true');
    $('errorCodigo').textContent = 'Ingresa el código de seguimiento de tu pedido.';
    campo.focus();
    return;
  }
  $('consultarPedido').disabled = true;
  $('resultadoPedido').textContent = 'Consultando pedido…';
  try {
    const pedido = await json('/api/seguimiento', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }),
    });
    if (validacion.codigoSeguimiento(campo.value) !== codigo) return;
    const [etiqueta, estilo] = estadosPedido[pedido.estado] || ['Estado no disponible', 'gris'];
    const estado = document.createElement('span');
    estado.className = 'tag ' + estilo;
    estado.textContent = etiqueta;
    const fecha = document.createElement('p');
    fecha.textContent = 'Fecha programada de entrega: ' + fechaVisible(pedido.fechaEntrega);
    $('resultadoPedido').replaceChildren(estado, fecha);
  } catch (error) {
    if (validacion.codigoSeguimiento(campo.value) !== codigo) return;
    limpiarSeguimiento();
    $('errorCodigo').textContent = error instanceof TypeError ? 'No se pudo consultar el pedido. Revisa tu conexión.' : error.message;
  } finally {
    $('consultarPedido').disabled = false;
  }
};

$('verSeguimiento').onclick = () => {
  $('codigoPedido').value = $('codigoRecibo').textContent;
  $('buscarPedido').requestSubmit();
};

$('fecha').oninput = () => {
  $('error').textContent = '';
  marcarDisponibilidad();
};

$('pedido').onsubmit = async evento => {
  evento.preventDefault();
  if (!cfg || enviando || !cantidades.size) return;
  if (!interfaz.cantidadesValidas($('itemsCarrito'))) return;
  const aviso = $('error');
  aviso.textContent = '';
  const datos = interfaz.leerCampos(camposPedido);
  if (!datos) return;
  if (marcarDisponibilidad()) {
    aviso.textContent = 'Cambia la fecha de entrega o quita los productos que aparecen fuera de temporada.';
    $('fecha').focus();
    return;
  }
  datos.items = [...cantidades].map(([productoId, cantidad]) => ({ productoId, cantidad }));
  const total = totalPedido();
  datos.totalEsperado = total;
  const { anticipo } = datos;
  enviando = true;
  actualizarTotales();
  try {
    const confirmado = await interfaz.mostrarCuadro({
      titulo: 'Confirmar pedido',
      mensaje: `Entrega el ${fechaVisible(datos.fechaEntrega)}. Total ${Q(total)}. ${anticipo ? 'Anticipo ' + Q(anticipo) + '.' : 'Sin anticipo.'}`,
      aceptar: 'Enviar pedido',
      cancelar: 'Volver al carrito',
    });
    if (!confirmado) return;
    const pedido = await json('/api/pedidos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos),
    });
    cantidades.clear();
    guardarSeleccion();
    $('pedido').reset();
    interfaz.limpiarCampos(camposPedido);
    history.replaceState(null, '', location.pathname + location.search);
    $('vitrina').classList.add('hidden');
    $('carrito').classList.add('hidden');
    $('num').textContent = '#' + pedido.numero;
    $('codigoRecibo').textContent = validacion.mostrarCodigo(pedido.id);
    $('ant2').textContent = Q(pedido.anticipo);
    $('pagoPedido').classList.toggle('hidden', !pedido.anticipo);
    $('instr').textContent = pedido.anticipo ? (pedido.instruccionesPago ?? cfg.instruccionesPago) : 'Tu pedido quedó confirmado.';
    const wa = new URLSearchParams(location.search).get('wa');
    const mostrarWhatsapp = Boolean(pedido.anticipo) && /^\d{8,15}$/.test(wa || '');
    $('wa').classList.toggle('hidden', !mostrarWhatsapp);
    if (mostrarWhatsapp) {
      $('wa').href = 'https://wa.me/' + wa + '?text=' + encodeURIComponent('Hola, envío comprobante del anticipo del pedido #' + pedido.numero);
    }
    $('listo').classList.remove('hidden');
    $('listoTitulo').focus();
  } catch (error) {
    aviso.textContent = error instanceof TypeError ? 'No se pudo enviar el pedido. Revisa tu conexión.' : error.message;
    if (error.codigo === 'importe_actualizado') {
      try {
        await cargarOferta();
        guardarSeleccion();
        pintarCarrito();
      } catch {}
    }
  } finally {
    enviando = false;
    actualizarTotales();
  }
};

async function cargarOferta() {
  [cfg, productos] = await Promise.all([json('/api/config', { cache: 'no-store' }), json('/api/productos', { cache: 'no-store' })]);
  const actual = validacion.hoy();
  productos = productos.filter(p => validacion.visibleCatalogo(p, actual));
  for (const [id, cantidad] of cantidades) {
    const producto = productos.find(p => p.id === id);
    if (!producto || cantidad < minimoProducto(producto)) cantidades.delete(id);
  }
}

async function iniciarTienda() {
  let guardadas;
  try { guardadas = new Map(JSON.parse(sessionStorage.getItem('paches-carrito') || '[]')); } catch {}
  await cargarOferta();
  $('fecha').disabled = false;
  for (const p of productos) {
    const cantidad = guardadas?.get(p.id);
    if (Number.isInteger(cantidad) && cantidad >= minimoProducto(p) && cantidad <= MAX_CANTIDAD) cantidades.set(p.id, cantidad);
  }
  guardarSeleccion();
  actualizarTotales();
  mostrarVista(false);
}

mostrarVista(false);
iniciarTienda().catch(() => {
  $('productos').innerHTML = '<p class="catalogo-vacio err" role="alert">No se pudo cargar el catálogo. Vuelve a abrir la tienda.</p>';
});
