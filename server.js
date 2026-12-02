// Servidor estático ligero para la PWA de gestión de pedidos (Node 18+, sin dependencias)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Método no permitido');
  }

  const url = new URL(req.url, 'http://localhost');
  const ruta = url.pathname;

  if (ruta === '/admin' || ruta === '/admin/') {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-cache' });
    return res.end();
  }

  const objetivo = ruta === '/' ? '/index.html' : ruta;
  const archivo = path.resolve(PUBLIC, '.' + path.posix.normalize(objetivo));

  if (!archivo.startsWith(PUBLIC + path.sep) && archivo !== PUBLIC) {
    res.writeHead(403);
    return res.end('Prohibido');
  }

  if (!fs.existsSync(archivo) || !fs.statSync(archivo).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('No encontrado');
  }

  res.writeHead(200, {
    'Content-Type': MIME[path.extname(archivo)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(archivo).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Panel de gestión PWA: http://localhost:${PORT}/`);
});
