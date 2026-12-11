import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

interface Schema {
  $ref?: string;
  nullable?: boolean;
  type?: 'object' | 'array' | 'string' | 'integer' | 'number' | 'boolean';
  required?: string[];
  enum?: unknown[];
  properties?: Record<string, Schema>;
  items?: Schema;
  pattern?: string;
  format?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: boolean;
}

const file = new URL('../../../../../docs/D08-architecture-api/openapi.yaml', import.meta.url);
const contract = parse(readFileSync(file, 'utf8')) as { components: { schemas: Record<string, Schema> } };
const schemas = contract.components.schemas;

function check(schema: Schema, value: unknown, path: string): void {
  if (schema.$ref) return assertShipmentContract(schema.$ref.split('/').at(-1)!, value, path);
  if (value === null && schema.nullable) return;
  if (schema.enum) assert.ok(schema.enum.includes(value), `${path} enum`);
  switch (schema.type) {
    case 'object': {
      assert.ok(value && typeof value === 'object' && !Array.isArray(value), `${path} object`);
      const data = value as Record<string, unknown>;
      for (const key of schema.required ?? []) assert.ok(Object.hasOwn(data, key), `${path}.${key} required`);
      for (const [key, item] of Object.entries(data)) {
        const property = schema.properties?.[key];
        assert.ok(property, `${path}.${key} is outside DTO`);
        check(property, item, `${path}.${key}`);
      }
      return;
    }
    case 'array':
      assert.ok(Array.isArray(value) && schema.items, `${path} array`);
      for (const [index, item] of value.entries()) check(schema.items, item, `${path}[${index}]`);
      return;
    case 'string':
      assert.equal(typeof value, 'string', path);
      assert.ok(typeof value === 'string');
      if (schema.pattern) assert.match(value, new RegExp(schema.pattern), path);
      if (schema.format === 'date-time') assert.ok(Number.isFinite(Date.parse(value)) && /(?:Z|[+-]\d\d:\d\d)$/.test(value), path);
      if (schema.minLength !== undefined) assert.ok(value.length >= schema.minLength, path);
      if (schema.maxLength !== undefined) assert.ok(value.length <= schema.maxLength, path);
      return;
    case 'integer':
    case 'number':
      assert.ok(typeof value === 'number' && Number.isFinite(value), path);
      if (schema.type === 'integer') assert.ok(Number.isInteger(value), path);
      if (schema.minimum !== undefined) assert.ok(schema.exclusiveMinimum ? value > schema.minimum : value >= schema.minimum, path);
      if (schema.maximum !== undefined) assert.ok(value <= schema.maximum, path);
      return;
    case 'boolean':
      assert.equal(typeof value, 'boolean', path);
      return;
    default:
      assert.fail(`Unsupported test schema at ${path}`);
  }
}

export function assertShipmentContract(name: string, value: unknown, path = name): void {
  const schema = schemas[name];
  assert.ok(schema, `Missing schema ${name}`);
  check(schema, value, path);
}
