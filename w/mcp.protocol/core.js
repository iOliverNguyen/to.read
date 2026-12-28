// How MCP works: a real (tiny) MCP server, in the page. It speaks JSON-RPC 2.0 the way the
// 2025-11-25 spec describes: initialize handshake, tools, resources, prompts, errors.
// Transport is a function call instead of stdio or HTTP; the messages are the real shape.

const MCP = (() => {
  const VERSION = '2025-11-25';
  const TODAY = '2026-12-20';
  const MENU = [
    { id: 'thit', name: 'bánh mì thịt', price: 30000 },
    { id: 'ga', name: 'bánh mì gà', price: 30000 },
    { id: 'chay', name: 'bánh mì chay', price: 25000 },
    { id: 'trung', name: 'bánh mì trứng', price: 20000 },
    { id: 'cafe', name: 'cà phê sữa đá', price: 25000 },
  ];
  const SEED = [
    { id: 101, date: TODAY, customer: 'Alice Nguyen', item: 'thit', qty: 2 },
    { id: 102, date: TODAY, customer: 'Minh Tran', item: 'cafe', qty: 1 },
    { id: 103, date: TODAY, customer: 'Lan Pham', item: 'chay', qty: 3 },
    { id: 104, date: TODAY, customer: 'Huy Le', item: 'ga', qty: 1 },
    { id: 105, date: TODAY, customer: 'Alice Nguyen', item: 'cafe', qty: 2 },
    { id: 95, date: '2026-12-19', customer: 'Minh Tran', item: 'trung', qty: 4 },
    { id: 96, date: '2026-12-19', customer: 'Thu Vo', item: 'thit', qty: 2 },
  ];

  const TOOLS = [
    {
      name: 'list_orders',
      title: 'List orders',
      description: 'List the bánh mì shop\'s orders for one day, with a total in VND. Use for any question about sales, customers or what was ordered.',
      inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' } } },
      annotations: { readOnlyHint: true },
    },
    {
      name: 'add_order',
      title: 'Add an order',
      description: 'Record a new order. item must be a menu id from the shop://menu resource (thit, ga, chay, trung, cafe).',
      inputSchema: {
        type: 'object',
        properties: { customer: { type: 'string' }, item: { type: 'string', enum: MENU.map(m => m.id) }, qty: { type: 'integer', minimum: 1 } },
        required: ['customer', 'item', 'qty'],
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
  ];
  const RESOURCES = [
    { uri: 'shop://menu', name: 'menu', title: 'Today\'s menu', mimeType: 'text/plain' },
  ];
  const PROMPTS = [
    { name: 'daily_report', title: 'Daily report', description: 'Write the end-of-day report for the shop', arguments: [{ name: 'date', required: false }] },
  ];

  const vnd = n => n.toLocaleString('en-US') + ' ₫';
  const menuText = () => MENU.map(m => `${m.id.padEnd(6)} ${m.name.padEnd(15)} ${vnd(m.price)}`).join('\n');

  function newServer() {
    const S = { orders: SEED.map(o => ({ ...o })), nextId: 106, initialized: false, ready: false, log: [] };

    const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
    const err = (id, code, message, data) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: data ? { code, message, data } : { code, message } });

    function listOrders(args) {
      const date = args.date || TODAY;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toolErr(`date must look like YYYY-MM-DD, got "${date}"`);
      const rows = S.orders.filter(o => o.date === date);
      const total = rows.reduce((s, o) => s + o.qty * MENU.find(m => m.id === o.item).price, 0);
      const lines = rows.map(o => `#${o.id} ${o.customer}: ${o.qty} × ${MENU.find(m => m.id === o.item).name}`);
      return {
        content: [{ type: 'text', text: `${rows.length} orders on ${date}, total ${vnd(total)}\n${lines.join('\n')}` }],
        structuredContent: { date, count: rows.length, totalVnd: total },
      };
    }
    function addOrder(args) {
      const { customer, item, qty } = args;
      if (typeof customer !== 'string' || !customer.trim()) return toolErr('customer is required');
      const m = MENU.find(x => x.id === item);
      if (!m) return toolErr(`unknown item "${item}". Menu ids: ${MENU.map(x => x.id).join(', ')}`);
      if (!Number.isInteger(qty) || qty < 1) return toolErr('qty must be a whole number ≥ 1');
      const o = { id: S.nextId++, date: TODAY, customer: customer.trim(), item, qty };
      S.orders.push(o);
      return { content: [{ type: 'text', text: `Added order #${o.id}: ${qty} × ${m.name} for ${o.customer} (${vnd(qty * m.price)})` }], structuredContent: { id: o.id } };
    }
    // a tool that runs but fails is a *result* with isError, so the model can read it and retry
    const toolErr = text => ({ content: [{ type: 'text', text }], isError: true });

    const METHODS = {
      initialize(p) {
        S.initialized = true;
        return {
          protocolVersion: VERSION,
          capabilities: { tools: { listChanged: true }, resources: {}, prompts: {} },
          serverInfo: { name: 'banhmi-shop', title: 'Bánh mì shop', version: '1.0.0' },
          instructions: 'Orders and menu of a bánh mì shop in Đà Nẵng. Prices in VND.',
        };
      },
      ping: () => ({}),
      'tools/list': () => ({ tools: TOOLS }),
      'tools/call'(p, id) {
        if (!p || typeof p.name !== 'string') return err(id, -32602, 'Invalid params: "name" is required');
        if (p.name === 'list_orders') return listOrders(p.arguments || {});
        if (p.name === 'add_order') return addOrder(p.arguments || {});
        return err(id, -32602, `Unknown tool: ${p.name}`);
      },
      'resources/list': () => ({ resources: RESOURCES }),
      'resources/read'(p, id) {
        if (!p || p.uri !== 'shop://menu') return err(id, -32002, 'Resource not found', { uri: p && p.uri });
        return { contents: [{ uri: 'shop://menu', mimeType: 'text/plain', text: menuText() }] };
      },
      'prompts/list': () => ({ prompts: PROMPTS }),
      'prompts/get'(p, id) {
        if (!p || p.name !== 'daily_report') return err(id, -32602, `Unknown prompt: ${p && p.name}`);
        const date = (p.arguments && p.arguments.date) || TODAY;
        return { description: 'Daily report', messages: [{ role: 'user', content: { type: 'text', text: `Use list_orders for ${date}. Write a short end-of-day report: number of orders, revenue, best seller, and one suggestion for tomorrow.` } }] };
      },
    };

    // handle one message (already parsed). Returns a response object, or null for a notification.
    function handle(msg) {
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return err(null, -32600, 'Invalid Request: send one JSON object (batches were removed in 2025-06-18)');
      if (msg.jsonrpc !== '2.0') return err(msg.id, -32600, 'Invalid Request: "jsonrpc" must be "2.0"');
      if (typeof msg.method !== 'string') return err(msg.id, -32600, 'Invalid Request: "method" is missing');
      const isNote = !('id' in msg);
      if (isNote) {
        if (msg.method === 'notifications/initialized') S.ready = true;
        return null; // notifications never get a reply
      }
      if (msg.method !== 'initialize' && msg.method !== 'ping' && !S.initialized) return err(msg.id, -32600, 'Invalid Request: send "initialize" first');
      const fn = METHODS[msg.method];
      if (!fn) return err(msg.id, -32601, `Method not found: ${msg.method}`);
      const out = fn(msg.params, msg.id);
      if (out && out.jsonrpc) return out; // already an error
      return ok(msg.id, out);
    }
    // a raw string in, a raw string (or '') out, like a real transport
    function handleText(text) {
      let msg;
      try { msg = JSON.parse(text); } catch (e) { return JSON.stringify(err(null, -32700, 'Parse error: ' + e.message)); }
      const r = handle(msg);
      return r ? JSON.stringify(r) : '';
    }
    return { S, handle, handleText, listOrders };
  }

  return { VERSION, TODAY, MENU, TOOLS, RESOURCES, PROMPTS, newServer, vnd, menuText };
})();

// JSON with light syntax colouring, for the message panes
function jsonHTML(v, indent = 2) {
  const s = typeof v === 'string' ? v : JSON.stringify(v, null, indent);
  return esc(s).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?\b)/g, (m, str, colon, kw, n) => {
    if (str) return colon ? `<span class="j-k">${str}</span>${colon}` : `<span class="j-s">${str}</span>`;
    if (kw) return `<span class="j-b">${kw}</span>`;
    return `<span class="j-n">${n}</span>`;
  });
}
// rough token count: ~4 characters per token for JSON and English
const approxTokens = v => Math.round((typeof v === 'string' ? v : JSON.stringify(v)).length / 4);
