# Data Volume Seed Image (`infra/data-volume`)

Docker seed container image used by the `data-init` service in the root [`compose.yaml`](../../compose.yaml) to bootstrap the `novelverse_data` volume (`/data/pgdata` and `/data/storage`).

## Files

| File | Purpose |
| --- | --- |
| [`Dockerfile`](Dockerfile) | Builds an `alpine:3.20` image containing `/seed/volume-data.tar.gz` and `/entrypoint.sh`. |
| [`entrypoint.sh`](entrypoint.sh) | Restores `/seed/volume-data.tar.gz` into `DATA_DIR` (default `/data`) when `FORCE_RESTORE=1` or when `$TARGET/pgdata` is missing and `$TARGET/storage/public/assets` is empty; ensures `storage/public/assets` and `storage/uploads` exist with `1000:1000` ownership. |
| `volume-data.tar.gz` *(gitignored)* | Local compressed archive holding pre-seeded PostgreSQL cluster data and `storage/` files. Not committed to the repository; pulled via `minhdz163/novelverse-data:latest` or created locally when packaging a data image. |

## Usage

When starting the root Compose stack with a pre-populated data image:

```powershell
docker pull minhdz163/novelverse-data:latest
$env:DATA_IMAGE="minhdz163/novelverse-data:latest"
docker compose --env-file backend/.env up -d
```

Set `FORCE_RESTORE=1` in the `data-init` environment only if you intend to overwrite an existing volume's database and asset files.
