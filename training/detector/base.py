"""The detector training starts from: D-FINE nano, already taught everyday objects. Apache-2.0."""
from pathlib import Path

import torch
from transformers import DFineForObjectDetection

NAME = "ustc-community/dfine-nano-coco"
REVISION = "066438d3d8f0da137a37b38fdf3368fd4afceced"  # one exact version, so runs can be repeated


def base_detector(kinds: list[str]) -> DFineForObjectDetection:
    """The base network with its last layer swapped for one that answers with our own kinds."""
    return DFineForObjectDetection.from_pretrained(
        NAME, revision=REVISION, num_labels=len(kinds), ignore_mismatched_sizes=True,
        id2label=dict(enumerate(kinds)), label2id={k: i for i, k in enumerate(kinds)},
    )


def load_checkpoint(path: Path) -> dict:
    # weights_only stops a tampered file from running code.
    return torch.load(path, map_location="cpu", weights_only=True)


if __name__ == "__main__":  # the Dockerfile runs this to store the network inside the image
    base_detector(["anything"])
