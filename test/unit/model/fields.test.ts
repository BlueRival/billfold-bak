import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { listFields } from '../../../src/model/fields';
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
