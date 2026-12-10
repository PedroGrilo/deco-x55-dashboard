import { encode } from "uqr"

/** Quiet zone around the code, in modules (the standard asks for 4). */
const BORDER = 4

/** One SVG path with a square per dark module. */
export function qrPath(text: string): { size: number; d: string } {
  const { data, size } = encode(text, { ecc: "M", border: BORDER })
  let d = ""
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y][x]) continue
      // Join the dark modules of a row into one rectangle.
      let w = 1
      while (x + w < size && data[y][x + w]) w++
      d += `M${x} ${y}h${w}v1h-${w}z`
      x += w - 1
    }
  }
  return { size, d }
}
