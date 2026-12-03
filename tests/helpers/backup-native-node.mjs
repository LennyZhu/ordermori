import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { readNoticePngHeader } from '../../src/domain/noticePng.ts';
import { port } from './notice-bilingual.mjs';

const require = createRequire(import.meta.url);
const sha256 = async value => createHash('sha256').update(value).digest('hex');

// Execute production JS with temporary host files and SQLite. Expo APIs and
// the system picker/decoder are adapters here, with no native iOS assertions.
export function nativeBackupNode(fixture) {
  let picked, fault;
  const location = part => typeof part !== 'string' ? part.path : part.startsWith('file:') ? fileURLToPath(part) : part;
  class Location {
    constructor(...parts) { this.path = join(...parts.map(location)); }
    get uri() { return pathToFileURL(this.path).href; }
    get exists() { return existsSync(this.path); }
  }
  class Directory extends Location {
    async create({ intermediates, idempotent } = {}) { mkdirSync(this.path, { recursive: intermediates || idempotent }); }
    async delete() { rmSync(this.path, { recursive: true }); }
  }
  class File extends Location {
    get size() { return this.exists ? statSync(this.path).size : 0; }
    get parentDirectory() { return new Directory(dirname(this.path)); }
    async create() { closeSync(openSync(this.path, 'wx')); }
    async copy(target) { copyFileSync(this.path, target.path, 1); }
    async delete() { rmSync(this.path); }
    async digest(algorithm) {
      if (algorithm !== 'SHA-256') throw Error('Unexpected digest algorithm');
      return sha256(readFileSync(this.path));
    }
    open(mode) {
      const path = this.path, fd = openSync(path, mode);
      return {
        offset: 0,
        async readBytes(length) {
          const out = Buffer.alloc(length), size = readSync(fd, out, 0, length, this.offset);
          this.offset += size;
          return out.subarray(0, size);
        },
        async writeBytes(bytes) {
          if (fault === 'restore media write' && path.includes('/ordermori/restored/')) throw Error('Synthetic restored media I/O failure');
          this.offset += writeSync(fd, bytes, 0, bytes.length, this.offset);
        },
        close: () => closeSync(fd),
      };
    }
  }
  const cache = join(fixture.dir, 'cache'), documents = join(fixture.dir, 'documents'), business = new Directory(documents, 'original');
  const platform = {
    'react-native': { Platform: { OS: 'ios' }, Image: { getSize: async uri => readNoticePngHeader(readFileSync(location(uri))) } },
    'expo-file-system': { Directory, File, FileMode: { ReadOnly: 'r', WriteOnly: 'r+' }, Paths: { cache, document: documents, availableDiskSpace: 2 ** 30 } },
    'expo-crypto': { randomUUID, CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digestStringAsync: (_algorithm, value) => sha256(value) },
    'expo-document-picker': { getDocumentAsync: async () => ({ canceled: false, assets: [{ uri: pathToFileURL(picked).href, name: 'OrderMori-test.ordermori.zip' }] }) },
    'expo-sqlite': { openDatabaseAsync: async (name, _options, uri) => {
      const path = name === ':memory:' ? name : join(location(uri), name);
      const db = { path, raw: new DatabaseSync(path) };
      db.execAsync = async sql => db.raw.exec(sql);
      db.closeAsync = async () => db.raw.close();
      return db;
    } },
    './native': {
      databasePort(database) {
        const adapter = { ...port(database.raw), sha256 }, exec = adapter.exec;
        adapter.exec = async sql => {
          if (fault === 'migration' && database.path.endsWith('validate.sqlite') && sql.startsWith('PRAGMA query_only=OFF')) throw Error('Synthetic migration I/O failure');
          return exec(sql);
        };
        return adapter;
      },
      async snapshotDatabase(destination) {
        destination.raw.close();
        rmSync(destination.path);
        fixture.db.prepare('VACUUM INTO ?').run(destination.path);
        destination.raw = new DatabaseSync(destination.path);
      },
    },
    './mediaRoot': { businessMediaRoot: () => {
      const { media_generation: generation } = fixture.db.prepare('SELECT media_generation FROM backup_state WHERE id=1').get();
      return generation ? new Directory(documents, 'ordermori', 'restored', generation) : business;
    } },
    './paymentLinkCrypto': { paymentLinkRuntime: { sha256 } },
    '../i18n/index': require('../../src/i18n/index.ts'),
  };
  function load(file) {
    const compiled = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    runInNewContext(compiled, { exports, require(name) {
      if (Object.hasOwn(platform, name)) return platform[name];
      return name.startsWith('.') ? require(resolve(dirname(file), name + '.ts')) : require(name);
    } });
    return exports;
  }
  return {
    backup: load('src/data/backupNative.ts'), notices: load('src/data/noticeFiles.ts'),
    business: business.path, work: join(cache, 'ordermori-backup-work'), documents,
    choose: file => { picked = file; }, failAt: stage => { fault = stage; },
  };
}
