import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate } from 'selfsigned';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const publicPort = Number(process.env.PORT || 3001);
const internalPort = Number(process.env.INTERNAL_WEB_PORT || (publicPort === 3003 ? 3004 : 3003));
const apiTarget = new URL(process.env.API_PROXY_TARGET || 'http://127.0.0.1:3002');

function getLanIpv4s() {
  const extra = (process.env.EXTRA_CERT_IPS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const detected = Object.values(os.networkInterfaces())
    .flat()
    .filter((item) => Boolean(item && item.family === 'IPv4' && !item.internal))
    .map((item) => item.address)
    .filter((ip) => !ip.startsWith('169.254.'));
  return Array.from(new Set([...detected, ...extra])).sort();
}

function isCertValidForIps(certPem, ips) {
  try {
    const x509 = new crypto.X509Certificate(certPem);
    const expiresAt = new Date(x509.validTo).getTime();
    if (!Number.isFinite(expiresAt) || expiresAt - Date.now() < 7 * 86400 * 1000) return false;
    const alt = x509.subjectAltName || '';
    return ips.every((ip) => alt.includes(`IP Address:${ip}`));
  } catch {
    return false;
  }
}

async function ensureCertificates(lanIps) {
  const certDir = path.join(webRoot, '.certs');
  fs.mkdirSync(certDir, { recursive: true });

  const caCertPath = path.join(certDir, 'ca.crt');
  const caKeyPath = path.join(certDir, 'ca.key');
  const serverCertPath = path.join(certDir, 'server.crt');
  const serverKeyPath = path.join(certDir, 'server.key');

  let caCert = fs.existsSync(caCertPath) ? fs.readFileSync(caCertPath, 'utf8') : '';
  let caKey = fs.existsSync(caKeyPath) ? fs.readFileSync(caKeyPath, 'utf8') : '';

  if (!caCert || !caKey) {
    const ca = await generate(
      [
        { name: 'commonName', value: 'VScan Local Dev CA' },
        { name: 'organizationName', value: 'VScan Attendance' },
      ],
      {
        keySize: 2048,
        algorithm: 'sha256',
        notAfterDate: new Date(Date.now() + 3650 * 86400 * 1000),
        extensions: [
          { name: 'basicConstraints', cA: true, critical: true },
          { name: 'keyUsage', keyCertSign: true, cRLSign: true, digitalSignature: true, critical: true },
        ],
      },
    );
    caCert = ca.cert;
    caKey = ca.private;
    fs.writeFileSync(caCertPath, caCert, 'utf8');
    fs.writeFileSync(caKeyPath, caKey, 'utf8');
  }

  let serverCert = fs.existsSync(serverCertPath) ? fs.readFileSync(serverCertPath, 'utf8') : '';
  let serverKey = fs.existsSync(serverKeyPath) ? fs.readFileSync(serverKeyPath, 'utf8') : '';

  if (!serverCert || !serverKey || !isCertValidForIps(serverCert, lanIps)) {
    const altNames = [
      { type: 2, value: 'localhost' },
      { type: 2, value: os.hostname() },
      { type: 7, ip: '127.0.0.1' },
      { type: 7, ip: '::1' },
      ...lanIps.map((ip) => ({ type: 7, ip })),
    ];
    const leaf = await generate(
      [
        { name: 'commonName', value: lanIps[0] || 'localhost' },
        { name: 'organizationName', value: 'VScan Attendance' },
      ],
      {
        keySize: 2048,
        algorithm: 'sha256',
        notAfterDate: new Date(Date.now() + 365 * 86400 * 1000),
        ca: { key: caKey, cert: caCert },
        extensions: [
          { name: 'basicConstraints', cA: false, critical: true },
          { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
          { name: 'extKeyUsage', serverAuth: true },
          { name: 'subjectAltName', altNames },
        ],
      },
    );
    serverCert = leaf.cert;
    serverKey = leaf.private;
    fs.writeFileSync(serverCertPath, serverCert, 'utf8');
    fs.writeFileSync(serverKeyPath, serverKey, 'utf8');
  }

  return { caCert, serverCert, serverKey };
}

function normalizeIp(raw) {
  return (raw || '127.0.0.1').replace(/^::ffff:/i, '');
}

function isLocalhostRequest(req) {
  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function proxyRequest(req, res, targetHost, targetPort, isHttps, realClientIp) {
  const headers = { ...req.headers };
  delete headers.connection;
  delete headers['keep-alive'];
  headers['x-forwarded-for'] = realClientIp;
  headers['x-forwarded-proto'] = isHttps ? 'https' : 'http';
  if (req.headers.host) headers['x-forwarded-host'] = req.headers.host;

  const proxyReq = http.request(
    {
      hostname: targetHost,
      port: targetPort,
      path: req.url || '/',
      method: req.method,
      headers,
    },
    (proxyRes) => {
      if (!res.headersSent) {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      }
      proxyRes.pipe(res);
    },
  );

  proxyReq.setTimeout(20000, () => {
    proxyReq.destroy(new Error('Upstream timeout'));
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: err.message === 'Upstream timeout' ? 'API or web server timed out.' : 'Backend or Next.js server is starting or unreachable.' }));
    } else {
      res.end();
    }
  });

  res.on('close', () => {
    if (!res.writableEnded) proxyReq.destroy();
  });

  req.pipe(proxyReq);
}

function proxyUpgrade(req, socket, head) {
  const upstream = net.connect(internalPort, '127.0.0.1', () => {
    const headerLines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(`${headerLines.join('\r\n')}\r\n\r\n`);
    if (head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}

async function main() {
  const lanIps = getLanIpv4s();
  const { caCert, serverCert, serverKey } = await ensureCertificates(lanIps);

  const nextBin = path.join(webRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const nextChild = spawn(
    process.execPath,
    [nextBin, mode, '--hostname', '127.0.0.1', '--port', String(internalPort)],
    {
      cwd: webRoot,
      stdio: 'inherit',
      env: { ...process.env, API_PROXY_TARGET: apiTarget.toString().replace(/\/$/, '') },
    },
  );

  const shutdown = () => {
    if (!nextChild.killed) nextChild.kill('SIGTERM');
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  nextChild.on('exit', (code) => process.exit(code ?? 0));

  const clientIpByUpstreamPort = new Map();

  const routeHandler = (isHttps) => (req, res) => {
    const realClientIp = clientIpByUpstreamPort.get(req.socket.remotePort) || normalizeIp(req.socket.remoteAddress);
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/ca.crt') {
      res.writeHead(200, {
        'Content-Type': 'application/x-x509-ca-cert',
        'Content-Disposition': 'attachment; filename="vscan-local-ca.crt"',
        'Cache-Control': 'no-store',
      });
      res.end(caCert);
      return;
    }

    if (!isHttps && !isLocalhostRequest(req)) {
      const targetHost = req.headers.host || `${lanIps[0] || 'localhost'}:${publicPort}`;
      res.writeHead(307, { Location: `https://${targetHost}${req.url || '/'}` });
      res.end();
      return;
    }

    if (urlPath === '/api' || urlPath.startsWith('/api/')) {
      proxyRequest(req, res, apiTarget.hostname, Number(apiTarget.port || 80), isHttps, realClientIp);
      return;
    }

    proxyRequest(req, res, '127.0.0.1', internalPort, isHttps, realClientIp);
  };

  const httpsServer = https.createServer(
    { key: serverKey, cert: `${serverCert}\n${caCert}` },
    routeHandler(true),
  );
  const httpServer = http.createServer(routeHandler(false));

  httpsServer.on('upgrade', proxyUpgrade);
  httpServer.on('upgrade', proxyUpgrade);

  await new Promise((resolve) => httpsServer.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));

  const httpsPort = httpsServer.address().port;
  const httpPort = httpServer.address().port;

  const tcpServer = net.createServer((clientSocket) => {
    const clientIp = normalizeIp(clientSocket.remoteAddress);
    clientSocket.on('error', () => {});
    clientSocket.setTimeout(30000, () => clientSocket.destroy());
    clientSocket.once('data', (firstChunk) => {
      clientSocket.pause();
      clientSocket.setTimeout(0);
      const targetPort = firstChunk[0] === 0x16 ? httpsPort : httpPort;
      const upstream = net.connect(targetPort, '127.0.0.1', () => {
        if (upstream.localPort) clientIpByUpstreamPort.set(upstream.localPort, clientIp);
        upstream.write(firstChunk);
        clientSocket.pipe(upstream);
        upstream.pipe(clientSocket);
      });
      const cleanup = () => {
        if (upstream.localPort) clientIpByUpstreamPort.delete(upstream.localPort);
      };
      upstream.on('close', cleanup);
      upstream.on('error', () => {
        cleanup();
        clientSocket.destroy();
      });
      clientSocket.on('close', () => {
        cleanup();
        if (!upstream.destroyed) upstream.destroy();
      });
    });
  });

  tcpServer.on('error', (err) => {
    console.error(`Failed to bind port ${publicPort}:`, err.message);
    if (!nextChild.killed) nextChild.kill('SIGTERM');
    process.exit(1);
  });

  tcpServer.listen(publicPort, '0.0.0.0', () => {
    console.log('');
    console.log('  VScan Web (HTTP + HTTPS LAN Proxy)');
    console.log(`  - Local:        http://localhost:${publicPort}`);
    for (const ip of lanIps) {
      console.log(`  - Staff HTTPS:  https://${ip}:${publicPort}/staff`);
      console.log(`  - QR Poster:    https://${ip}:${publicPort}/staff/qr`);
    }
    console.log(`  - API Proxy:    /api/* -> ${apiTarget.origin}/api/*`);
    console.log('');
  });
}

void main();
