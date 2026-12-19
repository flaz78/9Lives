import { query } from '../storage/pg/pool.js';
import { decrypt } from '../util/crypto.js';
import { toolRegistry } from './toolRegistry.js';
import { searchEndpoint, searchSearxng } from './searxng.js';

export function agentEndpoint(base:string) {
    if (searchEndpoint(base).href !== 'http://searxng:8080/search')
        throw Error('Set the SearXNG connector to http://searxng:8080 for agent searches.');
    return 'http://searxng:8080';
}

export async function configuredSearch(input: { query: string; max_results?: number }, agent=false) {
    const res = await query("SELECT ciphertext FROM secrets WHERE key='searxng.base_url'");
    if (!res.rows.length) throw new Error('Configure the SearXNG URL in Connectors first.');
    const base=JSON.parse(decrypt(res.rows[0].ciphertext as string));
    return searchSearxng(agent ? agentEndpoint(base) : base, input);
}

toolRegistry.register({
    name: 'searxng.search',
    description: 'Search the web via the configured SearXNG instance for titles, URLs and snippets.',
    inputSchema: {
        type: 'object',
        properties: {
            query: { type: 'string' },
            max_results: { type: 'integer', minimum: 1, maximum: 10, default: 5 },
        },
        required: ['query'],
    },
    sideEffecting: false,
    handler: async (_ctx, input) => configuredSearch(input,true),
});
