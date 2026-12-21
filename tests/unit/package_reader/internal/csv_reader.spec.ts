import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CsvReader } from '#src/package_reader/internal/csv_reader';

describe('csv reader test', () => {
  test('read with blank lines', async () => {
    const contents = [
      '', // leading blank line
      'id~text',
      '', // before data blank line
      '1~one',
      '2~two',
      '', // inner data blank line
      '3~three',
      '', // trailing blank lines
      '',
    ].join('\r\n');

    const reader = CsvReader.createFromContents(contents);
    const extracted = [];
    const iterator = reader.records();
    for await (const item of iterator) {
      extracted.push(item);
    }

    const expected = [
      { id: '1', text: 'one' },
      { id: '2', text: 'two' },
      { id: '3', text: 'three' },
    ];

    expect(extracted).toStrictEqual(expected);
  });

  test('does not leave files in temporary directory', async () => {
    const tmpdir = await mkdtemp(path.join(os.tmpdir(), 'csv-reader-'));
    const tmpdirSpy = vi.spyOn(os, 'tmpdir').mockReturnValue(tmpdir);
    try {
      const cases: [string, number][] = [
        ['id~text\r\n1~one', 1],
        ['', 0],
      ];
      for (const [contents, expectedCount] of cases) {
        const reader = CsvReader.createFromContents(contents);
        const records = [];
        for await (const record of reader.records()) {
          records.push(record);
        }

        expect(records).toHaveLength(expectedCount);
      }

      await expect(readdir(tmpdir)).resolves.toStrictEqual([]);
    } finally {
      tmpdirSpy.mockRestore();
      await rm(tmpdir, { recursive: true, force: true });
    }
  });

  test('read contents larger than a chunk', async () => {
    const total = 5000;
    const lines = ['id~text'];
    for (let index = 1; index <= total; index += 1) {
      lines.push(`${index}~${'x'.repeat(50)}`);
    }

    const reader = CsvReader.createFromContents(lines.join('\r\n'));
    const extracted = [];
    for await (const item of reader.records()) {
      extracted.push(item);
    }

    expect(extracted).toHaveLength(total);
    expect(extracted.at(-1)).toStrictEqual({ id: String(total), text: 'x'.repeat(50) });
    expect(extracted.every((item) => !item.text.includes('\r'))).toBeTruthy();
  });

  test('read empty contents', async () => {
    const reader = CsvReader.createFromContents('');
    const extracted = [];
    for await (const item of reader.records()) {
      extracted.push(item);
    }

    expect(extracted).toStrictEqual([]);
  });

  test('combine with less values than keys', () => {
    const keys = ['foo', 'bar'];
    const values = ['x-foo'];
    const expected = { foo: 'x-foo', bar: '' };

    const reader = CsvReader.createFromContents('');
    const combined = reader.combine(keys, values);

    expect(combined).toStrictEqual(expected);
  });

  test('combine with more values than keys', () => {
    const keys = ['xee', 'foo'];
    const values = ['x-xee', 'x-foo', 'x-bar'];
    const expected = {
      'xee': 'x-xee',
      'foo': 'x-foo',
      '#extra-01': 'x-bar',
    };

    const reader = CsvReader.createFromContents('');
    const combined = reader.combine(keys, values);

    expect(combined).toStrictEqual(expected);
  });
});
