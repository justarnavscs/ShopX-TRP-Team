/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openTeamSqlite} from '../team/sqlite-store.mjs';

test('Team local store keeps the accounting write group atomic through rollback and reopen',()=>{
  const parent=mkdtempSync(join(tmpdir(),'shopx-sqlite-contract-'));
  const directory=join(parent,'data');
  let db;
  try{
    db=openTeamSqlite(directory);
    db.run('INSERT INTO users VALUES (?,?,?,?,?)','fixture','owner@example.test','not-a-password','owner',1);
    db.run('INSERT INTO workspace VALUES (1,?)','{"rev":0}');
    db.run('INSERT INTO upi_profile VALUES (1,?)','fixture@bank');
    db.run('INSERT INTO upi_quotes VALUES (?,?,?,?,?,?)','Q-1','fixture','test','fixture@bank',125,1);
    assert.throws(()=>db.run('INSERT INTO receipts VALUES (?,?)','other','missing-user'),/FOREIGN KEY/);

    function checkout(){
      db.run('UPDATE workspace SET data=? WHERE id=1','{"rev":1}');
      db.run('INSERT INTO receipts VALUES (?,?)','R-1','fixture');
      db.run('INSERT INTO retries VALUES (?,?,?,?,?)','fixture','key','hash','"R-1"',1);
      db.run('DELETE FROM upi_quotes WHERE id=?','Q-1');
      return 'R-1';
    }
    assert.throws(()=>db.inTx(()=>{
      checkout();
      throw new Error('Synthetic rollback check');
    }),/Synthetic rollback check/);
    assert.equal(db.get('SELECT data FROM workspace WHERE id=1').data,'{"rev":0}');
    assert.equal(db.get('SELECT id FROM receipts WHERE id=?','R-1'),undefined);
    assert.equal(db.get('SELECT key FROM retries WHERE key=?','key'),undefined);
    assert.equal(db.get('SELECT id FROM upi_quotes WHERE id=?','Q-1').id,'Q-1');

    assert.equal(db.inTx(checkout),'R-1');
    db.close();
    db=null;
    db=openTeamSqlite(directory);
    assert.equal(db.get('SELECT data FROM workspace WHERE id=1').data,'{"rev":1}');
    assert.equal(db.all('SELECT id FROM receipts').length,1);
    assert.equal(db.get('SELECT result FROM retries WHERE key=?','key').result,'"R-1"');
    assert.equal(db.get('SELECT id FROM upi_quotes WHERE id=?','Q-1'),undefined);
  }finally{
    db?.close();
    rmSync(parent,{recursive:true,force:true});
  }
});
