import { BARS, MIN_TOTAL, PLATES, STEP } from "./constants.js";

export function fmt(n) {
  return n % 1 === 0 ? String(n) : n.toFixed(1).replace(".", ",");
}

export function plateClass(w) {
  return "p" + String(w).replace(".", "_");
}

export function barAllowed(bar, total) {
  if (bar > total) return false;
  if (bar === 10 && total > 50) return false;
  if (bar === 15 && total > 100) return false;
  return true;
}

export function barBlockReason(bar, total) {
  if (bar === 10 && total > 50) return "a barra de 10 kg só vai até 50 kg";
  if (bar === 15 && total > 100) return "a barra de 15 kg só vai até 100 kg";
  if (bar > total) return `a barra de ${bar} kg é maior que o peso selecionado`;
  return "";
}

export function comboForSide(sideKg) {
  const amount = Math.round(sideKg * 2);
  const best = [[]];

  for (let a = 1; a <= amount; a++) {
    let winner = null;

    for (const w of PLATES) {
      const units = Math.round(w * 2);
      if (units > a || !best[a - units]) continue;

      const cand = [w, ...best[a - units]].sort((x, y) => y - x);
      if (!winner || cand.length < winner.length) {
        winner = cand;
        continue;
      }

      if (cand.length === winner.length) {
        for (let i = 0; i < cand.length; i++) {
          if (cand[i] !== winner[i]) {
            if (cand[i] > winner[i]) winner = cand;
            break;
          }
        }
      }
    }

    best[a] = winner;
  }

  return best[amount] || [];
}

export function mountFor(total, bar) {
  return { total, bar, side: comboForSide((total - bar) / 2) };
}

export function recommended(total) {
  let best = null;

  for (const bar of BARS) {
    if (!barAllowed(bar, total)) continue;
    if (bar === total && total !== MIN_TOTAL) continue;

    const mount = mountFor(total, bar);
    if (!best || mount.side.length < best.side.length) {
      best = mount;
      continue;
    }

    if (mount.side.length === best.side.length) {
      for (let i = 0; i < mount.side.length; i++) {
        if (mount.side[i] !== best.side[i]) {
          if (mount.side[i] > best.side[i]) best = mount;
          break;
        }
      }
    }
  }

  return best;
}

export function effectiveMount(total, manualBar) {
  if (manualBar === null) {
    const rec = recommended(total);
    return { ...rec, mode: "auto" };
  }

  if (barAllowed(manualBar, total)) {
    const mount = mountFor(total, manualBar);
    return { ...mount, mode: "manual" };
  }

  const sub = recommended(total);
  return { ...sub, mode: "forced" };
}

export function counts(list) {
  const c = {};
  for (const w of list) {
    c[w] = (c[w] || 0) + 1;
  }
  return c;
}

export function totalList(side) {
  const c = counts(side);
  return Object.keys(c)
    .map(Number)
    .sort((a, b) => b - a)
    .map((w) => ({ w, n: c[w] * 2 }));
}

export function sideText(side) {
  return side
    .map((w) => `<span class="pname ${plateClass(w)}">${fmt(w)}</span>`)
    .join('<span class="plus">+</span>');
}

export function plainSide(side) {
  return side.length ? `${side.map(fmt).join(" + ")} kg` : "sem anilhas";
}

export function plateCountText(n) {
  return n === 1 ? "1 anilha no total" : `${n} anilhas no total`;
}

function formatWeightList(list) {
  return list
    .map((it) => `<strong>${it.n > 1 ? `${it.n}× ` : ""}${fmt(it.w)} kg</strong>`)
    .join(" e ");
}

export function swapInfo(mount, manualBar) {
  if (mount.total === MIN_TOTAL) {
    return {
      from: "Peso mínimo:",
      rows: [
        {
          tag: "keep",
          label: "Mínimo",
          text: "<strong>barra de 10 kg</strong>, sem anilhas"
        }
      ]
    };
  }

  const prev = effectiveMount(mount.total - STEP, manualBar);
  const cPrev = counts(prev.side);
  const cNow = counts(mount.side);
  const weights = new Set([...Object.keys(cPrev), ...Object.keys(cNow)]);

  const out = [];
  const inn = [];
  const keep = [];

  Array.from(weights)
    .map(Number)
    .sort((a, b) => b - a)
    .forEach((w) => {
      const diff = (cNow[w] || 0) - (cPrev[w] || 0);
      if (diff < 0) out.push({ w, n: -diff });
      else if (diff > 0) inn.push({ w, n: diff });

      const shared = Math.min(cPrev[w] || 0, cNow[w] || 0);
      if (shared > 0) keep.push({ w, n: shared });
    });

  const rows = [];
  if (prev.bar !== mount.bar) {
    rows.push({
      tag: "bar-tag",
      label: "Barra",
      text: `troca a de <strong>${prev.bar} kg</strong> pela de <strong>${mount.bar} kg</strong>`
    });
  }
  if (out.length) {
    rows.push({ tag: "out", label: "Sai", text: `${formatWeightList(out)} por lado` });
  }
  if (inn.length) {
    rows.push({ tag: "in", label: "Entra", text: `${formatWeightList(inn)} por lado` });
  }
  if (keep.length) {
    rows.push({
      tag: "keep",
      label: "Fica",
      text: `${formatWeightList(keep)} por lado, sem mexer`
    });
  }
  if (!rows.length) {
    rows.push({ tag: "keep", label: "Fica", text: "mesma montagem por lado" });
  }

  return {
    from: `Vindo dos <strong>${fmt(prev.total)} kg</strong> (barra de ${prev.bar} kg · ${plainSide(prev.side)}${prev.side.length ? " por lado" : ""}):`,
    rows
  };
}
