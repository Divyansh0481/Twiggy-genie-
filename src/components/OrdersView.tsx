import { CheckCircle2, Clock, FastForward, RotateCcw, XCircle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { CartSummary, OrderRecord, OrderStatus, UserProfile } from '../types';

const STAGES: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STAGE_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

interface OrdersViewProps {
  user: UserProfile | null;
  orders: OrderRecord[];
  onOrdersChange: (orders: OrderRecord[]) => void;
  onCartChange: (cart: CartSummary) => void;
  onOpenAuth: () => void;
  onSwitchToChat: () => void;
}

export function OrdersView({
  user,
  orders,
  onOrdersChange,
  onCartChange,
  onOpenAuth,
  onSwitchToChat,
}: OrdersViewProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-[#141413]">Live Order Tracking</h1>
        <p className="mt-2 text-sm text-stone-600">
          Sign in to track active orders in real time via SSE and reorder past favorites.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-6 rounded-lg bg-[#C84B11] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#A93D0B]"
        >
          Sign in to view orders
        </button>
      </div>
    );
  }

  const updateOne = (updated: OrderRecord) => {
    onOrdersChange(orders.map((o) => (o.id === updated.id ? updated : o)));
  };

  const handleAdvance = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    setMessage(null);
    try {
      const res = await api.advanceOrder(orderId);
      updateOne(res.order);
      setMessage(`Order ${orderId} moved to ${STAGE_LABELS[res.order.status]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not advance order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setError(null);
    setMessage(null);
    try {
      const res = await api.cancelOrder(orderId);
      updateOne(res.order);
      setMessage(`Order ${orderId} cancelled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReorder = async (order: OrderRecord) => {
    setBusyId(order.id);
    setError(null);
    setMessage(null);
    try {
      await api.clearCart();
      let lastCart: CartSummary | null = null;
      for (const item of order.items) {
        const res = await api.addToCart(item.dish_id, item.quantity, true);
        lastCart = res.cart;
      }
      if (lastCart) onCartChange(lastCart);
      onSwitchToChat();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder items.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6">
      <div className="border-b border-stone-200 pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#141413]">Orders</h1>
        <p className="mt-1 text-sm text-stone-600">
          Real-time lifecycle streamed via Server-Sent Events (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED).
        </p>
      </div>

      {message && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-medium text-stone-700">No orders placed yet</p>
          <p className="mt-1 text-xs text-stone-500">Order through Genie chat or any MCP client to see live tracking here.</p>
          <button
            type="button"
            onClick={onSwitchToChat}
            className="mt-4 rounded-lg bg-[#C84B11] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A93D0B]"
          >
            Open Genie Chat
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const stageIdx = STAGES.indexOf(order.status);
            const isCancelled = order.status === 'CANCELLED';
            const isDelivered = order.status === 'DELIVERED';
            const canCancel = order.status === 'PLACED' || order.status === 'ACCEPTED';

            return (
              <article key={order.id} className="rounded-2xl border border-stone-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-stone-500">
                      <span className="font-mono font-semibold text-[#141413]">{order.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(order.created_at).toLocaleString()}</span>
                    </div>
                    <h2 className="mt-1 font-display text-lg font-semibold text-[#141413]">
                      {order.restaurant_name}
                    </h2>
                    <p className="text-xs text-stone-500">Delivered to: {order.delivery_address}</p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-base font-bold tabular-nums text-[#141413]">
                      ₹{order.total}
                    </div>
                    <div
                      className={`mt-0.5 text-xs font-semibold ${
                        isCancelled
                          ? 'text-red-700'
                          : isDelivered
                          ? 'text-emerald-700'
                          : 'text-[#C84B11]'
                      }`}
                    >
                      {STAGE_LABELS[order.status]}
                      {!isCancelled && !isDelivered ? ` · ETA ~${order.eta_minutes} min` : ''}
                    </div>
                  </div>
                </div>

                {/* Progress Stepper */}
                {!isCancelled ? (
                  <div className="mt-5 grid grid-cols-5 gap-2">
                    {STAGES.map((stage, idx) => {
                      const done = idx <= stageIdx;
                      return (
                        <div key={stage} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              done ? 'bg-[#C84B11]' : 'bg-stone-200'
                            }`}
                          />
                          <div
                            className={`flex items-center gap-1 text-[11px] font-medium ${
                              done ? 'text-[#141413]' : 'text-stone-400'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="h-3 w-3 shrink-0 text-[#C84B11]" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" />
                            )}
                            <span className="truncate">{STAGE_LABELS[stage]}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    <XCircle className="h-4 w-4 shrink-0" />
                    Order was cancelled before preparation completed.
                  </div>
                )}

                {/* Items */}
                <div className="mt-4 space-y-1 border-t border-stone-100 pt-3 text-xs text-stone-700">
                  {order.items.map((it) => (
                    <div key={`${it.dish_id}-${it.added_by}`} className="flex justify-between">
                      <span>
                        {it.quantity}× {it.dish_name}
                      </span>
                      <span className="font-mono tabular-nums">₹{it.line_total}</span>
                    </div>
                  ))}
                  <div className="pt-1 font-mono text-[11px] text-stone-400">
                    Confirmation ID: {order.confirmation_id}
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {!isCancelled && !isDelivered && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleAdvance(order.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-stone-800 disabled:opacity-50"
                    >
                      <FastForward className="h-3.5 w-3.5" />
                      Simulate next stage
                    </button>
                  )}
                  {canCancel && (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleCancel(order.id)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      Cancel order
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => handleReorder(order)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reorder
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
