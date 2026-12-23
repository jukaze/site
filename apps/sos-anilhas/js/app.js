import { MAX_TOTAL, MIN_TOTAL, STEP } from "./constants.js";
import { barAllowed, effectiveMount, recommended } from "./calculator.js";
import { loadState, saveState } from "./storage.js";
import { initPwa } from "./pwa.js";
import { createWeightSelector } from "./components/weightSelector.js";
import { createBarSelector } from "./components/barSelector.js";
import { createStagePanel } from "./components/stagePanel.js";
import { createInfoPanels } from "./components/infoPanels.js";
import { createWeightsList } from "./components/weightsList.js";

const state = loadState();

function selectTotal(nextTotal) {
  state.total = Math.max(MIN_TOTAL, Math.min(MAX_TOTAL, nextTotal));
  saveState(state);
  render();
}

function selectBar(bar) {
  if (!barAllowed(bar, state.total)) return;
  state.manualBar = bar;
  saveState(state);
  render();
}

function selectAutoBar() {
  state.manualBar = null;
  saveState(state);
  render();
}

const weightSelector = createWeightSelector(
  document.getElementById("selector"),
  selectTotal
);

const barSelector = createBarSelector(
  {
    segEl: document.getElementById("barSeg"),
    modeEl: document.getElementById("barMode"),
    autoBtnEl: document.getElementById("autoBtn")
  },
  { onSelectBar: selectBar, onSelectAuto: selectAutoBar }
);

const stagePanel = createStagePanel(
  {
    totalNumEl: document.getElementById("totalNum"),
    formulaEl: document.getElementById("formula"),
    midPillEl: document.getElementById("midPill"),
    perSideEl: document.getElementById("perSide"),
    barbellEl: document.getElementById("barbell"),
    prevBtnEl: document.getElementById("prev"),
    nextBtnEl: document.getElementById("next")
  },
  { onStep: (delta) => selectTotal(state.total + delta) }
);

const infoPanels = createInfoPanels({
  mountEl: document.getElementById("mount"),
  mountNoteEl: document.getElementById("mountNote"),
  swapFromEl: document.getElementById("swapFrom"),
  swapEl: document.getElementById("swap")
});

const weightsList = createWeightsList(
  {
    rowsEl: document.getElementById("rows"),
    widgetRowsEl: document.getElementById("widgetRows"),
    stageEl: document.querySelector(".stage")
  },
  { onSelect: selectTotal }
);

function render() {
  const mount = effectiveMount(state.total, state.manualBar);
  const recommendedMount = recommended(state.total);
  const viewData = {
    total: state.total,
    manualBar: state.manualBar,
    mount,
    recommendedMount
  };

  weightSelector.update(state.total);
  barSelector.update(viewData);
  stagePanel.update(viewData);
  infoPanels.update(viewData);
  weightsList.update(state.total);
}

document.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") selectTotal(state.total + STEP);
  else if (event.key === "ArrowLeft") selectTotal(state.total - STEP);
});

initPwa({ installBtn: document.getElementById("installBtn") });
render();
