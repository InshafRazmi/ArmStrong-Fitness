use super::*;

const COLUMNS: &[&str] = &[
    "member",
    "phone",
    "createdAt",
    "joinedOn",
    "gender",
    "nfc",
    "plan",
    "expiry",
    "status",
    "due",
    "credit",
    "trainer",
    "actions",
];
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MemberTablePreferences {
    pub version: u8,
    pub columns: Vec<String>,
}
impl Default for MemberTablePreferences {
    fn default() -> Self {
        Self {
            version: 1,
            columns: [
                "member", "phone", "plan", "expiry", "status", "due", "actions",
            ]
            .map(str::to_string)
            .to_vec(),
        }
    }
}
impl MemberTablePreferences {
    fn validate(&self) -> Result<()> {
        let unique = std::collections::BTreeSet::from_iter(self.columns.iter());
        if self.version != 1
            || self.columns.len() > COLUMNS.len()
            || unique.len() != self.columns.len()
            || !self
                .columns
                .iter()
                .all(|column| COLUMNS.contains(&column.as_str()))
            || !self.columns.iter().any(|column| column == "member")
            || !self.columns.iter().any(|column| column == "actions")
        {
            return Err("Choose valid member columns and keep Member and Actions visible".into());
        }
        Ok(())
    }
}
impl Store {
    // Display preferences belong to this computer, outside the synchronized business database.
    fn ui_preferences_path(&self) -> std::path::PathBuf {
        self.path.with_extension("ui-preferences.sqlite3")
    }
    pub fn member_table_preferences(&self) -> Result<MemberTablePreferences> {
        let path = self.ui_preferences_path();
        if !path
            .try_exists()
            .map_err(|e| format!("Could not read column preferences: {e}"))?
        {
            return Ok(MemberTablePreferences::default());
        }
        let conn = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(db_error)?;
        let encoded: Option<String> = conn
            .query_row(
                "SELECT value FROM ui_preferences WHERE key='member_columns_v1'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(db_error)?;
        let preferences: MemberTablePreferences = match encoded {
            None => MemberTablePreferences::default(),
            Some(encoded) if encoded.len() <= 2048 => serde_json::from_str(&encoded)
                .map_err(|_| "Saved column preferences are invalid. Choose the columns again.")?,
            Some(_) => {
                return Err(
                    "Saved column preferences are too large. Choose the columns again.".into(),
                )
            }
        };
        preferences.validate()?;
        Ok(preferences)
    }
    pub fn save_member_table_preferences(
        &self,
        preferences: MemberTablePreferences,
    ) -> Result<MemberTablePreferences> {
        preferences.validate()?;
        let encoded = serde_json::to_string(&preferences).map_err(|e| e.to_string())?;
        let mut conn = Connection::open(self.ui_preferences_path()).map_err(db_error)?;
        conn.busy_timeout(Duration::from_secs(5))
            .map_err(db_error)?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(db_error)?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS ui_preferences(key TEXT PRIMARY KEY,value TEXT NOT NULL)",
        )
        .map_err(db_error)?;
        tx.execute("INSERT INTO ui_preferences(key,value) VALUES('member_columns_v1',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [encoded]).map_err(db_error)?;
        tx.commit().map_err(db_error)?;
        Ok(preferences)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn member_columns_persist_locally_without_touching_business_records_or_sync() {
        let path = std::env::temp_dir().join(format!("armstrong-columns-{}.sqlite3", id()));
        let store = Store::open(&path).unwrap();
        let before = store.snapshot().unwrap();
        assert_eq!(
            store.member_table_preferences().unwrap(),
            MemberTablePreferences::default()
        );
        assert!(!store.ui_preferences_path().exists());
        let choice = MemberTablePreferences {
            version: 1,
            columns: vec!["member".into(), "createdAt".into(), "actions".into()],
        };
        store.save_member_table_preferences(choice.clone()).unwrap();
        store
            .save_member_table_preferences(MemberTablePreferences::default())
            .unwrap();
        store.save_member_table_preferences(choice.clone()).unwrap();
        assert_eq!(store.snapshot().unwrap(), before);
        let reopened = Store::open(&path).unwrap();
        assert_eq!(reopened.member_table_preferences().unwrap(), choice);
        assert_eq!(reopened.snapshot().unwrap(), before);
        let other_path = path.with_extension("other.sqlite3");
        let other = Store::open(&other_path).unwrap();
        assert_eq!(
            other.member_table_preferences().unwrap(),
            MemberTablePreferences::default()
        );
        let preferences_path = store.ui_preferences_path();
        drop(other);
        drop(reopened);
        drop(store);
        for file in [preferences_path, path, other_path] {
            let _ = std::fs::remove_file(file);
        }
    }
    #[test]
    fn invalid_columns_cannot_replace_a_saved_selection() {
        let path = std::env::temp_dir().join(format!("armstrong-columns-{}.sqlite3", id()));
        let store = Store::open(&path).unwrap();
        let selected = MemberTablePreferences::default();
        store
            .save_member_table_preferences(selected.clone())
            .unwrap();
        for columns in [
            vec!["actions"],
            vec!["member"],
            vec!["member", "actions", "phone", "phone"],
            vec!["member", "actions", "unknown"],
        ] {
            assert!(store
                .save_member_table_preferences(MemberTablePreferences {
                    version: 1,
                    columns: columns.into_iter().map(str::to_string).collect()
                })
                .is_err());
        }
        assert!(store
            .save_member_table_preferences(MemberTablePreferences {
                version: 2,
                ..selected.clone()
            })
            .is_err());
        assert_eq!(store.member_table_preferences().unwrap(), selected);
        let preferences_path = store.ui_preferences_path();
        drop(store);
        for file in [preferences_path, path] {
            let _ = std::fs::remove_file(file);
        }
    }
}
