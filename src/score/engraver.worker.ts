/** Runs Verovio away from the page, which stays responsive while it loads. */
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import type { EngraveRequest, EngraveResponse } from './engraver';

const ready = createVerovioModule().then((module) => new VerovioToolkit(module));

self.addEventListener('message', async ({ data }: MessageEvent<EngraveRequest>) => {
  let response: EngraveResponse;
  try {
    const toolkit = await ready;
    const scale = (data.staffSpace / 18) * 100; // Verovio's own staff space is 18
    toolkit.setOptions({
      scale,
      pageWidth: Math.max(100, Math.round((data.width * 100) / scale)),
      pageHeight: 60000,
      adjustPageHeight: true,
      breaks: 'auto',
      minLastJustification: 0,
      header: 'none',
      footer: 'none',
      svgViewBox: true,
      pageMarginTop: 0,
      pageMarginBottom: 0,
      pageMarginLeft: 0,
      pageMarginRight: 0,
    });
    if (!toolkit.loadData(data.mei)) throw new Error('Verovio could not read the score');
    response = { id: data.id, svg: toolkit.renderToSVG(1) };
  } catch (error) {
    response = { id: data.id, error: String(error) };
  }
  self.postMessage(response);
});
