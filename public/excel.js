(function () {
  const ESTADOS_ETIQUETA = {
    confirmado: 'Confirmado',
    pendiente_anticipo: 'Pendiente de anticipo',
    entregado: 'Entregado',
    cancelado: 'Cancelado',
  };

  function celdaHeader(texto) {
    return {
      value: texto,
      fontWeight: 'bold',
      textColor: '#ffffff',
      backgroundColor: '#315a3e',
      alignVertical: 'center',
    };
  }

  function celdaFecha(isoFecha) {
    if (typeof isoFecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(isoFecha)) {
      const [y, m, d] = isoFecha.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (Number.isFinite(dt.getTime())) {
        return { value: dt, type: Date, format: 'dd/mm/yyyy' };
      }
    }
    return { value: String(isoFecha || ''), type: String };
  }

  function celdaMoneda(valor) {
    return { value: Number(valor) || 0, type: Number, format: '#,##0.00' };
  }

  async function exportarPedidosExcel(pedidos, opciones = {}) {
    if (typeof window.writeXlsxFile !== 'function') {
      throw new Error('No se cargó el módulo de exportación a Excel.');
    }
    if (!Array.isArray(pedidos) || !pedidos.length) {
      throw new Error('No hay pedidos para exportar con el filtro actual.');
    }

    const moneda = opciones.moneda || 'Q';
    const ordenados = [...pedidos].sort((a, b) =>
      String(a.fechaEntrega || '').localeCompare(String(b.fechaEntrega || '')) ||
      (a.numero || 0) - (b.numero || 0)
    );

    // ---- Hoja 1: Pedidos ----
    const columnasPedidos = [
      { width: 8 },
      { width: 15 },
      { width: 22 },
      { width: 14 },
      { width: 24 },
      { width: 16 },
      { width: 38 },
      { width: 11 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 30 },
      { width: 18 },
    ];

    const filasPedidos = [
      [
        celdaHeader('#'),
        celdaHeader('Fecha entrega'),
        celdaHeader('Estado'),
        celdaHeader('Canal'),
        celdaHeader('Cliente'),
        celdaHeader('Teléfono'),
        celdaHeader('Productos'),
        celdaHeader('Unidades'),
        celdaHeader(`Total (${moneda})`),
        celdaHeader(`Anticipo (${moneda})`),
        celdaHeader(`Saldo (${moneda})`),
        celdaHeader('Notas'),
        celdaHeader('Registrado'),
      ],
    ];

    let sumUnidades = 0;
    let sumTotal = 0;
    let sumAnticipo = 0;
    let sumSaldo = 0;

    for (const p of ordenados) {
      const items = Array.isArray(p.items) ? p.items : [];
      const unidades = items.reduce((s, i) => s + (Number(i.cantidad) || 0), 0);
      const total = Number(p.total) || 0;
      const anticipo = Number(p.anticipo) || 0;
      const saldo = Number((total - anticipo).toFixed(2));
      const resumenItems = items.map(i => `${i.cantidad} x ${i.nombre}`).join(', ');
      const registrado = p.creado ? String(p.creado).slice(0, 10) : '';

      if (p.estado !== 'cancelado') {
        sumUnidades += unidades;
        sumTotal += total;
        sumAnticipo += anticipo;
        sumSaldo += saldo;
      }

      filasPedidos.push([
        { value: Number(p.numero) || 0, type: Number },
        celdaFecha(p.fechaEntrega),
        { value: ESTADOS_ETIQUETA[p.estado] || p.estado || '', type: String },
        { value: p.canal || (p.origen === 'web' ? 'WhatsApp' : 'En persona'), type: String },
        { value: p.cliente || '', type: String },
        { value: p.telefono || '', type: String, format: '@' },
        { value: resumenItems, type: String, wrap: true },
        { value: unidades, type: Number, format: '#,##0' },
        celdaMoneda(total),
        celdaMoneda(anticipo),
        celdaMoneda(saldo),
        { value: p.notas || '', type: String, wrap: true },
        celdaFecha(registrado),
      ]);
    }

    filasPedidos.push([
      { value: 'Totales (sin cancelados)', fontWeight: 'bold', backgroundColor: '#e7eee0', columnSpan: 7 },
      null, null, null, null, null, null,
      { value: sumUnidades, type: Number, format: '#,##0', fontWeight: 'bold', backgroundColor: '#e7eee0' },
      { value: Number(sumTotal.toFixed(2)), type: Number, format: '#,##0.00', fontWeight: 'bold', backgroundColor: '#e7eee0' },
      { value: Number(sumAnticipo.toFixed(2)), type: Number, format: '#,##0.00', fontWeight: 'bold', backgroundColor: '#e7eee0' },
      { value: Number(sumSaldo.toFixed(2)), type: Number, format: '#,##0.00', fontWeight: 'bold', backgroundColor: '#e7eee0' },
      { value: '', backgroundColor: '#e7eee0', columnSpan: 2 },
      null,
    ]);

    // ---- Hoja 2: Detalle por producto ----
    const columnasDetalle = [
      { width: 10 },
      { width: 15 },
      { width: 22 },
      { width: 24 },
      { width: 26 },
      { width: 12 },
      { width: 15 },
      { width: 15 },
    ];

    const filasDetalle = [
      [
        celdaHeader('# Pedido'),
        celdaHeader('Fecha entrega'),
        celdaHeader('Estado'),
        celdaHeader('Cliente'),
        celdaHeader('Producto'),
        celdaHeader('Cantidad'),
        celdaHeader(`Precio (${moneda})`),
        celdaHeader(`Subtotal (${moneda})`),
      ],
    ];

    const acumulado = new Map();

    for (const p of ordenados) {
      const items = Array.isArray(p.items) ? p.items : [];
      for (const it of items) {
        const cant = Number(it.cantidad) || 0;
        const precio = Number(it.precio) || 0;
        const subtotal = Number((cant * precio).toFixed(2));
        filasDetalle.push([
          { value: Number(p.numero) || 0, type: Number },
          celdaFecha(p.fechaEntrega),
          { value: ESTADOS_ETIQUETA[p.estado] || p.estado || '', type: String },
          { value: p.cliente || '', type: String },
          { value: it.nombre || '', type: String },
          { value: cant, type: Number, format: '#,##0' },
          celdaMoneda(precio),
          celdaMoneda(subtotal),
        ]);

        const nombre = it.nombre || 'Producto';
        if (!acumulado.has(nombre)) {
          acumulado.set(nombre, { nombre, pedidosActivos: 0, unidadesActivas: 0, ingresosActivos: 0, unidadesCanceladas: 0 });
        }
        const entry = acumulado.get(nombre);
        if (p.estado === 'cancelado') {
          entry.unidadesCanceladas += cant;
        } else {
          entry.pedidosActivos += 1;
          entry.unidadesActivas += cant;
          entry.ingresosActivos += subtotal;
        }
      }
    }

    // ---- Hoja 3: Resumen por producto ----
    const columnasResumen = [
      { width: 28 },
      { width: 18 },
      { width: 22 },
      { width: 20 },
      { width: 20 },
    ];

    const filasResumen = [
      [
        celdaHeader('Producto'),
        celdaHeader('Líneas de pedido'),
        celdaHeader('Unidades (vigentes)'),
        celdaHeader(`Importe vigente (${moneda})`),
        celdaHeader('Unidades canceladas'),
      ],
    ];

    const productosResumen = [...acumulado.values()].sort((a, b) => b.unidadesActivas - a.unidadesActivas);
    for (const item of productosResumen) {
      filasResumen.push([
        { value: item.nombre, type: String },
        { value: item.pedidosActivos, type: Number, format: '#,##0' },
        { value: item.unidadesActivas, type: Number, format: '#,##0' },
        celdaMoneda(item.ingresosActivos),
        { value: item.unidadesCanceladas, type: Number, format: '#,##0' },
      ]);
    }

    const fechaArchivo = opciones.fechaArchivo || validacion.hoy();
    const nombreArchivo = opciones.nombreArchivo || `pedidos-paches-${fechaArchivo}.xlsx`;

    await window.writeXlsxFile(
      [
        {
          data: filasPedidos,
          sheet: 'Pedidos',
          columns: columnasPedidos,
          stickyRowsCount: 1,
          orientation: 'landscape',
        },
        {
          data: filasDetalle,
          sheet: 'Detalle productos',
          columns: columnasDetalle,
          stickyRowsCount: 1,
        },
        {
          data: filasResumen,
          sheet: 'Resumen productos',
          columns: columnasResumen,
          stickyRowsCount: 1,
        },
      ],
      {
        fontFamily: 'Calibri',
        fontSize: 11,
      }
    ).toFile(nombreArchivo);

    return nombreArchivo;
  }

  window.exportadorExcel = { exportarPedidosExcel };
})();
