import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { Check, CheckCircle2, Copy, QrCode, ReceiptText, ExternalLink } from "lucide-react";
import { api } from "./Shop";
import { tr, useT } from "./i18n";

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
  const t = useT();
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
        if (live) setError(e instanceof Error ? e.message : tr("split.calc_failed", "Unable to calculate split bill."));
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
      setError(err instanceof Error ? err.message : tr("split.vpa_format", "Check UPI VPA format (e.g. handle@bank)."));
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

  if (loading && !split) return <small role="status">{t("split.calculating", "Calculating proportional split…")}</small>;
  if (!split) return error ? <p role="alert">{error}</p> : null;

  const paidCount = split.shares.filter((s, idx) => Boolean(paidMap[`${s.diner_name}:${idx}`])).length;

  return (
    <section className="splitBillCard" role="region" aria-label={t("split.aria", "Squad proportional split bill and UPI share")}>
      <div className="splitBillHead">
        <b>
          <ReceiptText size={15} aria-hidden="true" />
          {t("split.title", "Proportional Split Bill")}
        </b>
        <span className={`etaBandPill compact ${split.conservation_ok ? "safe" : "high_risk"}`}>
          <CheckCircle2 size={11} aria-hidden="true" />
          {split.conservation_ok
            ? t("split.sum_ok", "Sum matches ₹{total}", { total: split.grand_total.toFixed(2) })
            : t("split.check_totals", "Check totals")}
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
                    {s.dish_name} · {t("split.base", "Base ₹{amount}", { amount: s.item_subtotal.toFixed(2) })}
                    {s.delivery_share > 0 ? " " + t("split.del", "+ ₹{amount} del", { amount: s.delivery_share.toFixed(2) }) : ""}
                    {s.gst_share > 0 ? " " + t("split.gst", "+ ₹{amount} GST", { amount: s.gst_share.toFixed(2) }) : ""}
                    {s.discount_share > 0 ? " " + t("split.disc", "- ₹{amount} disc", { amount: s.discount_share.toFixed(2) }) : ""}
                  </small>
                </div>
                <div className="splitShareRight">
                  <strong className="splitShareAmt">₹{s.exact_share.toFixed(2)}</strong>
                  <label className="paidCheckLabel">
                    <input
                      type="checkbox"
                      checked={isPaid}
                      aria-label={t("split.mark_paid_aria", "Mark {name} paid", { name: s.diner_name })}
                      onChange={(ev) => setPaidMap((prev) => ({ ...prev, [key]: ev.target.checked }))}
                    />
                    {t("split.paid", "Paid")}
                  </label>
                </div>
              </div>

              {s.upi_uri && (
                <div className="upiSharePanel">
                  <div className="upiQrBox">
                    <LocalUpiQr
                      uri={s.upi_uri}
                      label={t("split.qr_label", "Local UPI QR for {name} paying ₹{amount} to {vpa}", { name: s.diner_name, amount: s.exact_share.toFixed(2), vpa: split.upi_vpa ?? "" })}
                    />
                  </div>
                  <div className="upiShareInfo">
                    <small>
                      {t("split.payee_vpa", "Payee VPA:")} <b>{split.upi_vpa}</b>
                    </small>
                    <small>{t("split.amount", "Amount: ₹{amount} (INR)", { amount: s.exact_share.toFixed(2) })}</small>
                    <a
                      className="chipBtn solid upiPayLink"
                      href={s.upi_uri}
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      {t("split.open_upi", "Open UPI App")}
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
          {copied ? t("split.copied", "Copied WhatsApp Split") : t("split.copy", "Copy WhatsApp Split")}
        </button>
        <small>
          {t("split.manual_status", "Manual status: {paid}/{total} paid", { paid: paidCount, total: split.shares.length })}
        </small>
      </div>

      <form className="splitRecalcForm" onSubmit={(e) => void recalculate(e)}>
        <div className="splitFeeRow">
          <label>
            {t("split.delivery", "Delivery ₹")}
            <input
              type="number"
              min={0}
              step="0.01"
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
            />
          </label>
          <label>
            {t("split.gst_label", "GST ₹")}
            <input
              type="number"
              min={0}
              step="0.01"
              value={gst}
              onChange={(e) => setGst(e.target.value)}
            />
          </label>
          <label>
            {t("split.discount", "Discount ₹")}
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
            {t("split.host_upi", "Host UPI ID (optional, local QR only)")}
            <input
              value={vpa}
              onChange={(e) => {
                setVpa(e.target.value);
                if (error) setError("");
              }}
              placeholder={t("split.upi_placeholder", "e.g. aarav@okicici")}
              aria-invalid={Boolean(error)}
            />
          </label>
          <label>
            {t("split.payee_name", "Payee Name")}
            <input
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              maxLength={60}
              placeholder={t("split.host", "Squad Host")}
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
          {loading ? t("split.generating", "Generating…") : vpa.trim() ? t("split.generate", "Generate UPI Links & Local QR") : t("split.recalculate", "Recalculate Split")}
        </button>
      </form>
      <small>{split.simulation_disclaimer}</small>
    </section>
  );
}
