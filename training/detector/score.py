"""Score the detector on streets it never trained on."""
import contextlib
import io

import numpy as np
import torch
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval

from .data import Pictures, batch
from .export import Rows

SURE = 0.5


@torch.no_grad()
def score(network: torch.nn.Module, pictures: Pictures, device: torch.device, size: int) -> dict:
    """Average precision (0 to 1, higher is better) overall and per kind, and how many things
    were found and invented when the detector has to be at least 50% sure."""
    network.eval()
    rows, found = Rows(network), []
    for start in range(0, len(pictures.ids), size):
        at = list(range(start, min(start + size, len(pictures.ids))))
        for i, answer in zip(at, rows(batch(pictures, at, device)[0]).cpu().tolist(), strict=True):
            for left, top, right, bottom, sure, kind in answer:
                found.append({"image_id": pictures.ids[i], "category_id": int(kind), "score": sure, "bbox": [left, top - pictures.top, right - left, bottom - top]})
    kinds = {c["id"]: c["name"] for c in pictures.truth["categories"]}
    with contextlib.redirect_stdout(io.StringIO()):
        truth = COCO()
        truth.dataset = pictures.truth
        truth.createIndex()
        judge = COCOeval(truth, truth.loadRes(found), "bbox")
        judge.evaluate()
        judge.accumulate()
        judge.summarize()
    # precision is [overlap, recall, kind, size, most boxes]; -1 marks a kind with no examples
    table = judge.eval["precision"][:, :, :, 0, 2]
    mean = lambda t: round(float(np.mean(t[t > -1])), 4) if (t > -1).any() else None  # noqa: E731
    result = {"average_precision": mean(table), "at_half_overlap": mean(table[0]), "kinds": {}}
    for k, kind in enumerate(judge.params.catIds):
        there = hits = wrong = 0
        for e in judge.evalImgs[k * len(judge.params.areaRng) * len(judge.params.imgIds) :][: len(judge.params.imgIds)]:
            if e is None:
                continue
            sure = np.array(e["dtScores"]) >= SURE
            matched, skip = e["dtMatches"][0] > 0, e["dtIgnore"][0]
            there += int((np.array(e["gtIgnore"]) == 0).sum())
            hits += int((sure & matched & ~skip).sum())
            wrong += int((sure & ~matched & ~skip).sum())
        result["kinds"][kinds[kind]] = {"average_precision": mean(table[:, :, k]), "there": there, "found": hits, "invented": wrong}
    return result
