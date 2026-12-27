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
