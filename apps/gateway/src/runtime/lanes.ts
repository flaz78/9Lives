// Copyright (c) 2026 Flavio Cerato
type Entry = { start(): Promise<void> };

export class SessionLanes {
    private queues = new Map<string, Entry[]>();
    private ready: string[] = [];
    private active = 0;

    constructor(private limit = 4) {
        if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid lane limit');
    }

    get sessions() { return this.queues.size; }

    enqueue<T>(key: string, task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
        return new Promise((resolve, reject) => {
            signal?.throwIfAborted();
            let queue = this.queues.get(key);
            if (!queue) {
                this.queues.set(key, queue = []);
                this.ready.push(key);
            }
            const abort = () => reject(signal?.reason);
            signal?.addEventListener('abort', abort, { once: true });
            queue.push({ start: async () => {
                signal?.removeEventListener('abort', abort);
                try {
                    signal?.throwIfAborted();
                    resolve(await task());
                } catch (error) { reject(error); }
            } });
            this.drain();
        });
    }

    private drain() {
        while (this.active < this.limit && this.ready.length) {
            const key = this.ready.shift()!;
            const queue = this.queues.get(key)!;
            this.active++;
            void queue.shift()!.start().finally(() => {
                this.active--;
                if (queue.length) this.ready.push(key);
                else this.queues.delete(key);
                this.drain();
            });
        }
    }
}

export const lanes = new SessionLanes(Number(process.env.LANE_LIMIT || 4));
