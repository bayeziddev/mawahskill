const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function requiredOrigin(env) {
  if (!env.ORIGIN_URL) {
    throw new Error('ORIGIN_URL is not configured. Set it with `wrangler secret put ORIGIN_URL`.');
  }

  const origin = new URL(env.ORIGIN_URL);
  if (!['http:', 'https:'].includes(origin.protocol)) {
    throw new Error('ORIGIN_URL must use http or https.');
  }

  return origin;
}

function copyRequestHeaders(request, origin) {
  const headers = new Headers(request.headers);
  headers.set('Host', origin.host);
  headers.set('X-Forwarded-Host', request.headers.get('Host') || 'mawahbd.mawahacademy.workers.dev');
  headers.set('X-Forwarded-Proto', 'https');
  headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') || '');
  return headers;
}

function originRequest(request, origin) {
  const url = new URL(request.url);
  origin.pathname = url.pathname;
  origin.search = url.search;

  return new Request(origin, {
    method: request.method,
    headers: copyRequestHeaders(request, origin),
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
  });
}

function rewriteLocation(value, origin, publicUrl) {
  if (!value) return value;
  try {
    const location = new URL(value, origin);
    if (location.host === origin.host) {
      return `${publicUrl.origin}${location.pathname}${location.search}${location.hash}`;
    }
  } catch {
    // Keep relative or malformed values unchanged.
  }
  return value;
}

function rewriteSetCookie(value, origin) {
  return value
    .replace(new RegExp(`;\\s*Domain=${origin.hostname.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}`, 'ig'), '')
    .replace(/;\\s*Secure/ig, '; Secure');
}

function copyResponseHeaders(response, origin, publicUrl) {
  const headers = new Headers();
  for (const [key, value] of response.headers) {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase()) && key.toLowerCase() !== 'set-cookie' && key.toLowerCase() !== 'location') {
      headers.set(key, value);
    }
  }

  const location = response.headers.get('Location');
  if (location) headers.set('Location', rewriteLocation(location, origin, publicUrl));

  for (const cookie of response.headers.getSetCookie?.() || []) {
    headers.append('Set-Cookie', rewriteSetCookie(cookie, origin));
  }

  return headers;
}

export default {
  async fetch(request, env) {
    const publicUrl = new URL(request.url);
    if (request.method === 'GET' && /^\/admin\/?$/.test(publicUrl.pathname)) {
      publicUrl.pathname = '/admin/login';
      return Response.redirect(publicUrl.toString(), 302);
    }

    let origin;
    try {
      origin = requiredOrigin(env);
    } catch (error) {
      return new Response(error.message, { status: 500 });
    }

    const upstream = await fetch(originRequest(request, origin));
    const headers = copyResponseHeaders(upstream, origin, publicUrl);

    // Keep the Laravel HTML app on the public hostname even when it emits
    // absolute URLs pointing at the old hosting domain.
    const contentType = upstream.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      let html = await upstream.text();
      const originBase = origin.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp(originBase, 'g'), publicUrl.origin);
      headers.delete('content-length');
      return new Response(html, { status: upstream.status, headers });
    }

    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
