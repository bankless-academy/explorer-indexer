# Server setup

The indexer runs as a systemd service (`envio start`), not in tmux.

| File | Installed at |
|---|---|
| `envio-indexer.service` | `/etc/systemd/system/` (restarts on crash) |
| `envio-watchdog.service` + `.timer` | `/etc/systemd/system/` (every 5 min) |
| `envio-watchdog.sh` | `/usr/local/bin/` (restarts the indexer if Base stops advancing for 10 min) |

Install: copy the files, then `systemctl daemon-reload && systemctl enable --now envio-indexer envio-watchdog.timer`.

Day to day:

- Logs: `journalctl -u envio-indexer -f`
- State: `systemctl status envio-indexer`
- Watchdog restarts: `journalctl -u envio-watchdog`
- Restart after a pull: `systemctl restart envio-indexer`
- Full re-sync: `systemctl stop envio-indexer`, run `npx envio start -r` once by hand, Ctrl-C when synced, then `systemctl start envio-indexer`
- Envio console: `ssh -L 9898:localhost:9898 <server>`, then open https://envio.dev/console

Never run `pnpm dev` on the server: it would start a second indexer on the same database.

Postgres (5433) and Hasura (8080) are bound to 127.0.0.1 in `generated/docker-compose.yaml`; nginx serves Hasura publicly.
