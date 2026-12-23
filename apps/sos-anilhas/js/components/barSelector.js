import { BARS } from "../constants.js";
import { barAllowed, barBlockReason, fmt } from "../calculator.js";

export function createBarSelector({ segEl, modeEl, autoBtnEl }, { onSelectBar, onSelectAuto }) {
  segEl.innerHTML = "";

  const buttons = BARS.map((bar) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.innerHTML = `${bar} kg<small></small>`;
    btn.setAttribute("aria-pressed", "false");
    btn.addEventListener("click", () => onSelectBar(bar));
    segEl.appendChild(btn);
    return btn;
  });

  autoBtnEl.addEventListener("click", onSelectAuto);

  return {
    update({ total, manualBar, mount, recommendedMount }) {
      buttons.forEach((btn, idx) => {
        const bar = BARS[idx];
        const allowed = barAllowed(bar, total);
        const isManual = manualBar === bar;

        btn.setAttribute("aria-pressed", bar === mount.bar ? "true" : "false");
        btn.disabled = !allowed;
        btn.className = isManual && !allowed ? "guardada" : "";

        let small = "";
        if (isManual && !allowed) small = "guardada";
        else if (bar === 10 && total > 50) small = "até 50 kg";
        else if (bar === 15 && total > 100) small = "até 100 kg";
        else if (isManual) small = "manual";
        else if (mount.mode === "auto" && bar === recommendedMount.bar) small = "recomendada";
        else if (bar === mount.bar) small = "em uso";

        btn.querySelector("small").textContent = small;
        btn.setAttribute(
          "aria-label",
          `Barra de ${bar} kg` +
            (isManual && !allowed
              ? `, sua barra manual guardada, ${barBlockReason(bar, total)}`
              : "") +
            (isManual && allowed ? ", travada manualmente" : "") +
            (!isManual && mount.mode === "auto" && bar === recommendedMount.bar
              ? `, recomendada para ${fmt(total)} kg`
              : "") +
            (!allowed && !isManual ? `, indisponível: ${barBlockReason(bar, total)}` : "")
        );
      });

      if (mount.mode === "auto") {
        modeEl.innerHTML =
          "<strong>Automática:</strong> acompanha o peso para usar anilhas maiores com o mínimo de peças, respeitando os limites — 10 kg até 50 kg, 15 kg até 100 kg e, acima de 100 kg, só 20 kg. Toque numa barra para travá-la manualmente.";
      } else if (mount.mode === "manual") {
        const limitNote =
          manualBar === 10
            ? " Acima de 50 kg ela é substituída temporariamente e volta sozinha ao retornar."
            : manualBar === 15
              ? " Acima de 100 kg entra a de 20 kg temporariamente, e a sua volta sozinha ao retornar."
              : "";
        modeEl.innerHTML = `<strong>Manual:</strong> barra de <strong>${manualBar} kg</strong> travada — apertar −/+ ou trocar o peso não muda a barra.${limitNote}`;
      } else {
        modeEl.innerHTML = `<strong>Manual guardada:</strong> você travou a barra de <strong>${manualBar} kg</strong>, mas ${barBlockReason(manualBar, total)}. Neste peso está a de <strong>${mount.bar} kg</strong>; ao voltar para a faixa permitida, a sua retorna sozinha.`;
      }

      autoBtnEl.hidden = manualBar === null;
    }
  };
}
