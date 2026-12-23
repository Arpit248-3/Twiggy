import type { PointerEvent } from "react";
function tilt(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  if (
    e.pointerType !== "mouse" ||
    document.documentElement.dataset.motion === "off"
  )
    return;
  const rect = el.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width;
  const y = (e.clientY - rect.top) / rect.height;
  const amount = el.classList.contains("dish") ? 7 : 14;
  el.style.setProperty("--turnX", (0.5 - y) * amount + "deg");
  el.style.setProperty("--turnY", (x - 0.5) * amount + "deg");
  el.style.setProperty("--spotX", x * 100 + "%");
  el.style.setProperty("--spotY", y * 100 + "%");
}
function untilt(e: PointerEvent<HTMLElement>) {
  ["--turnX", "--turnY", "--spotX", "--spotY"].forEach((k) =>
    e.currentTarget.style.removeProperty(k),
  );
}
export const tiltEvents = {
  onPointerMove: tilt,
  onPointerLeave: untilt,
  onPointerCancel: untilt,
};
