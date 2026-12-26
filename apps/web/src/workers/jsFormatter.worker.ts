/// <reference lib="webworker" />
import * as prettier from 'prettier/standalone';
import babelPlugin from 'prettier/plugins/babel';
import estreePlugin from 'prettier/plugins/estree';
import htmlPlugin from 'prettier/plugins/html';
import markdownPlugin from 'prettier/plugins/markdown';
import postcssPlugin from 'prettier/plugins/postcss';
import typescriptPlugin from 'prettier/plugins/typescript';
import yamlPlugin from 'prettier/plugins/yaml';
import { format as formatSql } from 'sql-formatter';
import { optimize as optimizeSvg } from 'svgo/browser';
import type { WorkerRequest, WorkerResponse } from './workerPool';

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, method, payload } = event.data;
  try {
    const p = (payload ?? {}) as Record<string, unknown>;
    let result: unknown;

    switch (method) {
      case 'formatCode': {
        const code = String(p.code ?? '');
        const lang = String(p.language ?? 'javascript').toLowerCase();
        const rawTab = Number(p.indent ?? 2);
        const tabWidth = Math.max(1, Math.min(16, Number.isFinite(rawTab) ? Math.round(rawTab) : 2));

        if (lang === 'sql') {
          result = formatSql(code, { tabWidth, keywordCase: 'upper' });
          break;
        }

        const parserMap: Record<string, string> = {
          js: 'babel',
          javascript: 'babel',
          ts: 'typescript',
          typescript: 'typescript',
          json: 'json',
          html: 'html',
          css: 'css',
          yaml: 'yaml',
          markdown: 'markdown',
          md: 'markdown',
        };
        if (lang === 'html' && !/<[a-zA-Z!]/.test(code)) {
          throw {
            code: 'InvalidInput',
            message:
              'Invalid HTML: input must contain at least one HTML tag (e.g. <div>...</div>) at line 1 column 1.',
          };
        }

        const parser = parserMap[lang];
        if (!parser) {
          throw { code: 'InvalidInput', message: `Unsupported Prettier language: ${lang}` };
        }
        try {
          result = await prettier.format(code, {
            parser,
            tabWidth,
            plugins: [
              babelPlugin,
              estreePlugin,
              typescriptPlugin,
              htmlPlugin,
              postcssPlugin,
              yamlPlugin,
              markdownPlugin,
            ],
          });
        } catch (fmtErr) {
          const msg = fmtErr instanceof Error ? fmtErr.message : String(fmtErr);
          throw {
            code: 'InvalidInput',
            message: `Invalid ${lang.toUpperCase()}: ${msg}`,
          };
        }
        break;
      }
      case 'optimizeSvg': {
        const MAX_SVG_INPUT_BYTES = 10 * 1024 * 1024;
        const svg = String(p.svg ?? '');
        const originalBytes = new TextEncoder().encode(svg).byteLength;
        if (originalBytes > MAX_SVG_INPUT_BYTES) {
          throw { code: 'InvalidInput', message: 'SVG input exceeds 10 MB limit.' };
        }
        const multipass = Boolean(p.multipass ?? true);
        try {
          const res = optimizeSvg(svg, { multipass });
          result = {
            data: res.data,
            originalBytes,
            optimizedBytes: new TextEncoder().encode(res.data).byteLength,
          };
        } catch (svgErr) {
          const msg = svgErr instanceof Error ? svgErr.message : String(svgErr);
          throw { code: 'InvalidInput', message: `Invalid SVG: ${msg}` };
        }
        break;
      }
      default:
        throw { code: 'InvalidInput', message: `Unknown JS formatter method: ${method}` };
    }

    const res: WorkerResponse = { type: 'result', id, data: result };
    self.postMessage(res);
  } catch (err) {
    const error =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code: string; message?: string })
        : { code: 'Processing', message: err instanceof Error ? err.message : String(err) };
    const res: WorkerResponse = { type: 'error', id, error };
    self.postMessage(res);
  }
};
