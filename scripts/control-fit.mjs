// The SWADE HUD renders the sidebar effects panel and integrates Better Effects into it.
const PANELS = "#swade-hud-effects-panel, #sidebar > #sidebar-content, #sidebar #sidebar-tabs > menu";
const CLEARANCE = 6;

export function fitControls(root, scroll) {
  const host = root.parentElement;
  const area = host.getBoundingClientRect();
  if (!area.width || !host.offsetWidth) return false;

  const scale = area.width / host.offsetWidth;
  const next = root.querySelector(".scc-nav.next").getBoundingClientRect();
  const previous = root.querySelector(".scc-nav.previous")?.getBoundingClientRect();
  const controlsWidth = next.width + (previous?.width ?? 0);
  const track = scroll.firstElementChild;
  const centerMin = parseFloat(getComputedStyle(scroll.parentElement).minWidth) * scale;
  const fullWidth = Math.min(area.width, controlsWidth + Math.max(centerMin, track.getBoundingClientRect().width));
  const portraitWidth = track.querySelector(".scc-portrait")?.offsetWidth ?? 0;
  const trackStyle = getComputedStyle(track);
  const trackPadding = parseFloat(trackStyle.paddingLeft) + parseFloat(trackStyle.paddingRight);
  const minWidth = Math.min(fullWidth, controlsWidth + Math.max(centerMin, (portraitWidth + trackPadding) * scale));

  const panels = [...document.querySelectorAll(PANELS)]
    .filter(panel => panel.checkVisibility({visibilityProperty: true, opacityProperty: true}))
    .map(panel => panel.getBoundingClientRect())
    .filter(rect => rect.width && rect.top < next.bottom && rect.bottom > next.top)
    .sort((a, b) => b.left - a.left);

  let right = area.right;
  for (const panel of panels) {
    const width = Math.min(fullWidth, right - area.left);
    const arrowEnd = (area.left + right + width) / 2;
    if (panel.left < arrowEnd && panel.right > arrowEnd - next.width) {
      right = Math.max(area.left + minWidth, panel.left - CLEARANCE);
    }
  }

  const inset = `${Math.ceil((area.right - right) / scale)}px`;
  if (root.style.getPropertyValue("--scc-inset-right") === inset) return false;
  root.style.setProperty("--scc-inset-right", inset);
  return true;
}
