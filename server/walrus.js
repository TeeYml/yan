// Pins a blob (image, text or JSON) on the Walrus testnet. Any failure just yields null.
const ENDPOINTS = Object.freeze({
  put: 'https://publisher.walrus-testnet.walrus.space/v1/blobs?epochs=1',
  get: 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/',
});

const FALLBACK_PUBLISHERS = Object.freeze([
  'https://publisher.walrus-testnet.walrus.space/v1/blobs?epochs=1',
  'https://walrus-testnet-publisher.nodes.guru/v1/blobs?epochs=1',
  'https://walrus-testnet-publisher.stakely.io/v1/blobs?epochs=1',
]);

// Known places the publisher may report the id, tried in order.
function readId(json) {
  for (const path of [['newlyCreated', 'blobObject', 'blobId'], ['alreadyCertified', 'blobId'], ['blobId']]) {
    let node = json;
    for (const key of path) node = node?.[key];
    if (typeof node === 'string' && node) return node;
  }
  return null;
}

function resolvePublishers(opts) {
  const rawList = opts.publisherUrls ?? process.env.WALRUS_PUBLISHER_URLS;
  const fromList = Array.isArray(rawList)
    ? rawList
    : typeof rawList === 'string' && rawList.trim()
      ? rawList.split(',')
      : [];
  const single = opts.publisherUrl || process.env.WALRUS_PUBLISHER_URL;
  const candidates = fromList.length ? fromList : single ? [single] : FALLBACK_PUBLISHERS;
  return [...new Set(
    candidates
      .map((u) => String(u || '').trim())
      .filter(Boolean)
      .map((u) => (/\/v1\/blobs\b/.test(u) ? u : `${u.replace(/\/+$/, '')}/v1/blobs?epochs=1`)),
  )];
}

export async function pin(data, opts = {}) {
  if (data == null) return null;
  const publishers = resolvePublishers(opts);
  const get = opts.aggregatorUrl || process.env.WALRUS_AGGREGATOR_URL || ENDPOINTS.get;
  const raw = data instanceof Uint8Array; // Buffer is a Uint8Array too
  const text = typeof data === 'string';
  const type = opts.contentType || (raw ? 'image/png' : text ? 'text/plain; charset=utf-8' : 'application/json');
  const body = raw || text ? data : JSON.stringify(data);
  const fetcher = opts.fetcher || fetch;
  const timeoutMs = opts.timeoutMs ?? 4500;

  for (const put of publishers) {
    try {
      const res = await fetcher(put, {
        method: 'PUT',
        headers: { 'content-type': type },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;
      const id = readId(await res.json().catch(() => null));
      if (!id) continue;
      const link = new URL(encodeURIComponent(id), get.endsWith('/') ? get : `${get}/`).href;
      return { id, link };
    } catch {
      continue;
    }
  }
  return null;
}

export { ENDPOINTS, FALLBACK_PUBLISHERS };
