"""Offline Responses fixture. The CLI has no network beyond the container loopback."""
import http.server
import json
import os
import pathlib
import subprocess
import threading
import time
import resource

import socket
import worker

class Mock(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != '/v1/responses':
            self.send_error(404)
            return
        self.rfile.read(int(self.headers['content-length']))
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        item = dict(type='message', id='msg_1', role='assistant', status='completed',
                    content=[dict(type='output_text', text=self.server.reply, annotations=[])])
        events = [
            dict(type='response.created', response=dict(id='resp_1', status='in_progress')),
            dict(type='response.output_item.added', output_index=0, item=dict(item, content=[])),
            dict(type='response.output_text.delta', item_id='msg_1', output_index=0,
                 content_index=0, delta=self.server.reply),
            dict(type='response.output_item.done', output_index=0, item=item),
            dict(type='response.completed', response=dict(id='resp_1', status='completed', output=[item]))
        ]
        for idx, event in enumerate(events):
            event['sequence_number'] = idx
            self.wfile.write(('data: ' + json.dumps(event) + '\n\n').encode())


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Mock)
threading.Thread(target=server.serve_forever, daemon=True).start()
for i,reply in enumerate(['fixture', '{"file":"output.txt","content":"verified"}']):
    server.reply = reply
    root = pathlib.Path('/work')/str(i)/'repo'
    root.mkdir(parents=True)
    (root/'input.txt').write_text('fixture')
    (root/'.git').mkdir()
    for part in ('HEAD','config'):
        (root/'.git'/part).write_bytes((pathlib.Path('/template')/part).read_bytes())
    for part in ('objects','refs/heads'):
        (root/'.git'/part).mkdir(parents=True)
    a,b = socket.socketpair()
    start = time.monotonic()
    with a:
        worker.execute(a,'Return fixture result', 'gpt-5.4',server.server_port,root)
    with b:
        events = [json.loads(line) for line in b.makefile()]
    print([(x['type'],x.get('item',{}).get('type')) for x in events], round((time.monotonic()-start)*1000), 'ms')
    print('EVENTS '+json.dumps(events))
    assert events[-1]['type']=='turn.completed'
    result = next(x['item']['text'] for x in events if x.get('item',{}).get('type')=='agent_message')
    assert result == reply and (root/'input.txt').read_text()=='fixture'
    assert not (root/'output.txt').exists()
    if reply.startswith('{'):
        proposal = json.loads(result)
        if proposal != {'file':'output.txt','content':'verified'}:
            raise ValueError('Refused unexpected change')
        with (root/'output.txt').open('x') as out:
            out.write(proposal['content'])
        assert (root/'output.txt').read_text()=='verified'
usage = resource.getrusage(resource.RUSAGE_CHILDREN)
print('maxrss_kib', usage.ru_maxrss, 'child_cpu_s', usage.ru_utime+usage.ru_stime)
