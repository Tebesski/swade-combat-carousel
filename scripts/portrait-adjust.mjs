import {localize, MODULE_ID} from "./initiative.mjs";
import {fitPortrait} from "./portrait-fit.mjs";

const MAX_ZOOM = 4;
const DEFAULT_FRAME = {zoom: 1, x: 0, y: 0};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function readPortraitFrame(target, source) {
  const frame = target?.getFlag(MODULE_ID, "portraitFrame");
  if (!frame || frame.source !== source || ![frame.zoom, frame.x, frame.y].every(Number.isFinite)) return null;
  return {zoom: clamp(frame.zoom, 1, MAX_ZOOM), x: clamp(frame.x, -1, 1), y: clamp(frame.y, -1, 1)};
}

export function portraitFrameStyle({zoom, x, y}) {
  return `--scc-frame-zoom:${zoom};--scc-frame-x:${x};--scc-frame-y:${y}`;
}

export async function adjustPortrait(target, source, {trim = true} = {}) {
  const frame = readPortraitFrame(target, source) ?? {...DEFAULT_FRAME};
  const percent = new Intl.NumberFormat(game.i18n.lang, {style: "percent"});
  let mounted;
  return foundry.applications.api.DialogV2.prompt({
    window: {title: localize("AdjustPortrait")},
    position: {width: 360},
    modal: true,
    rejectClose: false,
    content: `<div class="scc-portrait-editor">
      <div class="scc-portrait-preview" tabindex="0" role="group"><img class="scc-image" alt="" draggable="false"></div>
      <p class="scc-portrait-hint"></p>
      <label class="scc-portrait-zoom"><span></span><output></output>
        <input type="range" min="1" max="${MAX_ZOOM}" step="0.01" disabled>
      </label>
      <button type="button" class="scc-reset-frame" disabled></button>
    </div>`,
    render: (_event, dialog) => {
      const preview = dialog.element.querySelector(".scc-portrait-preview");
      if (preview === mounted) return;
      mounted = preview;
      const image = preview.querySelector("img");
      const hint = dialog.element.querySelector(".scc-portrait-hint");
      const slider = dialog.element.querySelector("input[type=range]");
      const output = dialog.element.querySelector("output");
      const reset = dialog.element.querySelector(".scc-reset-frame");
      const submit = dialog.element.querySelector("button[data-action=ok]");
      let aspect;
      let drag;

      preview.setAttribute("aria-label", localize("PortraitPreview"));
      hint.textContent = localize("PortraitAdjustHint");
      dialog.element.querySelector(".scc-portrait-zoom span").textContent = localize("PortraitZoom");
      reset.textContent = localize("ResetPortraitFraming");
      submit.disabled = true;

      function refresh() {
        preview.style.cssText = portraitFrameStyle(frame);
        slider.value = frame.zoom;
        output.value = percent.format(frame.zoom);
      }

      function travel(zoom) {
        const {width, height} = preview.getBoundingClientRect();
        return {
          x: (Math.max(width, height * aspect) * zoom - width) / 2,
          y: (Math.max(height, width / aspect) * zoom - height) / 2
        };
      }

      function move(dx, dy) {
        const room = travel(frame.zoom);
        if (room.x > 0) frame.x = clamp(frame.x + dx / room.x, -1, 1);
        if (room.y > 0) frame.y = clamp(frame.y + dy / room.y, -1, 1);
        refresh();
      }

      function zoomTo(zoom) {
        const old = travel(frame.zoom);
        const next = travel(zoom);
        const ratio = zoom / frame.zoom;
        frame.x = next.x > 0 ? clamp(frame.x * old.x * ratio / next.x, -1, 1) : 0;
        frame.y = next.y > 0 ? clamp(frame.y * old.y * ratio / next.y, -1, 1) : 0;
        frame.zoom = zoom;
        refresh();
      }

      slider.addEventListener("input", () => zoomTo(slider.valueAsNumber));
      reset.addEventListener("click", () => {
        Object.assign(frame, DEFAULT_FRAME);
        refresh();
      });
      preview.addEventListener("pointerdown", event => {
        if (!aspect || drag || event.button !== 0) return;
        preview.setPointerCapture(event.pointerId);
        drag = event;
      });
      preview.addEventListener("pointermove", event => {
        if (event.pointerId !== drag?.pointerId) return;
        move(event.clientX - drag.clientX, event.clientY - drag.clientY);
        drag = event;
      });
      preview.addEventListener("lostpointercapture", () => { drag = null; });
      preview.addEventListener("keydown", event => {
        if (!aspect) return;
        const step = event.shiftKey ? 16 : 4;
        const delta = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[event.key];
        if (!delta) return;
        event.preventDefault();
        move(...delta);
      });
      preview.addEventListener("wheel", event => {
        if (!aspect || event.ctrlKey || !event.deltaY) return;
        event.preventDefault();
        zoomTo(clamp(Math.round(frame.zoom * 100 - Math.sign(event.deltaY) * 5) / 100, 1, MAX_ZOOM));
      }, {passive: false});

      refresh();
      image.src = source;
      void image.decode().then(() => fitPortrait(image, {trim, framed: true})).then(result => {
        if (!result || !preview.isConnected) return;
        aspect = result;
        preview.classList.add("is-ready");
        slider.disabled = reset.disabled = submit.disabled = false;
      }).catch(() => { hint.textContent = localize("PortraitLoadFailed"); });
    },
    ok: {label: localize("SavePortraitFraming"), callback: () => ({source, ...frame})}
  });
}
