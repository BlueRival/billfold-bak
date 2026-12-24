import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';
import { scratchIn } from '../../bin/release/scratch.mts';
import { parseDocument } from 'yaml';
import { Project } from '../../lint/site-schema.mts';
import { readSite, siteProblems } from '../../lint/site.mts';

const scratch = scratchIn(tmpdir());

const SITE = fileURLToPath(new URL('../../site/', import.meta.url));

const PROJECT = [
  'schema: 2',
  'type: npm-package',
  'name: example',
  'released: true',
  'categories: [data]',
  'mascot: bison',
  'tag_line: example does one thing.',
  'summary: example does one thing well.',
  'repository: https://github.com/BlueRival/example',
  'license: MIT',
].join('\n');

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';

// A small folder that breaks no rule. Each case below changes it in one place.
const VALID: ReadonlyMap<string, string> = new Map([
  ['project.yaml', PROJECT],
  ['public/theme.js', ''],
  ['pages/overview/page.yaml', 'schema: 2\ntype: overview\n'],
  [
    'pages/overview/overview.md',
    '## Points {#points}\n\n### Fast\n\nIt is fast. [Read more](/oss).\n\n![A map.](map.svg "wide")\n',
  ],
  ['pages/overview/public/map.svg', SVG],
  [
    'pages/overview/examples/example.md',
    '## Example\n\nIt looks a number up.\n\n```javascript Example of example\nconsole.log(1);\n```\n',
  ],
  [
    'pages/overview/history.md',
    '## 1.1.0 - 2026-12-17\n\nFixed a bug.\n\n## 1.0.0 - 2019-02-20\n',
  ],
]);

const README = fileURLToPath(new URL('../../README.md', import.meta.url));

// The badges of a README: the lines that hold only a picture inside a link.
const BADGE =
  /^\[!\[(?<text>[^\]]+)\]\((?<picture>[^)]+)\)\]\((?<href>[^)]+)\)$/gmu;

const PAGE = 'pages/overview/page.yaml';
const POINTS = 'pages/overview/overview.md';
const EXAMPLE = 'pages/overview/examples/example.md';
const HISTORY = 'pages/overview/history.md';

/** The valid folder with some files replaced, and those given as undefined removed. */
function changed(
  files: Readonly<Record<string, string | undefined>>,
): ReadonlyMap<string, string> {
  const result = new Map(VALID);
  for (const [path, text] of Object.entries(files)) {
    if (text === undefined) {
      result.delete(path);
    } else {
      result.set(path, text);
    }
  }
  return result;
}

const withProject = (more: string): ReadonlyMap<string, string> =>
  changed({ 'project.yaml': `${PROJECT}\n${more}` });

const withPage = (more: string): ReadonlyMap<string, string> =>
  changed({ [PAGE]: `schema: 2\ntype: overview\n${more}` });

const withPoints = (more: string): ReadonlyMap<string, string> =>
  changed({ [POINTS]: `## Points\n\n${more}\n` });

const withHistory = (text: string): ReadonlyMap<string, string> =>
  changed({ [HISTORY]: text });

const GUIDE =
  'schema: 2\ntype: content\nlabel: Guide\ntitle: T\ndescription: D\nhero: { title: T, lead: L }\n';

/** The valid folder with a further page, which project.yaml lists. */
const withGuide = (guide: {
  readonly yaml?: string;
  readonly text?: string;
}): ReadonlyMap<string, string> =>
  changed({
    'project.yaml': `${PROJECT}\npages: [guide]`,
    'pages/guide/page.yaml': guide.yaml ?? GUIDE,
    'pages/guide/page.md': guide.text ?? '## Start\n\nRead this.\n',
  });

describe('site/, checked against the specification of the website', () => {
  it('finds no problem in the folder of this project', () => {
    const { files, problems } = readSite(SITE);
    expect(problems).toEqual([]);
    expect(siteProblems(files)).toEqual([]);
  });

  it('lists the badges of the README, in its order', () => {
    const { files } = readSite(SITE);
    const project = Project.parse(
      parseDocument(files.get('project.yaml') ?? '').toJS(),
    );
    const badges = [...readFileSync(README, 'utf8').matchAll(BADGE)].map(
      ({ groups }) => ({ ...groups }),
    );
    expect(badges.length).toBeGreaterThan(0);
    expect(project.badges).toEqual(badges);
  });

  it('finds no problem in a folder that keeps every rule', () => {
    expect(siteProblems(VALID)).toEqual([]);
    expect(siteProblems(withGuide({}))).toEqual([]);
    expect(siteProblems(withPoints('a'.repeat(260)))).toEqual([]);
    expect(
      siteProblems(
        withPage(
          'hero:\n  title: T\n  lead: L\n  actions: [{ text: Go, href: /oss }]\n  contents: [{ id: points }, { id: other, label: Other }]',
        ),
      ),
    ).toEqual([]);
  });

  // Each case breaks one rule, and the problem must name it.
  it.each([
    // Section 1: the folder.
    [
      'a file the folder does not name',
      changed({ 'notes.txt': '' }),
      'names no such file',
    ],
    [
      'a nested example',
      changed({ 'pages/overview/examples/a/b.md': '' }),
      'names no such file',
    ],
    [
      'public/_mascot',
      changed({ 'public/_mascot/a.png': '' }),
      'belongs to the website',
    ],
    [
      'a further page without its text',
      changed({ 'pages/guide/page.yaml': GUIDE }),
      'pages/guide/page.md: a further page needs this file',
    ],
    [
      'a further page with a name in capitals',
      changed({ 'pages/Guide/page.yaml': GUIDE }),
      'names no such file',
    ],
    [
      'a further page that project.yaml does not list',
      changed({ 'pages/guide/page.yaml': GUIDE, 'pages/guide/page.md': '' }),
      'pages does not name the folder guide',
    ],
    [
      'a further page of a type that is not checked',
      withGuide({ yaml: GUIDE.replace('content', 'install') }),
      'expected "content"',
    ],
    [
      'a further page without its label',
      withGuide({ yaml: GUIDE.replace('label: Guide\n', '') }),
      'at label',
    ],
    [
      'a broken rule in the text of a further page',
      withGuide({ text: '[Top](#top)' }),
      'pages/guide/page.md: a link goes to',
    ],
    ['no project.yaml', changed({ 'project.yaml': undefined }), 'is required'],
    [
      'a page without page.yaml',
      changed({ [PAGE]: undefined }),
      'needs its overview page',
    ],
    // Section 3: project.yaml.
    ['an empty list of badges', withProject('badges: []'), 'badges'],
    [
      'a badge without its text',
      withProject(
        'badges: [{ picture: https://example.com/a.svg, href: https://example.com }]',
      ),
      'badges',
    ],
    [
      'a badge with a picture from public/',
      withProject(
        'badges: [{ text: CI, picture: ci.svg, href: https://example.com }]',
      ),
      'badges',
    ],
    [
      'a badge with a link that is no address',
      withProject(
        'badges: [{ text: CI, picture: https://example.com/a.svg, href: ci }]',
      ),
      'badges',
    ],
    [
      'YAML that does not parse',
      withProject('pronounced: [x'),
      'Flow sequence',
    ],
    [
      'a key given twice',
      withProject('license: MIT'),
      'Map keys must be unique',
    ],
    [
      'a field the schema does not know',
      withProject('color: blue'),
      'Unrecognized key: "color"',
    ],
    [
      'an unknown type',
      changed({ 'project.yaml': PROJECT.replace('npm-package', 'gem') }),
      'Invalid discriminator',
    ],
    [
      'an unknown category',
      changed({ 'project.yaml': PROJECT.replace('[data]', '[toys]') }),
      'at categories[0]',
    ],
    [
      'a category twice',
      changed({ 'project.yaml': PROJECT.replace('[data]', '[data, data]') }),
      'listed twice',
    ],
    [
      'a repository on http',
      changed({
        'project.yaml': PROJECT.replace('https://github', 'http://github'),
      }),
      'at repository',
    ],
    [
      'early_access on a released project',
      withProject('early_access: true'),
      'early_access',
    ],
    ['a page with no folder', withProject('pages: [guide]'), 'has no folder'],
    [
      'a script that is not in public/',
      withProject('scripts: [gone.js]'),
      'gone.js, which is not in public/',
    ],
    [
      'a script on http',
      withProject('scripts: ["http://x.example/a.js"]'),
      'without .. and without /',
    ],
    [
      'a script outside public/',
      withProject('scripts: [../a.js]'),
      'without .. and without /',
    ],
    [
      'a link in a text field that is not allowed',
      withProject(
        'pronounced: x\nrequirements: { Node.js: "[docs](http://x.example)" }',
      ),
      'a link goes to',
    ],
    [
      'an em dash in a text field',
      changed({
        'project.yaml': PROJECT.replace(
          'does one thing.',
          'does \u2014 one thing.',
        ),
      }),
      'An em dash',
    ],
    // Section 5: page.yaml.
    [
      'a page type other than overview',
      changed({ [PAGE]: 'schema: 2\ntype: content\n' }),
      'expected "overview"',
    ],
    [
      'an action href without /',
      withPage(
        'hero: { title: T, lead: L, actions: [{ text: Go, href: oss }] }',
      ),
      'a path that starts with /',
    ],
    [
      'a section that overview.md does not have',
      withPage('hero: { title: T, lead: L, contents: [{ id: gone }] }'),
      'the section gone',
    ],
    [
      'a style that is not in public/',
      withPage('styles: [gone.css]'),
      'gone.css, which is not in public/',
    ],
    // Section 7: Markdown.
    [
      'a heading mark that is not allowed',
      changed({ [POINTS]: '## Points {.wide}\n' }),
      'a heading may carry only',
    ],
    ['a link to #top', withPoints('[Top](#top)'), 'a link goes to'],
    [
      'a bare email address',
      withPoints('Write to me@example.com.'),
      'a link goes to',
    ],
    [
      'a script element',
      withPoints('<script>alert(1)</script>'),
      'a script element',
    ],
    [
      'a code block without its label',
      withPoints('```javascript\nx\n```'),
      'then its label',
    ],
    [
      'a website part',
      withPoints('```oss-fit\ncolumns: []\n```'),
      'website part oss-fit',
    ],
    [
      'a figure without its caption',
      withPoints('![](map.svg)'),
      'caption as its alt text',
    ],
    [
      'a figure title other than wide',
      withPoints('![A map.](map.svg "big")'),
      '"wide"',
    ],
    [
      'a figure that is not in public/',
      withPoints('![A map.](gone.svg)'),
      'not in public/: gone.svg',
    ],
    [
      'a figure on http',
      withPoints('![A map.](http://x.example/a.png)'),
      'https:// address',
    ],
    [
      'an SVG with a script',
      changed({ 'pages/overview/public/map.svg': '<svg onload="x()"></svg>' }),
      'without scripts',
    ],
    [
      'a badge from public/',
      withPoints('Look: ![A map.](map.svg) here.'),
      'names an address that starts with https://',
    ],
    [
      'a badge without alt text',
      withPoints('Look: ![](https://x.example/a.svg) here.'),
      'needs its alt text',
    ],
    ['struck text', withPoints('This is ~~gone~~.'), 'inside a line'],
    ['a curly quote', withPoints('It is \u201Cfast\u201D.'), 'A curly quote'],
    ['an emoji', withPoints('It is fast \u{1F680}.'), 'An emoji'],
    // Section 2, step 5: the text of a built page.
    [
      'a paragraph of 261 characters',
      withPoints('a'.repeat(261)),
      'a paragraph has 261 characters',
    ],
    [
      'a number that is softened',
      withPoints('It takes about 5 minutes.'),
      '"about 5" softens',
    ],
    [
      'text that explains a link',
      withPoints('The link opens a map.'),
      'explains what',
    ],
    ['a main heading', withPoints('# Example'), 'is a main heading'],
    // Section 6: an example.
    [
      'an example with two paragraphs',
      changed({
        [EXAMPLE]: '## Example\n\nOne.\n\nTwo.\n\n```javascript Ex\nx\n```\n',
      }),
      'one paragraph and one code block',
    ],
    [
      'an example written as a guide',
      changed({ [EXAMPLE]: '## Example\n\nOne.\n\n### Step\n\nTwo.\n' }),
      'written as a guide',
    ],
    // Section 8: the release history.
    [
      'text before the first release',
      withHistory('Releases.\n\n## 1.0.0 - 2026-12-17\n'),
      'starts with a release heading',
    ],
    [
      'a release heading written another way',
      withHistory('## Version 1.0.0\n'),
      'reads like',
    ],
    [
      'a day that is not on the calendar',
      withHistory('## 1.0.0 - 2026-02-31\n'),
      'not a day of the calendar',
    ],
    [
      'a release later than the first',
      withHistory('## 1.0.0 - 2026-01-01\n\n## 1.1.0 - 2026-02-01\n'),
      'later day than the first',
    ],
    ['no release', withHistory(''), 'has no release'],
    [
      'a picture from public/ in the notes',
      withHistory('## 1.0.0 - 2026-12-17\n\n![A map.](map.svg)\n'),
      'names an address that starts with https://',
    ],
  ])('refuses %s', (_name, files, problem) => {
    expect(siteProblems(files).join('\n')).toContain(problem);
  });

  it('reads nested files, and refuses a symbolic link', () => {
    const root = scratch.make();
    onTestFinished(() => {
      scratch.remove(root);
    });
    mkdirSync(join(root, 'public', 'deep'), { recursive: true });
    writeFileSync(join(root, 'public', 'deep', 'a.txt'), 'a');
    symlinkSync('deep/a.txt', join(root, 'public', 'link.txt'));
    const { files, problems } = readSite(root);
    expect([...files]).toEqual([['public/deep/a.txt', 'a']]);
    expect(problems).toEqual([
      'public/link.txt: site/ holds plain files only.',
    ]);
  });
});
