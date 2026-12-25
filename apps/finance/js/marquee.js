import { state } from "./state.js";

function ensureKpiMarqueeTrack(el, enable) {
  const existingTrack = el.querySelector(":scope > .card-marquee-track");
  if (el.dataset.minimaLabel) {
    if (!el.dataset.fullLabel) {
      el.dataset.fullLabel = (existingTrack ? existingTrack.textContent : el.textContent).trim();
    }
    const targetText = enable ? el.dataset.minimaLabel : el.dataset.fullLabel;
    if (existingTrack && enable) {
      if (existingTrack.textContent !== targetText) {
        existingTrack.textContent = targetText;
      }
    } else {
      el.textContent = targetText;
    }
  } else if (!enable && existingTrack) {
    el.textContent = existingTrack.textContent;
  }

  if (!enable) {
    el.classList.remove("card-marquee-viewport", "is-overflowing");
    el.style.removeProperty("--card-marquee-shift");
    el.style.removeProperty("--card-marquee-duration");
    return;
  }

  el.classList.add("card-marquee-viewport");
  if (!el.querySelector(":scope > .card-marquee-track")) {
    const text = el.textContent;
    el.textContent = "";
    const span = document.createElement("span");
    span.className = "card-marquee-track";
    span.textContent = text;
    el.appendChild(span);
  }
}

export function updateCardMarquees() {
  if (state.marqueeFrame) {
    cancelAnimationFrame(state.marqueeFrame);
  }
  state.marqueeFrame = requestAnimationFrame(() => {
    state.marqueeFrame = null;
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 720;
    const isMinima = state.viewMode === "minima";
    const useCompactKpi = isMinima || isMobile;

    document.querySelectorAll(".kpi-card .kpi-label, .kpi-card .kpi-value").forEach((el) => {
      ensureKpiMarqueeTrack(el, useCompactKpi);
    });

    const viewports = document.querySelectorAll(".cc-wallet-card .card-marquee-viewport, .kpi-card .card-marquee-viewport");
    viewports.forEach((vp) => {
      const track = vp.querySelector(":scope > .card-marquee-track");
      if (!track) return;

      vp.classList.remove("is-overflowing");
      vp.style.removeProperty("--card-marquee-shift");
      vp.style.removeProperty("--card-marquee-duration");

      const isWallet = vp.closest(".cc-wallet-card") !== null;
      if (isWallet && !isMinima) return;
      if (!isWallet && !useCompactKpi) return;
      if (vp.clientWidth === 0) return;
      const overflow = track.scrollWidth - vp.clientWidth;
      if (overflow > 2) {
        const shift = Math.ceil(overflow + 8);
        const duration = Math.max(3.5, Math.min(10, shift / 24)).toFixed(2);
        vp.style.setProperty("--card-marquee-shift", `-${shift}px`);
        vp.style.setProperty("--card-marquee-duration", `${duration}s`);
        vp.classList.add("is-overflowing");
      }
    });

    const tableViewports = document.querySelectorAll(".table-marquee-viewport");
    tableViewports.forEach((vp) => {
      const track = vp.querySelector(":scope > .table-marquee-track");
      if (!track) return;

      vp.classList.remove("is-overflowing");
      vp.style.removeProperty("--card-marquee-shift");
      vp.style.removeProperty("--card-marquee-duration");

      if (vp.clientWidth === 0) return;
      const overflow = track.scrollWidth - vp.clientWidth;
      if (overflow > 2) {
        const shift = Math.ceil(overflow + 8);
        const duration = Math.max(3.5, Math.min(10, shift / 24)).toFixed(2);
        vp.style.setProperty("--card-marquee-shift", `-${shift}px`);
        vp.style.setProperty("--card-marquee-duration", `${duration}s`);
        vp.classList.add("is-overflowing");
      }
    });
  });
}
