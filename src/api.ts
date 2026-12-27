import type {
  AgentChatMessage,
  CartSummary,
  DietType,
  EvalReport,
  OrderConfirmation,
  OrderRecord,
  PreferenceMemory,
  Restaurant,
  TimeContext,
  UserProfile,
} from './types';

// Keep auth token strictly in JS memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      (data as { error?: string }).error || `Request failed (${res.status})`
    ) as Error & { payload?: unknown; status?: number };
    err.payload = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  demoLogin: () =>
    request<{ token: string; user: UserProfile }>('/api/auth/demo', { method: 'POST' }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () =>
    request<{
      user: UserProfile;
      context: TimeContext;
      memory: PreferenceMemory;
      cart: CartSummary;
    }>('/api/auth/me'),

  updateProfile: (payload: Partial<Pick<UserProfile, 'name' | 'city' | 'address' | 'diet' | 'allergens' | 'budget'>>) =>
    request<{ user: UserProfile; context: TimeContext; cart: CartSummary }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  searchRestaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'All') qs.set(k, String(v));
    });
    return request<{ city: string; total_found: number; restaurants: Restaurant[] }>(
      `/api/restaurants?${qs.toString()}`
    );
  },

  getMenu: (restaurantId: string) =>
    request<{
      ok: boolean;
      restaurant: Restaurant;
      security_notice?: string;
      safe_dish_count: number;
      blocked_dish_count: number;
      dishes: NonNullable<Restaurant['top_matching_dishes']>;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  getCart: () => request<CartSummary>('/api/cart'),

  addToCart: (dish_id: string, quantity = 1, replace_existing_restaurant = false) =>
    request<{ ok: boolean; cart: CartSummary; warning?: string; error?: string; code?: string }>(
      '/api/cart/items',
      {
        method: 'POST',
        body: JSON.stringify({ dish_id, quantity, replace_existing_restaurant }),
      }
    ),

  updateCartItem: (dishId: string, quantity: number, added_by?: string) =>
    request<{ ok: boolean; cart: CartSummary; warning?: string }>(
      `/api/cart/items/${encodeURIComponent(dishId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ quantity, added_by }),
      }
    ),

  clearCart: () => request<CartSummary>('/api/cart', { method: 'DELETE' }),

  previewOrder: () =>
    request<{ ok: boolean; confirmation: OrderConfirmation }>('/api/orders/preview', {
      method: 'POST',
    }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    request<{ ok: boolean; order: OrderRecord }>('/api/orders/place', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  getOrders: () =>
    request<{ orders: OrderRecord[]; memory: PreferenceMemory }>('/api/orders'),

  cancelOrder: (orderId: string) =>
    request<{ ok: boolean; order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    }),

  advanceOrder: (orderId: string) =>
    request<{ ok: boolean; order: OrderRecord }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
      method: 'POST',
    }),

  getChatHistory: () =>
    request<{ messages: AgentChatMessage[] }>('/api/chat/history'),

  clearChatHistory: () =>
    request<{ ok: boolean }>('/api/chat/history', { method: 'DELETE' }),

  createGroupCart: () =>
    request<{ code: string; restaurant_id: string | null }>('/api/group', { method: 'POST' }),

  getGroupCart: (code: string) =>
    request<{
      code: string;
      host_name: string;
      host_city: string;
      host_diet: DietType;
      host_allergens: string[];
      cart: CartSummary;
      menu: { restaurant: Restaurant; dishes: NonNullable<Restaurant['top_matching_dishes']> } | null;
    }>(`/api/group/${encodeURIComponent(code)}`),

  addGroupCartItem: (code: string, dish_id: string, quantity: number, friend_name: string) =>
    request<{ ok: boolean; cart: CartSummary; error?: string }>(
      `/api/group/${encodeURIComponent(code)}/add`,
      {
        method: 'POST',
        body: JSON.stringify({ dish_id, quantity, friend_name }),
      }
    ),

  createEvalToken: (profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
  }) =>
    request<{ token: string; user: UserProfile }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  getEvalReport: () =>
    request<{ exists: boolean; report: EvalReport | null }>('/api/eval/report'),

  callMcpJsonRpc: async (token: string, body: Record<string, unknown>) => {
    const res = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return { status: res.status, data: JSON.parse(text) };
    } catch {
      return { status: res.status, data: text };
    }
  },
};

export async function streamChatTurn(
  payload: {
    message: string;
    explicitConfirm?: boolean;
    explicitHighValueConfirm?: boolean;
  },
  onEvent: (event: string, data: unknown) => void
): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Chat failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const rawBlock = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      sepIdx = buffer.indexOf('\n\n');

      let eventName = 'message';
      let dataStr = '';
      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (dataStr) {
        try {
          onEvent(eventName, JSON.parse(dataStr));
        } catch {
          // ignore malformed SSE fragment
        }
      }
    }
  }
}
