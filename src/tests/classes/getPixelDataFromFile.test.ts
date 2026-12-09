import { deflateRawSync } from 'zlib';

import { getPixelDataFromFile } from '../../classes/utils';

function concat(...arrays: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function explicitElement(group: number, element: number, vr: string, value: Uint8Array): Uint8Array {
  const longVr = ['OB', 'OW', 'UN', 'SQ', 'UT'].includes(vr);
  const header = new Uint8Array(longVr ? 12 : 8);
  const view = new DataView(header.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, element, true);
  header[4] = vr.charCodeAt(0);
  header[5] = vr.charCodeAt(1);
  if (longVr) {
    view.setUint32(8, value.length, true);
  } else {
    view.setUint16(6, value.length, true);
  }
  return concat(header, value);
}

function part10File(transferSyntaxUid: string, body: Uint8Array): ArrayBuffer {
  const uid = transferSyntaxUid.length % 2 ? `${transferSyntaxUid}\0` : transferSyntaxUid;
  const meta = explicitElement(0x0002, 0x0010, 'UI', new TextEncoder().encode(uid));
  const groupLength = new Uint8Array(4);
  new DataView(groupLength.buffer).setUint32(0, meta.length, true);
  const file = concat(
    new Uint8Array(128),
    new TextEncoder().encode('DICM'),
    explicitElement(0x0002, 0x0000, 'UL', groupLength),
    meta,
    body
  );
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
}

describe('getPixelDataFromFile', () => {
  const pixels = new Uint8Array([0b10110001, 0xff, 0x00, 0x7e]);
  const dataSet = concat(
    explicitElement(0x0028, 0x0100, 'US', new Uint8Array([1, 0])),
    explicitElement(0x7fe0, 0x0010, 'OB', pixels)
  );

  it('returns the pixel data of an Explicit VR Little Endian file', () => {
    const result = getPixelDataFromFile(part10File('1.2.840.10008.1.2.1', dataSet));
    expect(new Uint8Array(result)).toEqual(pixels);
  });

  it('throws a clear error for a file with no pixel data', () => {
    const noPixels = explicitElement(0x0028, 0x0100, 'US', new Uint8Array([1, 0]));
    expect(() => getPixelDataFromFile(part10File('1.2.840.10008.1.2.1', noPixels))).toThrow('File has no Pixel Data element');
  });

  it('inflates a Deflated Explicit VR Little Endian file before reading its pixel data', () => {
    // Writers pad the deflated stream to an even length with a trailing zero byte.
    const deflated = concat(new Uint8Array(deflateRawSync(dataSet)), new Uint8Array(1));
    const result = getPixelDataFromFile(part10File('1.2.840.10008.1.2.1.99', deflated));
    expect(new Uint8Array(result)).toEqual(pixels);
  });
});
