import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { onRequest } from '../functions/mcp';
import { listed } from '../src/lib/catalog';

const env = { ASSETS: { fetch: async (u: Request | string) => new Response(readFileSync(join('dist', new URL(String(u)).pathname))) } };
async function mcp(method: string, params?: object) {
  const request = new Request('https://mcplist.hu/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return (await onRequest({ request, env })).json();
}
const call = async (name: string, args: object) => (await mcp('tools/call', { name, arguments: args })).result;
const data = (result: any) => JSON.parse(result.content[0].text);
const sample = listed().find((i) => i.measured.tools.some((t) => !t.removedAt))!;

test('MCP: bemutatkozás és eszközlista', async () => {
  expect((await mcp('initialize', {})).result.serverInfo.name).toBe('mcplist.hu');
  const { tools } = (await mcp('tools/list')).result;
  expect(tools.map((t: any) => t.name)).toEqual(['search_mcp_servers', 'get_mcp_server']);
});

test('MCP: a keresés a publikált tételeket adja, ékezet és nagybetű nélkül is', async () => {
  expect(data(await call('search_mcp_servers', {}))).toHaveLength(listed().length);
  const name = sample.entry.displayName;
  for (const query of [name.toUpperCase(), name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')]) {
    expect(data(await call('search_mcp_servers', { query })).map((s: any) => s.host)).toContain(sample.entry.host);
  }
  expect(data(await call('search_mcp_servers', { query: 'nincs-ilyen-xyz' }))).toEqual([]);
});

test('MCP: egy szolgáltatás a szerver címével és csak az élő eszközeivel', async () => {
  const one = data(await call('get_mcp_server', { host: `https://www.${sample.entry.host}/` }));
  expect(one.endpointUrl).toBe(sample.entry.endpointUrl);
  expect(one.tools.map((t: any) => t.name)).toEqual(sample.measured.tools.filter((t) => !t.removedAt).map((t) => t.name));
  expect((await call('get_mcp_server', { host: 'nincs.example' })).isError).toBe(true);
  expect((await mcp('tools/call', { name: 'get_mcp_server', arguments: {} })).error.code).toBe(-32602);
});

test('WebMCP: az oldal ugyanazt a két eszközt regisztrálja, és ugyanazt adja, mint az MCP', async ({ page }) => {
  await page.addInitScript(() => {
    const tools: Record<string, any> = (window as any).__tools = {};
    Object.defineProperty(document, 'modelContext', { value: { async registerTool(tool: any) { tools[tool.name] = tool; } } });
  });
  for (const path of ['/', '/meres/', `/info/${sample.entry.host}/`]) {
    await page.goto(path);
    await expect.poll(() => page.evaluate(() => Object.keys((window as any).__tools))).toEqual(['search_mcp_servers', 'get_mcp_server']);
  }
  for (const [name, args] of [['search_mcp_servers', {}], ['get_mcp_server', { host: sample.entry.host }]] as const) {
    const result = await page.evaluate(([n, a]) => (window as any).__tools[n].execute(a, { signal: new AbortController().signal }), [name, args] as const);
    expect(result).toEqual(data(await call(name, args)));
  }
  const missing = page.evaluate(() => (window as any).__tools.get_mcp_server.execute({}, { signal: new AbortController().signal }));
  await expect(missing).rejects.toThrow('Nincs ilyen szolgáltatás');
});
