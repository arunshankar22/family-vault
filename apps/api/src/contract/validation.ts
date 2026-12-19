import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsImport from 'ajv-formats';
import { parse } from 'yaml';

const require = createRequire(import.meta.url);
const addFormats = addFormatsImport as unknown as (ajv: Ajv2020) => void;

/** The OpenAPI document is the single source of truth; request bodies are validated against it directly. */
export const OPENAPI_PATH = require.resolve('@familyvault/contract/openapi.yaml');
export const openapi = parse(readFileSync(OPENAPI_PATH, 'utf8'));

const ajv = new Ajv2020({ allErrors: false, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: 'openapi', components: openapi.components });

/** Validates a body against a component schema, or against the inline schema of an operation. */
export class ContractBody implements PipeTransform {
  private readonly validate;

  constructor(ref: string) {
    this.validate = ajv.compile({ $ref: `openapi#/components/schemas/${ref}` });
  }

  static inline(path: string, method: string) {
    const schema = openapi.paths[path]?.[method]?.requestBody?.content?.['application/json']?.schema;
    if (!schema) throw new Error(`No request body in contract for ${method.toUpperCase()} ${path}`);
    const pipe = Object.create(ContractBody.prototype) as ContractBody;
    (pipe as any).validate = ajv.compile(rewriteRefs(schema) as object);
    return pipe;
  }

  transform(value: unknown) {
    if (!this.validate(value)) {
      const e = this.validate.errors?.[0];
      throw new BadRequestException(`Invalid request: ${e?.instancePath || 'body'} ${e?.message ?? ''}`.trim());
    }
    return value;
  }
}

function rewriteRefs(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(rewriteRefs);
  if (schema && typeof schema === 'object') {
    return Object.fromEntries(
      Object.entries(schema).map(([k, v]) => [
        k,
        k === '$ref' && typeof v === 'string' && v.startsWith('#/') ? `openapi${v}` : rewriteRefs(v),
      ]),
    );
  }
  return schema;
}
