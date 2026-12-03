(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const { hoy, fechaVisible } = validacion;

  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const ETIQUETAS_ESTADO = {
    confirmado: 'Confirmado',
    pendiente_anticipo: 'Pendiente de anticipo',
    entregado: 'Entregado',
    cancelado: 'Cancelado',
  };
  const emoji = (n) => /dulce|navid/i.test(n) ? '🎄' : /arroz/i.test(n) ? '🍚' : /papa/i.test(n) ? '🥔' : '🫔';

  let pedidos = [];
  let productos = [];
  let config = { moneda: 'Q', nombreNegocio: "D' papa y arroz" };
  let nCant = {};
  let editandoPedidoId = null;
  let imagenProducto = null;

  const moneda = () => config.moneda || 'Q';
  const Q = (n) => moneda() + Number(Number(n || 0).toFixed(2));

  function fechaBonita(f) {
    if (!validacion.fechaValida(f)) return String(f || '');
    const d = new Date(f + 'T12:00:00');
    return `${DIAS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  }

  function faltanN(f) {
    return Math.round((new Date(f + 'T12:00:00') - new Date(hoy() + 'T12:00:00')) / 864e5);
  }

  function faltan(f) {
    const n = faltanN(f);
    return n < 0 ? `hace ${-n} días` : n === 0 ? '¡HOY!' : n === 1 ? 'mañana' : `en ${n} días`;
  }

  function formatBytes(bytes) {
    if (bytes === null || bytes === undefined) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  // ---- Navegación / Pestañas ----
  const navegacion = $('navPanel');
  const menuPanel = $('menuPanel');
  menuPanel.onclick = () => menuPanel.setAttribute('aria-expanded', String(menuPanel.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('click', evento => {
    if (!menuPanel.parentElement.contains(evento.target)) menuPanel.setAttribute('aria-expanded', 'false');
  });
  menuPanel.parentElement.addEventListener('keydown', evento => {
    if (evento.key === 'Escape' && menuPanel.getAttribute('aria-expanded') === 'true') {
      menuPanel.setAttribute('aria-expanded', 'false');
      menuPanel.focus();
    }
  });

  function activarPestana(tab) {
    navegacion.querySelectorAll('button').forEach(boton => {
      const activa = boton.dataset.tab === tab;
      boton.classList.toggle('on', activa);
      boton.setAttribute('aria-pressed', String(activa));
    });
    document.querySelectorAll('#app main > section').forEach(s => s.classList.toggle('hidden', s.id !== tab));
    menuPanel.setAttribute('aria-expanded', 'false');
    const seccion = $(tab);
    seccion.tabIndex = -1;
    seccion.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  navegacion.querySelectorAll('button').forEach(b => {
    b.onclick = () => activarPestana(b.dataset.tab);
  });

  // ---- Validación del formulario de pedido ----
  function totalManual() {
    const mapa = mapaProductosFormulario();
    return Number(
      Object.entries(nCant)
        .reduce((suma, [id, cant]) => suma + (mapa.get(id)?.precio || 0) * cant, 0)
        .toFixed(2)
    );
  }

  const campoAnticipoManual = ['anticipo', $('nAnticipo'), valor => validacion.anticipoPedido(valor, totalManual())];
  const camposPedidoManual = [
    ['cliente', $('nCliente'), validacion.cliente],
    ['telefono', $('nTel'), validacion.telefonoOpcional],
    ['fechaEntrega', $('nFecha'), valor => {
      if (editandoPedidoId) {
        const pedidoOriginal = pedidos.find(p => p.id === editandoPedidoId);
        if (pedidoOriginal && valor === pedidoOriginal.fechaEntrega && validacion.fechaValida(valor)) {
          return valor;
        }
      }
      return validacion.entregaAdmin(valor);
    }],
    ['notas', $('nNotas'), valor => validacion.texto(valor, 'Notas', 500)],
    campoAnticipoManual,
  ];
  interfaz.vigilarCampos(camposPedidoManual);

  // ---- Renderizado de pedidos ----
  function canalLabel(p) {
    return p.canal || (p.origen === 'web' ? 'WhatsApp' : 'En persona');
  }

  function tarjetaPedido(p, acciones) {
    const saldo = Number(((Number(p.total) || 0) - (Number(p.anticipo) || 0)).toFixed(2));
    const telLimpio = (p.telefono || '').replace(/\D/g, '');
    const telHtml = p.telefono
      ? ` · ${telLimpio ? `<a href="https://wa.me/${esc(telLimpio)}" target="_blank" rel="noopener">${esc(p.telefono)}</a>` : esc(p.telefono)}`
      : '';
    const itemsHtml = (p.items || []).map(i => `${i.cantidad} × ${esc(i.nombre)}`).join(', ');

    return `<div class="ped" data-pedido-id="${esc(p.id)}">
      <span class="badge tag ok">${esc(canalLabel(p))}</span>
      <b>#${p.numero} · ${esc(p.cliente)}</b>${telHtml}<br>
      ${itemsHtml}<br>
      <span class="muted">Total ${Q(p.total)} · Anticipo ${Q(p.anticipo)} · Resta ${Q(saldo)}</span>
      ${p.notas ? `<br><span class="muted">📝 ${esc(p.notas)}</span>` : ''}
      <div class="acciones">${acciones}</div>
    </div>`;
  }

  function botonEstado(id, estado, texto, cls = '') {
    return `<button type="button" class="small ${cls}" data-accion="estado" data-id="${esc(id)}" data-estado="${esc(estado)}">${texto}</button>`;
  }

  function botonEditarPedido(id) {
    return `<button type="button" class="small sec" data-accion="editar-pedido" data-id="${esc(id)}">Editar</button>`;
  }

  function botonEliminarPedido(id) {
    return `<button type="button" class="small warn" data-accion="eliminar-pedido" data-id="${esc(id)}">Eliminar</button>`;
  }

  function listaConfirmados(prox) {
    let html = '<h2>Pedidos confirmados</h2>';
    if (!prox.length) return html + '<div class="card"><p class="muted">No hay pedidos confirmados próximos. 🎉</p></div>';

    const porDia = {};
    prox.forEach(p => (porDia[p.fechaEntrega] ||= []).push(p));

    for (const [dia, lista] of Object.entries(porDia)) {
      const tot = {};
      lista.forEach(p => (p.items || []).forEach(i => (tot[i.nombre] = (tot[i.nombre] || 0) + i.cantidad)));
      const d = new Date(dia + 'T12:00:00');
      const pronto = faltanN(dia) <= 2;

      html += `<div class="card dia ${pronto ? 'pronto' : ''}">
        <div class="fecha"><div class="dn">${DIAS[d.getDay()].slice(0, 3)}</div><div class="dd">${d.getDate()}</div><div class="mm">${MESES[d.getMonth()]}</div></div>
        <div>
          <h2>${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)} <span class="tag ${pronto ? '' : 'ok'}">${faltan(dia)}</span></h2>
          <div class="muted">Hacer este día:</div>
          <div class="hacer">${Object.entries(tot).map(([n, c]) => `<span>${emoji(n)} ${c} de ${esc(n.replace(/^pache (de )?/i, ''))}</span>`).join('')}</div>
          ${lista.map(p =>
            tarjetaPedido(
              p,
              botonEstado(p.id, 'entregado', '✓ Entregado') +
              botonEditarPedido(p.id) +
              botonEstado(p.id, 'cancelado', 'Cancelar', 'warn')
            )
          ).join('')}
        </div>
      </div>`;
    }
    return html;
  }

  function listaPendientes(pendientes) {
    return `<div class="card"><h2>Esperando anticipo</h2>
      <p class="muted">Cuando el cliente realice el anticipo, confírmalo para pasarlo a Confirmados.</p>
      ${pendientes.length
        ? pendientes.map(p =>
            tarjetaPedido(
              p,
              `<span class="tag">Entrega ${fechaBonita(p.fechaEntrega)}</span><br>` +
              botonEstado(p.id, 'confirmado', 'Anticipo recibido') +
              botonEditarPedido(p.id) +
              botonEstado(p.id, 'cancelado', 'Cancelar', 'warn')
            )
          ).join('')
        : '<p class="muted">Nada pendiente.</p>'}
    </div>`;
  }

  function pintarPedidosActivos() {
    const porFecha = (a, b) => String(a.fechaEntrega).localeCompare(String(b.fechaEntrega)) || (a.numero - b.numero);
    const prox = pedidos.filter(p => p.estado === 'confirmado').sort(porFecha);
    const pendientes = pedidos.filter(p => p.estado === 'pendiente_anticipo').sort(porFecha);
    const semana = prox.filter(p => faltanN(p.fechaEntrega) <= 7);
    const totSemana = {};
    semana.forEach(p => (p.items || []).forEach(i => (totSemana[i.nombre] = (totSemana[i.nombre] || 0) + i.cantidad)));

    const saldoPendienteTotal = [...prox, ...pendientes].reduce(
      (sum, p) => sum + Math.max(0, (Number(p.total) || 0) - (Number(p.anticipo) || 0)),
      0
    );

    const confirmadosHtml = listaConfirmados(prox);
    const pendientesHtml = listaPendientes(pendientes);
    $('nAnt').textContent = pendientes.length ? `(${pendientes.length})` : '';

    $('inicio').innerHTML = `<div class="card semana">
      <h2>🧑‍🍳 Para hacer esta semana <span class="muted">próximos 7 días</span></h2>
      ${Object.keys(totSemana).length
        ? `<div class="prodgrid">${Object.entries(totSemana).sort((a, b) => b[1] - a[1])
            .map(([n, c]) => `<div class="pcount"><div class="emo">${emoji(n)}</div><div class="num">${c}</div><div class="nom">${esc(n)}</div></div>`).join('')}</div>`
        : '<p class="muted">Nada programado para los próximos 7 días. ☕</p>'}
    </div>
    <div class="barra-excel">
      <div>
        <strong>Exportar pedidos a Excel (.xlsx)</strong>
        <div class="muted">Descarga un libro con pedidos, detalle y resumen por producto.</div>
      </div>
      <div class="acciones" style="margin-top:0;">
        <button type="button" class="small" data-accion="nuevo-atajo">+ Nuevo pedido</button>
        <button type="button" class="small sec" data-accion="excel-todos">📊 Exportar Excel (${pedidos.length})</button>
      </div>
    </div>
    <div class="stats">
      <button type="button" class="stat" data-tab="confirmados" aria-controls="confirmados"><span class="ico" aria-hidden="true">✓</span><span><span class="num">${prox.length}</span><span class="muted">Pedidos confirmados</span></span><span class="flecha" aria-hidden="true">→</span></button>
      <button type="button" class="stat ${pendientes.length ? 'alerta' : ''}" data-tab="anticipos" aria-controls="anticipos"><span class="ico" aria-hidden="true">⏳</span><span><span class="num">${pendientes.length}</span><span class="muted">Pendientes de anticipo</span></span><span class="flecha" aria-hidden="true">→</span></button>
      <div class="stat"><span class="ico" aria-hidden="true">${esc(moneda())}</span><span><span class="num">${Q(saldoPendienteTotal)}</span><span class="muted">Saldo por cobrar</span></span></div>
    </div>
    ${confirmadosHtml}
    ${pendientesHtml}`;

    $('confirmados').innerHTML = confirmadosHtml;
    $('anticipos').innerHTML = pendientesHtml;
  }

  // ---- Historial y filtros ----
  function obtenerPedidosFiltrados() {
    const q = ($('fBuscar').value || '').trim().toLowerCase();
    const estado = $('fEstado').value;
    const desde = $('fDesde').value;
    const hasta = $('fHasta').value;

    return pedidos
      .filter(p => {
        if (estado === 'activos' && !['confirmado', 'pendiente_anticipo'].includes(p.estado)) return false;
        if (estado !== 'todos' && estado !== 'activos' && p.estado !== estado) return false;
        if (desde && p.fechaEntrega < desde) return false;
        if (hasta && p.fechaEntrega > hasta) return false;
        if (q) {
          const textoItems = (p.items || []).map(i => i.nombre).join(' ').toLowerCase();
          const enNumero = String(p.numero).includes(q) || ('#' + p.numero).includes(q);
          const enTexto =
            (p.cliente || '').toLowerCase().includes(q) ||
            (p.telefono || '').toLowerCase().includes(q) ||
            (p.notas || '').toLowerCase().includes(q) ||
            textoItems.includes(q);
          if (!enNumero && !enTexto) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.fechaEntrega).localeCompare(String(a.fechaEntrega)) || (b.numero - a.numero));
  }

  function pintarHistorial() {
    const filtrados = obtenerPedidosFiltrados();
    $('excelResumenConteo').textContent =
      `Mostrando ${filtrados.length} de ${pedidos.length} pedidos. Incluye hojas de Pedidos, Detalle y Resumen por producto.`;
    $('btnExcelFiltrados').disabled = filtrados.length === 0;
    $('btnExcelTodos').disabled = pedidos.length === 0;

    if (!filtrados.length) {
      $('hLista').innerHTML = '<p class="muted">No hay pedidos que coincidan con los filtros.</p>';
      return;
    }

    $('hLista').innerHTML = filtrados
      .map(p => {
        const clsTag = p.estado === 'entregado' || p.estado === 'confirmado' ? 'ok' : p.estado === 'cancelado' ? 'gris' : '';
        let acciones = `<span class="tag ${clsTag}">${esc(ETIQUETAS_ESTADO[p.estado] || p.estado)} · Entrega ${fechaBonita(p.fechaEntrega)}</span><br>`;
        if (p.estado === 'pendiente_anticipo') {
          acciones += botonEstado(p.id, 'confirmado', 'Anticipo recibido');
        }
        if (p.estado === 'confirmado') {
          acciones += botonEstado(p.id, 'entregado', '✓ Entregado');
        }
        if (['pendiente_anticipo', 'confirmado'].includes(p.estado)) {
          acciones += botonEditarPedido(p.id) + botonEstado(p.id, 'cancelado', 'Cancelar', 'warn');
        } else {
          acciones += botonEliminarPedido(p.id);
        }
        return tarjetaPedido(p, acciones);
      })
      .join('');
  }

  ['fBuscar', 'fEstado', 'fDesde', 'fHasta'].forEach(id => {
    $(id).addEventListener('input', pintarHistorial);
    $(id).addEventListener('change', pintarHistorial);
  });
  $('fLimpiar').onclick = () => {
    $('fBuscar').value = '';
    $('fEstado').value = 'todos';
    $('fDesde').value = '';
    $('fHasta').value = '';
    pintarHistorial();
  };

  // ---- Exportar a Excel ----
  async function ejecutarExportExcel(lista, sufijo = '') {
    try {
      const nombre = await exportadorExcel.exportarPedidosExcel(lista, {
        moneda: moneda(),
        nombreArchivo: `pedidos-paches-${hoy()}${sufijo}.xlsx`,
      });
      await interfaz.mostrarCuadro({
        titulo: 'Excel exportado',
        mensaje: `Se descargó el archivo ${nombre} con ${lista.length} ${lista.length === 1 ? 'pedido' : 'pedidos'}.`,
      });
    } catch (error) {
      await interfaz.mostrarCuadro({ titulo: 'No se pudo exportar', mensaje: error.message });
    }
  }

  $('btnExcelFiltrados').onclick = () => ejecutarExportExcel(obtenerPedidosFiltrados(), '-filtrado');
  $('btnExcelTodos').onclick = () => ejecutarExportExcel(pedidos, '');

  // ---- Acciones sobre pedidos (delegación global en secciones de pedidos) ----
  async function cambiarEstado(id, estado) {
    const pedido = pedidos.find(p => p.id === id);
    if (!pedido) return;
    const acciones = {
      entregado: 'Marcar como entregado',
      confirmado: 'Confirmar anticipo',
      cancelado: 'Cancelar pedido',
    };
    const accion = acciones[estado];
    const confirmado = await interfaz.mostrarCuadro({
      titulo: accion,
      mensaje: `Pedido #${pedido.numero} de ${pedido.cliente}.`,
      aceptar: accion,
      cancelar: 'Volver',
      peligro: estado === 'cancelado',
    });
    if (!confirmado) return;
    try {
      await dbLocal.cambiarEstadoPedido(id, estado);
      await recargar();
    } catch (error) {
      await interfaz.mostrarCuadro({ titulo: 'No se pudo actualizar el pedido', mensaje: error.message });
    }
  }

  async function borrarPedido(id) {
    const pedido = pedidos.find(p => p.id === id);
    if (!pedido) return;
    const confirmado = await interfaz.mostrarCuadro({
      titulo: 'Eliminar pedido del historial',
      mensaje: `Se eliminará permanentemente el pedido #${pedido.numero} de ${pedido.cliente}.`,
      aceptar: 'Eliminar',
      cancelar: 'Volver',
      peligro: true,
    });
    if (!confirmado) return;
    try {
      await dbLocal.eliminarPedido(id);
      await recargar();
    } catch (error) {
      await interfaz.mostrarCuadro({ titulo: 'No se pudo eliminar', mensaje: error.message });
    }
  }

  function cargarPedidoEnFormulario(id) {
    const pedido = pedidos.find(p => p.id === id);
    if (!pedido) return;
    editandoPedidoId = pedido.id;
    $('nEditId').value = pedido.id;
    $('nCliente').value = pedido.cliente || '';
    $('nTel').value = pedido.telefono || '';
    $('nCanal').value = canalLabel(pedido);
    $('nFecha').value = pedido.fechaEntrega || hoy();
    $('nNotas').value = pedido.notas || '';
    $('nAnticipo').value = pedido.anticipo ? String(pedido.anticipo) : '';
    $('nPagado').checked = pedido.estado === 'confirmado';

    nCant = {};
    for (const item of pedido.items || []) {
      nCant[item.productoId] = item.cantidad;
    }

    $('nTitulo').textContent = `Editar pedido #${pedido.numero}`;
    $('nGuardar').textContent = 'Guardar cambios';
    $('nTextoEdicion').textContent = `Editando pedido #${pedido.numero} · ${pedido.cliente}`;
    $('nModoEdicion').classList.remove('hidden');
    $('nLimpiar').classList.add('hidden');
    $('nErr').textContent = '';

    interfaz.limpiarCampos(camposPedidoManual);
    pintarNuevo();
    activarPestana('nuevo');
  }

  function limpiarFormularioPedido() {
    editandoPedidoId = null;
    nCant = {};
    $('nEditId').value = '';
    ['nCliente', 'nTel', 'nNotas', 'nAnticipo'].forEach(i => ($(i).value = ''));
    $('nCanal').value = 'WhatsApp';
    $('nFecha').value = hoy();
    $('nPagado').checked = true;
    $('nTitulo').textContent = 'Registrar nuevo pedido';
    $('nGuardar').textContent = 'Guardar pedido';
    $('nModoEdicion').classList.add('hidden');
    $('nLimpiar').classList.add('hidden');
    $('nErr').textContent = '';
    interfaz.limpiarCampos(camposPedidoManual);
    pintarNuevo();
  }

  async function manejarClickPedidos(evento) {
    const botonTab = evento.target.closest('[data-tab]');
    if (botonTab) {
      activarPestana(botonTab.dataset.tab);
      return;
    }
    const boton = evento.target.closest('[data-accion]');
    if (!boton) return;
    const { accion, id, estado } = boton.dataset;
    if (accion === 'estado') await cambiarEstado(id, estado);
    else if (accion === 'editar-pedido') cargarPedidoEnFormulario(id);
    else if (accion === 'eliminar-pedido') await borrarPedido(id);
    else if (accion === 'excel-todos') await ejecutarExportExcel(pedidos, '');
    else if (accion === 'nuevo-atajo') activarPestana('nuevo');
  }

  ['inicio', 'confirmados', 'anticipos', 'historial'].forEach(secId => {
    $(secId).addEventListener('click', manejarClickPedidos);
  });

  // ---- Nuevo / Editar pedido ----
  function mapaProductosFormulario() {
    const mapa = new Map();
    for (const p of productos) {
      if (p.activo || nCant[p.id] > 0) mapa.set(p.id, p);
    }
    if (editandoPedidoId) {
      const pedido = pedidos.find(x => x.id === editandoPedidoId);
      for (const item of pedido?.items || []) {
        if (!mapa.has(item.productoId)) {
          mapa.set(item.productoId, {
            id: item.productoId,
            nombre: item.nombre,
            precio: item.precio,
            cantidadMinima: 1,
            activo: true,
          });
        }
      }
    }
    return mapa;
  }

  function actualizarTotalesManual() {
    const actual = hoy();
    const original = editandoPedidoId ? pedidos.find(p => p.id === editandoPedidoId)?.fechaEntrega : null;
    $('nFecha').min = original && original < actual ? original : actual;
    $('nFechaAyuda').textContent = `Puedes programar entregas desde hoy (${fechaVisible(actual)}) en adelante.`;
    const total = totalManual();
    $('nTotal').textContent = Q(total);
    interfaz.revisarCampos([campoAnticipoManual]);
    let anticipoVal = 0;
    try {
      anticipoVal = validacion.anticipoPedido($('nAnticipo').value, total);
    } catch {
      anticipoVal = 0;
    }
    $('nSaldo').textContent = Q(Math.max(0, total - anticipoVal));
    mostrarPagoManual();
  }

  function mostrarPagoManual() {
    const campo = $('nAnticipo');
    const conAnticipo = campo.value && campo.getAttribute('aria-invalid') !== 'true' && Number(campo.value.replace(',', '.')) > 0;
    $('nPago').classList.toggle('hidden', !conAnticipo);
  }

  function pintarNuevo() {
    const lista = [...mapaProductosFormulario().values()];
    const fecha = $('nFecha').value;
    if (!lista.length) {
      $('nProds').innerHTML = '<p class="muted">No hay productos activos. Usa <strong>+ Crear producto</strong> aquí arriba para agregar el primero.</p>';
      actualizarTotalesManual();
      return;
    }

    $('nProds').innerHTML = lista.map(p => {
      const cantidad = nCant[p.id] || 0;
      const minimo = p.cantidadMinima ?? 1;
      const fueraTemporada = validacion.fechaValida(fecha) && ((p.desde && fecha < p.desde) || (p.hasta && fecha > p.hasta));
      return `<div class="prod ${cantidad ? 'sel' : ''}">
        <div class="info">
          <b>${esc(p.nombre)}</b> · ${Q(p.precio)}
          ${minimo > 1 ? `<div class="muted">Sugerido / mínimo: ${minimo} unidades</div>` : ''}
          ${!p.activo ? '<div class="muted">Producto actualmente desactivado</div>' : ''}
          ${fueraTemporada ? '<div class="muted">Nota: fecha fuera de temporada configurada.</div>' : ''}
        </div>
        ${interfaz.selectorCantidad(p, cantidad, 'nc', false)}
      </div>`;
    }).join('');
    actualizarTotalesManual();
  }

  interfaz.editarCantidades($('nProds'), (id, cantidad, editor) => {
    if (cantidad) nCant[id] = cantidad;
    else delete nCant[id];
    editor.closest('.prod')?.classList.toggle('sel', cantidad > 0);
    $('nErr').textContent = '';
    actualizarTotalesManual();
  });

  $('nAnticipo').oninput = actualizarTotalesManual;
  $('nFecha').onchange = () => {
    $('nErr').textContent = '';
    pintarNuevo();
  };
  $('nCancelarEdicion').onclick = () => {
    limpiarFormularioPedido();
    activarPestana('confirmados');
  };
  $('nLimpiar').onclick = limpiarFormularioPedido;

  // ---- Crear producto rápido desde Nuevo pedido ----
  const modalProductoRapido = $('modalProductoRapido');
  let rpCantidadEditada = false;
  const camposProductoRapido = [
    ['nombre', $('rpNombre'), validacion.nombreProducto],
    ['precio', $('rpPrecio'), validacion.precio],
    ['cantidadMinima', $('rpMinimo'), validacion.cantidadMinima],
    ['descripcion', $('rpDesc'), valor => validacion.texto(valor, 'Descripción', 700)],
  ];
  interfaz.vigilarCampos(camposProductoRapido);
  const campoCantidadRapida = [
    'cantidad',
    $('rpCantidad'),
    valor => {
      const minimoTexto = $('rpMinimo').value;
      const minimo = /^\d+$/.test(minimoTexto.trim()) && Number(minimoTexto) >= 1 ? Number(minimoTexto) : 1;
      const texto = String(valor ?? '').trim();
      return validacion.cantidadPedida(texto || '0', minimo);
    },
  ];
  interfaz.vigilarCampos([campoCantidadRapida]);

  $('rpMinimo').addEventListener('input', () => {
    if (!rpCantidadEditada && /^\d+$/.test($('rpMinimo').value.trim())) {
      $('rpCantidad').value = $('rpMinimo').value.trim();
    }
    interfaz.revisarCampos([campoCantidadRapida]);
  });
  $('rpCantidad').addEventListener('input', () => {
    rpCantidadEditada = true;
  });

  function abrirModalProductoRapido() {
    rpCantidadEditada = false;
    $('rpNombre').value = '';
    $('rpPrecio').value = '';
    $('rpMinimo').value = '1';
    $('rpCantidad').value = '1';
    $('rpDesc').value = '';
    $('rpErr').textContent = '';
    interfaz.limpiarCampos([...camposProductoRapido, campoCantidadRapida]);
    if (typeof modalProductoRapido.showModal === 'function') {
      modalProductoRapido.showModal();
      $('rpNombre').focus();
    }
  }

  $('nNuevoProducto').onclick = abrirModalProductoRapido;
  $('rpCancelar').onclick = () => modalProductoRapido.close();

  $('rpForm').onsubmit = async evento => {
    evento.preventDefault();
    if ($('rpGuardar').disabled) return;
    $('rpErr').textContent = '';
    const datos = interfaz.leerCampos(camposProductoRapido);
    const cantDatos = interfaz.leerCampos([campoCantidadRapida]);
    if (!datos || !cantDatos) return;

    $('rpGuardar').disabled = true;
    try {
      const creado = await dbLocal.guardarProducto(null, {
        ...datos,
        ingredientes: '',
        desde: null,
        hasta: null,
        imagen: null,
      });
      if (cantDatos.cantidad > 0) {
        nCant[creado.id] = cantDatos.cantidad;
      }
      modalProductoRapido.close();
      await recargar();
      const inputCant = $('nc-' + creado.id);
      if (inputCant) inputCant.focus();
    } catch (e) {
      $('rpErr').textContent = e.message;
    } finally {
      $('rpGuardar').disabled = false;
    }
  };

  $('nForm').onsubmit = async evento => {
    evento.preventDefault();
    if ($('nGuardar').disabled) return;
    if (!interfaz.cantidadesValidas($('nProds'))) return;
    const aviso = $('nErr');
    aviso.textContent = '';

    const datos = interfaz.leerCampos(camposPedidoManual);
    if (!datos) return;

    const seleccion = Object.entries(nCant).filter(([, c]) => c > 0);
    if (!seleccion.length) {
      aviso.textContent = 'Agrega al menos un producto.';
      return;
    }

    datos.canal = $('nCanal').value;
    datos.anticipoPagado = $('nPagado').checked;
    datos.items = seleccion.map(([productoId, cantidad]) => ({ productoId, cantidad }));
    const total = totalManual();
    const { anticipo } = datos;

    $('nGuardar').disabled = true;
    $('nProds').inert = true;

    try {
      const esEdicion = Boolean(editandoPedidoId);
      const confirmar = await interfaz.mostrarCuadro({
        titulo: esEdicion ? 'Guardar cambios del pedido' : 'Guardar pedido',
        mensaje: `Entrega el ${fechaVisible(datos.fechaEntrega)} para ${datos.cliente}. Total ${Q(total)}. ${anticipo ? 'Anticipo ' + Q(anticipo) + '.' : 'Sin anticipo.'}`,
        aceptar: 'Guardar',
        cancelar: 'Volver',
      });
      if (!confirmar) return;

      const pedido = esEdicion
        ? await dbLocal.actualizarPedido(editandoPedidoId, datos)
        : await dbLocal.crearPedido(datos);

      limpiarFormularioPedido();
      await recargar();
      await interfaz.mostrarCuadro({
        titulo: esEdicion ? 'Pedido actualizado' : 'Pedido guardado',
        mensaje: `Pedido #${pedido.numero} de ${pedido.cliente} (${ETIQUETAS_ESTADO[pedido.estado] || pedido.estado}).`,
      });
    } catch (e) {
      aviso.textContent = e.message;
    } finally {
      $('nGuardar').disabled = false;
      $('nProds').inert = false;
    }
  };

  // ---- Productos ----
  const camposProducto = [
    ['nombre', $('pNombre'), validacion.nombreProducto],
    ['descripcion', $('pDesc'), valor => validacion.texto(valor, 'Descripción', 700)],
    ['ingredientes', $('pIng'), valor => validacion.texto(valor, 'Ingredientes', 700)],
    ['precio', $('pPrecio'), validacion.precio],
    ['cantidadMinima', $('pMinimo'), validacion.cantidadMinima],
  ];
  const productoActual = () => productos.find(p => p.id === $('pId').value);
  const camposTemporada = [
    ['desde', $('pDesde'), valor => {
      const desde = validacion.fechaTemporada(valor, productoActual()?.desde ?? null);
      if (desde && $('pHasta').value && desde > $('pHasta').value) {
        throw new Error('El inicio debe ser igual o anterior al fin de temporada.');
      }
      return desde;
    }],
    ['hasta', $('pHasta'), valor => {
      const hasta = validacion.fechaTemporada(valor, productoActual()?.hasta ?? null);
      if (hasta && $('pDesde').value > hasta) {
        throw new Error('El fin debe ser igual o posterior al inicio de temporada.');
      }
      return hasta;
    }],
  ];
  interfaz.vigilarCampos(camposProducto);
  interfaz.vigilarCampos(camposTemporada, true);

  function mostrarImagen(imagen) {
    imagenProducto = imagen;
    $('pVista').classList.toggle('hidden', !imagen);
    if (imagen) $('pPreview').src = imagen;
    else $('pPreview').removeAttribute('src');
  }

  async function prepararImagen(archivo) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
      throw new Error('Elige una foto JPG, PNG o WebP.');
    }
    const url = URL.createObjectURL(archivo);
    try {
      const foto = new Image();
      foto.src = url;
      await foto.decode();
      const lienzo = document.createElement('canvas');
      const escala = Math.min(1, 960 / Math.max(foto.naturalWidth, foto.naturalHeight));
      lienzo.width = Math.max(1, Math.round(foto.naturalWidth * escala));
      lienzo.height = Math.max(1, Math.round(foto.naturalHeight * escala));
      const ctx = lienzo.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
      for (const calidad of [0.84, 0.68, 0.5]) {
        const imagen = lienzo.toDataURL('image/jpeg', calidad);
        if (imagen.length <= 23 + Math.floor(350 * 1024 / 3) * 4) return imagen;
      }
      throw new Error('La foto sigue siendo demasiado grande.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  $('pFoto').onchange = async () => {
    const campo = $('pFoto');
    const archivo = campo.files[0];
    if (!archivo) return;
    $('pErr').textContent = '';
    $('pGuardar').disabled = true;
    try {
      const imagen = await prepararImagen(archivo);
      if (campo.files[0] === archivo) mostrarImagen(imagen);
    } catch {
      if (campo.files[0] === archivo) $('pErr').textContent = 'No se pudo preparar la foto. Elige otro archivo JPG, PNG o WebP.';
    } finally {
      if (campo.files[0] === archivo) {
        campo.value = '';
        $('pGuardar').disabled = false;
      }
    }
  };

  $('pQuitar').onclick = () => {
    $('pFoto').value = '';
    $('pGuardar').disabled = false;
    $('pErr').textContent = '';
    mostrarImagen(null);
  };

  $('pTemporal').onchange = () => $('pFechas').classList.toggle('hidden', !$('pTemporal').checked);

  function pintarProductos() {
    const actual = hoy();
    if (!productos.length) {
      $('pLista').innerHTML = '<div class="card"><p class="muted">No hay productos registrados.</p></div>';
      return;
    }

    $('pLista').innerHTML = productos.map(p => {
      const vencido = p.hasta && p.hasta < actual;
      const futuro = p.desde && p.desde > actual;
      const minimo = p.cantidadMinima ?? 1;
      return `<article class="card">
        <div class="producto-admin">
          ${p.imagen ? `<img class="foto-producto" src="${esc(p.imagen)}" alt="${esc(p.nombre)}" loading="lazy">` : '<div class="icono" aria-hidden="true">🫔</div>'}
          <div>
            <span class="tag ${!p.activo || vencido || futuro ? 'gris' : 'ok'}">${!p.activo ? 'Desactivado' : vencido ? 'Temporada terminada' : futuro ? 'Temporada por comenzar' : 'Activo'}</span>
            <h3>${esc(p.nombre)} · ${Q(p.precio)}</h3>
            <p class="muted">Cantidad mínima sugerida: ${minimo} ${minimo === 1 ? 'unidad' : 'unidades'}</p>
            ${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ''}
            ${p.ingredientes ? `<p class="muted">Ingredientes: ${esc(p.ingredientes)}</p>` : ''}
            ${p.desde || p.hasta ? `<span class="tag">Temporada: ${esc(p.desde || '…')} a ${esc(p.hasta || '…')}</span>` : ''}
          </div>
        </div>
        <div class="acciones">
          <button type="button" class="small sec" data-prod-accion="editar" data-id="${esc(p.id)}">Editar</button>
          <button type="button" class="small ${p.activo ? 'warn' : ''}" data-prod-accion="toggle" data-id="${esc(p.id)}">${p.activo ? 'Desactivar' : 'Activar'}</button>
          <button type="button" class="small warn" data-prod-accion="eliminar" data-id="${esc(p.id)}">Eliminar</button>
        </div>
      </article>`;
    }).join('');
  }

  $('pLista').addEventListener('click', async evento => {
    const boton = evento.target.closest('[data-prod-accion]');
    if (!boton) return;
    const { prodAccion, id } = boton.dataset;
    const p = productos.find(x => x.id === id);
    if (!p) return;

    if (prodAccion === 'editar') {
      limpiarP();
      mostrarImagen(p.imagen || null);
      $('pId').value = p.id;
      $('pNombre').value = p.nombre;
      $('pDesc').value = p.descripcion || '';
      $('pIng').value = p.ingredientes || '';
      $('pPrecio').value = p.precio;
      $('pMinimo').value = p.cantidadMinima ?? 1;
      $('pTemporal').checked = !!(p.desde || p.hasta);
      $('pDesde').value = p.desde || '';
      $('pHasta').value = p.hasta || '';
      if (p.desde && p.desde < hoy()) $('pDesde').min = p.desde;
      if (p.hasta && p.hasta < hoy()) $('pHasta').min = p.hasta;
      $('pTemporal').onchange();
      $('pTitulo').textContent = 'Editar producto';
      $('pCancelar').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (prodAccion === 'toggle') {
      const accion = p.activo ? 'Desactivar' : 'Activar';
      const ok = await interfaz.mostrarCuadro({
        titulo: accion + ' producto',
        mensaje: p.nombre,
        aceptar: accion,
        cancelar: 'Volver',
        peligro: p.activo,
      });
      if (!ok) return;
      await dbLocal.guardarProducto(id, { activo: !p.activo });
      await recargar();
    } else if (prodAccion === 'eliminar') {
      const ok = await interfaz.mostrarCuadro({
        titulo: 'Eliminar producto',
        mensaje: `¿Eliminar «${p.nombre}»? Los pedidos ya registrados conservarán su detalle histórico.`,
        aceptar: 'Eliminar',
        cancelar: 'Volver',
        peligro: true,
      });
      if (!ok) return;
      if ($('pId').value === id) limpiarP();
      await dbLocal.eliminarProducto(id);
      await recargar();
    }
  });

  function limpiarP() {
    ['pId', 'pNombre', 'pDesc', 'pIng', 'pPrecio', 'pDesde', 'pHasta', 'pFoto'].forEach(i => ($(i).value = ''));
    $('pMinimo').value = 1;
    interfaz.limpiarCampos([...camposProducto, ...camposTemporada]);
    mostrarImagen(null);
    $('pDesde').min = $('pHasta').min = hoy();
    $('pErr').textContent = '';
    $('pGuardar').disabled = false;
    $('pTemporal').checked = false;
    $('pTemporal').onchange();
    $('pTitulo').textContent = 'Agregar producto';
    $('pCancelar').classList.add('hidden');
  }
  $('pCancelar').onclick = limpiarP;

  $('pGuardar').onclick = async () => {
    $('pErr').textContent = '';
    const datos = interfaz.leerCampos($('pTemporal').checked ? [...camposProducto, ...camposTemporada] : camposProducto);
    if (!datos) return;
    const body = { desde: null, hasta: null, ...datos, imagen: imagenProducto };
    $('pGuardar').disabled = true;
    $('pFoto').disabled = true;
    $('pQuitar').disabled = true;
    $('pCancelar').disabled = true;
    $('pLista').inert = true;
    try {
      const id = $('pId').value;
      await dbLocal.guardarProducto(id || null, body);
      limpiarP();
      await recargar();
    } catch (e) {
      $('pErr').textContent = e.message;
    } finally {
      ['pGuardar', 'pFoto', 'pQuitar', 'pCancelar'].forEach(i => ($(i).disabled = false));
      $('pLista').inert = false;
    }
  };

  // ---- Configuración y almacenamiento persistente ----
  const camposAjustes = [
    ['nombreNegocio', $('aNegocio'), valor => {
      const texto = validacion.texto(valor, 'Nombre del negocio', 80);
      if (!texto) throw new Error('Ingresa el nombre del negocio.');
      return texto;
    }],
    ['moneda', $('aMoneda'), valor => {
      const simbolo = validacion.texto(valor, 'Moneda', 5);
      if (!simbolo) throw new Error('Ingresa el símbolo de moneda.');
      return simbolo;
    }],
  ];
  interfaz.vigilarCampos(camposAjustes);

  function pintarAjustes() {
    $('aNegocio').value = config.nombreNegocio;
    $('aMoneda').value = config.moneda;
    $('tituloNegocio').textContent = config.nombreNegocio;
    document.title = `Gestión de pedidos · ${config.nombreNegocio}`;
    document.querySelectorAll('.simbolo-moneda').forEach(el => (el.textContent = config.moneda));
    interfaz.limpiarCampos(camposAjustes);
  }

  $('formAjustes').onsubmit = async evento => {
    evento.preventDefault();
    if ($('aGuardar').disabled) return;
    const estado = $('aEstado');
    estado.textContent = '';
    const datos = interfaz.leerCampos(camposAjustes);
    if (!datos) return;
    $('aGuardar').disabled = true;
    try {
      config = await dbLocal.guardarConfiguracion(datos);
      await recargar();
      estado.className = 'ajuste-guardado';
      estado.textContent = 'Configuración guardada.';
    } catch (error) {
      estado.className = 'err';
      estado.textContent = error.message;
    } finally {
      $('aGuardar').disabled = false;
    }
  };

  async function actualizarVistaAlmacenamiento() {
    const info = await dbLocal.estadoAlmacenamiento();
    const titulo = $('storageTitulo');
    const detalle = $('storageDetalle');
    const btn = $('btnPersistir');

    if (!info.soportado) {
      titulo.textContent = 'IndexedDB activo (persistencia automática del navegador)';
      detalle.textContent = info.usoBytes !== null ? `Espacio usado: ${formatBytes(info.usoBytes)}` : '';
      btn.classList.add('hidden');
      return;
    }

    if (info.persistente) {
      titulo.textContent = '✓ Almacenamiento persistente activado';
      btn.classList.add('hidden');
    } else {
      titulo.textContent = 'Almacenamiento temporal (el navegador podría liberar espacio si falta memoria)';
      btn.classList.remove('hidden');
    }

    const partes = [];
    if (info.usoBytes !== null) partes.push(`Usado: ${formatBytes(info.usoBytes)}`);
    if (info.cuotaBytes !== null) partes.push(`Disponible aprox.: ${formatBytes(info.cuotaBytes)}`);
    detalle.textContent = partes.join(' · ');
  }

  $('btnPersistir').onclick = async () => {
    const res = await dbLocal.solicitarPersistencia();
    await actualizarVistaAlmacenamiento();
    if (!res.persistente) {
      await interfaz.mostrarCuadro({
        titulo: 'Persistencia pendiente',
        mensaje: 'El navegador aún no concedió almacenamiento persistente automático. Instala la app en tu pantalla de inicio o úsala con frecuencia para que el navegador lo active, y recuerda descargar respaldos periódicos.',
      });
    }
  };

  $('btnDescargarRespaldo').onclick = async () => {
    const estado = $('respaldoEstado');
    estado.textContent = '';
    try {
      const datos = await dbLocal.exportarRespaldo();
      const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `respaldo-paches-${hoy()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      estado.className = 'ajuste-guardado';
      estado.textContent = `Respaldo descargado (${datos.pedidos.length} pedidos, ${datos.productos.length} productos).`;
    } catch (e) {
      estado.className = 'err';
      estado.textContent = e.message;
    }
  };

  $('inputRespaldo').onchange = async () => {
    const input = $('inputRespaldo');
    const archivo = input.files[0];
    if (!archivo) return;
    const estado = $('respaldoEstado');
    estado.textContent = '';
    try {
      const contenido = await archivo.text();
      const json = JSON.parse(contenido);
      const ok = await interfaz.mostrarCuadro({
        titulo: 'Restaurar copia de seguridad',
        mensaje: 'Esto reemplazará los pedidos y productos actuales del dispositivo con los del archivo seleccionado.',
        aceptar: 'Restaurar',
        cancelar: 'Cancelar',
        peligro: true,
      });
      if (!ok) return;
      const resumen = await dbLocal.importarRespaldo(json);
      limpiarFormularioPedido();
      limpiarP();
      await recargar();
      estado.className = 'ajuste-guardado';
      estado.textContent = `Respaldo restaurado: ${resumen.pedidos} pedidos y ${resumen.productos} productos.`;
    } catch (e) {
      estado.className = 'err';
      estado.textContent = e.message || 'No se pudo leer el archivo JSON.';
    } finally {
      input.value = '';
    }
  };

  // ---- Ciclo de carga ----
  async function recargar() {
    const datos = await dbLocal.obtenerTodo();
    pedidos = datos.pedidos;
    productos = datos.productos;
    config = datos.configuracion;

    pintarAjustes();
    if (!$('pId').value) $('pDesde').min = $('pHasta').min = hoy();
    if (!$('nFecha').value) $('nFecha').value = hoy();
    pintarPedidosActivos();
    pintarProductos();
    pintarNuevo();
    pintarHistorial();
    await actualizarVistaAlmacenamiento();
  }

  async function iniciar() {
    try {
      await dbLocal.abrirDB();
      // Solicitar persistencia automática al arrancar sin interrumpir al usuario
      const est = await dbLocal.estadoAlmacenamiento();
      if (est.soportado && !est.persistente) {
        await dbLocal.solicitarPersistencia();
      }
      $('nFecha').value = hoy();
      await recargar();
    } catch (error) {
      await interfaz.mostrarCuadro({
        titulo: 'Error al iniciar almacenamiento local',
        mensaje: error.message || 'No se pudo inicializar IndexedDB en este navegador.',
      });
    }
  }

  iniciar();
})();
