import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Flame, History, Plus, Sparkles, Star } from "lucide-react";
import { api, tool, type Cart, type Shop } from "./Shop";
import { EtaBandBadge, type EtaBand } from "./EtaBadge";

export type BeatLastOrderUpgrade = {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  veg_type: string;
  price: number;
  eta_min: number;
  eta_band: EtaBand;
  rating: number;
  spice_level: number;
  price_delta: number;
  eta_delta: number;
  rating_delta: number;
  spice_delta: number;
  why_better: string;
};

export type BeatLastOrderResult = {
  has_history: boolean;
  message: string;
  last_order: {
    order_id: string;
    restaurant_id: string;
    restaurant_name: string;
    summary: string;
    items: { id: string; name: string; price: number; quantity: number }[];
    total_price: number;
    reference_price: number;
    eta_min: number;
    avg_spice: number;
    avg_rating: number;
    cuisine: string;
    diet: string;
  } | null;
  deltas_applied?: Record<string, unknown>;
  upgrades: BeatLastOrderUpgrade[];
};

export function BeatLastButton({
  shop,
  onResult,
  label = "Beat My Last Order",
}: {
  shop: Shop;
  onResult: (res: BeatLastOrderResult) => void;
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  return (
    <button
      type="button"
      className="beatLastBtn"
      disabled={loading || shop.busy || !shop.account}
      onClick={() => {
        setLoading(true);
        void shop
          .run(async () => {
            const res = await api<BeatLastOrderResult>("orders/beat-last", { query: "beat my last order" });
            onResult(res);
          })
          .finally(() => setLoading(false));
      }}
    >
      <Sparkles size={15} aria-hidden="true" />
      {loading ? "Comparing…" : label}
    </button>
  );
}

export function BeatLastCard({
  shop,
  data,
  onClose,
}: {
  shop: Shop;
  data: BeatLastOrderResult | null;
  onClose?: () => void;
}) {
  const [pendingSwitch, setPendingSwitch] = useState<BeatLastOrderUpgrade | null>(null);
  const [addedMsg, setAddedMsg] = useState("");

  if (!data) return null;

  async function addUpgrade(up: BeatLastOrderUpgrade, clearOtherKitchen = false) {
    setAddedMsg("");
    await shop.run(async () => {
      if (clearOtherKitchen && shop.cart?.lines.length) {
        const cleared = await tool<Cart>("edit_cart", {
          action: "clear",
          expected_version: shop.cart.version,
        });
        const nextCart = await tool<Cart>("add_to_cart", {
          dish_id: up.dish_id,
          quantity: 1,
          expected_version: cleared.version,
        });
        shop.setCart(nextCart);
      } else {
        const nextCart = await tool<Cart>("add_to_cart", {
          dish_id: up.dish_id,
          quantity: 1,
          expected_version: shop.cart?.version,
        });
        if (nextCart.code !== "OK") {
          throw new Error(nextCart.message);
        }
        shop.setCart(nextCart);
      }
      await shop.refresh();
      setPendingSwitch(null);
      setAddedMsg(`Added ${up.name} (${up.restaurant_name}) to your basket.`);
    });
  }

  function handleTapAdd(up: BeatLastOrderUpgrade) {
    const hasOtherKitchen = Boolean(
      shop.cart?.lines.length && shop.cart.restaurant_id && shop.cart.restaurant_id !== up.restaurant_id,
    );
    if (hasOtherKitchen) {
      setPendingSwitch(up);
      return;
    }
    void addUpgrade(up, false);
  }

  return (
    <article className="beatLastCard" role="region" aria-label="Beat My Last Order comparison">
      <div className="beatLastHead">
        <b>
          <History size={15} aria-hidden="true" />
          Beat My Last Order
        </b>
        {onClose && (
          <button type="button" className="chipBtn" onClick={onClose}>
            Hide
          </button>
        )}
      </div>

      {!data.has_history || !data.last_order ? (
        <div className="beatLastEmpty">
          <p>{data.message}</p>
          <button
            type="button"
            className="chipBtn"
            onClick={() => {
              shop.setPanel("");
              document.getElementById("explore")?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            Explore kitchens
          </button>
        </div>
      ) : (
        <div className="beatLastGrid">
          <div className="beatLastBaseline">
            <small className="beatTag">Last Order Baseline · #{data.last_order.order_id.slice(0, 8)}</small>
            <strong>{data.last_order.restaurant_name}</strong>
            <p className="beatSummary">{data.last_order.summary}</p>
            <div className="beatMetaChips">
              <span>₹{data.last_order.total_price}</span>
              <span>~{data.last_order.eta_min}m</span>
              <span>★ {data.last_order.avg_rating.toFixed(1)}</span>
              <span>Spice {data.last_order.avg_spice}/5</span>
            </div>
          </div>

          <div className="beatUpgradesCol">
            <small className="beatTag">Today’s Pareto Upgrades ({data.upgrades.length})</small>
            {data.upgrades.length === 0 ? (
              <p>{data.message}</p>
            ) : (
              data.upgrades.map((up) => (
                <div key={up.dish_id} className="beatUpgradeItem">
                  <div className="beatUpgradeTop">
                    <div>
                      <strong>{up.name}</strong>
                      <small>
                        {up.restaurant_name} · {up.cuisine} · ₹{up.price} ·{" "}
                        <Star size={11} fill="currentColor" aria-hidden="true" /> {up.rating.toFixed(1)} ·{" "}
                        <Flame size={11} aria-hidden="true" /> {up.spice_level}/5
                      </small>
                    </div>
                    <EtaBandBadge band={up.eta_band} compact />
                  </div>
                  <div className="beatDeltaPills">
                    {up.price_delta !== 0 && (
                      <span className={`beatDelta ${up.price_delta < 0 ? "good" : ""}`}>
                        {up.price_delta < 0 ? (
                          <ArrowDownRight size={12} aria-hidden="true" />
                        ) : (
                          <ArrowUpRight size={12} aria-hidden="true" />
                        )}
                        {up.price_delta < 0 ? `-₹${Math.abs(up.price_delta)}` : `+₹${up.price_delta}`}
                      </span>
                    )}
                    {up.eta_delta !== 0 && (
                      <span className={`beatDelta ${up.eta_delta < 0 ? "good" : ""}`}>
                        {up.eta_delta < 0 ? `${up.eta_delta}m faster` : `+${up.eta_delta}m`}
                      </span>
                    )}
                    {up.rating_delta !== 0 && (
                      <span className={`beatDelta ${up.rating_delta > 0 ? "good" : ""}`}>
                        {up.rating_delta > 0 ? `+${up.rating_delta.toFixed(1)}★` : `${up.rating_delta.toFixed(1)}★`}
                      </span>
                    )}
                    {up.spice_delta !== 0 && (
                      <span className="beatDelta">
                        {up.spice_delta < 0 ? `${up.spice_delta} spice` : `+${up.spice_delta} spice`}
                      </span>
                    )}
                  </div>
                  <small className="beatWhy">{up.why_better}</small>
                  {pendingSwitch?.dish_id === up.dish_id ? (
                    <div className="beatConfirmRow" role="status">
                      <small>Clear current kitchen items &amp; add {up.name}?</small>
                      <div className="pair" style={{ marginBlock: "4px 0" }}>
                        <button
                          type="button"
                          className="chipBtn solid"
                          disabled={shop.busy}
                          onClick={() => void addUpgrade(up, true)}
                        >
                          Clear &amp; Add ₹{up.price}
                        </button>
                        <button type="button" className="chipBtn" onClick={() => setPendingSwitch(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="solid beatAddBtn"
                      disabled={shop.busy}
                      onClick={() => handleTapAdd(up)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      Add Upgrade to Cart · ₹{up.price}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {addedMsg && (
        <div className="genieNotice" role="status">
          {addedMsg}{" "}
          <button type="button" className="chipBtn" onClick={() => shop.open("Cart")}>
            Open Cart
          </button>
        </div>
      )}
    </article>
  );
}
