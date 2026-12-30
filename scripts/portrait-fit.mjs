const SAMPLE_SIZE = 384;
const crops = new Map();

function measureCrop(image) {
  const {naturalWidth, naturalHeight} = image;
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(naturalWidth, naturalHeight));
  const canvas = document.createElement("canvas");
  const width = canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  const height = canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const {data} = context.getImageData(0, 0, width, height);
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (left >= right || top >= bottom || (left === 0 && top === 0 && right === width && bottom === height)) return null;
  return {
    width: width / (right - left),
    height: naturalWidth / naturalHeight * height / (bottom - top),
    x: -(left + right) / (2 * width) * 100,
    y: -(top + bottom) / (2 * height) * 100
  };
}

async function portraitCrop(image, source) {
  try {
    return measureCrop(image);
  } catch (error) {
    if (error.name !== "SecurityError" || !/^https?:\/\//i.test(source)) return null;
    // Try to read remote art separately so a failed CORS check cannot break the displayed image.
    const readable = new Image();
    readable.crossOrigin = "anonymous";
    readable.src = source;
    try {
      await readable.decode();
      return measureCrop(readable);
    } catch {
      return null;
    }
  }
}

export async function fitPortrait(image, {trim = true, framed = false} = {}) {
  const source = image.currentSrc;
  if (!source || !image.naturalWidth || !image.naturalHeight) return;
  const aspect = image.naturalWidth / image.naturalHeight;
  if (trim && !crops.has(source)) crops.set(source, portraitCrop(image, source));
  const measured = trim ? await crops.get(source) : null;
  if (image.currentSrc !== source) return;
  if (!measured && !framed) return aspect;
  const crop = measured ?? {width: 1, height: aspect, x: -50, y: -50};
  const cropAspect = crop.height / crop.width;
  image.style.setProperty("--scc-crop-width", `${crop.width * 100}cqw`);
  image.style.setProperty("--scc-crop-height", `${crop.height * 100}cqh`);
  image.style.setProperty("--scc-crop-x", `${crop.x}%`);
  image.style.setProperty("--scc-crop-y", `${crop.y}%`);
  image.style.setProperty("--scc-crop-aspect", cropAspect);
  image.classList.add("scc-cropped");
  return cropAspect;
}
