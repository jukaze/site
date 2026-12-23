import { MAIN_WEIGHTS } from "../constants.js";
import { fmt, plainSide, plateClass, recommended, totalList } from "../calculator.js";

export function createWeightsList({ rowsEl, widgetRowsEl, stageEl }, { onSelect }) {
  rowsEl.innerHTML = "";
  widgetRowsEl.innerHTML = "";

  const rowButtons = MAIN_WEIGHTS.map((weight) => {
    const rec = recommended(weight);
    const totalMarkup = totalList(rec.side)
      .map((it) => `${it.n}× ${fmt(it.w)} kg`)
      .join(" + ");
    const miniMarkup = rec.side
      .map((w) => `<i class="${plateClass(w)}"></i>`)
      .join("");

    const row = document.createElement("button");
    row.type = "button";
    row.className = "row";
    row.innerHTML =
      `<span class="w">${weight} <span>kg</span></span>` +
      `<span class="desc">barra <strong>${rec.bar} kg</strong> · por lado <strong>${plainSide(rec.side)}</strong> · total ${totalMarkup}</span>` +
      `<span class="mini" aria-hidden="true">${miniMarkup}</span>`;

    row.addEventListener("click", () => {
      onSelect(weight);
      stageEl.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    rowsEl.appendChild(row);

    const wRow = document.createElement("div");
    wRow.className = "w-row";
    wRow.innerHTML = `<b>${weight} kg</b><span>barra ${rec.bar} · ${rec.side.map(fmt).join("+")}/lado</span>`;
    widgetRowsEl.appendChild(wRow);

    return row;
  });

  return {
    update(total) {
      rowButtons.forEach((row, idx) => {
        if (MAIN_WEIGHTS[idx] === total) {
          row.setAttribute("aria-current", "true");
        } else {
          row.removeAttribute("aria-current");
        }
      });
    }
  };
}
