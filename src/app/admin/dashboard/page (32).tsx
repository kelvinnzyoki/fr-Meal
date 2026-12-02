"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Protected } from "@/components/Protected";
import { api } from "@/lib/apiClient";
import { friendlyError } from "@/lib/auth";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { CardListSkeleton, DashboardStatsSkeleton, FormSkeleton } from "@/components/Skeletons";
import type { OrderStatus } from "@/types";

type Tab = "overview" | "orders" | "vendors" | "riders" | "zones" | "settings";

interface DashboardStats {
  customers: number;
  vendors: { approved: number; pending: number };
  riders: { approved: number; pending: number };
  ordersByStatus: Record<string, number>;
  revenue: { gross: number; platformCommission: number };
}

function OverviewTab() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  useEffect(() => {
    api.get<DashboardStats>("/admin/dashboard").then(setStats);
  }, []);
  if (!stats) return <DashboardStatsSkeleton />;

  const cards = [
    { label: "Customers", value: stats.customers },
    { label: "Approved vendors", value: stats.vendors.approved },
    { label: "Pending vendors", value: stats.vendors.pending },
    { label: "Approved riders", value: stats.riders.approved },
    { label: "Pending riders", value: stats.riders.pending },
    { label: "Gross order value", value: `KES ${stats.revenue.gross.toLocaleString()}` },
    { label: "Platform commission", value: `KES ${stats.revenue.platformCommission.toLocaleString()}` },
  ];

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
        {cards.map((c) => (
          <div key={c.label} className="bg-white border-2 border-ink/10 rounded-card p-4">
            <p className="text-xs text-stone font-semibold uppercase">{c.label}</p>
            <p className="font-display text-xl font-bold text-ink mt-1">{c.value}</p>
          </div>
        ))}
      </div>
      <div className="bg-white border-2 border-ink/10 rounded-card p-4">
        <h3 className="font-display font-bold text-ink mb-2">Orders by status</h3>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {Object.entries(stats.ordersByStatus).map(([status, count]) => (
            <div key={status} className="flex justify-between border-b border-ink/5 py-1">
              <span className="text-stone">{status.replace(/_/g, " ")}</span>
              <span className="font-semibold">{count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Statuses support can set by hand. PENDING_PAYMENT, PLACED and EXPIRED are
// payment/system-driven. ASSIGNED is left out too: an order only becomes
// assigned when a rider accepts it. Setting "Ready for pickup" is what lists
// the order for riders. (Matches the backend's allow-list.)
const ADMIN_SETTABLE_STATUSES: OrderStatus[] = [
  "ACCEPTED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "PICKED_UP",
  "DELIVERED",
  "CANCELLED",
  "REJECTED",
];

const STATUS_FILTERS: { label: string; value: OrderStatus | "" }[] = [
  { label: "All", value: "" },
  { label: "Placed", value: "PLACED" },
  { label: "Accepted", value: "ACCEPTED" },
  { label: "Preparing", value: "PREPARING" },
  { label: "Ready for pickup", value: "READY_FOR_PICKUP" },
  { label: "Assigned", value: "ASSIGNED" },
  { label: "Picked up", value: "PICKED_UP" },
  { label: "Delivered", value: "DELIVERED" },
  { label: "Cancelled", value: "CANCELLED" },
];

interface AdminOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
  vendor: { businessName: string };
  customer: { fullName: string; phone: string; email: string | null };
  receiptSentAt: string | null;
  items: { quantity: number; nameSnapshot: string }[];
  delivery: {
    status: string;
    riderId: string | null;
    rider: { user: { fullName: string; phone: string } } | null;
  } | null;
}

const FINISHED: OrderStatus[] = ["DELIVERED", "CANCELLED", "REJECTED", "EXPIRED"];

function OrdersTab() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [filter, setFilter] = useState<OrderStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function load() {
    setLoading(true);
    const qs = filter ? `?status=${filter}` : "";
    api
      .get<AdminOrder[]>(`/admin/orders${qs}`)
      .then(setOrders)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false));
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [filter]);

  async function sendReceipt(o: AdminOrder) {
    if (o.receiptSentAt && !window.confirm(`A receipt for ${o.orderNumber} was already emailed. Send it again?`)) return;
    setBusyId(o.id);
    setError("");
    setNotice("");
    try {
      const r = await api.post<{ to: string }>(`/admin/orders/${o.id}/send-receipt`, {});
      setNotice(`Receipt for ${o.orderNumber} sent to ${r.to}.`);
      load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId("");
    }
  }

  async function changeStatus(orderId: string, status: OrderStatus) {
    setBusyId(orderId);
    setError("");
    try {
      await api.patch(`/admin/orders/${orderId}/status`, { status });
      load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.label}
            onClick={() => setFilter(f.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${filter === f.value ? "bg-ink text-cream" : "bg-white border-2 border-ink/10 text-ink"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-chili text-sm mb-3">{error}</p>}
      {notice && <p className="text-sukuma text-sm mb-3">{notice}</p>}
      {loading ? (
        <CardListSkeleton count={4} rows={3} />
      ) : orders.length === 0 ? (
        <p className="text-stone">No orders match this filter.</p>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="bg-white border-2 border-ink/10 rounded-card p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="font-display font-bold text-ink">{o.orderNumber}</span>
                <OrderStatusBadge status={o.status} />
              </div>
              <p className="text-sm text-stone">{o.vendor.businessName} · {o.customer.fullName} ({o.customer.phone})</p>
              <ul className="text-sm text-stone mt-1 mb-2">
                {o.items.map((i, idx) => (
                  <li key={idx}>{i.quantity}× {i.nameSnapshot}</li>
                ))}
              </ul>
              <p className="text-sm font-semibold text-chili mb-2">KES {Number(o.total).toLocaleString()}</p>
              {o.delivery?.rider ? (
                <p className="text-sm font-semibold text-sukuma mb-3">
                  Rider assigned: {o.delivery.rider.user.fullName} ({o.delivery.rider.user.phone})
                </p>
              ) : o.status === "READY_FOR_PICKUP" ? (
                <p className="text-sm text-stone mb-3">Listed for riders — waiting for one to accept.</p>
              ) : (
                <div className="mb-3" />
              )}

              {o.status === "PENDING_PAYMENT" ? (
                <p className="text-xs text-stone italic">Awaiting payment — nothing to update yet.</p>
              ) : FINISHED.includes(o.status) ? (
                <div>
                  <p className="text-xs text-stone italic">This order is finished.</p>
                  {o.status === "DELIVERED" && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => sendReceipt(o)}
                        disabled={busyId === o.id || !o.customer.email}
                        className="bg-marigold text-ink font-bold px-4 py-1.5 rounded-card text-sm hover:bg-marigoldDark transition-colors disabled:opacity-60"
                      >
                        {busyId === o.id ? "Sending…" : o.receiptSentAt ? "Resend receipt" : "Send receipt"}
                      </button>
                      <span className="text-xs text-stone">
                        {!o.customer.email
                          ? "Customer has no email on file"
                          : o.receiptSentAt
                            ? `Last sent ${new Date(o.receiptSentAt).toLocaleString()} to ${o.customer.email}`
                            : `Will be emailed to ${o.customer.email}`}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-stone font-semibold">Set status:</span>
                  <select
                    value={o.status}
                    disabled={busyId === o.id}
                    onChange={(e) => changeStatus(o.id, e.target.value as OrderStatus)}
                    className="border-2 border-ink/10 rounded-card px-2 py-1.5 focus-ring disabled:opacity-60"
                  >
                    <option value={o.status} disabled>
                      {o.status.replace(/_/g, " ")} (current)
                    </option>
                    {ADMIN_SETTABLE_STATUSES.filter(
                      (s) =>
                        s !== o.status &&
                        !(o.delivery?.riderId && ["ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(s)) &&
                        !(!o.delivery?.riderId && ["PICKED_UP", "DELIVERED"].includes(s))
                    ).map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface PendingEntity {
  id: string;
  status: string;
  businessName?: string;
  vehicleType?: string;
  user: { fullName: string; phone: string };
}

function VendorsTab() {
  const [vendors, setVendors] = useState<PendingEntity[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  function load() {
    api
      .get<PendingEntity[]>("/admin/vendors")
      .then(setVendors)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function act(id: string, action: "approve" | "suspend") {
    try {
      await api.post(`/admin/vendors/${id}/${action}`);
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div>
      {error && <p className="text-chili text-sm mb-3">{error}</p>}
      {loading && <CardListSkeleton count={3} rows={1} />}
      <div className="space-y-2">
        {vendors.map((v) => (
          <div key={v.id} className="bg-white border-2 border-ink/10 rounded-card p-3 flex items-center justify-between">
            <div>
              <p className="font-semibold text-ink">{v.businessName}</p>
              <p className="text-sm text-stone">{v.user.fullName} · {v.user.phone} · {v.status}</p>
            </div>
            <div className="flex gap-2">
              {v.status !== "APPROVED" && (
                <button onClick={() => act(v.id, "approve")} className="bg-sukuma text-cream text-sm font-bold px-3 py-1.5 rounded-card">Approve</button>
              )}
              {v.status !== "SUSPENDED" && (
                <button onClick={() => act(v.id, "suspend")} className="bg-chili/10 text-chili text-sm font-bold px-3 py-1.5 rounded-card">Suspend</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RidersTab() {
  const [riders, setRiders] = useState<PendingEntity[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  function load() {
    api
      .get<PendingEntity[]>("/admin/riders")
      .then(setRiders)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function act(id: string, action: "approve" | "suspend") {
    try {
      await api.post(`/admin/riders/${id}/${action}`);
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div>
      {error && <p className="text-chili text-sm mb-3">{error}</p>}
      {loading && <CardListSkeleton count={3} rows={1} />}
      <div className="space-y-2">
        {riders.map((r) => (
          <div key={r.id} className="bg-white border-2 border-ink/10 rounded-card p-3 flex items-center justify-between">
            <div>
              <p className="font-semibold text-ink">{r.user.fullName}</p>
              <p className="text-sm text-stone">{r.user.phone} · {r.vehicleType} · {r.status}</p>
            </div>
            <div className="flex gap-2">
              {r.status !== "APPROVED" && (
                <button onClick={() => act(r.id, "approve")} className="bg-sukuma text-cream text-sm font-bold px-3 py-1.5 rounded-card">Approve</button>
              )}
              {r.status !== "SUSPENDED" && (
                <button onClick={() => act(r.id, "suspend")} className="bg-chili/10 text-chili text-sm font-bold px-3 py-1.5 rounded-card">Suspend</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface Zone {
  id: string;
  name: string;
  isFreeDelivery: boolean;
  deliveryFee: number;
  minOrderValue: number;
  isActive: boolean;
}

function ZonesTab() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [form, setForm] = useState({ name: "", isFreeDelivery: false, deliveryFee: "100", minOrderValue: "0", centerLat: "", centerLng: "", radiusKm: "3" });
  const [error, setError] = useState("");
  const [zonesLoading, setZonesLoading] = useState(true);

  function load() {
    api
      .get<Zone[]>("/zones")
      .then(setZones)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setZonesLoading(false));
  }
  useEffect(load, []);

  async function createZone() {
    if (!form.name) {
      setError("Zone name is required");
      return;
    }
    try {
      await api.post("/zones", {
        name: form.name,
        isFreeDelivery: form.isFreeDelivery,
        deliveryFee: Number(form.deliveryFee),
        minOrderValue: Number(form.minOrderValue),
        centerLat: form.centerLat ? Number(form.centerLat) : undefined,
        centerLng: form.centerLng ? Number(form.centerLng) : undefined,
        radiusKm: form.radiusKm ? Number(form.radiusKm) : undefined,
      });
      setForm((f) => ({ ...f, name: "" }));
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div>
      {error && <p className="text-chili text-sm mb-3">{error}</p>}
      {zonesLoading && (
        <div className="mb-6">
          <CardListSkeleton count={2} rows={1} />
        </div>
      )}
      <div className="space-y-2 mb-6">
        {zones.map((z) => (
          <div key={z.id} className="bg-white border-2 border-ink/10 rounded-card p-3">
            <p className="font-semibold text-ink">{z.name} {!z.isActive && <span className="text-chili text-xs">(inactive)</span>}</p>
            <p className="text-sm text-stone">
              {z.isFreeDelivery ? "Free delivery" : `KES ${Number(z.deliveryFee).toLocaleString()} delivery fee`} · Min order KES {Number(z.minOrderValue).toLocaleString()}
            </p>
          </div>
        ))}
      </div>
      <div className="bg-white border-2 border-ink/10 rounded-card p-4">
        <h3 className="font-display font-bold text-ink mb-3">Add a delivery zone</h3>
        <div className="space-y-2">
          <input placeholder="Zone name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={form.isFreeDelivery} onChange={(e) => setForm((f) => ({ ...f, isFreeDelivery: e.target.checked }))} />
            Free delivery in this zone
          </label>
          {!form.isFreeDelivery && (
            <input placeholder="Delivery fee (KES)" type="number" value={form.deliveryFee} onChange={(e) => setForm((f) => ({ ...f, deliveryFee: e.target.value }))} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
          )}
          <input placeholder="Minimum order value (KES)" type="number" value={form.minOrderValue} onChange={(e) => setForm((f) => ({ ...f, minOrderValue: e.target.value }))} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input placeholder="Center lat" value={form.centerLat} onChange={(e) => setForm((f) => ({ ...f, centerLat: e.target.value }))} className="border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
            <input placeholder="Center lng" value={form.centerLng} onChange={(e) => setForm((f) => ({ ...f, centerLng: e.target.value }))} className="border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
            <input placeholder="Radius (km)" value={form.radiusKm} onChange={(e) => setForm((f) => ({ ...f, radiusKm: e.target.value }))} className="border-2 border-ink/10 rounded-card px-3 py-2 focus-ring" />
          </div>
          <button onClick={createZone} className="bg-marigold text-ink font-bold px-4 py-2 rounded-card hover:bg-marigoldDark transition-colors">Add zone</button>
        </div>
      </div>
    </div>
  );
}

function SettingsTab() {
  const [settings, setSettings] = useState<{ defaultCommissionRate: number; defaultDeliveryFee: number; defaultMinOrderValue: number; paymentTimeoutMinutes: number } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get<typeof settings>("/admin/settings").then((s) => setSettings(s));
  }, []);

  async function save() {
    if (!settings) return;
    await api.patch("/admin/settings", settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!settings) return <FormSkeleton fields={4} />;

  return (
    <div className="bg-white border-2 border-ink/10 rounded-card p-4 max-w-sm space-y-3">
      <label className="block text-sm font-semibold text-ink">
        Default commission rate (%)
        <input type="number" value={settings.defaultCommissionRate} onChange={(e) => setSettings({ ...settings, defaultCommissionRate: Number(e.target.value) })} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 mt-1 focus-ring" />
      </label>
      <label className="block text-sm font-semibold text-ink">
        Default delivery fee (KES)
        <input type="number" value={settings.defaultDeliveryFee} onChange={(e) => setSettings({ ...settings, defaultDeliveryFee: Number(e.target.value) })} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 mt-1 focus-ring" />
      </label>
      <label className="block text-sm font-semibold text-ink">
        Default minimum order (KES)
        <input type="number" value={settings.defaultMinOrderValue} onChange={(e) => setSettings({ ...settings, defaultMinOrderValue: Number(e.target.value) })} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 mt-1 focus-ring" />
      </label>
      <label className="block text-sm font-semibold text-ink">
        Payment timeout (minutes)
        <input type="number" value={settings.paymentTimeoutMinutes} onChange={(e) => setSettings({ ...settings, paymentTimeoutMinutes: Number(e.target.value) })} className="w-full border-2 border-ink/10 rounded-card px-3 py-2 mt-1 focus-ring" />
      </label>
      <button onClick={save} className="bg-marigold text-ink font-bold px-4 py-2 rounded-card hover:bg-marigoldDark transition-colors">Save settings</button>
      {saved && <p className="text-sukuma text-sm font-semibold">Saved!</p>}
    </div>
  );
}

function KitchenSwitch() {
  const [isOpen, setIsOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<{ isOpen: boolean }>("/kitchen/status")
      .then((s) => setIsOpen(s.isOpen))
      .catch((err) => setError(friendlyError(err)));
  }, []);

  async function toggle() {
    if (isOpen === null) return;
    const next = !isOpen;
    if (!next && !window.confirm("Close the kitchen? Customers won't be able to place new orders until you reopen it.")) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.patch<{ isOpen: boolean }>("/admin/kitchen", { isOpen: next });
      setIsOpen(r.isOpen);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`mb-6 rounded-card border-2 p-4 ${isOpen === false ? "border-chili/40 bg-chili/5" : "border-ink/10 bg-white"}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase text-stone">Kitchen</p>
          <p className={`font-display text-xl font-bold ${isOpen === null ? "text-stone" : isOpen ? "text-sukuma" : "text-chili"}`}>
            {isOpen === null ? "Loading…" : isOpen ? "Open — taking orders" : "Closed — orders blocked"}
          </p>
        </div>
        <button
          onClick={toggle}
          disabled={busy || isOpen === null}
          className={`rounded-card px-4 py-2 text-sm font-bold transition-colors disabled:opacity-60 ${
            isOpen ? "bg-chili text-cream" : "bg-sukuma text-cream"
          }`}
        >
          {busy ? "Saving…" : isOpen ? "Close kitchen" : "Open kitchen"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-chili">{error}</p>}
    </div>
  );
}

function AdminDashboardContent() {
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold text-ink mb-6">Admin dashboard</h1>
      <KitchenSwitch />
      <div className="flex flex-wrap gap-2 mb-6">
        {(["overview", "orders", "vendors", "riders", "zones", "settings"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full text-sm font-semibold capitalize ${tab === t ? "bg-ink text-cream" : "bg-white border-2 border-ink/10 text-ink"}`}>
            {t}
          </button>
        ))}
        <Link
          href="/admin/food-images"
          className="px-4 py-2 rounded-full text-sm font-semibold bg-white border-2 border-ink/10 text-ink hover:border-marigold transition-colors"
        >
          Food images
        </Link>
        <Link
          href="/admin/menu"
          className="px-4 py-2 rounded-full text-sm font-semibold bg-white border-2 border-ink/10 text-ink hover:border-marigold transition-colors"
        >
          Menu &amp; prices
        </Link>
      </div>
      {tab === "overview" && <OverviewTab />}
      {tab === "orders" && <OrdersTab />}
      {tab === "vendors" && <VendorsTab />}
      {tab === "riders" && <RidersTab />}
      {tab === "zones" && <ZonesTab />}
      {tab === "settings" && <SettingsTab />}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Protected role="ADMIN">
      <AdminDashboardContent />
    </Protected>
  );
}
