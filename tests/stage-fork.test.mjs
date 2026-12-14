import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LabStore } from '../src/main/lab/store.mjs';

test('fork snapshots the live stage with its assets and isolates later edits', t => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'skillslab-stage-fork-'));
  t.after(() => fs.rmSync(workspace, {recursive:true, force:true}));
  const store = new LabStore(workspace);
  const parent = store.create();
  const src = path.join(store.dir(parent.id), 'stage.dxproj');
  fs.mkdirSync(path.join(src,'assets'), {recursive:true});
  fs.writeFileSync(path.join(src,'project.json'), JSON.stringify({format:'directorx.project/1'}));
  fs.writeFileSync(path.join(src,'assets','mesh'), 'mesh');
  fs.writeFileSync(path.join(src,'.writer.lock'), JSON.stringify({pid:process.pid}));
  const writer = new DatabaseSync(path.join(src,'events.db'));
  try {
    writer.exec("PRAGMA journal_mode=WAL; CREATE TABLE events(name); INSERT INTO events VALUES ('camera')");
    const child = store.fork(parent.id);
    writer.exec("INSERT INTO events VALUES ('light')");
    const dst = path.join(store.dir(child.id), 'stage.dxproj');
    const reader = new DatabaseSync(path.join(dst,'events.db'), {readOnly:true});
    try { assert.equal(reader.prepare('SELECT count(*) n FROM events').get().n, 1); }
    finally { reader.close(); }
    assert.equal(fs.readFileSync(path.join(dst,'assets','mesh'),'utf8'), 'mesh');
    assert.equal(fs.existsSync(path.join(dst,'.writer.lock')), false);
    assert.throws(() => store.remove(parent.id), /3D/);
  } finally { writer.close(); }
});
