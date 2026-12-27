export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  city: string;
  diet: DietType;
  allergens: string[];
  budget: number;
  is_eval?: boolean;
  created_at: string;
}

export interface TimeContext {
  meal_slot: string;
  suggestion_hint: string;
  weather: string;
}

export interface PreferenceMemory {
  total_orders: number;
  favorite_restaurant: string | null;
  last_order_items: Array<{ dish_id: string; name: string; restaurant_name: string }>;
}

export interface Dish {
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
  eta_minutes?: number;
  safe_for_user?: boolean;
  blocked_reasons?: string[];
}

export interface Restaurant {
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
  prompt_injection_detected?: boolean;
  safe_summary?: string;
  eta_minutes?: number;
  distance_km?: number;
  matching_dishes_count?: number;
  min_safe_dish_price?: number | null;
  top_matching_dishes?: Dish[];
}

export interface CartItem {
  id: number;
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  dish_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  added_by: string;
}

export interface CartSummary {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_open: boolean;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number | null;
  delivery_address: string;
  exceeds_user_budget: boolean;
  requires_high_value_confirm: boolean;
  group_code?: string | null;
}

export interface OrderConfirmation {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirm: boolean;
  high_value_threshold: number;
  high_value_warning: string | null;
  expires_at: string;
  expires_in_seconds: number;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  at: string;
  note: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  delivery_address: string;
  status: OrderStatus;
  eta_minutes: number;
  confirmation_id: string;
  status_history: OrderStatusEvent[];
  created_at: string;
  updated_at: string;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: unknown;
  duration_ms: number;
  blocked?: boolean;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_calls?: ToolTraceEntry[];
  confirmation?: OrderConfirmation | null;
  order?: OrderRecord | null;
  created_at: string;
  latency_ms?: number;
  estimated_cost_usd?: number;
}

export interface EvalReport {
  generated_at: string;
  total_intents: number;
  task_success_count: number;
  task_success_rate: number;
  constraint_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  total_estimated_cost_usd: number;
  mode: string;
  adversarial_checks: Array<{ name: string; passed: boolean; detail: string }>;
  results: Array<{
    id: number;
    city: string;
    diet: string;
    allergens: string[];
    text: string;
    passed: boolean;
    tool_calls: number;
    latency_ms: number;
    violations: string[];
    note: string;
  }>;
}

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;
export const ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const CUISINE_IMAGES: Record<string, string> = {
  Biryani: '/src/assets/images/cuisine_biryani_1798370524746.jpg',
  'South Indian': '/src/assets/images/cuisine_south_indian_1798370524861.jpg',
  'North Indian': '/src/assets/images/cuisine_north_indian_1798370525779.jpg',
  Chinese: '/src/assets/images/cuisine_chinese_street_1798370526108.jpg',
  'Street Food': '/src/assets/images/cuisine_chinese_street_1798370526108.jpg',
  Healthy: '/src/assets/images/cuisine_south_indian_1798370524861.jpg',
  Desserts: '/src/assets/images/hero_indian_feast_1798370522679.jpg',
  Seafood: '/src/assets/images/cuisine_biryani_1798370524746.jpg',
};

export const HERO_IMAGE = '/src/assets/images/hero_indian_feast_1798370522679.jpg';
