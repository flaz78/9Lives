// Copyright (c) 2026 Flavio Cerato
import https from 'https';
import http from 'http';
import { pinned, sameOriginRedirect } from './egress.js';

export interface FetchResult {
    html: string;
    finalUrl: string;
    statusCode: number;
}

export const fetchHtml = async (url: string, maxRedirects = 5, signal?:AbortSignal): Promise<FetchResult> => {
    const route = await pinned(url,[new URL(url).hostname]);
    return new Promise((resolve, reject) => {
        if (maxRedirects <= 0) {
            reject(new Error('Too many redirects'));
            return;
        }

        const client = url.startsWith('https') ? https : http;
        const options = {
            ...route, signal,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.5',
            },
            timeout: 10000
        };

        const request = client.get(url, options, (res: any) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                try { resolve(fetchHtml(sameOriginRedirect(url,res.headers.location), maxRedirects-1,signal)); }
                catch (error) { reject(error); }
                return;
            }

            let data = '';
            res.on('data', (chunk: any) => {
                data += chunk;
                if (data.length > 2000000) request.destroy(Error('Response too large'));
            });
            res.on('end', () => resolve({ html: data, finalUrl: url, statusCode: res.statusCode || 0 }));
        });

        request.on('error', reject);
        request.on('timeout', () => {
            request.destroy();
            reject(new Error('Request timed out'));
        });
    });
};
