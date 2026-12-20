// Which package of this repository a file belongs to, and the tag a release of a package
// gets. Core is made from everything outside connectors/; each connector is made from
// connectors/<id>/. The tests of a connector belong to it too, so a change to them releases
// the connector and not core.
//
//   core              tag v<version>
//   connector <id>    tag <id>-v<version>

/** One package of the repository: its folder, and what its release tags start with. */
export interface Package {
  readonly directory: string;
  readonly tagPrefix: string;
}

/** The core package. */
export const CORE: Package = { directory: '.', tagPrefix: '' };

/** The package of the connector with the given id. */
export function connector(id: string): Package {
  return { directory: `connectors/${id}`, tagPrefix: `${id}-` };
}

// The folders whose subfolders are each one connector's: its code and its tests.
const CONNECTOR_PATH =
  /^(?:connectors|test\/connectors|test\/live)\/([^/]+)\//u;

/** The package a file belongs to, by its path from the root of the repository. */
export function packageOfPath(path: string): Package {
  const id = CONNECTOR_PATH.exec(path)?.[1];
  return id === undefined ? CORE : connector(id);
}

/** The packages the files belong to, each once: core first, then the connectors by id. */
export function packagesOfPaths(paths: readonly string[]): readonly Package[] {
  const directories = new Set(paths.map(path => packageOfPath(path).directory));
  const ids = [...directories]
    .filter(directory => directory !== CORE.directory)
    .map(directory => directory.slice('connectors/'.length))
    .toSorted((a, b) => a.localeCompare(b));
  const connectors = ids.map(id => connector(id));
  return directories.has(CORE.directory) ? [CORE, ...connectors] : connectors;
}

/** The tag of a release of the package. */
export function tagOf(pkg: Package, version: string): string {
  return `${pkg.tagPrefix}v${version}`;
}

/** A release tag, read: the package it releases, and the version. */
export interface TaggedRelease {
  readonly package: Package;
  readonly version: string;
}

const TAG = /^(?:([a-z0-9]+(?:-[a-z0-9]+)*)-)?v(\d+\.\d+\.\d+)$/u;

/** The package and version a release tag names. Throws for any other text. */
export function packageOfTag(tag: string): TaggedRelease {
  const match = TAG.exec(tag);
  const version = match?.[2];
  if (match === null || version === undefined) {
    throw new Error(
      `"${tag}" is not a release tag: core is tagged vX.Y.Z, a connector <id>-vX.Y.Z`,
    );
  }
  const id = match[1];
  return { package: id === undefined ? CORE : connector(id), version };
}
