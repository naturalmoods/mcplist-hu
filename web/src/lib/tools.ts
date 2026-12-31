// Az mcplist.hu eszközei, közösek az MCP végponton és a böngészős WebMCP-ben. A buildkor készült /katalogus.json-ból dolgoznak.
export type Service = {
  host: string;
  name: string;
  description: string;
  category: string;
  keywords: string[];
  /** Kell-e fiók; null, ha nem ismert. */
  account: 'none' | 'required' | null;
  verification: string;
  gateway: boolean;
  ownProduct: boolean;
  endpointUrl: string | null;
  transport: string | null;
  docsUrl: string;
  datasheet: string;
  lastOkAt: string | null;
  tools: { name: string; description: string | null }[];
};

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** „https://www.pelda.hu/akarmi” → „pelda.hu” */
export const bareHost = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

export const TOOLS = [
  {
    name: 'search_mcp_servers',
    description: 'Keresés az mcplist.hu katalógusában: magyar szolgáltatások hivatalos MCP szerverei. Üres keresés esetén mindet visszaadja.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Név, domain, kategória, leírás vagy eszköznév részlete.' } } },
    annotations: { readOnlyHint: true },
    run(services: Service[], { query = '' }: { query?: string }) {
      const terms = fold(String(query)).split(/\s+/).filter(Boolean);
      return services
        .filter((s) => {
          const hay = fold([s.host, s.name, s.description, s.category, ...s.keywords, ...s.tools.map((t) => t.name)].join(' '));
          return terms.every((term) => hay.includes(term));
        })
        .map(({ tools, keywords, ...s }) => ({ ...s, toolCount: tools.length }));
    },
  },
  {
    name: 'get_mcp_server',
    description: 'Egy katalógusbeli szolgáltatás adatai: az MCP szerver címe, a hivatalos útmutató és a mért eszközök listája.',
    inputSchema: { type: 'object', properties: { host: { type: 'string', description: 'A szolgáltatás domainje, pl. kzf.hu' } }, required: ['host'] },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    run(services: Service[], { host = '' }: { host?: string }) {
      const h = bareHost(String(host));
      const service = services.find((s) => bareHost(s.host) === h);
      if (!service) throw new Error(`Nincs ilyen szolgáltatás a katalógusban: ${h}`);
      const { keywords, ...rest } = service;
      return rest;
    },
  },
];
