(function () {
  const DIAS_ANTICIPACION = 2;
  const DIAS_ANTICIPACION_PEDIDO_GRANDE = 5;
  const UMBRAL_PEDIDO_GRANDE = 100;
  const MAX_CANTIDAD = 999;
  const calendario = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Guatemala', year: 'numeric', month: '2-digit', day: '2-digit',
  });

  function hoy() {
    const partes = Object.fromEntries(calendario.formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return partes.year + '-' + partes.month + '-' + partes.day;
  }

  function fechaValida(valor) {
    if (typeof valor !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
    const fecha = new Date(valor + 'T00:00:00.000Z');
    return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
  }

  function diasAnticipacion(unidades) {
    return unidades > UMBRAL_PEDIDO_GRANDE ? DIAS_ANTICIPACION_PEDIDO_GRANDE : DIAS_ANTICIPACION;
  }

  function fechaMinima(unidades = 0, actual = hoy()) {
    const fecha = new Date(actual + 'T00:00:00Z');
    fecha.setUTCDate(fecha.getUTCDate() + diasAnticipacion(unidades));
    return fecha.toISOString().slice(0, 10);
  }

  function fechaVisible(fecha) { return fecha.split('-').reverse().join('/'); }

  function entrega(valor, unidades = 0, actual = hoy()) {
    if (!fechaValida(valor)) throw new Error('Ingresa una fecha de entrega válida.');
    const minima = fechaMinima(unidades, actual);
    if (valor < minima) {
      const pedido = unidades > UMBRAL_PEDIDO_GRANDE ? 'Los pedidos de más de ' + UMBRAL_PEDIDO_GRANDE + ' unidades' : 'Los pedidos';
      throw new Error(pedido + ' requieren ' + diasAnticipacion(unidades) + ' días de anticipación. La primera fecha disponible es el ' + fechaVisible(minima) + '.');
    }
    return valor;
  }

  function entregaAdmin(valor, actual = hoy()) {
    if (!fechaValida(valor)) throw new Error('Ingresa una fecha de entrega válida.');
    if (valor < actual) {
      throw new Error('La fecha de entrega debe ser de hoy (' + fechaVisible(actual) + ') en adelante.');
    }
    return valor;
  }

  function canalPedido(valor) {
    const validos = ['WhatsApp', 'Teléfono', 'En persona', 'Otro'];
    if (typeof valor !== 'string' || !validos.includes(valor)) return 'En persona';
    return valor;
  }

  function fechaTemporada(valor, anterior = null) {
    if (valor === '' || valor === null) return null;
    if (!fechaValida(valor)) throw new Error('Ingresa fechas válidas para la temporada.');
    if (valor !== anterior && valor < hoy()) throw new Error('Las nuevas fechas de temporada deben ser de hoy en adelante.');
    return valor;
  }

  function disponible(producto, fecha) {
    return producto.activo && (!producto.desde || producto.desde <= fecha) && (!producto.hasta || fecha <= producto.hasta);
  }

  function visibleCatalogo(producto, actual, fecha) {
    const minima = fechaMinima(producto.cantidadMinima ?? 1, actual);
    return disponible(producto, actual) && (!fecha || fecha >= minima) && disponible(producto, fecha || minima);
  }

  function cliente(valor) {
    const nombre = typeof valor === 'string' ? valor.trim() : '';
    if (!/^\p{L}[\p{L}\p{M}]*(?:[ .'’\p{Pd}]+\p{L}[\p{L}\p{M}]*)*\.?$/u.test(nombre) || nombre.length > 100) {
      throw new Error('Ingresa un nombre de hasta 100 caracteres con letras, espacios, guiones, apóstrofes o puntos.');
    }
    return nombre;
  }

  function telefono(valor) {
    const numero = typeof valor === 'string' ? valor.trim() : '';
    const digitos = numero.replace(/[^0-9]/g, '');
    if (!/^\+?[0-9 ()-]+$/.test(numero) || numero.length > 28 || digitos.length < 8 || digitos.length > 15) {
      throw new Error('Ingresa un teléfono válido.');
    }
    return numero.startsWith('+') ? '+' + digitos : digitos;
  }

  function telefonoOpcional(valor) {
    if (typeof valor !== 'string' || !valor.trim()) return '';
    return telefono(valor);
  }

  function texto(valor, etiqueta, limite) {
    if (typeof valor !== 'string' || valor.length > limite || /[<>\p{Cs}\p{Cf}\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u.test(valor)) {
      throw new Error(etiqueta + ' admite hasta ' + limite + ' caracteres de texto, sin símbolos < o >.');
    }
    return valor.trim();
  }

  function nombreProducto(valor) {
    const nombre = texto(valor, 'El nombre del producto', 100);
    if (!/[\p{L}\p{N}]/u.test(nombre) || /[\r\n\t]/.test(nombre)) throw new Error('Escribe un nombre válido para el producto.');
    return nombre;
  }

  function precio(valor) {
    if ((typeof valor !== 'string' && typeof valor !== 'number') || !/^\d{1,7}(?:[.,]\d{1,2})?$/.test(String(valor).trim())) {
      throw new Error('Ingresa un precio válido, con hasta dos decimales.');
    }
    return Number(String(valor).replace(',', '.'));
  }

  function anticipoPedido(valor, total) {
    if (valor === '' || valor === null || valor === undefined || (typeof valor === 'string' && !valor.trim())) {
      return 0;
    }
    if ((typeof valor !== 'string' && typeof valor !== 'number') || !/^\d+(?:[.,]\d{1,2})?$/.test(String(valor).trim())) {
      throw new Error('Ingresa un anticipo válido, con hasta dos decimales.');
    }
    const anticipo = Number(String(valor).replace(',', '.'));
    if (anticipo > total) throw new Error('El anticipo no puede superar el total del pedido.');
    return anticipo;
  }

  function cantidadMinima(valor) {
    const cantidad = typeof valor === 'string' && /^\d+$/.test(valor.trim()) ? Number(valor) : valor;
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) {
      throw new Error('Ingresa una cantidad mínima entre 1 y ' + MAX_CANTIDAD + ' unidades.');
    }
    return cantidad;
  }

  function ajustarCantidad(cantidad, cambio, minima) {
    if (cambio < 0 && cantidad <= minima) return 0;
    return Math.min(MAX_CANTIDAD, Math.max(minima, cantidad + cambio));
  }

  function cantidadPedida(valor, minima) {
    const cantidad = /^\d+$/.test(valor.trim()) ? Number(valor) : NaN;
    if (!Number.isInteger(cantidad) || cantidad > MAX_CANTIDAD) {
      throw new Error('Ingresa una cantidad entera entre 0 y ' + MAX_CANTIDAD + '.');
    }
    if (cantidad > 0 && cantidad < minima) throw new Error('El mínimo es de ' + minima + ' unidades. Usa 0 para quitar el producto.');
    return cantidad;
  }

  function codigoSeguimiento(valor) {
    if (typeof valor !== 'string' || valor.length > 32) return null;
    const codigo = valor.replace(/[\s-]/g, '').toLowerCase();
    return /^(?:[0-9a-f]{12}|[0-9a-f]{16})$/.test(codigo) ? codigo : null;
  }

  function mostrarCodigo(valor) {
    return codigoSeguimiento(valor)?.match(/.{4}/g).join('-').toUpperCase() ?? '';
  }

  const validacion = {
    DIAS_ANTICIPACION, DIAS_ANTICIPACION_PEDIDO_GRANDE, UMBRAL_PEDIDO_GRANDE, MAX_CANTIDAD,
    hoy, fechaValida, fechaMinima, diasAnticipacion, fechaVisible, entrega, entregaAdmin, canalPedido,
    fechaTemporada, disponible, visibleCatalogo,
    cliente, telefono, telefonoOpcional, texto, nombreProducto, precio, cantidadMinima, ajustarCantidad, cantidadPedida, anticipoPedido,
    codigoSeguimiento, mostrarCodigo,
  };
  if (typeof module === 'object') module.exports = validacion;
  else window.validacion = validacion;
})();
