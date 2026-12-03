const botonInstalar = document.getElementById('instalar');
const ayudaInstalar = document.getElementById('instalarAyuda');
const modoApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esSafariMovil = /Safari/.test(navigator.userAgent) &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
const soportaWebInstall = typeof Navigator !== 'undefined' && typeof Navigator.prototype.install === 'function';
let solicitudInstalar = null;

if (window.isSecureContext) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Registro de la app web:', error));
  }

  if (!modoApp && botonInstalar) {
    if (soportaWebInstall || (esSafariMovil && typeof ayudaInstalar?.showModal === 'function')) {
      botonInstalar.classList.remove('hidden');
    }

    window.addEventListener('beforeinstallprompt', (evento) => {
      evento.preventDefault();
      solicitudInstalar = evento;
      if (!soportaWebInstall) botonInstalar.classList.remove('hidden');
    });

    botonInstalar.addEventListener('click', async () => {
      if (botonInstalar.getAttribute('aria-disabled') === 'true') return;
      botonInstalar.setAttribute('aria-disabled', 'true');
      try {
        if (soportaWebInstall) {
          await navigator.install();
          botonInstalar.classList.add('hidden');
        } else if (solicitudInstalar) {
          const solicitud = solicitudInstalar;
          solicitudInstalar = null;
          await solicitud.prompt();
          const { outcome } = await solicitud.userChoice;
          if (outcome === 'accepted') botonInstalar.classList.add('hidden');
        } else if (esSafariMovil && typeof ayudaInstalar?.showModal === 'function') {
          ayudaInstalar.showModal();
        }
      } catch (error) {
        if (error?.name !== 'AbortError') {
          console.warn('Instalación de la app web:', error);
        }
      } finally {
        botonInstalar.removeAttribute('aria-disabled');
      }
    });

    window.addEventListener('appinstalled', () => {
      solicitudInstalar = null;
      botonInstalar.classList.add('hidden');
    });
  }
}
