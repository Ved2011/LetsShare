# Operations scripts

## Database backup

Set the PostgreSQL environment variables used by `pg_dump`, then run:

```bash
./scripts/backup-db.sh /var/backups/letsshare
```

The script creates a compressed backup and removes backups older than 14 days. Store the backup directory on a separate disk or cloud bucket for production recovery.
