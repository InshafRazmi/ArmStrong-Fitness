-- Keep deleted profiles and frozen sync requests unchanged. Their card IDs are
-- historical; only profiles without a permanent-deletion marker reserve a UID.
-- Store::open disables foreign keys around this checked migration transaction.
CREATE TEMP TABLE member_profiles_migration AS SELECT * FROM members;
DROP TABLE members;
CREATE TABLE members (
 id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 phone TEXT NOT NULL CHECK(length(trim(phone)) BETWEEN 1 AND 40), email TEXT NOT NULL,
 nfc_id TEXT COLLATE NOCASE CHECK(nfc_id IS NULL OR length(nfc_id) BETWEEN 1 AND 128),
 joined_on TEXT NOT NULL, version INTEGER NOT NULL CHECK(version > 0),
 archived_at TEXT, archived_by_user_id TEXT REFERENCES users(id)
);
INSERT INTO members SELECT * FROM member_profiles_migration;
DROP TABLE member_profiles_migration;
CREATE INDEX member_archive_name ON members(archived_at,name);
CREATE INDEX member_nfc_lookup ON members(nfc_id);
CREATE TRIGGER members_nfc_insert BEFORE INSERT ON members
 WHEN NEW.nfc_id IS NOT NULL
 AND COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 AND EXISTS(SELECT 1 FROM members m WHERE m.nfc_id=NEW.nfc_id AND m.id<>NEW.id
 AND NOT EXISTS(SELECT 1 FROM member_deletions d WHERE d.id=m.id))
 BEGIN SELECT RAISE(ABORT,'This NFC card is already assigned to another member'); END;
CREATE TRIGGER members_nfc_update BEFORE UPDATE ON members
 WHEN NEW.nfc_id IS NOT NULL
 AND COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 AND EXISTS(SELECT 1 FROM members m WHERE m.nfc_id=NEW.nfc_id AND m.id<>NEW.id
 AND NOT EXISTS(SELECT 1 FROM member_deletions d WHERE d.id=m.id))
 BEGIN SELECT RAISE(ABORT,'This NFC card is already assigned to another member'); END;
CREATE TRIGGER member_archive_pair_insert BEFORE INSERT ON members WHEN
 (NEW.archived_at IS NULL)<>(NEW.archived_by_user_id IS NULL)
 BEGIN SELECT RAISE(ABORT,'Archive timestamp and staff actor must be set together'); END;
CREATE TRIGGER member_archive_pair_update BEFORE UPDATE ON members WHEN
 (NEW.archived_at IS NULL)<>(NEW.archived_by_user_id IS NULL)
 OR (OLD.archived_at IS NOT NULL AND (NEW.archived_at IS NOT OLD.archived_at OR NEW.archived_by_user_id IS NOT OLD.archived_by_user_id))
 BEGIN SELECT RAISE(ABORT,'Archive history cannot be removed or overwritten'); END;
CREATE TRIGGER member_linked_delete BEFORE DELETE ON members WHEN
 EXISTS(SELECT 1 FROM membership_periods WHERE member_id=OLD.id)
 OR EXISTS(SELECT 1 FROM attendance WHERE member_id=OLD.id)
 OR EXISTS(SELECT 1 FROM invoices WHERE member_id=OLD.id)
 OR EXISTS(SELECT 1 FROM payments WHERE member_id=OLD.id)
 OR EXISTS(SELECT 1 FROM nfc_cards WHERE member_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'Linked members must be archived; history cannot be deleted'); END;
CREATE TRIGGER deleted_member_edit BEFORE UPDATE ON members
 WHEN EXISTS(SELECT 1 FROM member_deletions WHERE id=OLD.id)
 AND COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 BEGIN SELECT RAISE(ABORT,'Deleted members cannot be edited'); END;
CREATE TRIGGER member_card_insert AFTER INSERT ON members WHEN NEW.nfc_id IS NOT NULL
 AND COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 BEGIN INSERT INTO nfc_cards VALUES(lower(hex(randomblob(16))),NEW.id,NEW.nfc_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NULL); END;
CREATE TRIGGER member_card_update AFTER UPDATE OF nfc_id ON members WHEN OLD.nfc_id IS NOT NEW.nfc_id
 AND COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 BEGIN
  UPDATE nfc_cards SET revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE member_id=NEW.id AND revoked_at IS NULL;
  INSERT INTO nfc_cards SELECT lower(hex(randomblob(16))),NEW.id,NEW.nfc_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),NULL WHERE NEW.nfc_id IS NOT NULL;
 END;
CREATE TRIGGER business_members_insert AFTER INSERT ON members
 WHEN COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 BEGIN
  INSERT INTO business_dirty VALUES('members',CAST(NEW.id AS TEXT),NULL,json_object('id',NEW.id,'name',NEW.name,'phone',NEW.phone,'email',NEW.email,'nfc_id',NEW.nfc_id,'joined_on',NEW.joined_on,'version',NEW.version,'archived_at',NEW.archived_at,'archived_by_user_id',NEW.archived_by_user_id))
  ON CONFLICT(table_name,record_id) DO UPDATE SET after_json=excluded.after_json;
 END;
CREATE TRIGGER business_members_update AFTER UPDATE ON members
 WHEN COALESCE((SELECT value FROM metadata WHERE key='business_import'),'0')<>'1'
 BEGIN
  INSERT INTO business_dirty VALUES('members',CAST(NEW.id AS TEXT),json_object('id',OLD.id,'name',OLD.name,'phone',OLD.phone,'email',OLD.email,'nfc_id',OLD.nfc_id,'joined_on',OLD.joined_on,'version',OLD.version,'archived_at',OLD.archived_at,'archived_by_user_id',OLD.archived_by_user_id),json_object('id',NEW.id,'name',NEW.name,'phone',NEW.phone,'email',NEW.email,'nfc_id',NEW.nfc_id,'joined_on',NEW.joined_on,'version',NEW.version,'archived_at',NEW.archived_at,'archived_by_user_id',NEW.archived_by_user_id))
  ON CONFLICT(table_name,record_id) DO UPDATE SET after_json=excluded.after_json;
 END;
PRAGMA user_version=13;
