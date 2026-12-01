(function () {
  const cuadro = document.createElement('dialog');
  cuadro.className = 'cuadro-sistema';
  cuadro.setAttribute('aria-labelledby', 'cuadroTitulo');
  cuadro.setAttribute('aria-describedby', 'cuadroMensaje');
  cuadro.innerHTML = `
    <h2 id="cuadroTitulo"></h2>
    <p id="cuadroMensaje"></p>
    <form method="dialog" class="cuadro-acciones">
      <button type="submit" class="sec" value="cancelar">Volver</button>
      <button type="submit" value="aceptar">Aceptar</button>
    </form>`;
  document.body.append(cuadro);

  function mostrarCuadro({ titulo, mensaje, aceptar = 'Entendido', cancelar, peligro = false }) {
    if (cuadro.open) return Promise.resolve(false);
    cuadro.querySelector('#cuadroTitulo').textContent = titulo;
    cuadro.querySelector('#cuadroMensaje').textContent = mensaje;
    const volver = cuadro.querySelector('[value="cancelar"]');
    const confirmar = cuadro.querySelector('[value="aceptar"]');
    volver.hidden = !cancelar;
    volver.textContent = cancelar || '';
    confirmar.textContent = aceptar;
    confirmar.classList.toggle('warn', peligro);
    cuadro.returnValue = '';
    return new Promise(resolve => {
      cuadro.addEventListener('close', () => resolve(cuadro.returnValue === 'aceptar'), { once: true });
      cuadro.showModal();
      (cancelar ? volver : confirmar).focus();
    });
  }

  function mostrarErrorCampo(campo, mensaje) {
    const aviso = document.getElementById(campo.id + 'Error');
    if (mensaje) campo.setAttribute('aria-invalid', 'true');
    else campo.removeAttribute('aria-invalid');
    if (aviso.textContent !== mensaje) aviso.textContent = mensaje;
  }

  function leerCampo(campo, validar, omitirVacio = false) {
    try {
      if (campo.validity.badInput) throw new Error('Ingresa una fecha válida.');
      const valor = omitirVacio && !campo.value ? '' : validar(campo.value);
      mostrarErrorCampo(campo, '');
      return { valido: true, valor };
    } catch (error) {
      mostrarErrorCampo(campo, error.message);
      return { valido: false };
    }
  }

  function vigilarCampos(campos, juntos = false) {
    for (const [, campo, validar] of campos) {
      const aviso = document.createElement('p');
      aviso.className = 'error-campo';
      aviso.id = campo.id + 'Error';
      aviso.setAttribute('aria-live', 'polite');
      campo.insertAdjacentElement('afterend', aviso);
      const ayuda = campo.getAttribute('aria-describedby');
      campo.setAttribute('aria-describedby', ayuda ? ayuda + ' ' + aviso.id : aviso.id);
      const revisar = () => {
        if (juntos) revisarCampos(campos);
        else leerCampo(campo, validar, true);
      };
      campo.addEventListener('input', revisar);
      campo.addEventListener('change', revisar);
    }
  }

  function revisarCampos(campos) {
    for (const [, campo, validar] of campos) leerCampo(campo, validar, true);
  }

  function leerCampos(campos) {
    const datos = {};
    let primeroInvalido;
    for (const [nombre, campo, validar] of campos) {
      const resultado = leerCampo(campo, validar);
      if (resultado.valido) datos[nombre] = resultado.valor;
      else primeroInvalido ||= campo;
    }
    primeroInvalido?.focus();
    return primeroInvalido ? null : datos;
  }

  function limpiarCampos(campos) {
    for (const [, campo] of campos) mostrarErrorCampo(campo, '');
  }

  const escapar = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function etiquetaCantidad(nombre, cantidad, minimo, cambio) {
    if (cambio < 0) return cantidad <= minimo ? 'Quitar ' + nombre : 'Quitar una unidad de ' + nombre;
    return cantidad === 0 && minimo > 1 ? 'Agregar ' + minimo + ' unidades de ' + nombre : 'Agregar una unidad de ' + nombre;
  }

  function selectorCantidad(producto, cantidad, prefijo, fuera = false) {
    const nombre = escapar(producto.nombre);
    const id = escapar(producto.id);
    const minimo = producto.cantidadMinima ?? 1;
    const campo = prefijo + '-' + id;
    return `<div class="editor-cantidad" data-producto="${id}" data-nombre="${nombre}" data-minimo="${minimo}" data-unidades="${cantidad}" data-fuera="${fuera}">
      <div class="qty">
        <button type="button" class="sec" data-cambio="-1" aria-label="${etiquetaCantidad(nombre, cantidad, minimo, -1)}" ${cantidad === 0 ? 'disabled' : ''}>−</button>
        <input id="${campo}" data-cantidad inputmode="numeric" autocomplete="off" aria-label="Cantidad de ${nombre}" aria-describedby="${campo}Error" value="${cantidad}" ${fuera && !cantidad ? 'disabled' : ''}>
        <button type="button" data-cambio="1" aria-label="${etiquetaCantidad(nombre, cantidad, minimo, 1)}" ${fuera || cantidad === validacion.MAX_CANTIDAD ? 'disabled' : ''}>+</button>
      </div>
      <p class="error-campo" id="${campo}Error" aria-live="polite"></p>
    </div>`;
  }

  function editarCantidades(contenedor, actualizar) {
    function guardar(editor, cantidad, boton) {
      const { nombre, minimo, fuera, producto } = editor.dataset;
      const campo = editor.querySelector('[data-cantidad]');
      editor.dataset.unidades = cantidad;
      if (boton) campo.value = cantidad;
      mostrarErrorCampo(campo, '');
      campo.disabled = fuera === 'true' && cantidad === 0;
      for (const control of editor.querySelectorAll('[data-cambio]')) {
        const paso = Number(control.dataset.cambio);
        control.disabled = paso < 0 ? cantidad === 0 : fuera === 'true' || cantidad === validacion.MAX_CANTIDAD;
        control.setAttribute('aria-label', etiquetaCantidad(nombre, cantidad, Number(minimo), paso));
      }
      actualizar(producto, cantidad, editor, boton);
    }

    contenedor.addEventListener('input', evento => {
      const campo = evento.target.closest('[data-cantidad]');
      if (!campo || contenedor.inert) return;
      const editor = campo.closest('[data-producto]');
      const { minimo, fuera, unidades } = editor.dataset;
      let cantidad;
      try {
        cantidad = validacion.cantidadPedida(campo.value, Number(minimo));
        if (fuera === 'true' && cantidad > Number(unidades)) throw new Error('Producto fuera de temporada para esta fecha.');
      } catch (error) {
        mostrarErrorCampo(campo, error.message);
        return;
      }
      guardar(editor, cantidad, null);
    });

    contenedor.addEventListener('click', evento => {
      const boton = evento.target.closest('[data-cambio]');
      if (!boton || contenedor.inert) return;
      const editor = boton.closest('[data-producto]');
      const cantidad = validacion.ajustarCantidad(Number(editor.dataset.unidades), Number(boton.dataset.cambio), Number(editor.dataset.minimo));
      guardar(editor, cantidad, boton);
    });
  }

  function cantidadesValidas(contenedor) {
    const invalida = contenedor.querySelector('[data-cantidad][aria-invalid="true"]');
    invalida?.focus();
    return !invalida;
  }

  window.interfaz = { mostrarCuadro, vigilarCampos, revisarCampos, leerCampos, limpiarCampos, selectorCantidad, editarCantidades, cantidadesValidas };
})();
