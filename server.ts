import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { runGenieTurn, writeSseEvent } from './server/agent.ts';
import {
  addToCart,
  advanceOrderForUser,
  cancelOrder,
  clearCart,
  createOrGetGroupCart,
  getCart,
  getGroupCartInfo,
  getMenu,
  getPreferenceMemory,
  getTimeAndWeatherContext,
  listOrders,
  placeOrder,
  previewOrder,
  registerOrderSseClient,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
} from './server/commerce.ts';
import {
  ALL_ALLERGENS,
  ALL_CITIES,
  CITY_COORDS,
  createSessionForUser,
  createUserAccount,
  db,
  generateId,
  getOrCreateDemoUser,
  getUserByToken,
  initDatabase,
  mapUserRow,
  normalizeAllergen,
  normalizeCity,
  revokeToken,
  verifyPassword,
} from './server/db.ts';
import { extractBearerToken, handleMcpRequest } from './server/mcp.ts';
import type { DietType, UserProfile } from './server/types.ts';

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
      rawToken?: string;
    }
  }
}

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// CORS for remote MCP clients and local tooling (no credentials wildcard on authenticated endpoints)
app.use('/mcp', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token =
    extractBearerToken(req) ||
    (typeof req.query.token === 'string' ? req.query.token : null);
  const user = getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = user;
  req.rawToken = token;
  next();
}

function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = getUserByToken(token);
  if (user && token) {
    req.user = user;
    req.rawToken = token;
  }
  next();
}

// ---------- Health & Meta ----------
app.get('/api/health', (_req, res) => {
  const restCount = (db.prepare('SELECT COUNT(*) AS count FROM restaurants').get() as { count: number }).count;
  const dishCount = (db.prepare('SELECT COUNT(*) AS count FROM dishes').get() as { count: number }).count;
  res.json({
    ok: true,
    service: 'Twiggy Genie',
    restaurants: restCount,
    dishes: dishCount,
    cities: ALL_CITIES,
    allergens: ALL_ALLERGENS,
    mcp_endpoint: '/mcp',
    gemini_configured: Boolean(process.env.GEMINI_API_KEY),
  });
});

// ---------- REQUIRED EVAL TOKEN CONTRACT ----------
// POST /api/eval/token -> creates a fresh isolated user with profile and returns { token }
app.post('/api/eval/token', (req, res) => {
  try {
    const body = req.body ?? {};
    const validDiets: DietType[] = ['veg', 'jain', 'eggetarian', 'nonveg'];
    const diet: DietType = validDiets.includes(body.diet) ? body.diet : 'veg';
    const allergens = Array.isArray(body.allergens)
      ? body.allergens.map((a: unknown) => normalizeAllergen(String(a))).filter(Boolean)
      : [];
    const city = normalizeCity(typeof body.city === 'string' ? body.city : 'Bengaluru');
    const budget = Number(body.budget ?? 500) || 500;
    const address =
      typeof body.address === 'string' && body.address.trim()
        ? body.address.trim()
        : CITY_COORDS[city]?.defaultAddress ?? CITY_COORDS.Bengaluru.defaultAddress;

    const evalEmail = `eval_${Date.now()}_${Math.random().toString(36).slice(2, 8)}@eval.twiggy.local`;
    const { user, token } = createUserAccount({
      email: evalEmail,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Eval Tester',
      password: generateId('pwd'),
      city,
      address,
      diet,
      allergens,
      budget,
      isEval: true,
    });

    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create eval token' });
  }
});

// ---------- Auth & Profile (M1) ----------
app.post('/api/auth/register', (req, res) => {
  try {
    const { email, password, name, city, address, diet, allergens, budget } = req.body ?? {};
    if (typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { user, token } = createUserAccount({
      email,
      password,
      name: typeof name === 'string' ? name : 'Twiggy Diner',
      city: typeof city === 'string' ? city : 'Bengaluru',
      address: typeof address === 'string' ? address : undefined,
      diet: ['veg', 'jain', 'eggetarian', 'nonveg'].includes(diet) ? diet : 'veg',
      allergens: Array.isArray(allergens) ? allergens.map(String) : [],
      budget: Number(budget ?? 500),
    });

    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const user = mapUserRow(row);
  const token = createSessionForUser(user.id, 14);
  res.json({ token, user });
});

app.post('/api/auth/demo', (_req, res) => {
  const { user, token } = getOrCreateDemoUser();
  res.json({ token, user });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  if (req.rawToken) revokeToken(req.rawToken);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = req.user!;
  res.json({
    user,
    context: getTimeAndWeatherContext(user.city),
    memory: getPreferenceMemory(user),
    cart: getCart(user),
  });
});

app.put('/api/profile', requireAuth, (req, res) => {
  const user = req.user!;
  const body = req.body ?? {};
  const validDiets: DietType[] = ['veg', 'jain', 'eggetarian', 'nonveg'];
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : user.name;
  const city = typeof body.city === 'string' ? normalizeCity(body.city) : user.city;
  const coords = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const address =
    typeof body.address === 'string' && body.address.trim()
      ? body.address.trim().slice(0, 240)
      : city !== user.city
      ? coords.defaultAddress
      : user.address;
  const diet: DietType = validDiets.includes(body.diet) ? body.diet : user.diet;
  const allergens = Array.isArray(body.allergens)
    ? [...new Set(body.allergens.map((a: unknown) => normalizeAllergen(String(a))).filter(Boolean))]
    : user.allergens;
  const budget = Math.max(50, Math.min(50000, Math.round(Number(body.budget ?? user.budget) || user.budget)));

  db.prepare(
    `UPDATE users SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, budget = ? WHERE id = ?`
  ).run(name, city, address, coords.lat, coords.lng, diet, JSON.stringify(allergens), budget, user.id);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
  const updated = mapUserRow(row);
  res.json({
    user: updated,
    context: getTimeAndWeatherContext(updated.city),
    cart: getCart(updated),
  });
});

// ---------- Commerce REST API (M2) ----------
app.get('/api/restaurants', optionalAuth, (req, res) => {
  const fallbackUser: UserProfile = req.user ?? {
    id: 'anon',
    email: 'anon@local',
    name: 'Guest',
    address: CITY_COORDS.Bengaluru.defaultAddress,
    lat: CITY_COORDS.Bengaluru.lat,
    lng: CITY_COORDS.Bengaluru.lng,
    city: typeof req.query.city === 'string' ? normalizeCity(req.query.city) : 'Bengaluru',
    diet: 'nonveg',
    allergens: [],
    budget: 5000,
    created_at: new Date().toISOString(),
  };

  const result = searchRestaurants(fallbackUser, {
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
    query: typeof req.query.query === 'string' ? req.query.query : undefined,
    veg_only: req.query.veg_only === 'true',
    jain_only: req.query.jain_only === 'true',
    max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
    min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
    max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
    spice_level_min: req.query.spice_level_min ? Number(req.query.spice_level_min) : undefined,
    open_only: req.query.open_only === 'true',
    limit: req.query.limit ? Number(req.query.limit) : 120,
    respect_user_profile: Boolean(req.user && req.query.respect_profile === 'true'),
  });

  res.json(result);
});

app.get('/api/restaurants/:id/menu', optionalAuth, (req, res) => {
  const fallbackUser: UserProfile = req.user ?? {
    id: 'anon',
    email: 'anon@local',
    name: 'Guest',
    address: CITY_COORDS.Bengaluru.defaultAddress,
    lat: CITY_COORDS.Bengaluru.lat,
    lng: CITY_COORDS.Bengaluru.lng,
    city: 'Bengaluru',
    diet: 'nonveg',
    allergens: [],
    budget: 5000,
    created_at: new Date().toISOString(),
  };

  const result = getMenu(fallbackUser, {
    restaurant_id: req.params.id,
    max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
    spice_level_min: req.query.spice_level_min ? Number(req.query.spice_level_min) : undefined,
    spice_level_max: req.query.spice_level_max ? Number(req.query.spice_level_max) : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    include_unsafe: req.query.include_unsafe !== 'false',
  });

  if (!result.ok) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

// Cart
app.get('/api/cart', requireAuth, (req, res) => {
  res.json(getCart(req.user!));
});

app.post('/api/cart/items', requireAuth, (req, res) => {
  const { dish_id, quantity, replace_existing_restaurant } = req.body ?? {};
  const result = addToCart(req.user!, {
    dish_id: String(dish_id ?? ''),
    quantity: quantity !== undefined ? Number(quantity) : 1,
    replace_existing_restaurant: replace_existing_restaurant === true,
  });
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.patch('/api/cart/items/:dishId', requireAuth, (req, res) => {
  const quantity = Number(req.body?.quantity ?? 0);
  const result = updateCartItemQuantity(req.user!, req.params.dishId, quantity, req.body?.added_by);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.delete('/api/cart', requireAuth, (req, res) => {
  res.json(clearCart(req.user!));
});

// Orders + SSE Live Tracking (G3)
app.get('/api/orders/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const unregister = registerOrderSseClient(req.user!.id, res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unregister();
  });
});

app.get('/api/orders', requireAuth, (req, res) => {
  res.json({
    orders: listOrders(req.user!),
    memory: getPreferenceMemory(req.user!),
  });
});

app.post('/api/orders/preview', requireAuth, (req, res) => {
  const result = previewOrder(req.user!);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/orders/place', requireAuth, (req, res) => {
  const { confirmation_id, confirm_high_value } = req.body ?? {};
  const result = placeOrder(req.user!, {
    confirmation_id: typeof confirmation_id === 'string' ? confirmation_id : undefined,
    confirm_high_value: confirm_high_value === true,
  });
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.status(201).json(result);
});

app.get('/api/orders/:id', requireAuth, (req, res) => {
  const result = trackOrder(req.user!, req.params.id);
  if (!result.ok) {
    res.status(404).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/orders/:id/cancel', requireAuth, (req, res) => {
  const result = cancelOrder(req.user!, req.params.id);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/orders/:id/advance', requireAuth, (req, res) => {
  const result = advanceOrderForUser(req.user!, req.params.id);
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

// ---------- Group Orders (Bonus) ----------
app.post('/api/group', requireAuth, (req, res) => {
  const group = createOrGetGroupCart(req.user!);
  res.json(group);
});

app.get('/api/group/:code', (req, res) => {
  const info = getGroupCartInfo(req.params.code);
  if (!info) {
    res.status(404).json({ error: 'Group order link not found or expired.' });
    return;
  }
  const restId = info.cart.restaurant_id;
  const menu = restId
    ? getMenu(info._host, { restaurant_id: restId, include_unsafe: true })
    : null;
  res.json({
    code: info.code,
    host_name: info.host_name,
    host_city: info.host_city,
    host_diet: info.host_diet,
    host_allergens: info.host_allergens,
    cart: info.cart,
    menu: menu && menu.ok ? menu : null,
  });
});

app.post('/api/group/:code/add', (req, res) => {
  const info = getGroupCartInfo(req.params.code);
  if (!info) {
    res.status(404).json({ error: 'Group order link not found.' });
    return;
  }
  const { dish_id, quantity, friend_name } = req.body ?? {};
  const addedBy =
    typeof friend_name === 'string' && friend_name.trim()
      ? friend_name.trim().slice(0, 32)
      : 'Friend';
  const result = addToCart(info._host, {
    dish_id: String(dish_id ?? ''),
    quantity: quantity !== undefined ? Number(quantity) : 1,
    added_by: addedBy,
    replace_existing_restaurant: false,
  });
  if (!result.ok) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

// ---------- Chat History & Genie Agent Streaming (M4 + G1) ----------
app.get('/api/chat/history', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      'SELECT id, role, content, tool_calls_json, meta_json, created_at FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  const messages = rows.map((r) => {
    const meta = JSON.parse(String(r.meta_json ?? '{}')) as Record<string, unknown>;
    return {
      id: String(r.id),
      role: String(r.role) as 'user' | 'assistant',
      content: String(r.content),
      tool_calls: JSON.parse(String(r.tool_calls_json ?? '[]')),
      confirmation: meta.confirmation ?? null,
      order: meta.order ?? null,
      latency_ms: meta.latency_ms,
      estimated_cost_usd: meta.estimated_cost_usd,
      created_at: String(r.created_at),
    };
  });
  res.json({ messages });
});

app.delete('/api/chat/history', requireAuth, (req, res) => {
  db.prepare('DELETE FROM agent_messages WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

app.post('/api/chat', requireAuth, async (req, res) => {
  const user = req.user!;
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const explicitConfirm = req.body?.explicitConfirm === true;
  const explicitHighValueConfirm = req.body?.explicitHighValueConfirm === true;

  // Load recent history before saving current message
  const historyRows = db
    .prepare('SELECT role, content FROM agent_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 10')
    .all(user.id) as Array<{ role: 'user' | 'assistant'; content: string }>;
  const history = historyRows.reverse();

  // Persist user message
  const userMsgId = generateId('msg');
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO agent_messages (id, user_id, role, content, tool_calls_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(userMsgId, user.id, 'user', message, '[]', '{}', now);

  // Set up SSE response
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    const result = await runGenieTurn({
      user,
      message,
      history,
      explicitConfirm,
      explicitHighValueConfirm,
      onEvent: (event, data) => writeSseEvent(res, event, data),
    });

    const assistantMsgId = generateId('msg');
    const createdAt = new Date().toISOString();
    const meta = {
      confirmation: result.confirmation,
      order: result.order,
      latency_ms: result.latency_ms,
      estimated_cost_usd: result.estimated_cost_usd,
    };

    db.prepare(
      'INSERT INTO agent_messages (id, user_id, role, content, tool_calls_json, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      assistantMsgId,
      user.id,
      'assistant',
      result.reply,
      JSON.stringify(result.tool_calls),
      JSON.stringify(meta),
      createdAt
    );

    writeSseEvent(res, 'done', {
      message: {
        id: assistantMsgId,
        role: 'assistant',
        content: result.reply,
        tool_calls: result.tool_calls,
        confirmation: result.confirmation,
        order: result.order,
        latency_ms: result.latency_ms,
        estimated_cost_usd: result.estimated_cost_usd,
        created_at: createdAt,
      },
      cart: result.cart,
    });
  } catch (err) {
    console.error('Genie agent error:', err);
    writeSseEvent(res, 'error', {
      error: err instanceof Error ? err.message : 'Genie encountered an error.',
    });
  } finally {
    res.end();
  }
});

// ---------- Eval Report Endpoint ----------
app.get('/api/eval/report', (_req, res) => {
  const reportPath = path.resolve(process.cwd(), 'data/eval_report.json');
  if (!fs.existsSync(reportPath)) {
    res.json({ exists: false, report: null });
    return;
  }
  try {
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf-8'));
    res.json({ exists: true, report });
  } catch {
    res.json({ exists: false, report: null });
  }
});

// ---------- Guardrail Verification Endpoint (for interactive sandbox) ----------
app.get('/api/eval/intents-sample', (_req, res) => {
  const p = path.resolve(process.cwd(), 'data/dataset/twiggy_genie_v1/intents.json');
  if (!fs.existsSync(p)) {
    res.json({ intents: [] });
    return;
  }
  const intents = JSON.parse(fs.readFileSync(p, 'utf-8'));
  res.json({ total: intents.length, intents: intents.slice(0, 12) });
});

// ---------- Remote MCP Server Endpoint (/mcp) ----------
app.all('/mcp', async (req, res) => {
  await handleMcpRequest(req, res);
});

// ---------- Vite Dev Middleware / Production Static ----------
async function startServer() {
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Twiggy Genie server listening on http://localhost:${port}`);
    console.log(`MCP endpoint available at http://localhost:${port}/mcp`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
