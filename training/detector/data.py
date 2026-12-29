"""Pictures and boxes, kept in memory. They are small, and this keeps the GPU from waiting on a disk."""
import json
import tarfile
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import torch
from PIL import Image

WIDTH, HEIGHT = 640, 384  # the network needs multiples of 32, so 360 rows get 12 grey ones above and below
GREY = 114


@dataclass
class Pictures:
    pixels: torch.Tensor  # [n, 3, HEIGHT, WIDTH], bytes
    boxes: list[torch.Tensor]  # per picture: [centre x, centre y, width, height], each from 0 to 1
    kinds: list[torch.Tensor]
    ids: list[int]
    top: int  # rows of grey above the picture
    truth: dict  # the COCO file as written


def unpack(data: Path) -> Path:
    """Accept a folder, or the .tar the exporter makes."""
    if data.is_dir():
        return data
    place = Path(tempfile.mkdtemp())
    with tarfile.open(data) as tar:
        tar.extractall(place, filter="data")
    return next(p.parent for p in place.rglob("train.json"))


def load(folder: Path, name: str, limit: int | None = None) -> Pictures:
    truth = json.loads((folder / f"{name}.json").read_text())
    images = sorted(truth["images"], key=lambda i: i["id"])[:limit]
    if not images:
        raise ValueError(f"{folder / name} has no pictures.")
    ids = [i["id"] for i in images]
    truth["images"] = images
    truth["annotations"] = [a for a in truth["annotations"] if a["image_id"] in set(ids)]
    height = images[0]["height"]
    if images[0]["width"] != WIDTH or height > HEIGHT:
        raise ValueError(f"Pictures must be {WIDTH} wide and at most {HEIGHT} high.")
    top = (HEIGHT - height) // 2
    pixels = torch.full((len(images), 3, HEIGHT, WIDTH), GREY, dtype=torch.uint8)

    def read(at: int):
        with Image.open(folder / name / images[at]["file_name"]) as picture:
            pixels[at, :, top : top + height] = torch.from_numpy(np.array(picture.convert("RGB"))).permute(2, 0, 1)

    with ThreadPoolExecutor() as pool:
        list(pool.map(read, range(len(images))))

    found: dict[int, list] = {i: [] for i in ids}
    for a in truth["annotations"]:
        if not a["iscrowd"]:  # too small or too hidden to be fair
            found[a["image_id"]].append(a)
    boxes = []
    for i in ids:
        b = torch.tensor([a["bbox"] for a in found[i]], dtype=torch.float32).reshape(-1, 4)
        centre = b[:, :2] + b[:, 2:] / 2 + torch.tensor([0, top])
        boxes.append(torch.cat([centre, b[:, 2:]], 1) / torch.tensor([WIDTH, HEIGHT, WIDTH, HEIGHT]))
    kinds = [torch.tensor([a["category_id"] for a in found[i]], dtype=torch.long) for i in ids]
    return Pictures(pixels, boxes, kinds, ids, top, truth)


def batch(p: Pictures, at: list[int], device: torch.device, vary: torch.Generator | None = None):
    """Pictures from 0 to 1 and their boxes. With `vary`, mirror some and change light and colour."""
    x = p.pixels[at].to(device).float() / 255
    labels = [{"class_labels": p.kinds[i].to(device), "boxes": p.boxes[i].to(device)} for i in at]
    if vary is None:
        return x, labels
    n = len(at)
    mirror = torch.rand(n, generator=vary) < 0.5
    x[mirror.to(device)] = x[mirror.to(device)].flip(-1)
    for i in mirror.nonzero().flatten().tolist():
        labels[i]["boxes"] = labels[i]["boxes"] * labels[i]["boxes"].new_tensor([-1, 1, 1, 1]) + labels[i]["boxes"].new_tensor([1, 0, 0, 0])
    light, contrast, colour = (0.7 + 0.6 * torch.rand(3, n, 1, 1, 1, generator=vary)).to(device)
    tint = (0.95 + 0.1 * torch.rand(n, 3, 1, 1, generator=vary)).to(device)
    x = x * light * tint
    x = (x - x.mean((1, 2, 3), keepdim=True)) * contrast + x.mean((1, 2, 3), keepdim=True)
    grey = x.mean(1, keepdim=True)
    return ((x - grey) * colour + grey).clamp(0, 1), labels
