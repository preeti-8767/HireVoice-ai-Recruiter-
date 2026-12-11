const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const backendPort = Number(process.env.PORT || 5000);
const callbackPort = Number(process.env.PHONE_CALLBACK_PORT || 5002);
const callbackPath = /^\/api\/phone\/[a-f0-9]{24}\/(?:welcome|consent|status|(?:answer|result)\/\d+)$/;

// The public tunnel targets this listener. The recruiter dashboard stays local.
http.createServer((req, res) => {
  if (req.method !== 'POST' || !callbackPath.test(req.url)) {
    res.writeHead(404).end();
    return;
  }
  const upstream = http.request({
    hostname: '127.0.0.1',
    port: backendPort,
    path: req.url,
    method: 'POST',
    headers: {
      'content-type': req.headers['content-type'] || '',
      'x-twilio-signature': req.headers['x-twilio-signature'] || '',
    },
  }, (reply) => {
    res.writeHead(reply.statusCode, { 'content-type': reply.headers['content-type'] || 'text/plain' });
    reply.on('error', () => res.destroy());
    reply.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.on('aborted', () => upstream.destroy());
  res.on('close', () => upstream.destroy());
  req.pipe(upstream);
}).listen(callbackPort, '127.0.0.1', () => {
  console.log(`Phone callbacks listening on http://127.0.0.1:${callbackPort}`);
});
