# Backups

Every night at **23:45 IST** a GitHub Action (`.github/workflows/backup.yml`) downloads every record from the Hostinger server table `truck_operations` and saves it here:

- `dadri-backup_YYYY-MM-DD.json` – full snapshot for that day (all records ever saved, not only that day's)
- `latest.json` – always the most recent snapshot

To take a backup right now: **Actions → Daily database backup → Run workflow**.

File format:
```json
{ "exported_at": "...", "table": "truck_operations", "count": 123, "records": [ { ... } ] }
```
