import { MAX_TOTAL, MIN_TOTAL, STEP } from "../constants.js";
import { fmt, sideText } from "../calculator.js";
import { drawBarbell } from "./barbellSvg.js";

export function createStagePanel(
  { totalNumEl, formulaEl, midPillEl, perSideEl, barbellEl, prevBtnEl, nextBtnEl },
  { onStep }
) {
  prevBtnEl.addEventListener("click", () => onStep(-STEP));
  nextBtnEl.addEventListener("click", () => onStep(STEP));

  return {
    update({ total, mount }) {
      const sideSum = mount.side.reduce((acc, w) => acc + w, 0);

      totalNumEl.innerHTML = `${fmt(total)}<span>kg</span>`;
      formulaEl.innerHTML = mount.side.length
        ? `barra <strong>${mount.bar} kg</strong> + <strong>${fmt(sideSum)} kg</strong> de cada lado`
        : `só a barra de <strong>${mount.bar} kg</strong>, sem anilhas`;

      const pillText =
        total > 100
          ? total % 10 !== 0
            ? "acima dos 100 kg · peso intermediário, só pelos −/+"
            : "acima dos 100 kg · só pelos −/+"
          : total % 10 !== 0
            ? "peso intermediário · −/+ de 5 em 5"
            : "";

      midPillEl.textContent = pillText;
      midPillEl.className = pillText ? "mid-pill on" : "mid-pill";

      perSideEl.innerHTML = mount.side.length
        ? `Por lado: <strong>${sideText(mount.side)} kg</strong>`
        : "Por lado: <strong>sem anilhas</strong>";

      drawBarbell(barbellEl, mount);

      prevBtnEl.disabled = total <= MIN_TOTAL;
      nextBtnEl.disabled = total >= MAX_TOTAL;

      prevBtnEl.setAttribute(
        "aria-label",
        prevBtnEl.disabled
          ? `Peso mínimo, ${MIN_TOTAL} kg`
          : `Diminuir ${STEP} kg, para ${fmt(total - STEP)} kg`
      );
      nextBtnEl.setAttribute(
        "aria-label",
        nextBtnEl.disabled
          ? `Peso máximo, ${MAX_TOTAL} kg`
          : `Aumentar ${STEP} kg, para ${fmt(total + STEP)} kg`
      );
    }
  };
}
