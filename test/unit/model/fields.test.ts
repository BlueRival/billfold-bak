import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { listEnums, listFields } from '../../../src/model/fields';
import { RECORD_SCHEMAS } from '../../../src/model/objects';
import { ObjectType } from '../../../src/model/operations';

describe('the fields of a type of record', () => {
  it('are named by their path, with those of its lists', () => {
    expect(listFields('tax_rate')).toContain('ratePercent');
    const fields = listFields('invoice');
    expect(fields).toEqual(
      expect.arrayContaining(['dueDate', 'lines', 'lines.tracking.optionId']),
    );
    expect(new Set(fields).size).toBe(fields.length);
  });

  it('exist for each type', () => {
    for (const type of ObjectType.options) {
      expect(listFields(type)).toContain('id');
    }
  });

  it('are the same when a record is written, with `post` for a new one', () => {
    const fields = listFields('journal_entry');
    const { create } = RECORD_SCHEMAS.journal_entry;
    const written = Object.keys(z.toJSONSchema(create).properties ?? {});
    expect(written.filter(name => !fields.includes(name))).toEqual(['post']);
  });
});

describe('the fields of a type of record that have a fixed set of values', () => {
  it('give their values by their path, with those of its lists', () => {
    const enums = listEnums('contact');
    expect(enums['status']).toEqual(['active', 'archived']);
    expect(enums['addresses.kind']).toEqual(['billing', 'shipping', 'other']);
  });

  it('leave out every other field', () => {
    expect(Object.keys(listEnums('ledger_line'))).toEqual([
      'sourceType',
      'side',
    ]);
  });
});
