export function searchEndpoint(base: string) {
    const url = new URL(base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('Enter an HTTP(S) base URL without credentials, query or fragment.');
    }
    url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/search$/, '') + '/search';
    return url;
}

export async function searchSearxng(base: string, input: { query: string; max_results?: number }) {
    const term = typeof input.query === 'string' && input.query.trim();
    if (!term) throw new Error('A search query is required.');
    const limit = Math.max(1, Math.min(10, Math.trunc(input.max_results ?? 5) || 1));
    const url = searchEndpoint(base);
    url.searchParams.set('q', term);
    url.searchParams.set('format', 'json');
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error' });
    const hint = 'Check the instance URL and enable json in search.formats in settings.yml.';
    if (!response.ok) throw new Error(`SearXNG HTTP ${response.status}.${response.status === 403 ? ' ' + hint : ''}`);
    const data = await response.json().catch(() => null);
    if (!Array.isArray(data?.results)) throw new Error('Invalid SearXNG response. ' + hint);
    const results = [];
    for (const item of data.results) {
        if (typeof item?.url !== 'string' || !/^https?:\/\//i.test(item.url)) continue;
        results.push({
            title: String(item.title || item.url).slice(0, 300),
            url: item.url,
            content: String(item.content ?? '').slice(0, 2000),
        });
        if (results.length >= limit) break;
    }
    return { query: term, results };
}
