import { lookup } from 'node:dns/promises';
import { isIPv4 } from 'node:net';

// IPv4 only until the deployment has an explicit IPv6 egress policy.
export function publicAddress(ip:string) {
    if (!isIPv4(ip)) return false;
    const [a,b,c] = ip.split('.').map(Number);
    return a > 0 && a < 224 && ![10,127].includes(a)
        && !(a===100 && b>=64 && b<=127)
        && !(a===169 && b===254)
        && !(a===172 && b>=16 && b<=31)
        && !(a===192 && (b===0 || b===168 || b===88 && c===99))
        && !(a===198 && (b===18 || b===19 || b===51 && c===100))
        && !(a===203 && b===0 && c===113);
}

export async function pinned(url:string, hosts:string[], resolve = async (host:string) =>
    (await lookup(host,{all:true,family:4})).map(x=>x.address)) {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password || target.port ||
        !hosts.includes(target.hostname)) throw Error('Destination denied');
    const ips = await resolve(target.hostname);
    if (!ips.length || !ips.every(publicAddress)) throw Error('Destination denied');
    return {agent:false as const, family:4, autoSelectFamily:false,
        lookup: (_host:string,_opts:unknown,done:(error:null,address:string,family:number)=>void) =>
            done(null,ips[0],4)};
}

export function sameOriginRedirect(base:string, location:string) {
    const next = new URL(location,base);
    if (next.origin !== new URL(base).origin || next.username || next.password) throw Error('Redirect denied');
    return next.href;
}
