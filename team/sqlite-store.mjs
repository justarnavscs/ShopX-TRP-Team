/* SPDX-License-Identifier: MIT OR Apache-2.0 */
import {mkdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

// Local/LAN only: this file-bound driver does not implement hosted persistence.
export function openTeamSqlite(directory) {
  mkdirSync(directory,{mode:0o700,recursive:true});
  if(process.platform!=='win32'&&(statSync(directory).mode&0o077))
    throw new Error('The data directory must be private to the operating-system account (chmod 700).');
  const db=new DatabaseSync(join(directory,'shopx.sqlite'));
  try {
    db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','cashier')), active INTEGER NOT NULL DEFAULT 1);
      CREATE UNIQUE INDEX IF NOT EXISTS only_owner ON users(role) WHERE role='owner';
      CREATE TABLE IF NOT EXISTS invites (digest TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id));
      CREATE TABLE IF NOT EXISTS retries (user TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(user,key));
      CREATE TABLE IF NOT EXISTS team_roles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, permissions TEXT NOT NULL, template INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS staff_roles (user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL REFERENCES team_roles(id));
      CREATE TABLE IF NOT EXISTS invite_roles (email TEXT PRIMARY KEY REFERENCES invites(email) ON DELETE CASCADE, role TEXT NOT NULL REFERENCES team_roles(id));
      CREATE TABLE IF NOT EXISTS team_alert_settings (id INTEGER PRIMARY KEY CHECK(id=1), maximum INTEGER NOT NULL, opening INTEGER NOT NULL);

      CREATE TABLE IF NOT EXISTS upi_profile (id INTEGER PRIMARY KEY CHECK(id=1), vpa TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS upi_quotes (id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), request TEXT NOT NULL, vpa TEXT NOT NULL, paise INTEGER NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS upi_quotes_expiry ON upi_quotes(expires);
      CREATE INDEX IF NOT EXISTS upi_quotes_actor ON upi_quotes(actor);
    `);
  }catch(error){
    db.close();
    throw error;
  }
  return {
    get:(sql,...params)=>db.prepare(sql).get(...params),
    all:(sql,...params)=>db.prepare(sql).all(...params),
    run:(sql,...params)=>db.prepare(sql).run(...params),
    // The callback is synchronous. A hosted adapter needs a separate
    // async request-scoped transaction API, not a swap-in async driver.
    inTx(work){
      db.exec('BEGIN IMMEDIATE');
      try{
        const result=work();
        db.exec('COMMIT');
        return result;
      }catch(error){
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close:()=>db.close()
  };
}
