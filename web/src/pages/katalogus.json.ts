// A katalógus gépi nézete, ebből dolgozik az /mcp végpont (functions/mcp.ts). Csak publikált tétel kerül bele.
import type { APIRoute } from 'astro';
import { accountNeed, levelInfo, listed } from '../lib/catalog';
import type { Service } from '../lib/tools';

export const GET: APIRoute = ({ site }) => {
  const sites = listed().map((item): Service => {
    const { entry, measured } = item;
    return {
      host: entry.host,
      name: entry.displayName,
      description: entry.description,
      category: entry.category,
      keywords: entry.keywords ?? [],
      account: accountNeed(item),
      verification: levelInfo(item).label,
      gateway: entry.entityType === 'gateway',
      ownProduct: entry.ownProduct,
      endpointUrl: entry.endpointUrl,
      transport: measured.transport,
      docsUrl: entry.docsUrl,
      datasheet: new URL(`/info/${entry.host}/`, site).href,
      lastOkAt: measured.lastOkAt,
      tools: measured.tools.filter((t) => !t.removedAt).map((t) => ({ name: t.name, description: t.description })),
    };
  });
  return new Response(JSON.stringify({ sites }), { headers: { 'Content-Type': 'application/json' } });
};
