import { MAX_TOTAL, MIN_TOTAL } from "../constants.js";
import {
  barBlockReason,
  fmt,
  plainSide,
  plateClass,
  plateCountText,
  swapInfo,
  totalList
} from "../calculator.js";

export function createInfoPanels({ mountEl, mountNoteEl, swapFromEl, swapEl }) {
  return {
    update({ total, manualBar, mount, recommendedMount }) {
      const platesMarkup = totalList(mount.side)
        .map(
          (it) =>
            `<span class="chip"><i class="dot ${plateClass(it.w)}"></i>${it.n}× ${fmt(it.w)} kg</span>`
        )
        .join("");

      mountEl.innerHTML =
        platesMarkup +
        `<span class="chip"><i class="dot bar-dot"></i>barra ${mount.bar} kg</span>`;

      if (total === MAX_TOTAL) {
        mountNoteEl.innerHTML = `Peso máximo da faixa, na barra de 20 kg (${plateCountText(mount.side.length * 2)}).`;
      } else if (total === MIN_TOTAL) {
        mountNoteEl.innerHTML =
          "Peso mínimo: a <strong>barra de 10 kg</strong>, sem anilhas.";
      } else if (mount.mode === "auto") {
        mountNoteEl.innerHTML = `Montagem com o <strong>mínimo de anilhas</strong> (${plateCountText(mount.side.length * 2)}), priorizando as maiores — por isso a barra acompanha o peso, dentro dos limites de cada barra.`;
      } else if (mount.mode === "manual") {
        mountNoteEl.innerHTML = `Barra de <strong>${mount.bar} kg</strong> travada manualmente (${plateCountText(mount.side.length * 2)}): trocar o peso não troca a barra. A automática para <strong>${fmt(total)} kg</strong> seria a de <strong>${recommendedMount.bar} kg</strong>, com ${plainSide(recommendedMount.side)}${recommendedMount.side.length ? " por lado" : ""} (${plateCountText(recommendedMount.side.length * 2)}).`;
      } else {
        mountNoteEl.innerHTML = `Sua barra manual de <strong>${manualBar} kg</strong> está guardada: ${barBlockReason(manualBar, total)}. Neste peso entra a de <strong>${mount.bar} kg</strong> (${plateCountText(mount.side.length * 2)}); ao voltar para a faixa permitida, a sua barra retorna sozinha.`;
      }

      const sw = swapInfo(mount, manualBar);
      swapFromEl.innerHTML = sw.from;
      swapEl.innerHTML = sw.rows
        .map(
          (r) =>
            `<div class="swap-row"><span class="tag ${r.tag}">${r.label}</span><span>${r.text}</span></div>`
        )
        .join("");
    }
  };
}
