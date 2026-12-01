const botonInstalar = document.getElementById('instalar');
const ayudaInstalar = document.getElementById('instalarAyuda');
const modoApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esSafariMovil = /Safari/.test(navigator.userAgent) &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
let solicitudInstalar;

if (window.isSecureContext) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Registro de la app web:', error));
  }

  if (!modoApp) {
    if (esSafariMovil && typeof ayudaInstalar.showModal === 'function') botonInstalar.classList.remove('hidden');

    window.addEventListener('beforeinstallprompt', (evento) => {
      evento.preventDefault();
      solicitudInstalar = evento;
      botonInstalar.classList.remove('hidden');
    });

    botonInstalar.addEventListener('click', async () => {
      if (!solicitudInstalar) {
        ayudaInstalar.showModal();
        return;
      }
      const solicitud = solicitudInstalar;
      solicitudInstalar = null;
      botonInstalar.classList.add('hidden');
      try {
        await solicitud.prompt();
      } catch (error) {
        console.warn('Instalación de la app web:', error);
      }
    });

    window.addEventListener('appinstalled', () => {
      solicitudInstalar = null;
      botonInstalar.classList.add('hidden');
    });
  }
}
