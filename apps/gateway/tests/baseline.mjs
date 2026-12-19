import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
const browser = await chromium.launch({channel:'msedge'});
try {
  for (const width of [390,1440]) {
    const page = await browser.newPage({viewport:{width,height:844}});
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1).replace(/^ui\//, '');
      if (url.hostname !== 'localhost' || !/^(index.html|assets\/[\w.-]+\.js)$/.test(file)) return route.abort();
      await route.fulfill({body:await readFile('apps/control-ui/dist/'+file),
        contentType:file.endsWith('js')?'application/javascript':'text/html'});
    });
    await page.routeWebSocket('**/*', ws => ws.onMessage(raw => {
      const frame = JSON.parse(raw);
      ws.send(JSON.stringify({type:'res',id:frame.id ?? 'init',ok:true,payload:[]}));
    }));
    await page.addInitScript(()=>localStorage.setItem('9lives_token','fixture'));
    await page.goto('http://localhost/');
    await page.locator('nav').waitFor({timeout:5000});
    console.log(width,await page.evaluate(()=>[document.documentElement.scrollWidth,
      document.querySelector('app-root').shadowRoot.querySelector('nav').scrollWidth,performance.now()]));
    await page.screenshot({path:'docs/harness/chat-'+width+'.png'});
  }
} finally { await browser.close(); }
