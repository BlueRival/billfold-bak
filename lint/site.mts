// Checks site/, the project's folder for its pages on the website, against the website's
// specification of the folder: docs/oss-project-page.md in BlueRival/website, version 2. Each
// rule the folder can break gives a problem here, so a folder the website would refuse fails
// test/lint/site.test.mts before it is released. The Markdown rules are in site-markdown.mts.
//
// It checks what the folder holds today: project.yaml, the overview page, its examples and its
// release history, and further pages of the type content. A page of another type and a website
// part are refused until their rules are added here. Two rules need the website itself and are not checked: that the mascot is in the
// website's catalog and free, and that the folder name in the website's oss-sources.yaml is
// the name in lower case.

import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Lexer } from 'marked';
import type { Token } from 'marked';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import { Content, Overview, Project } from './site-schema.mts';
import {
  inlineProblems,
  isAddress,
  isHeading,
  markdownProblems,
  pageTextProblems,
  sectionIds,
} from './site-markdown.mts';
import type { PublicFiles } from './site-markdown.mts';

/** The files of the folder, by their path inside it, each with its text. */
export type Files = ReadonlyMap<string, string>;

const PROJECT = 'project.yaml';
const OVERVIEW = 'pages/overview/';
const PAGE = `${OVERVIEW}page.yaml`;
const POINTS = `${OVERVIEW}overview.md`;
const HISTORY = `${OVERVIEW}history.md`;
const EXAMPLE = /^pages\/overview\/examples\/[^/]+\.md$/u;
// Every file the specification names: project.yaml, the files of public/ but those of
// public/_mascot/, the files of the overview page, and those of a further page.
const PLACE =
  /^(?:project\.yaml|public\/(?!_mascot\/).+|pages\/overview\/(?:page\.yaml|overview\.md|history\.md|examples\/[^/]+\.md|public\/.+)|pages\/(?!overview\/|_assets\/)[a-z][a-z0-9-]*\/(?:page\.yaml|page\.md|public\/.+))$/u;
const FURTHER_PAGE = /^pages\/(?!overview\/)(?<page>[^/]+)\//u;

/** Why a path of the folder does not belong there, if it does not. */
function placeProblem(path: string): string | undefined {
  if (PLACE.test(path)) {
    return undefined;
  }
  if (path.startsWith('public/_mascot/')) {
    return `${path}: the folder public/_mascot belongs to the website.`;
  }
  return `${path}: the specification names no such file, and the website refuses it.`;
}

/** The names of the folders of the further pages, each once. */
function furtherPages(files: Files): readonly string[] {
  const names = [...files.keys()].flatMap(
    path => FURTHER_PAGE.exec(path)?.groups?.['page'] ?? [],
  );
  return [...new Set(names)];
}

function furtherPageProblems(files: Files): readonly string[] {
  return furtherPages(files).flatMap(page =>
    ['page.yaml', 'page.md']
      .map(file => `pages/${page}/${file}`)
      .filter(path => !files.has(path))
      .map(path => `${path}: a further page needs this file.`),
  );
}

function folderProblems(files: Files): readonly string[] {
  const found = [...files.keys()].flatMap(path => placeProblem(path) ?? []);
  if (!files.has(PROJECT)) {
    found.push(`${PROJECT}: is required.`);
  }
  const hasPages = [...files.keys()].some(path => path.startsWith('pages/'));
  if (hasPages && !files.has(PAGE)) {
    found.push(`${PAGE}: a project with pages needs its overview page.`);
  }
  return [...found, ...furtherPageProblems(files)];
}

/** The files under a folder, by their path inside it. */
function publicOf(files: Files, folder: string): PublicFiles {
  return new Map(
    [...files]
      .filter(([path]) => path.startsWith(folder))
      .map(([path, text]) => [path.slice(folder.length), text]),
  );
}

function loadProblems(
  value: {
    readonly scripts?: readonly string[] | undefined;
    readonly styles?: readonly string[] | undefined;
  },
  files: PublicFiles,
  source: string,
): readonly string[] {
  return [...(value.scripts ?? []), ...(value.styles ?? [])]
    .filter(path => !isAddress(path) && !files.has(path))
    .map(path => `${source}: names ${path}, which is not in public/.`);
}

/** The value of a YAML file checked against its schema, or its problems. */
function readYaml<T>(
  schema: z.ZodType<T>,
  text: string,
  source: string,
): { readonly value?: T; readonly problems: readonly string[] } {
  const document = parseDocument(text);
  if (document.errors.length > 0) {
    return {
      problems: document.errors.map(error => `${source}: ${error.message}`),
    };
  }
  const read = schema.safeParse(document.toJS());
  return read.success
    ? { value: read.data, problems: [] }
    : { problems: [`${source}:\n${z.prettifyError(read.error)}`] };
}

/** The list of pages names exactly the folders of the further pages. */
function pageListProblems(
  listed: readonly string[],
  folders: readonly string[],
): readonly string[] {
  return [
    ...listed
      .filter(page => !folders.includes(page))
      .map(page => `${PROJECT}: pages names ${page}, which has no folder.`),
    ...folders
      .filter(page => !listed.includes(page))
      .map(page => `${PROJECT}: pages does not name the folder ${page}.`),
  ];
}

function projectProblems(files: Files): readonly string[] {
  const { value, problems } = readYaml(
    Project,
    files.get(PROJECT) ?? '',
    PROJECT,
  );
  if (value === undefined) {
    return problems;
  }
  const found = [
    ...loadProblems(value, publicOf(files, 'public/'), PROJECT),
    ...[
      value.tag_line,
      value.summary,
      ...Object.values(value.requirements ?? {}),
    ].flatMap(text => inlineProblems(text, PROJECT)),
    ...pageListProblems(value.pages ?? [], furtherPages(files)),
  ];
  if (value.early_access !== undefined && value.released) {
    found.push(`${PROJECT}: early_access is used only with released: false.`);
  }
  return found;
}

type Hero = NonNullable<z.infer<typeof Overview>['hero']>;

/** The problems of the opening of a page whose text is the given Markdown. */
function heroProblems(
  hero: Hero,
  markdown: string,
  source: string,
): readonly string[] {
  const ids = sectionIds(markdown);
  return [
    ...[hero.title, hero.lead, hero.said, hero.after].flatMap(text =>
      text === undefined ? [] : inlineProblems(text, source),
    ),
    ...(hero.contents ?? [])
      .filter(item => item.label === undefined && !ids.includes(item.id))
      .map(
        item =>
          `${source}: contents names the section ${item.id}, which the page does not have.`,
      ),
  ];
}

/** The problems of the page.yaml in a folder of pages/, whose text is the given file. */
function pageProblems(
  files: Files,
  folder: string,
  textFile: string,
): readonly string[] {
  const source = `${folder}page.yaml`;
  const schema = folder === OVERVIEW ? Overview : Content;
  const { value, problems } = readYaml<
    z.infer<typeof Overview | typeof Content>
  >(schema, files.get(source) ?? '', source);
  if (value === undefined) {
    return problems;
  }
  const markdown = files.get(`${folder}${textFile}`) ?? '';
  return [
    ...loadProblems(value, publicOf(files, `${folder}public/`), source),
    ...(value.hero === undefined
      ? []
      : heroProblems(value.hero, markdown, source)),
  ];
}

function contentProblems(files: Files, page: string): readonly string[] {
  const folder = `pages/${page}/`;
  const path = `${folder}page.md`;
  const text = files.get(path) ?? '';
  return [
    ...pageProblems(files, folder, 'page.md'),
    ...markdownProblems(text, path, publicOf(files, `${folder}public/`)),
    ...pageTextProblems(text, path),
  ];
}

function exampleProblems(text: string, source: string): readonly string[] {
  const blocks = new Lexer().lex(text).filter(token => token.type !== 'space');
  const kinds = blocks.map(token =>
    isHeading(token) ? `h${String(token.depth)}` : token.type,
  );
  if (kinds.includes('h3')) {
    return [
      `${source}: an example written as a guide is not checked by lint/site.mts yet: add its rules there first.`,
    ];
  }
  return kinds.join(' ') === 'h2 paragraph code'
    ? []
    : [
        `${source}: an example has one second-level heading, then one paragraph and one code block.`,
      ];
}

function isCalendarDay(day: string): boolean {
  const read = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(read.getTime()) && read.toISOString().slice(0, 10) === day
  );
}

const RELEASE = /^\S+ - (?<day>\d{4}-\d{2}-\d{2})$/u;

/** The day of one release heading, or its problem. */
function releaseDay(heading: string): {
  readonly day?: string;
  readonly problem?: string;
} {
  const day = RELEASE.exec(heading)?.groups?.['day'];
  if (day === undefined) {
    return {
      problem: `${HISTORY}: a release heading reads like "## 1.2.3 - 2026-12-09"; found: ${heading}`,
    };
  }
  return isCalendarDay(day)
    ? { day }
    : { problem: `${HISTORY}: ${day} is not a day of the calendar.` };
}

function isRelease(token: Token): boolean {
  return isHeading(token) && token.depth === 2;
}

/** The problems of the release headings, and the day of each one written right. */
function releaseHeadings(text: string): {
  readonly days: readonly string[];
  readonly problems: readonly string[];
} {
  const blocks = new Lexer().lex(text).filter(token => token.type !== 'space');
  const [first] = blocks;
  const start =
    first === undefined || isRelease(first)
      ? []
      : [
          `${HISTORY}: the file starts with a release heading, such as "## 1.2.3 - 2026-12-09".`,
        ];
  const read = blocks
    .filter(isHeading)
    .filter(isRelease)
    .map(token => releaseDay(token.text));
  return {
    days: read.flatMap(release => release.day ?? []),
    problems: [...start, ...read.flatMap(release => release.problem ?? [])],
  };
}

function historyProblems(text: string): readonly string[] {
  const { days, problems } = releaseHeadings(text);
  const found = [...problems, ...markdownProblems(text, HISTORY, undefined)];
  const [first] = days;
  if (first === undefined && problems.length === 0) {
    found.push(`${HISTORY}: has no release.`);
  }
  if (first !== undefined && days.some(day => day > first)) {
    found.push(
      `${HISTORY}: a release has a later day than the first one, ${first}.`,
    );
  }
  return found;
}

function markdownFileProblems(files: Files): readonly string[] {
  const own = publicOf(files, `${OVERVIEW}public/`);
  return [...files]
    .filter(([path]) => path === POINTS || EXAMPLE.test(path))
    .flatMap(([path, text]) => [
      ...markdownProblems(text, path, own),
      ...pageTextProblems(text, path),
      ...(path === POINTS ? [] : exampleProblems(text, path)),
    ]);
}

/** Every problem the website would find in the folder. */
export function siteProblems(files: Files): readonly string[] {
  const folder = folderProblems(files);
  if (folder.length > 0) {
    return folder;
  }
  const history = files.get(HISTORY);
  return [
    ...projectProblems(files),
    ...(files.has(PAGE) ? pageProblems(files, OVERVIEW, 'overview.md') : []),
    ...furtherPages(files).flatMap(page => contentProblems(files, page)),
    ...markdownFileProblems(files),
    ...(history === undefined ? [] : historyProblems(history)),
  ];
}

/** One entry of a folder on disk: a folder, a file with its text, or a problem. */
interface Entry {
  readonly folder?: string;
  readonly file?: readonly [string, string];
  readonly problem?: string;
}

function readEntry(root: string, path: string): Entry {
  const entry = lstatSync(join(root, path));
  if (entry.isDirectory()) {
    return { folder: path };
  }
  return entry.isFile()
    ? { file: [path, readFileSync(join(root, path), 'utf8')] }
    : { problem: `${path}: site/ holds plain files only.` };
}

/**
 * The files of a folder on disk, and a problem for each entry that is not a plain file or
 * folder, such as a symbolic link, which the website refuses.
 */
export function readSite(root: string): {
  readonly files: Files;
  readonly problems: readonly string[];
} {
  const entries: Entry[] = [];
  const folders = [''];
  for (
    let folder = folders.pop();
    folder !== undefined;
    folder = folders.pop()
  ) {
    const inside = folder;
    const found = readdirSync(join(root, inside)).map(name =>
      readEntry(root, inside === '' ? name : `${inside}/${name}`),
    );
    entries.push(...found);
    folders.push(...found.flatMap(entry => entry.folder ?? []));
  }
  return {
    files: new Map(
      entries.flatMap(entry => (entry.file === undefined ? [] : [entry.file])),
    ),
    problems: entries.flatMap(entry => entry.problem ?? []),
  };
}
