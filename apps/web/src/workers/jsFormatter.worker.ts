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
        const tabWidth = Number(p.indent ?? 2);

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
        const parser = parserMap[lang];
        if (!parser) {
          throw { code: 'InvalidInput', message: `Unsupported Prettier language: ${lang}` };
        }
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
        break;
      }
      case 'optimizeSvg': {
        const svg = String(p.svg ?? '');
        const multipass = Boolean(p.multipass ?? true);
        const res = optimizeSvg(svg, { multipass });
        result = {
          data: res.data,
          originalBytes: new TextEncoder().encode(svg).byteLength,
          optimizedBytes: new TextEncoder().encode(res.data).byteLength,
        };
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
