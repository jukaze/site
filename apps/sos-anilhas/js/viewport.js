(() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const root = document.documentElement;
  const target = params.get("hatch_target");

  if (target === "tv" || target === "charm") {
    root.dataset.hatchTarget = target;
  }

  const widget = params.get("hatch_view") === "widget";
  root.dataset.hatchView = widget ? "widget" : "app";

  if (widget) {
    root.dataset.hatchWidget = params.get("hatch_widget") || "default";
    root.dataset.hatchInstance = params.get("hatch_instance") || "";
    const sizes = ["small", "medium", "large", "watch", "watch_round"];
    root.dataset.hatchSize = sizes.includes(params.get("hatch_size"))
      ? params.get("hatch_size")
      : "small";

    const style = document.createElement("style");
    style.textContent =
      'html[data-hatch-view="widget"], html[data-hatch-view="widget"] body { background: transparent; }';
    document.head.prepend(style);
  }
})();
