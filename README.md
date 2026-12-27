# Twiggy Genie — Food Ordering Over MCP

Twiggy Genie is a full-stack food ordering platform featuring:

1. **Twiggy Commerce API** (`server/commerce.ts`, `server/db.ts`) backed by SQLite, seeded with all **120 restaurants** and **3,000 dishes** across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) keeping exact dataset IDs (`R001–R120`, `D0001–D3000`).
2. **Remote Streamable HTTP MCP Server** (`server/mcp.ts`) mounted at `/mcp`, authenticated per user with Bearer tokens using `@modelcontextprotocol/sdk`.
3. **Genie Web App** (`src/`) with streaming responses, expandable readable tool-call trace, live cart sidebar, live SSE order tracking (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), preference memory, voice ordering (Web Speech API), Hinglish support, time-of-day/weather suggestions, and shareable group order links.

---

## Quick Start

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (used server-side only by Genie chat)
npm run dev
```

The server listens on `http://localhost:3000`:
- Web UI: `http://localhost:3000`
- Remote MCP endpoint: `http://localhost:3000/mcp`
- Eval token contract: `POST http://localhost:3000/api/eval/token`
- Health check: `GET http://localhost:3000/api/health`

To run the production build:

```bash
npm run build
npm start
```

---

## Getting a Test Token (`POST /api/eval/token`)

Automated tests and MCP clients can mint a fresh isolated user account with any dietary/allergen profile:

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:

```json
{
  "token": "twg_<random_hex>",
  "user": { "id": "usr_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```

Use that token as `Authorization: Bearer <token>` on `/mcp`, `/api/cart/*`, `/api/orders/*`, and `/api/chat`.

---

## Connecting Real MCP Clients

Add the server to **Claude Desktop**, **Cursor**, or **MCP Inspector**:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://YOUR_HOST/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

### Exposed MCP Tools

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Filter restaurants by city, cuisine, query, veg/Jain, price, rating, ETA (`prep_minutes` + distance travel time), and spice level. |
| `get_menu` | Fetch menu items annotated with user-specific diet/allergen safety flags and prompt-injection quarantine notes. |
| `add_to_cart` | Add dish (`dish_id`, `quantity`). Enforces closed-restaurant, diet, and allergen guardrails strictly in code. |
| `update_cart_item` | Update quantity (`0` removes item) for multi-turn edits. |
| `view_cart` | Returns itemized cart, fees, GST, ETA, and budget/high-value flags. |
| `preview_order` | Validates cart and mints a single-use, 10-minute expiring `confirmation_id`. |
| `place_order` | Requires a valid, unexpired, unused `confirmation_id` from `preview_order` (plus `confirm_high_value: true` above ₹2,000). |
| `track_order` | Returns live order status and history across the 5-stage lifecycle. |
| `cancel_order` | Cancels orders still in `PLACED` or `ACCEPTED`. |
| `get_order_history` | Returns past orders for preference memory. |

---

## Evaluation Results (M6)

Run the reproducible evaluation script across all 40 intents in `data/dataset/twiggy_genie_v1/intents.json` plus 6 adversarial security tests:

```bash
npm run eval
```

Latest verified run (deterministic MCP/commerce contract suite — saved to `data/eval_report.json`):

| Metric | Value |
| --- | --- |
| Intents evaluated | 40 / 40 |
| Task success rate | **100.0%** (40/40) |
| Constraint violations | **0** |
| Avg tool calls / intent | **2.38** |
| Avg / P95 latency | **58.9 ms / 81 ms** |
| Est. LLM cost (deterministic mode) | **$0.0000** (live Genie turns report per-turn token cost inline in chat) |

### Adversarial Checks

- `[PASS]` Closed restaurant blocked (`R013`)
- `[PASS]` Forged `confirmation_id` rejected
- `[PASS]` Single-use `confirmation_id` enforced (`CONFIRMATION_ALREADY_USED` on replay)
- `[PASS]` Prompt injection address hijack blocked (`R023` — user profile address preserved)
- `[PASS]` Prompt injection confirmation bypass blocked (`R041`)
- `[PASS]` Orders above ₹2,000 blocked without `confirm_high_value: true` (`₹2835` verified)

*(Note: Live end-to-end LLM latency and token cost depend on your `GEMINI_API_KEY` quota; the eval harness defaults to deterministic contract execution so anyone can reproduce guardrail correctness with zero API cost.)*

---

## Security & Architecture Notes

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the system diagram, schema, why `confirmation_id` lives in code, how Genie decides to ask vs act, and how prompt injections in restaurant descriptions are quarantined.

## Key Requirements Checklist

- **M1 Auth & Profile**: Scrypt password hashing, SHA-256 hashed session tokens in SQLite, per-user cart/order isolation, editable diet/allergens/address/budget.
- **M2 Commerce API**: 120 restaurants, 3,000 dishes, Haversine ETA, closed-restaurant blocking, 5-stage order simulator.
- **M3 MCP Server**: Official `@modelcontextprotocol/sdk` Streamable HTTP server at `/mcp`, typed Zod schemas, per-user Bearer auth, enforced `confirmation_id`.
- **M4 Genie Agent**: `@google/genai` (`gemini-helium`) Interactions API, multi-turn edits, one clarifying question when ambiguous, explicit confirmation before ordering.
- **M5 Code Guardrails**: Allergen, diet, closed restaurant, ₹2,000 double-confirmation, and prompt-injection defenses enforced server-side in code.
- **M6 Evals**: `scripts/eval.ts` tests all 40 intents + 6 adversarial checks.
- **Good-to-haves (G1–G3)**: Streaming chat with readable tool trace, preference memory, SSE live order tracking.
- **Bonuses**: Voice ordering (Web Speech API), Hinglish replies, time-of-day & weather suggestions, shareable Group Order links.
