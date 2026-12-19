import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionLanes } from '../src/runtime/lanes.js';
import { toolPolicy } from '../src/runtime/toolPolicy.js';

test('same key FIFO, other sessions progress independently', async () => {
    const lanes = new SessionLanes(2);
    const order: string[] = [];
    const gate = Promise.withResolvers<void>();
    const first = lanes.enqueue('a', async () => {
        order.push('a1');
        await gate.promise;
        order.push('end');
    });
    const second = lanes.enqueue('a', async () => { order.push('a2'); });
    await lanes.enqueue('b', async () => { order.push('b'); });
    gate.resolve();
    await Promise.all([first, second]);
    assert.deepEqual(order, ['a1', 'b', 'end', 'a2']);
});

test('legacy policy defaults closed and deny wins', () => {
    const check = (tool_allow: string[], tool_deny: string[]) =>
        toolPolicy.isAllowed({ policy: { tool_allow, tool_deny } } as Parameters<typeof toolPolicy.isAllowed>[0], 'read');
    assert.equal(check([], []), false);
    assert.equal(check(['read'], []), true);
    assert.equal(check(['*'], ['read']), false);
    assert.equal(check(['read'], ['*']), false);
});
