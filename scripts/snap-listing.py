#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["craft-store==3.5.0", "typer==0.29.5"]
# ///
import hashlib
import json
from pathlib import Path
from typing import Annotated

import typer
from craft_store import UbuntuOneStoreClient, endpoints
from craft_store.errors import CraftStoreError
from rich import print
from rich.markup import escape

STORE = "https://dashboard.snapcraft.io"
SNAP_ID = "cutBsEVrLzSI6MJzxLv3DnLrWjjHIbH8"  # alto
URL = f"{STORE}/dev/api/snaps/{SNAP_ID}/binary-metadata"

# In the order the listing shows them.
MEDIA = [("banner", "snap-banner.png")] + [("screenshot", f"snap-screenshot-{n}.png") for n in range(1, 6)]

# Locals hold the store login, so they mustn't show up in a traceback.
app = typer.Typer(add_completion=False, pretty_exceptions_show_locals=False)


def show(title: str, media: list[dict]) -> None:
    print(f"[bold]{title}[/bold]")
    for m in media:
        print(f"  [cyan]{m['type']:10}[/cyan] {escape(m['filename'])}")


@app.command()
def main(
    directory: Annotated[
        Path, typer.Argument(exists=True, file_okay=False, help="The website's pictures: apps/website/out/media.")
    ],
    dry_run: Annotated[bool, typer.Option("--dry-run", help="Show what would change, and change nothing.")] = False,
) -> None:
    """Replace the Snap Store listing's banner and screenshots with the website's pictures, when they've changed.

    Needs SNAPCRAFT_STORE_CREDENTIALS, from `snapcraft export-login`.
    """
    info, files = [], {}
    for kind, name in MEDIA:
        data = (directory / name).read_bytes()
        info.append({"key": name, "type": kind, "filename": name, "hash": hashlib.sha256(data).hexdigest()})
        files[name] = (name, data, "image/png")

    try:
        store = UbuntuOneStoreClient(
            base_url=STORE,
            storage_base_url="https://storage.snapcraftcontent.com",
            auth_url="https://login.ubuntu.com",
            endpoints=endpoints.U1_SNAP_STORE,
            application_name="alto-snap-listing",
            user_agent="alto-snap-listing",
            environment_auth="SNAPCRAFT_STORE_CREDENTIALS",
            ephemeral=True,
        )
        current = store.request("GET", URL, headers={"Accept": "application/json"}).json()
        icon = [m for m in current if m["type"] == "icon"]
        # The banner's place in the store's answer means nothing; the screenshots' order does.
        listed = sorted((m for m in current if m["type"] != "icon"), key=lambda m: m["type"])

        if [(m["type"], m["hash"]) for m in listed] == [(m["type"], m["hash"]) for m in info]:
            print("[green]✓[/green] The listing already has these pictures.")
            return
        show("On the listing now", listed)
        show("New pictures", info)
        if dry_run:
            print("[yellow]Dry run:[/yellow] nothing changed.")
            return
        # A PUT replaces everything it isn't given, so the icon (snapcraft.yaml's) goes back as it is.
        body = {"info": json.dumps(icon + info)}
        store.request("PUT", URL, headers={"Accept": "application/json"}, data=body, files=files)
    except CraftStoreError as error:
        print(f"[bold red]✗ Couldn't update the listing:[/bold red] {escape(str(error))}")
        raise typer.Exit(1) from error
    print("[green]✓[/green] Updated the listing.")


if __name__ == "__main__":
    app()
