/**
 * The macro raster (`macro.bin` in a snapshot): a coarse global raster baked from the layout, sampled by worldgen.
 *
 * Header, little endian: "PGMR", u16 version, u16 width, u16 height, f32 cell, f32 originX, f32 originZ. Then the
 * channels, each row major over width x height cells:
 * - u16 base elevation in decimeters plus ELEV_OFFSET
 * - u8 distance from the cell centre to the nearest dense block, in DIST_UNIT meters (255 = far)
 * - u8 hilliness, 0..255 for 0..1
 * - u8 mountain amplitude, 0..255 for 0..1 (0 in and near cities)
 */
export const MACRO_VERSION = 3;
export const DIST_UNIT = 4;
const ELEV_OFFSET = 10000;
const MAGIC = 0x5047_4d52;
const HEADER = 22;

export interface Macro {
  width: number;
  height: number;
  cell: number;
  originX: number;
  originZ: number;
  baseDm: Uint16Array;
  dist: Uint8Array;
  hill: Uint8Array;
  mtn: Uint8Array;
}

export const encodeElev = (meters: number): number => Math.round(meters * 10) + ELEV_OFFSET;
export const decodeElev = (value: number): number => (value - ELEV_OFFSET) / 10;

export function writeMacro(m: Macro): Uint8Array {
  const n = m.width * m.height;
  const out = new Uint8Array(HEADER + n * 5);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, false);
  dv.setUint16(4, MACRO_VERSION, true);
  dv.setUint16(6, m.width, true);
  dv.setUint16(8, m.height, true);
  dv.setFloat32(10, m.cell, true);
  dv.setFloat32(14, m.originX, true);
  dv.setFloat32(18, m.originZ, true);
  for (let i = 0; i < n; i++) {
    dv.setUint16(HEADER + i * 2, m.baseDm[i] ?? 0, true);
  }
  out.set(m.dist, HEADER + n * 2);
  out.set(m.hill, HEADER + n * 3);
  out.set(m.mtn, HEADER + n * 4);
  return out;
}

export function readMacro(buf: ArrayBuffer): Macro {
  const dv = new DataView(buf);
  if (buf.byteLength < HEADER || dv.getUint32(0, false) !== MAGIC) {
    throw new Error('not a PGMR raster');
  }
  const version = dv.getUint16(4, true);
  if (version !== MACRO_VERSION) {
    throw new Error(`PGMR version ${version}, expected ${MACRO_VERSION}`);
  }
  const width = dv.getUint16(6, true);
  const height = dv.getUint16(8, true);
  const n = width * height;
  if (buf.byteLength !== HEADER + n * 5) {
    throw new Error(`PGMR size ${buf.byteLength}, expected ${HEADER + n * 5}`);
  }
  const baseDm = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    baseDm[i] = dv.getUint16(HEADER + i * 2, true);
  }
  return {
    width,
    height,
    cell: dv.getFloat32(10, true),
    originX: dv.getFloat32(14, true),
    originZ: dv.getFloat32(18, true),
    baseDm,
    dist: new Uint8Array(buf, HEADER + n * 2, n),
    hill: new Uint8Array(buf, HEADER + n * 3, n),
    mtn: new Uint8Array(buf, HEADER + n * 4, n),
  };
}
