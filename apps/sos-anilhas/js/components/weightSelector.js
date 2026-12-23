import { MAIN_WEIGHTS } from "../constants.js";

export function createWeightSelector(containerEl, onSelect) {
  containerEl.innerHTML = "";

  const buttons = MAIN_WEIGHTS.map((weight) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = `${weight}<small>kg</small>`;
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", `${weight} kg`);
    btn.addEventListener("click", () => onSelect(weight));
    containerEl.appendChild(btn);
    return btn;
  });

  return {
    update(total) {
      buttons.forEach((btn, idx) => {
        btn.setAttribute("aria-pressed", MAIN_WEIGHTS[idx] === total ? "true" : "false");
      });
    }
  };
}
