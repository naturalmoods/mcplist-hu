'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const http = require('node:http');
const https = require('node:https');
const { isPublicAddress, publicUrl, publicLookup } = require('../src/network');
const { get, agents } = require('../src/httpx');
const { checkRobots } = require('../src/robots');

function mockResponse(t, module, status, headers, body = '') {
  const calls = [];
  t.mock.method(module, 'request', options => {
    calls.push(options);
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => queueMicrotask(() => {
      const res = Readable.from([Buffer.from(body)]);
      res.statusCode = status;
      res.headers = headers;
      req.emit('response', res);
    });
    return req;
  });
  return calls;
}

test('SSRF: IPv4, IPv6, mapped IPv4 és szokatlan IP-URL is tiltott', async () => {
  for (const ip of ['0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254',
    '172.16.0.1', '192.168.1.1', '192.0.2.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    '::', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2002:7f00:1::', '3fff::1']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPublicAddress(ip), true, ip);
  }
  for (const url of ['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f000001/',
    'http://[::1]/', 'file:///etc/passwd', 'https://user:password@example.hu/']) {
    assert.throws(() => publicUrl(url));
  }
  for (const url of ['http://127.0.0.1/', 'file://private.hu/etc/passwd', 'not a URL']) {
    assert.equal((await checkRobots(url, { respectRobots: false })).allowed, false);
  }
  assert.equal((await get('http://127.0.0.1/')).error, 'SSRF_BLOCKED');
  assert.equal((await get('https://safe.example/', { lookup: (_, __, cb) => cb(null, '127.0.0.1', 4) })).error, 'SSRF_BLOCKED');
  await new Promise(resolve => publicLookup((_, __, cb) => cb(null, [
    { address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 },
  ]))('safe.example', { all: true }, error => { assert.equal(error.code, 'SSRF_BLOCKED'); resolve(); }));
});

test('átirányítás célja is ellenőrzött: belső címre nincs második kérés', async t => {
  const calls = mockResponse(t, http, 302, { location: 'http://169.254.169.254/latest/meta-data/' });
  assert.equal((await get('http://safe.example/')).error, 'SSRF_BLOCKED');
  assert.equal(calls.length, 1);
});

test('a HTTPS-kliens nem kapcsolja ki a tanúsítványellenőrzést', async t => {
  const calls = mockResponse(t, https, 200, {}, 'synthetic');
  assert.equal((await get('https://safe.example/')).text, 'synthetic');
  assert.equal(calls[0].rejectUnauthorized, true);
  assert.equal(agents.https.options.rejectUnauthorized, true);
});

test('httpx: gzip bomba nem haladja meg a méretkorlátot', async t => {
  const zlib = require('node:zlib');
  const bomb = zlib.gzipSync(Buffer.alloc(2 * 1024 * 1024, 65));
  t.mock.method(http, 'request', () => {
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => queueMicrotask(() => {
      const res = Readable.from([bomb]);
      res.statusCode = 200;
      res.headers = { 'content-encoding': 'gzip' };
      res.destroy = () => {};
      req.emit('response', res);
    });
    return req;
  });
  const result = await get('http://safe.example/', { cap: 2048 });
  assert.ok(result.truncated || result.error === 'decompress');
  assert.ok(!result.text || result.text.length < 100 * 1024);
});

test('robots.txt: ReDoS-mentes lineáris útvonal-illesztés és $ horgony', () => {
  const { parseRobots, isAllowed } = require('../src/robots');
  const evil = 'User-agent: *\nDisallow: /' + 'a*'.repeat(60) + 'b\n';
  const parsed = parseRobots(evil);
  const t0 = Date.now();
  assert.equal(isAllowed(parsed, '/' + 'a'.repeat(120) + 'c'), true);
  assert.ok(Date.now() - t0 < 200, 'ReDoS: túl lassú illesztés');

  const anchored = parseRobots('User-agent: *\nDisallow: /a*b$\nAllow: /a*bc$\n');
  assert.equal(isAllowed(anchored, '/axxb'), false);
  assert.equal(isAllowed(anchored, '/a'), true);
  assert.equal(isAllowed(anchored, '/axxbc'), true);
});
