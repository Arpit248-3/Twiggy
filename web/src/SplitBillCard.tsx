import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { Check, CheckCircle2, Copy, QrCode, ReceiptText, ExternalLink } from "lucide-react";
import { api } from "./Shop";

export type SplitShare = {
  diner_name: string;
  dish_name: string;
  item_subtotal: number;
  delivery_share: number;
  gst_share: number;
  discount_share: number;
  exact_share: number;
  exact_share_paise: number;
  upi_uri: string | null;
};

export type SplitBill = {
  subtotal: number;
  delivery_fee: number;
  gst: number;
  discount: number;
  grand_total: number;
  grand_total_paise: number;
  sum_of_shares_paise: number;
  conservation_ok: boolean;
  shares: SplitShare[];
  whatsapp_text: string;
  upi_vpa: string | null;
  simulation_disclaimer: string;
};

type DinerInputItem = { diner_name: string; dish_name: string; price: number };

function LocalUpiQr({ uri, label }: { uri: string; label: string }) {
  const qr = QRCode.create(uri, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const margin = 2;
  const dim = count + margin * 2;
  const parts: string[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) {
        parts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
      }
    }
  }
  return (
    <svg
      className="upiQrSvg"
      viewBox={`0 0 ${dim} ${dim}`}
      width={116}
      height={116}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={dim} height={dim} fill="#ffffff" />
      <path d={parts.join("")} fill="#111111" />
    </svg>
  );
}

export function SplitBillCard({
  initialSplit,
  dinerItems,
  orderId,
}: {
  initialSplit?: SplitBill | null;
  dinerItems?: DinerInputItem[];
  orderId?: string;
}) {
  const [split, setSplit] = useState<SplitBill | null>(initialSplit ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [vpa, setVpa] = useState(initialSplit?.upi_vpa ?? "");
  const [payeeName, setPayeeName] = useState("Squad Host");
  const [deliveryFee, setDeliveryFee] = useState(
    initialSplit ? String(initialSplit.delivery_fee || 0) : "0",
  );
  const [gst, setGst] = useState(initialSplit ? String(initialSplit.gst || 0) : "0");
  const [discount, setDiscount] = useState(
    initialSplit ? String(initialSplit.discount || 0) : "0",
  );
  const [paidMap, setPaidMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialSplit) {
      setSplit(initialSplit);
      return;
    }
    if (!orderId && (!dinerItems || !dinerItems.length)) return;
    let live = true;
    setLoading(true);
    api<SplitBill>("squad/split-bill", {
      ...(orderId ? { order_id: orderId } : { diner_items: dinerItems }),
    })
      .then((res) => {
        if (live) {
          setSplit(res);
          setError("");
        }
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : "Unable to calculate split bill.");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [orderId, initialSplit]);

  async function recalculate(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const payload = {
        ...(orderId ? { order_id: orderId } : { diner_items: dinerItems || [] }),
        delivery_fee: Number(deliveryFee || 0),
        gst: Number(gst || 0),
        discount: Number(discount || 0),
        vpa: vpa.trim(),
        payee_name: payeeName.trim() || "Squad Host",
      };
      const res = await api<SplitBill>("squad/split-bill", payload);
      setSplit(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check UPI VPA format (e.g. handle@bank).");
    } finally {
      setLoading(false);
    }
  }

  async function copyWhatsApp() {
    if (!split) return;
    try {
      await navigator.clipboard.writeText(split.whatsapp_text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = split.whatsapp_text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  }

  if (loading && !split) return <small role="status">Calculating proportional split…</small>;
  if (!split) return error ? <p role="alert">{error}</p> : null;

  const paidCount = split.shares.filter((s, idx) => Boolean(paidMap[`${s.diner_name}:${idx}`])).length;

  return (
    <section className="splitBillCard" role="region" aria-label="Squad proportional split bill and UPI share">
      <div className="splitBillHead">
        <b>
          <ReceiptText size={15} aria-hidden="true" />
          Proportional Split Bill
        </b>
        <span className={`etaBandPill compact ${split.conservation_ok ? "safe" : "high_risk"}`}>
          <CheckCircle2 size={11} aria-hidden="true" />
          {split.conservation_ok
            ? `Sum matches ₹${split.grand_total.toFixed(2)}`
            : "Check totals"}
        </span>
      </div>

      <div className="splitSharesList">
        {split.shares.map((s, idx) => {
          const key = `${s.diner_name}:${idx}`;
          const isPaid = Boolean(paidMap[key]);
          return (
            <div key={key} className={`splitShareRow${isPaid ? " settled" : ""}`}>
              <div className="splitShareTop">
                <div>
                  <strong>{s.diner_name}</strong>
                  <small>
                    {s.dish_name} · Base ₹{s.item_subtotal.toFixed(2)}
                    {s.delivery_share > 0 ? ` + ₹${s.delivery_share.toFixed(2)} del` : ""}
                    {s.gst_share > 0 ? ` + ₹${s.gst_share.toFixed(2)} GST` : ""}
                    {s.discount_share > 0 ? ` - ₹${s.discount_share.toFixed(2)} disc` : ""}
                  </small>
                </div>
                <div className="splitShareRight">
                  <strong className="splitShareAmt">₹{s.exact_share.toFixed(2)}</strong>
                  <label className="paidCheckLabel">
                    <input
                      type="checkbox"
                      checked={isPaid}
                      aria-label={`Mark ${s.diner_name} paid`}
                      onChange={(ev) => setPaidMap((prev) => ({ ...prev, [key]: ev.target.checked }))}
                    />
                    Paid
                  </label>
                </div>
              </div>

              {s.upi_uri && (
                <div className="upiSharePanel">
                  <div className="upiQrBox">
                    <LocalUpiQr
                      uri={s.upi_uri}
                      label={`Local UPI QR for ${s.diner_name} paying ₹${s.exact_share.toFixed(2)} to ${split.upi_vpa}`}
                    />
                  </div>
                  <div className="upiShareInfo">
                    <small>
                      Payee VPA: <b>{split.upi_vpa}</b>
                    </small>
                    <small>Amount: ₹{s.exact_share.toFixed(2)} (INR)</small>
                    <a
                      className="chipBtn solid upiPayLink"
                      href={s.upi_uri}
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      Open UPI App
                    </a>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="splitActionRow">
        <button type="button" className="chipBtn" onClick={() => void copyWhatsApp()}>
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? "Copied WhatsApp Split" : "Copy WhatsApp Split"}
        </button>
        <small>
          Manual status: {paidCount}/{split.shares.length} paid
        </small>
      </div>

      <form className="splitRecalcForm" onSubmit={(e) => void recalculate(e)}>
        <div className="splitFeeRow">
          <label>
            Delivery ₹
            <input
              type="number"
              min={0}
              step="0.01"
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
            />
          </label>
          <label>
            GST ₹
            <input
              type="number"
              min={0}
              step="0.01"
              value={gst}
              onChange={(e) => setGst(e.target.value)}
            />
          </label>
          <label>
            Discount ₹
            <input
              type="number"
              min={0}
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </label>
        </div>
        <div className="splitUpiRow">
          <label>
            Host UPI ID (optional, local QR only)
            <input
              value={vpa}
              onChange={(e) => {
                setVpa(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. aarav@okicici"
              aria-invalid={Boolean(error)}
            />
          </label>
          <label>
            Payee Name
            <input
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              maxLength={60}
              placeholder="Squad Host"
            />
          </label>
        </div>
        {error && (
          <p className="splitFieldError" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="solid" disabled={loading}>
          <QrCode size={14} aria-hidden="true" />
          {loading ? "Generating…" : vpa.trim() ? "Generate UPI Links & Local QR" : "Recalculate Split"}
        </button>
      </form>
      <small>{split.simulation_disclaimer}</small>
    </section>
  );
}
