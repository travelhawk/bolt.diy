import { describe, expect, it } from 'vitest';
import { createMessageParts, filesToFileParts } from './message-attachments';

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';

function png() {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'skizze.png', {
    type: 'image/png',
  });
}

function pdf() {
  return new File(['%PDF-1.4'], 'brief.pdf', { type: 'application/pdf' });
}

describe('message attachments', () => {
  it('turns only non-image files into file parts; images travel via the image list', async () => {
    const parts = await filesToFileParts([png(), pdf()]);

    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({
      type: 'file',
      mediaType: 'application/pdf',
      filename: 'brief.pdf',
      url: expect.stringMatching(/^data:application\/pdf;base64,/),
    });
  });

  it('sends a pasted or taken-over image exactly once', async () => {
    const parts = [...createMessageParts('Baue das nach', [PNG_DATA_URL]), ...(await filesToFileParts([png()]))];

    const images = parts.filter((part) => part.type === 'file' && part.mediaType === 'image/png');
    expect(images).toEqual([{ type: 'file', mediaType: 'image/png', url: PNG_DATA_URL }]);
  });
});
