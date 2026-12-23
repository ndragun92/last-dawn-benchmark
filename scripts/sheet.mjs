// Several pictures on one sheet, to look at them together: node scripts/sheet.mjs out/sheet.jpg out/a.png out/b.png …
import sharp from "sharp";

const [to, ...from] = process.argv.slice(2);
const [w, h] = [960, 540];
const all = await Promise.all(from.map((f) => sharp(f).resize(w, h, { fit: "contain" }).toBuffer()));
await sharp({
  create: { width: w * 2, height: h * Math.ceil(all.length / 2), channels: 3, background: "#000" },
})
  .composite(all.map((input, i) => ({ input, left: (i % 2) * w, top: (i >> 1) * h })))
  .jpeg({ quality: 88 })
  .toFile(to);
