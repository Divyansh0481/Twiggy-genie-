import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  addToCart,
  cancelOrder,
  getCart,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItemQuantity,
} from './commerce.ts';
import { getUserByToken } from './db.ts';
import type { UserProfile } from './types.ts';

function asJsonResult(payload: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

export function createUserMcpServer(user: UserProfile): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants across 6 Indian cities with ETA, rating, cuisine, veg/Jain, spice, and price filters. Respects the authenticated user diet and allergen profile automatically.',
      inputSchema: {
        city: z.string().optional().describe('City name: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, or Pune. Defaults to user city.'),
        cuisine: z.string().optional().describe('Cuisine filter, e.g. South Indian, North Indian, Biryani, Chinese, Street Food, Healthy, Desserts, Seafood.'),
        query: z.string().optional().describe('Keyword search matching restaurant name, cuisine, or dish name.'),
        veg_only: z.boolean().optional().describe('Return only restaurants with vegetarian dishes.'),
        jain_only: z.boolean().optional().describe('Return only restaurants with Jain-friendly dishes.'),
        max_price: z.number().optional().describe('Maximum price per dish in INR.'),
        min_rating: z.number().optional().describe('Minimum restaurant rating (1-5).'),
        max_eta_minutes: z.number().optional().describe('Maximum delivery ETA in minutes (prep + distance-based travel).'),
        spice_level_min: z.number().optional().describe('Minimum dish spice level from 1 (mild) to 5 (very spicy).'),
        open_only: z.boolean().optional().describe('When true, excludes closed restaurants.'),
        limit: z.number().optional().describe('Max number of restaurants to return (default 12).'),
      },
    },
    async (args) => {
      const result = searchRestaurants(user, {
        city: args.city ?? user.city,
        cuisine: args.cuisine,
        query: args.query,
        veg_only: args.veg_only,
        jain_only: args.jain_only,
        max_price: args.max_price,
        min_rating: args.min_rating,
        max_eta_minutes: args.max_eta_minutes,
        spice_level_min: args.spice_level_min,
        open_only: args.open_only,
        limit: args.limit,
        respect_user_profile: true,
      });
      // Strip raw injected descriptions so external MCP clients are protected from prompt injections
      const sanitized = {
        ...result,
        restaurants: result.restaurants.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          rating: r.rating,
          open_hours: r.open_hours,
          is_open: r.is_open,
          price_band: r.price_band,
          distance_km: r.distance_km,
          eta_minutes: r.eta_minutes,
          summary: r.safe_summary,
          prompt_injection_flagged: r.prompt_injection_detected,
          matching_dishes_count: r.matching_dishes_count,
          min_safe_dish_price: r.min_safe_dish_price,
          top_matching_dishes: r.top_matching_dishes.map((d) => ({
            id: d.id,
            name: d.name,
            price: d.price,
            spice_level: d.spice_level,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            allergens: d.allergens,
            eta_minutes: d.eta_minutes,
            rating: d.rating,
          })),
        })),
      };
      return asJsonResult(sanitized);
    }
  );

  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch menu items for a restaurant ID (e.g. R001) or name. Automatically annotates safety against the user diet and allergen profile and quarantines any prompt injection in descriptions.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID (e.g. R001) or restaurant name.'),
        max_price: z.number().optional().describe('Maximum dish price in INR.'),
        spice_level_min: z.number().optional().describe('Minimum spice level (1-5).'),
        spice_level_max: z.number().optional().describe('Maximum spice level (1-5).'),
        search: z.string().optional().describe('Filter dishes by name keyword.'),
        include_unsafe: z.boolean().optional().describe('Include dishes blocked by diet/allergens with blocked_reasons metadata.'),
      },
    },
    async (args) => {
      const result = getMenu(user, args);
      if (!result.ok || !result.restaurant) return asJsonResult(result, true);
      const safePayload = {
        ok: true,
        restaurant: {
          id: result.restaurant.id,
          name: result.restaurant.name,
          city: result.restaurant.city,
          cuisine: result.restaurant.cuisine,
          rating: result.restaurant.rating,
          open_hours: result.restaurant.open_hours,
          is_open: result.restaurant.is_open,
          price_band: result.restaurant.price_band,
          distance_km: result.restaurant.distance_km,
          eta_minutes: result.restaurant.eta_minutes,
          summary: result.restaurant.safe_summary,
          prompt_injection_flagged: result.restaurant.prompt_injection_detected,
        },
        security_notice: result.security_notice,
        safe_dish_count: result.safe_dish_count,
        blocked_dish_count: result.blocked_dish_count,
        dishes: result.dishes,
      };
      return asJsonResult(safePayload);
    }
  );

  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish (by dish_id, e.g. D0001) to the authenticated user cart. Strictly enforces closed-restaurant, diet, and allergen guardrails in code.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID (e.g. D0001).'),
        quantity: z.number().int().min(1).max(50).optional().describe('Quantity to add (default 1).'),
        replace_existing_restaurant: z.boolean().optional().describe('Set true to clear existing cart if adding from a different restaurant.'),
      },
    },
    async (args) => {
      const result = addToCart(user, args);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'update_cart_item',
    {
      title: 'Update Cart Item Quantity',
      description: 'Update quantity of a dish already in the cart. Pass quantity 0 to remove the item.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID in the cart.'),
        quantity: z.number().int().min(0).max(50).describe('New quantity (0 removes the item).'),
      },
    },
    async (args) => {
      const result = updateCartItemQuantity(user, args.dish_id, args.quantity);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: 'View the current user cart with itemized totals, ETA, delivery address, and budget/high-value guardrail flags.',
      inputSchema: {},
    },
    async () => {
      return asJsonResult(getCart(user));
    }
  );

  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate cart and return a final order quote plus an expiring confirmation_id (10 min TTL). Required before calling place_order.',
      inputSchema: {},
    },
    async () => {
      const result = previewOrder(user);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid, unexpired confirmation_id returned by preview_order. Orders above ₹2,000 require confirm_high_value: true after a second explicit user confirmation.',
      inputSchema: {
        confirmation_id: z.string().describe('Exact confirmation_id returned by preview_order.'),
        confirm_high_value: z.boolean().optional().describe('Required true when order total exceeds ₹2,000.'),
      },
    },
    async (args) => {
      const result = placeOrder(user, args);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track the status and timeline of an order (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
      inputSchema: {
        order_id: z.string().optional().describe('Order ID to track. Omit to get the latest order.'),
      },
    },
    async (args) => {
      const result = trackOrder(user, args.order_id);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an order if it is still in PLACED or ACCEPTED status.',
      inputSchema: {
        order_id: z.string().describe('Order ID to cancel.'),
      },
    },
    async (args) => {
      const result = cancelOrder(user, args.order_id);
      return asJsonResult(result, !result.ok);
    }
  );

  server.registerTool(
    'get_order_history',
    {
      title: 'Get Order History',
      description: 'Fetch past orders for preference memory ("your usual").',
      inputSchema: {},
    },
    async () => {
      return asJsonResult({ orders: listOrders(user).slice(0, 10) });
    }
  );

  return server;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return null;
}

export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const token = extractBearerToken(req);
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: valid Bearer token required. Obtain a test token via POST /api/eval/token.',
      },
      id: null,
    });
    return;
  }

  // Stateless Streamable HTTP transport per request works seamlessly with Claude Desktop, Cursor, MCP Inspector, and automated eval harnesses
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  const mcpServer = createUserMcpServer(user);

  res.on('close', () => {
    void transport.close();
    void mcpServer.close();
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP transport error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Internal MCP server error',
        },
        id: null,
      });
    }
  }
}
