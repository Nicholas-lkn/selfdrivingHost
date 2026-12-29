"""Train the street detector: python -m detector.train --data pictures.tar --out runs/first

Nothing here knows about any cloud. It reads one path and writes another, so the same command
runs on a laptop, in Colab, or in a container with a storage bucket mounted as a folder.
Start it again with the same --out and it carries on from the last finished round."""
import argparse
import json
import math
import os
import platform
import time
from pathlib import Path

import torch

from .base import NAME, REVISION, base_detector, load_checkpoint
from .data import batch, load, unpack
from .export import export
from .score import score


def arguments(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", type=Path, required=True, help="the folder or .tar from npm run pictures")
    p.add_argument("--out", type=Path, required=True, help="where checkpoints and the finished model go")
    p.add_argument("--rounds", type=int, default=20, help="times to go through every picture")
    p.add_argument("--batch", type=int, default=16, help="pictures per step")
    p.add_argument("--rate", type=float, default=2e-4, help="learning rate at its highest")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--limit", type=int, help="use only this many pictures, for a quick test")
    a = p.parse_args(argv)
    if min(a.rounds, a.batch, a.limit or 1) < 1:
        p.error("--rounds, --batch and --limit must be at least 1")
    return a


def say(event: str, **more) -> None:
    """One JSON object per line. Cloud logs can then filter and chart the numbers."""
    print(json.dumps({"event": event, **more}), flush=True)


def save(state: dict, path: Path) -> None:
    """Write beside the old file, then swap, so a crash never leaves half a checkpoint."""
    part = path.with_suffix(".part")
    torch.save(state, part)
    os.replace(part, path)


def main(argv: list[str] | None = None) -> None:
    a = arguments(argv)
    settings = {"rounds": a.rounds, "batch": a.batch, "rate": a.rate, "seed": a.seed, "limit": a.limit, "data": a.data.name, "base": f"{NAME}@{REVISION}"}
    a.out.mkdir(parents=True, exist_ok=True)
    checkpoint = a.out / "checkpoint.pt"
    if (a.out / "report.json").exists():
        say("already finished", out=str(a.out))
        return
    before = load_checkpoint(checkpoint) if checkpoint.exists() else None
    if before and before["settings"] != settings:
        raise SystemExit(f"{a.out} holds a run with other settings: {before['settings']}. Use a new --out.")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    torch.manual_seed(a.seed)
    torch.set_float32_matmul_precision("high")
    folder = unpack(a.data)
    train, val = load(folder, "train", a.limit), load(folder, "val", a.limit)
    kinds = [c["name"] for c in train.truth["categories"]]
    chip = torch.cuda.get_device_name() if device.type == "cuda" else platform.processor() or platform.machine()
    say("ready", device=device.type, chip=chip, train=len(train.ids), val=len(val.ids), kinds=kinds)

    network = base_detector(kinds).to(device)
    # The backbone already sees well, so change it gently.
    backbone = [p for n, p in network.named_parameters() if "backbone" in n and p.requires_grad]
    rest = [p for n, p in network.named_parameters() if "backbone" not in n and p.requires_grad]
    optimizer = torch.optim.AdamW([{"params": backbone, "lr": a.rate / 4}, {"params": rest, "lr": a.rate}], weight_decay=1e-4)
    each = math.ceil(len(train.ids) / a.batch)
    steps, warm = each * a.rounds, min(200, each * a.rounds // 10 + 1)
    schedule = torch.optim.lr_scheduler.LambdaLR(optimizer, lambda s: min(1, (s + 1) / warm) * (0.02 + 0.98 * (1 + math.cos(math.pi * min(1, s / steps))) / 2))
    first, history = 0, []
    if before:
        network.load_state_dict(before["network"])
        optimizer.load_state_dict(before["optimizer"])
        schedule.load_state_dict(before["schedule"])
        first, history = before["round"], before["history"]
        say("resumed", round=first)

    for r in range(first, a.rounds):
        # Each round has its own seed, so a resumed run sees the same order as an unbroken one.
        chance = torch.Generator().manual_seed(a.seed * 1000 + r)
        order, began, total = torch.randperm(len(train.ids), generator=chance).tolist(), time.monotonic(), 0.0
        network.train()
        for start in range(0, len(order), a.batch):
            x, labels = batch(train, order[start : start + a.batch], device, vary=chance)
            loss = network(pixel_values=x, labels=labels).loss
            if not torch.isfinite(loss):
                raise SystemExit("The loss stopped being a number. Try a lower --rate.")
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(network.parameters(), 0.1)
            optimizer.step()
            schedule.step()
            total += loss.item()
        seconds = time.monotonic() - began
        result = score(network, val, device, a.batch)
        history.append({"round": r + 1, "loss": round(total / each, 4), "seconds": round(seconds, 1), "average_precision": result["average_precision"]})
        say("round", of=a.rounds, pictures_per_second=round(len(order) / seconds, 1), **history[-1])
        save({"network": network.state_dict(), "optimizer": optimizer.state_dict(), "schedule": schedule.state_dict(), "round": r + 1, "history": history, "settings": settings}, checkpoint)

    result = score(network, val, device, a.batch)
    export(network, a.out / "street.onnx", batch(val, [0], device)[0])
    # The report comes last: once it exists, the run is complete.
    (a.out / "report.json").write_text(json.dumps({"settings": settings, "kinds": kinds, "chip": chip, "result": result, "history": history}, indent=2))
    say("finished", megabytes=round((a.out / "street.onnx").stat().st_size / 1e6, 1), **result)


if __name__ == "__main__":
    main()
