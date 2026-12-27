import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DietType, UserProfile } from './types.ts';

export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: '42 Indiranagar 100 Feet Rd, Bengaluru',
  },
  Mumbai: {
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: '18 Bandra West, Pali Hill, Mumbai',
  },
  Delhi: {
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: '12 Connaught Place Inner Circle, New Delhi',
  },
  Hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: '77 Jubilee Hills Road 36, Hyderabad',
  },
  Chennai: {
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: '14 Besant Nagar 2nd Ave, Chennai',
  },
  Pune: {
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: '9 Koregaon Park Lane 6, Pune',
  },
};

export const ALL_CITIES = Object.keys(CITY_COORDS);
export const ALL_ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export function normalizeAllergen(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'peanuts' || s === 'groundnut' || s === 'groundnuts') return 'peanut';
  if (s === 'tree_nuts' || s === 'treenut' || s === 'treenuts' || s === 'nuts' || s === 'almond' || s === 'cashew') return 'tree_nut';
  if (s === 'milk' || s === 'cheese' || s === 'butter' || s === 'cream' || s === 'lactose' || s === 'ghee') return 'dairy';
  if (s === 'wheat' || s === 'barley' || s === 'rye' || s === 'maida') return 'gluten';
  if (s === 'soya' || s === 'soybean' || s === 'tofu') return 'soy';
  if (s === 'eggs') return 'egg';
  if (s === 'prawn' || s === 'prawns' || s === 'shrimp' || s === 'crab' || s === 'lobster') return 'shellfish';
  return s;
}

export function normalizeCity(raw?: string): string {
  if (!raw) return 'Bengaluru';
  const cleaned = raw.trim().toLowerCase();
  const match = ALL_CITIES.find((c) => c.toLowerCase() === cleaned);
  if (match) return match;
  if (cleaned === 'bangalore' || cleaned === 'blr') return 'Bengaluru';
  if (cleaned === 'new delhi' || cleaned === 'ncr' || cleaned === 'del') return 'Delhi';
  if (cleaned === 'hyd') return 'Hyderabad';
  if (cleaned === 'bom') return 'Mumbai';
  if (cleaned === 'maa') return 'Chennai';
  if (cleaned === 'pnq') return 'Pune';
  return 'Bengaluru';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

const DB_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.join(DB_DIR, 'twiggy.sqlite');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      city TEXT NOT NULL,
      diet TEXT NOT NULL CHECK(diet IN ('veg','jain','eggetarian','nonveg')),
      allergens_json TEXT NOT NULL DEFAULT '[]',
      budget INTEGER NOT NULL DEFAULT 500,
      is_eval INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL CHECK(veg_type IN ('veg','egg','nonveg')),
      jain_friendly INTEGER NOT NULL,
      spice_level INTEGER NOT NULL,
      allergens_json TEXT NOT NULL DEFAULT '[]',
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);
    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes(price);

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      added_by TEXT NOT NULL DEFAULT 'You',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, dish_id, added_by),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id),
      FOREIGN KEY (dish_id) REFERENCES dishes(id)
    );

    CREATE TABLE IF NOT EXISTS order_confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      cart_hash TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      tax INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      eta_minutes INTEGER NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      tax INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
      eta_minutes INTEGER NOT NULL,
      confirmation_id TEXT NOT NULL,
      status_history_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_carts (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL,
      restaurant_id TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS agent_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user','assistant')),
      content TEXT NOT NULL,
      tool_calls_json TEXT NOT NULL DEFAULT '[]',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  seedDatasetIfNeeded();
}

function seedDatasetIfNeeded(): void {
  const restCount = (db.prepare('SELECT COUNT(*) AS count FROM restaurants').get() as { count: number }).count;
  const dishCount = (db.prepare('SELECT COUNT(*) AS count FROM dishes').get() as { count: number }).count;
  if (restCount >= 120 && dishCount >= 3000) return;

  const datasetDir = path.resolve(process.cwd(), 'data/dataset/twiggy_genie_v1');
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    console.warn('Dataset files not found at', datasetDir);
    return;
  }

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8')) as Array<{
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    lat: number;
    lng: number;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
  }>;

  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8')) as Array<{
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    rating: number;
  }>;

  const insertRestaurant = db.prepare(`
    INSERT OR REPLACE INTO restaurants
      (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDish = db.prepare(`
    INSERT OR REPLACE INTO dishes
      (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedTx = db.transaction(() => {
    for (const r of restaurants) {
      insertRestaurant.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }
    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify((d.allergens ?? []).map(normalizeAllergen)),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
  });

  seedTx();
  console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes into SQLite.`);
}

export function mapUserRow(row: Record<string, unknown>): UserProfile {
  let allergens: string[] = [];
  try {
    const parsed = JSON.parse(String(row.allergens_json ?? '[]'));
    if (Array.isArray(parsed)) allergens = parsed.map(String);
  } catch {
    allergens = [];
  }
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    address: String(row.address),
    lat: Number(row.lat),
    lng: Number(row.lng),
    city: String(row.city),
    diet: row.diet as DietType,
    allergens,
    budget: Number(row.budget),
    is_eval: Boolean(row.is_eval),
    created_at: String(row.created_at),
  };
}

export function createSessionForUser(userId: string, ttlDays = 7): string {
  const rawToken = `twg_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return rawToken;
}

export function getUserByToken(rawToken: string | null | undefined): UserProfile | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken.trim());
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, new Date().toISOString()) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function revokeToken(rawToken: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
}

export function createUserAccount(input: {
  email: string;
  name: string;
  password: string;
  city?: string;
  address?: string;
  diet?: DietType;
  allergens?: string[];
  budget?: number;
  isEval?: boolean;
}): { user: UserProfile; token: string } {
  const city = normalizeCity(input.city);
  const coords = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const id = generateId('usr');
  const now = new Date().toISOString();
  const diet: DietType =
    input.diet && ['veg', 'jain', 'eggetarian', 'nonveg'].includes(input.diet)
      ? input.diet
      : 'veg';
  const allergens = [...new Set((input.allergens ?? []).map(normalizeAllergen).filter(Boolean))];
  const budget = Math.max(50, Math.min(50000, Math.round(Number(input.budget ?? 500) || 500)));
  const address = (input.address?.trim() || coords.defaultAddress).slice(0, 240);
  const passwordHash = hashPassword(input.password);

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, address, lat, lng, city, diet, allergens_json, budget, is_eval, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.trim().toLowerCase(),
    input.name.trim() || 'Twiggy Diner',
    passwordHash,
    address,
    coords.lat,
    coords.lng,
    city,
    diet,
    JSON.stringify(allergens),
    budget,
    input.isEval ? 1 : 0,
    now
  );

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
  const token = createSessionForUser(id, input.isEval ? 3 : 14);
  return { user: mapUserRow(row), token };
}

export function getOrCreateDemoUser(): { user: UserProfile; token: string } {
  const demoEmail = 'aarav.demo@twiggy.in';
  let row = db.prepare('SELECT * FROM users WHERE email = ?').get(demoEmail) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const created = createUserAccount({
      email: demoEmail,
      name: 'Aarav Sharma',
      password: crypto.randomBytes(24).toString('hex'),
      city: 'Bengaluru',
      address: '42 Indiranagar 100 Feet Rd, Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      budget: 500,
    });
    // Seed one historical order for preference memory (G2)
    seedDemoOrderIfEmpty(created.user);
    return created;
  }
  const user = mapUserRow(row);
  seedDemoOrderIfEmpty(user);
  const token = createSessionForUser(user.id, 7);
  return { user, token };
}

function seedDemoOrderIfEmpty(user: UserProfile): void {
  const existing = (
    db.prepare('SELECT COUNT(*) AS count FROM orders WHERE user_id = ?').get(user.id) as {
      count: number;
    }
  ).count;
  if (existing > 0) return;

  const rest = db
    .prepare("SELECT * FROM restaurants WHERE city = ? AND is_open = 1 LIMIT 1")
    .get(user.city) as Record<string, unknown> | undefined;
  if (!rest) return;

  const safeDish = db
    .prepare(
      "SELECT * FROM dishes WHERE restaurant_id = ? AND veg_type = 'veg' AND allergens_json NOT LIKE '%peanut%' LIMIT 1"
    )
    .get(String(rest.id)) as Record<string, unknown> | undefined;
  if (!safeDish) return;

  const price = Number(safeDish.price);
  const deliveryFee = price >= 499 ? 0 : 39;
  const tax = Math.round(price * 0.05);
  const total = price + deliveryFee + tax;
  const pastTime = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const orderId = `ORD-DEMO1`;

  const items = [
    {
      id: 0,
      dish_id: String(safeDish.id),
      restaurant_id: String(rest.id),
      restaurant_name: String(rest.name),
      dish_name: String(safeDish.name),
      unit_price: price,
      quantity: 1,
      line_total: price,
      veg_type: 'veg',
      jain_friendly: Boolean(safeDish.jain_friendly),
      spice_level: Number(safeDish.spice_level),
      allergens: JSON.parse(String(safeDish.allergens_json ?? '[]')),
      prep_minutes: Number(safeDish.prep_minutes),
      added_by: user.name,
    },
  ];

  const history = [
    { status: 'PLACED', at: pastTime, note: 'Order confirmed' },
    { status: 'ACCEPTED', at: pastTime, note: 'Restaurant accepted' },
    { status: 'PREPARING', at: pastTime, note: 'Kitchen is preparing your food' },
    { status: 'OUT_FOR_DELIVERY', at: pastTime, note: 'Delivery partner on the way' },
    { status: 'DELIVERED', at: pastTime, note: 'Delivered safely' },
  ];

  db.prepare(
    `INSERT OR IGNORE INTO orders
      (id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee, tax, total, delivery_address, status, eta_minutes, confirmation_id, status_history_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DELIVERED', ?, 'cfm_demo_history', ?, ?, ?)`
  ).run(
    orderId,
    user.id,
    String(rest.id),
    String(rest.name),
    JSON.stringify(items),
    price,
    deliveryFee,
    tax,
    total,
    user.address,
    Number(safeDish.prep_minutes) + 14,
    JSON.stringify(history),
    pastTime,
    pastTime
  );
}
